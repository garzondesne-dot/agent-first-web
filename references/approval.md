# 되돌릴 수 없는 행동: 대기 행과 패스키 승인

## 흐름
```
에이전트  POST /holds/77/confirm  (Bearer, Idempotency-Key)
서버      pending_actions 한 행 생성 → 202 {approval_id, approval_url, expires_at}
에이전트  approval_url을 사용자에게 전달 (서버도 사용자가 고른 통로로 알림)
사람      GET /approvals/91           → 내용을 서버가 그린 화면 (부작용 없음)
사람      [승인] 클릭 → POST /approvals/91/challenge (쿠키+CSRF+Origin, 본인 것만) → 새 challenge
브라우저  navigator.credentials.get({publicKey:{challenge, userVerification:"required", allowCredentials}})
사람      POST /approvals/91/verify   (쿠키+CSRF+Origin, assertion)
서버      검증 → 원자적 상태 전이 → 실행(결제 멱등 키 = approval id) → 200 JSON {summary, data, next}
브라우저  next의 주소(/holds/77)로 이동   (/challenge·/verify는 fetch+JSON이므로 303이 아니라 본문 응답)
에이전트  GET /approvals/91.md → status: done   (202 응답의 data.poll_after_seconds 간격으로 확인)
```

## 대기 행은 불변 레코드
`pending_actions(id, user_id, requester, action, payload_json, content_hash, amount, target, created_at, expires_at, status, executing_at, executed_at, result_json)`
- `payload_json`과 `content_hash = SHA-256(payload_json)`는 생성 후 바꾸지 않는다. 승인 화면과 실행 코드는 **둘 다 이 행만** 읽는다. 다른 테이블의 현재 값으로 금액을 다시 계산하지 않는다.
- `user_id`는 요청한 에이전트 토큰의 소유자. **`GET /approvals/:id`, `/challenge`, `/verify` 세 경로 모두** 맨 먼저 로그인한 사용자가 `user_id`와 같은지 확인한다(다르면 404). `/challenge`에서 빠뜨리면 남이 challenge를 계속 덮어써 승인을 방해할 수 있다.
- `id`는 추측할 수 없는 무작위 값(UUID v4 등)으로 만든다. 순번을 쓰지 않는다.
- 상태: `pending → executing → done | failed`, 또는 `pending → expired | rejected`. (승인과 실행 시작은 한 번의 전이다.)

## challenge 규칙
`approval_challenges(approval_id, challenge, expires_at, used_at)`
- [승인]을 누를 때마다 32바이트 무작위 challenge를 새로 만든다. 유효 5분. 이전 challenge는 무효로 만든다: 한 트랜잭션에서 `DELETE FROM approval_challenges WHERE approval_id=:id AND used_at IS NULL` 뒤에 새 행을 INSERT한다. 그래서 한 승인에 쓸 수 있는 challenge는 항상 하나뿐이다.
- `/challenge`와 `/verify`는 `Idempotency-Key` 필수 규칙의 **예외**다. `/challenge`는 다시 불러도 새 challenge가 나올 뿐이고, `/verify`는 challenge 1회 소비와 아래 조건부 UPDATE가 중복 실행을 막는다.
- 검증할 때 `UPDATE approval_challenges SET used_at=:now WHERE approval_id=:id AND challenge=:c AND used_at IS NULL AND expires_at > :now` — 바뀐 행이 1일 때만 진행(1회 소비).
- WebAuthn 검증 항목: challenge 일치, `origin`이 자기 출처, `rpIdHash`, UP·UV 플래그 모두 1, 등록된 자격 증명이며 소유자가 `user_id`, 서명 카운터(0이 아니면 증가 확인). 검증은 검증된 라이브러리(예: SimpleWebAuthn)를 쓴다. 직접 구현하지 않는다.
- 검증에 성공하면 `passkeys.sign_count`를 새 카운터 값으로 갱신한다(`UPDATE passkeys SET sign_count=:new WHERE credential_id=:cid AND sign_count <= :new`). 갱신하지 않으면 복제된 인증기를 영영 알아채지 못한다.

## 원자적 상태 전이와 실행
```sql
UPDATE pending_actions SET status='executing', executing_at=:now
 WHERE id=:id AND user_id=:user_id AND status='pending'
   AND expires_at > :now AND content_hash=:hash_shown;
```
- 바뀐 행이 1일 때만 실행한다. 동시에 두 번 눌러도 한 번만 실행된다.
- 외부 결제·발송 API에는 `approval_id`를 멱등 키로 넘긴다. 실행 결과를 저장하고 `done|failed`로 바꾼다.
- `hash_shown`은 승인 화면을 그릴 때의 `content_hash`(폼 hidden). 화면과 실행 대상이 다르면 거절.
- **`executing`에서 멈춘 행:** 서버가 실행 도중 죽으면 행이 `executing`으로 남는다. 자동으로 다시 실행하지 않는다. `executing_at`이 5분 넘은 행은 정리 작업이 외부 결제 API에 `approval_id` 멱등 키로 결과를 조회해 `done|failed`로 맞춘다. 조회할 수 없는 행동이면 `failed`로 두고 사람에게 알린다.
- `/challenge`와 `/verify`는 브라우저 `fetch`로 부른다. CSRF 토큰은 `X-CSRF-Token` 헤더로 보낸다.

## 승인 URL
- URL은 화면을 찾는 **식별자**일 뿐이다. URL 안에 비밀 토큰을 넣지 않는다. URL을 알아도 로그인 + 패스키 없이는 아무것도 못 한다.
- `GET /approvals/:id`는 부작용이 없다. 링크 미리보기·크롤러가 열어도 상태가 안 바뀐다.
- 승인 페이지: `no-store`, `Referrer-Policy: same-origin`(밖으로는 URL이 안 나가고, 자기 출처 검사에는 쓸 수 있다), iframe 금지, `X-Robots-Tag: noindex`.
- `robots.txt`에서 `/approvals/`를 막지 않는다. robots.txt를 지키는 에이전트가 상태 확인(`/approvals/:id.md`)을 못 하게 된다. 색인 방지는 `noindex` 헤더와 인증(남의 것은 404)으로 한다.

## 위협 모델 (무엇을 막고 무엇을 못 막나)
| 위협 | 막는가 | 이유 |
|---|---|---|
| 서버에서 도는 에이전트가 스스로 승인 | 막음 | 사용자의 인증기와 UV가 없음 |
| 브라우저 안 에이전트가 쿠키로 승인 | 막음 | `/verify`는 쿠키만으로 통과 못 함. UV(지문·PIN)는 사람이 해야 함 |
| 승인 링크 유출 | 막음 | 링크는 권한이 아님 |
| 승인 중 금액 바꿔치기 | 막음 | 불변 레코드 + `content_hash` 비교 |
| 이중 클릭·재전송 이중 결제 | 막음 | challenge 1회 소비 + 조건부 UPDATE + 결제 멱등 키 |
| 브라우저 안 에이전트가 [승인]을 눌러 지문 창을 띄우고, 사람이 내용을 안 보고 지문을 댐 | **못 막음 (완화만)** | WebAuthn은 "사용자가 인증기에서 확인했다"를 증명할 뿐 "화면 내용을 읽었다"를 증명하지 않는다 |

완화: 승인 화면 맨 위에 금액·대상·요청 주체를 크게 표시. 지문 창을 띄우기 전에 "금액 확인" 체크 같은 한 단계를 둘 수 있다(이것도 에이전트가 누를 수 있으므로 습관 방지 효과만 있다). 결제라면 Secure Payment Confirmation(브라우저 창에 금액 표시)을 지원 브라우저에서만 **덧붙이는 선택 사항**으로 쓴다. Chromium 계열의 macOS·Windows·Android에서만 되고 Safari와 Firefox는 지원하지 않으므로(2026-12-17 확인), 기본 흐름에 넣으면 안 된다.

## 패스키 없는 사용자 (조건 3: 조건부 충족)
되돌릴 수 없는 행동의 **에이전트 경로**는 패스키 등록이 전제다. 서비스가 둘 중 하나를 고른다.
- **A. 기능 제한 (기본, 권장):** 패스키가 없으면 에이전트가 만든 대기 행 화면에 "패스키를 등록하면 승인할 수 있습니다" 또는 "이 화면에서 직접 하세요"를 보여 준다. 사람이 HTML에서 직접 하는 길은 그대로 열려 있다. 에이전트 응답의 오류: 403 `PASSKEY_REQUIRED`, `suggested_fix`: 사용자에게 패스키 등록 또는 직접 진행을 안내.
- **B. 약한 대체 승인 (선택):** 최근 5분 안에 다시 로그인한 세션 + CSRF + Origin + 명시적 버튼. 브라우저 안 에이전트를 막지 **못한다**. 건당 금액 상한, 하루 누적 상한, 연속 승인 사이의 대기 시간(예: 1분)을 두고, 승인마다 사용자에게 알리고, 서비스 문서에 이 약점을 적은 뒤에만 쓴다.
- 이메일 링크 클릭만으로 승인하는 방식은 두지 않는다.
