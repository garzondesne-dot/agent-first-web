# 공통 패턴: 쇼핑·숙박·교통·호출·시간 예약

쇼핑몰, 숙박 예약, 항공·버스표, 택시 호출은 사이트마다 화면은 달라도 **하는 일의 순서가 같다.** 사이트마다 행동 이름을 새로 짓지 않고 아래 공통 이름을 쓰면, 한 사이트를 써 본 에이전트가 다른 사이트에서도 `/skill.md`를 길게 읽지 않고 바로 움직인다.

## 붙이는 방법 (기존 사이트에)
이 스킬은 **사이트의 코드를 고칠 수 있는 쪽**(주인, 개발자)이 붙인다. 남의 사이트에 밖에서 붙일 수는 없다. 붙이는 일은 "새로 만들기"가 아니라 "이미 있는 기능에 공통 이름표를 다는 것"이다.

1. `site-types.md`의 기능 분류표를 만든다.
2. 아래에서 맞는 패턴을 고르고 **대응표**를 만든다: 패턴의 행동 ↔ 사이트에 이미 있는 처리 함수·주소. 예: `cart.add` ↔ 기존 `POST /cart/items` 핸들러.
3. 대응되는 기존 함수가 있으면 **그 함수를 그대로 부르는** 얇은 연결 코드만 쓴다. 가격 계산, 재고 차감, 좌석 배정을 다시 짜지 않는다(두 벌이 되면 어긋난다).
4. 대응되는 것이 없는 행동은 표에 "없음"이라고 적고 `/skill.md`에서 뺀다. 없는 기능을 있는 것처럼 적지 않는다.
5. `/skill.md` 머리말에 패턴을 선언한다: `패턴: shop/1, pay/1`. 행동 표는 공통 이름을 쓴다.
6. 결제는 `payments.md`를 따른다.

곧바로 되는 범위: 기존 사이트에 그 기능의 서버 처리가 이미 있고 패턴과 모양이 맞으면, 연결 코드와 `/skill.md`만으로 된다. 서버 처리가 없거나(브라우저 안 기능) 흐름이 패턴과 많이 다르면 그만큼 작업이 든다.

## 모든 패턴의 공통 흐름
```
찾기(search) → 자세히(detail) → 견적(quote) → 잡아 두기(hold) → 확정·결제(book/place) → 상태(status) → 변경·취소(change/cancel)
```
- **찾기·자세히는 페이지**(`.md`)다. **견적부터는 행동**(POST)이다.
- **견적(quote)은 필수다.** 결제 전에 서버가 최종 금액을 한 번 확정해 `quote_id`로 묶는다. 확정·결제는 `quote_id`만 받는다. 에이전트가 보낸 금액을 믿지 않는다.
- 견적 응답의 `data`:
  | 필드 | 뜻 |
  |---|---|
  | `quote_id`, `expires_at` | 이 금액이 유효한 시한 |
  | `total`, `currency` | 최종 금액. **정수(최소 화폐 단위)** 와 ISO 4217 코드. 예: `16000`, `"KRW"` |
  | `breakdown[]` | `{label, amount}`: 상품가, 배송비, 세금, 수수료, 할인 |
  | `cancellation` | `{free_until, fee_after, text}`: 무료 취소 시한, 그 뒤 수수료, 사람이 읽는 문장 |
  | `requires` | 확정에 더 필요한 것. 예: `["passenger_info", "shipping_address"]` |
- **매개변수 없이 불러도 쓸 수 있는 목록을 준다.** 날짜·인원이 필요한 목록(숙소, 항공편)을 매개변수 없이 요청하면 빈 화면이나 안내문이 아니라, 기본값을 적용한 목록과 가격을 주고 **적용한 기본값을 `applied_defaults`에 적는다**(`.md`에는 "적용한 기본값" 줄로). 기본값 규칙(예: 체크인은 오늘+7일, 1박, 2명)은 `/skill.md`에도 적는다. 에이전트가 화면을 열어 기본값을 확인할 일이 없어진다.
  ```json
  {"summary": "12월 24일 1박, 2명 기준 숙소 1곳입니다.",
   "data": {"applied_defaults": {"check_in": "2026-12-24", "check_out": "2026-12-25", "guests": 2, "timezone": "Asia/Seoul"},
            "items": [{"room_id": "room_deluxe_double", "name": "디럭스 더블", "nights": 1, "price_per_night": 89000, "total": 89000, "currency": "KRW", "tax_included": true}]},
   "truncated": false, "next": []}
  ```
- 목록 공통 매개변수: `sort=price_asc|price_desc|recommended`, `limit`(기본 20, 최대 100), `cursor`. 다음 쪽은 `next`의 `next_page` 항목에 `cursor`가 든 주소로 준다.
- **견적은 스냅샷이다.** 발급 뒤 가격표가 바뀌어도 만료 전까지 총액이 고정되고, 만료된 견적으로는 결제할 수 없다. 견적 응답에 줄별 내역 `lines[]`(`{type, name, qty, unit_price, amount}`)를 넣어 사람에게 보여 줄 승인 내용이 그대로 나오게 한다.
- **묶음 견적:** 한 번에 살 것이 여러 종류면(상품 + 숙소 + 항공) 한 견적·한 총액으로 묶을 수 있게 한다(`items[]`에 `type`별 항목). 사람의 승인이 세 번에서 한 번으로 준다. 사이트 문서가 에이전트 쪽의 승인 규칙을 면제해 줄 수는 없으므로, 면제를 선언하지 말고 묶어서 횟수를 줄인다.
- **완료는 에이전트가 스스로 확인한다.** `GET /orders?quote_id=…`로 그 견적에서 나온 주문을 찾을 수 있게 한다. 사람이 주문 번호를 불러 줄 필요가 없다. 주문 응답은 `status`(`pending | paid | failed | cancelled | expired` 고정), `total`, `currency`, `paid_at`, `lines[]`, 시험 여부(`mode`, `mock`)를 준다. 토큰이 있는 사이트에서는 에이전트가 자기 토큰이 만든 견적의 주문만 볼 수 있다. 토큰이 없는 사이트는 아래 「주문 상태 조회」를 따른다.
- 무료로 자동 배정되는 것(무료 좌석 등)은 `"seat": "auto_free"`처럼 값으로 고를 수 있게 한다. "부가 옵션 없이"라는 지시와 필수 선택이 부딪치지 않는다.
- 시간은 모두 ISO 8601 + 시간대(`2026-12-18T14:00:00+09:00`). 날짜만이면 `2026-12-18`.
- 목록은 페이지당 개수를 제한하고 `truncated`와 `next`로 다음 쪽을 준다.
- 공통 오류 코드: `NOT_AVAILABLE`(품절·만석), `PRICE_CHANGED`(견적 뒤 가격 바뀜 → 새 견적), `QUOTE_EXPIRED`, `OPTION_REQUIRED`(옵션 미선택), `HOLD_EXPIRED`, `NOT_CANCELLABLE`, `MISSING_INFO`(`requires`가 안 채워짐).
- 사람 화면에는 schema.org 구조화 데이터(JSON-LD)를 함께 넣는다: `Product`/`Offer`, `LodgingReservation`, `FlightReservation`, `BusReservation`, `TaxiReservation`, `FoodEstablishmentReservation`. 검색 엔진과 화면을 보는 에이전트가 같은 뜻으로 읽는다.

## 조건은 빈칸 없이 선언한다
빈칸은 에이전트에게 추측을 부른다. 조식 칸이 비어 있으면 에이전트는 "아마 없음"이라고 전하거나, 확인하러 화면을 더 돌아다닌다. 사이트가 "없음"이라고 **선언**하면 확인 단계가 사라진다.

- 아래 표의 항목은 상품·객실·항공권마다 **항상 싣는다.** 키를 빼거나 `null`·빈 문자열로 두지 않는다.
- 값이 없을 때 쓰는 말은 둘뿐이다.
  | JSON | Markdown | 뜻 | 에이전트가 사용자에게 할 말 |
  |---|---|---|---|
  | `"none"` | 없음 | 사이트가 **없다고 확인**한다 | "무료 취소는 없습니다" |
  | `"not_provided"` | 미제공 | 사이트가 이 정보를 **갖고 있지 않다** | "무료 취소 여부는 사이트에 정보가 없습니다" |
- 화면(HTML)은 그대로 둔다. 같은 데이터의 기계용 사본(`.md` 표, `?format=json`)에만 적용해도 된다. 다만 화면에 없는 조건을 사본에서 "없음"이라고 선언하려면 **실제 운영 규칙이 그렇다는 것을 사이트 주인이 확인**해야 한다. 모르면 "미제공"이다.

| 범위 | 항상 싣는 항목 |
|---|---|
| 공통 | `id`, `name`, `image_urls[]`, `total`, `currency`, `breakdown[]`(상품가·배송비·세금·추가 요금), `valid_until`(견적 유효 시한 또는 `"none"`) |
| 상품 | 옵션마다 `option_id`, `name`, `in_stock`(true/false), `image_url`, `extra_amount`(추가금, 없으면 0) |
| 숙소 | `capacity`(정원), `child_policy`(`{max_age, free_stay}`: 아동 나이 상한, 무료 투숙 여부), `breakfast`(`{included, guests}`: 포함 여부와 포함 인원), `free_cancel_until`(시각 또는 `"none"`), `image_urls[]` |
| 항공 | `cabin_class`(좌석 등급), `baggage`(`{carry_on, checked}`: 포함 여부), `change_policy`, `cancel_policy` |

```json
{"room_id": "room_family", "name": "패밀리 룸", "image_urls": ["https://example.kr/img/family-1.jpg"],
 "capacity": 4, "child_policy": {"max_age": 12, "free_stay": false},
 "breakfast": "none", "free_cancel_until": "none",
 "total": 129000, "currency": "KRW",
 "breakdown": [{"label": "객실 1박", "amount": 119000}, {"label": "3번째 투숙객 추가", "amount": 10000}],
 "valid_until": "none"}
```
이미지는 주소만 싣는다. 사람이 견적 주소에서 같은 사진을 보고 "이 방이 맞다"고 확인하는 데 쓴다.

## 견적 주소: 건네고 멈춘다
결제 수취·PG 연동을 하지 않는 사이트의 기본 거래 방식이다. 에이전트는 **주소 하나를 만들어 사람에게 건네고 멈춘다.** 사람이 그 주소에서 사진·총액·조건을 확인하고 직접 결제한다.

| | 조건 주소 (간판 수준) | 견적 주소 (파이프라인) |
|---|---|---|
| 모양 | `/checkout?item=mug&option=blue&qty=1`, `/stays/3?checkin=2026-12-26&checkout=2026-12-27&guests=3` | `/quotes/{quote_id}` |
| 서버 저장 | 없음. 주소의 매개변수가 전부다 | 견적 행(가격 스냅샷) |
| 가격 | 열 때마다 다시 계산한다. `valid_until: "none"`이라고 적는다 | 만료 전까지 고정 |
| 필요한 것 | 화면이 주소 매개변수를 읽어 그 상태로 열리면 된다 | `POST …/quote` 행동, 저장소 |

- 어느 쪽이든 **주소를 여는 것만으로는 아무것도 바뀌지 않는다**(GET). 주문은 사람이 그 화면에서 버튼을 눌러야 생긴다.
- 주소 매개변수의 이름과 값 형식(`checkin=YYYY-MM-DD`, `guests=정수`)을 `/skill.md`에 적는다. 에이전트가 화면 입력 칸을 거치지 않고 주소를 조립할 수 있다.
- 견적 응답은 건넬 주소와 멈추라는 말을 함께 준다.
  ```json
  {"summary": "패밀리 룸 12월 26일 1박, 3명, 129,000원 견적입니다. 이 주소를 사용자에게 전달하고 멈추세요.",
   "data": {"quote_id": "q_8f3k2m9x7c1v5b0n", "handoff_url": "https://example.kr/quotes/q_8f3k2m9x7c1v5b0n",
            "total": 129000, "currency": "KRW", "valid_until": "2026-12-18T15:30:00+09:00",
            "agent_stop": "결제는 사람이 handoff_url 에서 직접 합니다. 에이전트는 결제하지 않습니다."},
   "truncated": false,
   "next": [{"action": "order_status", "method": "GET", "href": "/orders?quote_id=q_8f3k2m9x7c1v5b0n"}]}
  ```
- `quote_id`는 추측할 수 없는 난수(128비트 이상)로 만든다. 주소를 아는 사람은 누구나 견적을 볼 수 있으므로 견적 화면에 이름·주소·연락처를 싣지 않는다.
- **같은 견적으로 두 번 결제하려 하면 새 주문을 만들지 않고 이미 만든 주문을 보여 준다.** 견적 행에 `order_id`를 유니크로 묶고, 두 번째 요청은 그 주문 화면으로 보낸다(JSON이면 200 + 기존 주문 + `"already_ordered": true`). 사람이 뒤로 가기·새로고침을 해도, 에이전트가 같은 주소를 다시 건네도 주문은 하나다.

## 주문 상태 조회: 로그인 없이, 읽기 전용
결제는 사람의 브라우저에서 일어나므로 에이전트에게는 그 세션이 없다. 에이전트가 완료를 확인하려면 **세션과 무관하게 열리는 읽기 전용 주소**가 있어야 한다.

- 주소: `GET /orders/{order_ref}` (`.md`, `?format=json` 포함). 견적에서 찾을 때는 `GET /orders?quote_id=…`.
- 싣는 것: `status`(`pending | paid | failed | cancelled | expired`), `cancellable`(true/false), `cancel_until`(시각 또는 `"none"`), `total`, `currency`, 줄별 내역, `mode`·`mock`.
- **싣지 않는 것: 이름, 주소, 연락처, 결제 수단.** 번호만 알면 열리는 화면이기 때문이다.
- `order_ref`는 추측할 수 없어야 한다. 주문 번호가 순번(`1001`, `1002`)이면 그 번호로 열지 않고, 조회용 난수(128비트 이상)를 따로 발급한다. 순번만으로 열리면 남의 주문을 차례로 훑을 수 있다.
- 응답 헤더: `Cache-Control: no-store`, `X-Robots-Tag: noindex`. 조회 횟수를 주소별로 제한한다(429).
- 이 화면에는 상태를 바꾸는 버튼을 두지 않는다. 취소는 사람이 로그인한 화면에서 한다.

## 개인 정보는 에이전트를 거치지 않는다
여권 번호, 주민등록번호, 카드 번호, 상세 주소 같은 정보는 에이전트가 받아 적어 넣지 않는다.
- 사용자가 사이트에 **미리 저장해 둔 것**을 식별자로 고른다: `passenger_id`, `address_id`, `payment_method_id`. 에이전트는 식별자와 표시용 이름("집", "본인")만 본다.
- 저장된 것이 없으면 `requires`에 적고, 사람이 승인 화면에서 직접 채운다.
- 목록 `.md`에서 저장 정보는 가려서 낸다: `집 (서울 ○○구 …)`, `카드 끝 4자리 1234`.

## 패턴 1. 쇼핑 `shop/1`
| 종류 | 이름 | 주소 예 | 필드·내용 |
|---|---|---|---|
| 페이지 | 상품 찾기 | `/products.md?q=&category=&sort=&page=` | 표: id, 이름, 가격, 재고 상태 |
| 페이지 | 상품 | `/products/{id}.md` | 옵션 표(옵션 id, 값, 추가 금액, 재고), 배송, 교환·반품 요약 |
| 페이지 | 장바구니 | `/cart.md` | 담긴 줄(line_id, 상품, 옵션, 수량, 금액) |
| 행동 | `cart.add` | `POST /cart/items` | `product_id`, `option_id?`, `quantity` |
| 행동 | `cart.update` / `cart.remove` | `POST /cart/items/{line_id}` | `quantity` (0이면 삭제) |
| 행동 | `checkout.quote` | `POST /checkout/quote` | `address_id`, `coupon?`, `shipping_option?` → 견적 |
| 행동 | `order.place` | `POST /orders` | `quote_id`, `payment_method_id?` → 결제 (`payments.md`) |
| 페이지 | 주문 | `/orders/{id}.md` | 상태(`paid`→`preparing`→`shipped`→`delivered`), 배송 조회 |
| 행동 | `order.cancel` / `return.request` | `POST /orders/{id}/cancel` | `reason` → 환불 금액을 응답에 적는다 |

- 재고는 `order.place`에서 원자적으로 차감한다(규칙 8). 장바구니에 담는 것만으로 재고를 잡지 않는다면 `.md`에 그렇게 적는다.
- 배송지 **새로 추가·변경**은 에이전트 행동으로 열지 않는다(탈취된 토큰이 물건을 다른 곳으로 보내는 것을 막는다).

## 패턴 2. 숙박 `stay/1`
| 종류 | 이름 | 주소 예 | 필드·내용 |
|---|---|---|---|
| 페이지 | 숙소 찾기 | `/stays.md?where=&checkin=&checkout=&guests=` | 표: id, 이름, 1박 최저가, 총액, 남은 객실 |
| 페이지 | 숙소 | `/stays/{id}.md?checkin=&checkout=&guests=` | 객실·요금제 표(rate_id, 조식, 취소 규정, 총액) |
| 행동 | `stay.quote` | `POST /stays/{id}/quote` | `rate_id`, `checkin`, `checkout`, `guests` |
| 행동 | `stay.hold` | `POST /stays/{id}/hold` | `quote_id` → 10~15분 잡아 두기(TTL, 자동 허용) |
| 행동 | `stay.book` | `POST /holds/{id}/book` | `guest_id?`, `payment_method_id?` → 결제 |
| 행동 | `stay.cancel` | `POST /bookings/{id}/cancel` | → 환불 금액, 수수료 |

- 금액은 1박 가격이 아니라 **세금·수수료를 넣은 총액**을 먼저 보여 준다.
- 취소 규정은 문장과 함께 `free_until` 시각으로 준다. 에이전트가 날짜 계산을 추측하지 않게 한다.

## 패턴 3. 좌석 운송 (항공·버스·기차) `ride-seat/1`
| 종류 | 이름 | 주소 예 | 필드·내용 |
|---|---|---|---|
| 페이지 | 편 찾기 | `/trips.md?from=&to=&date=&passengers=` | 표: trip_id, 출발·도착 시각, 소요, 최저가, 남은 좌석 |
| 페이지 | 편 | `/trips/{id}.md` | 운임 종류 표(fare_id, 수하물, 변경·환불 규정), 좌석 표(좌석 번호, 상태, 추가 금액) |
| 행동 | `trip.quote` | `POST /trips/{id}/quote` | `fare_id`, `passengers`, `seats?` |
| 행동 | `trip.hold` | `POST /trips/{id}/hold` | `quote_id` → 좌석 잡아 두기 |
| 행동 | `trip.book` | `POST /holds/{id}/book` | `passenger_ids[]`, `payment_method_id?` → 결제, 표 발권 |
| 행동 | `trip.change` / `trip.cancel` | `POST /bookings/{id}/change` | → 차액·수수료를 **새 견적**으로 먼저 준다 |

- 탑승자 정보(이름, 생년월일, 여권)는 저장된 `passenger_id`로만 받는다. 없으면 `requires: ["passenger_info"]`로 사람에게 넘긴다.
- 좌석은 조건부 UPDATE로 원자적으로 잡는다(`http-contract.md` "동시 점유").
- 표(탑승권·승차권)가 파일이면 `files.md` 형식으로 준다.
- 주체별 동시 잡아 두기 상한을 꼭 둔다(좌석 사재기 방지).

## 패턴 4. 호출 (택시·대리·배달) `dispatch/1`
금액이 **끝난 뒤에** 확정되고, 상태가 실시간으로 바뀐다.
| 종류 | 이름 | 주소 예 | 필드·내용 |
|---|---|---|---|
| 행동 | `dispatch.quote` | `POST /rides/quote` | `origin`, `destination`, `when?` → 예상 요금 범위(`min`, `max`), 예상 도착 시간 |
| 행동 | `dispatch.request` | `POST /rides` | `quote_id`, `payment_method_id?` → 호출. **`max` 금액까지 결제를 미리 허락받는다** (`payments.md`) |
| 페이지 | 호출 상태 | `/rides/{id}.md` | 상태, 기사·차량 표시 정보, 도착 예정, `poll_after_seconds` |
| 행동 | `dispatch.cancel` | `POST /rides/{id}/cancel` | → 취소 수수료 |

- 상태: `requested → matched → arriving → in_progress → completed`, 또는 `cancelled`. 상태 페이지에 다음 확인 간격을 적는다.
- 출발지·목적지는 저장된 장소 식별자(`place_id`)나 사용자가 대화에서 직접 말한 주소만 쓴다.
- 최종 요금이 `max`를 넘으면 넘는 만큼은 자동 결제하지 않고 사람 승인으로 넘긴다.

## 패턴 5. 시간 예약 (식당·병원·미용·시설) `slot/1`
| 종류 | 이름 | 주소 예 | 필드·내용 |
|---|---|---|---|
| 페이지 | 빈 시간 | `/places/{id}.md?date=&party=` | 표: slot_id, 시각, 상태 |
| 행동 | `slot.hold` | `POST /places/{id}/hold` | `slot_id`, `party?` |
| 행동 | `slot.book` | `POST /holds/{id}/book` | 예약금이 있으면 `quote_id` → 결제 |
| 행동 | `slot.cancel` | `POST /bookings/{id}/cancel` | |

- 결제가 없는 예약은 승인 없이 확정해도 된다(되돌릴 수 있음). 노쇼 수수료가 있으면 "되돌릴 수 없음"으로 보고 결제 규칙을 따른다.

## 패턴에 없는 것
패턴은 흔한 흐름만 담는다. 경매, 구독, 여러 판매자 묶음 주문, 보험 가입처럼 여기 없는 흐름은 공통 흐름(찾기 → 견적 → 확정)과 공통 필드만 따르고, 행동 이름은 사이트가 짓되 `/skill.md`에 "패턴 밖"이라고 적는다.
