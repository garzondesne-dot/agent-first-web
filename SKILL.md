---
name: agent-first-web
description: 사람에게는 평범한 HTML 화면을, AI 에이전트에게는 토큰이 적게 드는 Markdown·JSON 통로를 한 백엔드에서 함께 주는 "조용한 이중 구조" 웹사이트를 설계·구현·점검할 때 사용한다. .md 쌍둥이 URL, 진짜 HTML form 하나로 된 행동, 멱등 키, 사람의 패스키(WebAuthn) 승인이 필요한 되돌릴 수 없는 행동, /skill.md 온보딩, 응답 봉투와 오류 4필드를 다룬다. Use when building or retrofitting a website so AI agents can read pages as Markdown and perform actions safely (agent-friendly web, llms.txt, markdown twin, agent actions, human approval with passkeys), in any framework (Cloudflare Workers/Hono, SvelteKit, Next.js, plain Node).
---

# Agent-First 조용한 이중 구조 웹

한 백엔드, 두 표현. 사람은 지금처럼 HTML을 보고, 에이전트는 같은 데이터를 Markdown으로 읽고 같은 엔드포인트로 행동한다. 새 표준이나 브라우저 기능을 기다리지 않는다. 오늘의 HTTP와 HTML만 쓴다.

## 세 줄 원리
1. **모든 페이지에 .md 쌍둥이가 있다.** `/rooms/3` ↔ `/rooms/3.md`. 로더가 만든 **페이지 모델** 하나를 HTML 템플릿과 공통 Markdown 직렬화기가 각각 그린다.
2. **모든 행동은 진짜 `<form method="post">` 하나다.** 같은 엔드포인트가 폼 전송과 JSON을 둘 다 받는다. Markdown 쌍둥이는 그 폼을 글로 적어 준다. (폼은 헤더를 못 보내므로 `If-Match`·`Idempotency-Key` 자리에 hidden `version`·`request_id` 필드를 쓴다.)
3. **되돌릴 수 없는 행동(결제·삭제·외부 발송)은 "대기 행"만 만든다.** 실행은 사람이 승인 페이지에서 패스키로 재확인할 때만 일어난다.

## 작업 순서
이 스킬을 쓸 때는 아래 순서를 따른다. 각 단계의 세부 규칙은 `references/`에 있다.

1. **현황 파악 (코드를 고치기 전에 반드시):** 프레임워크, 라우팅 방식, 세션·인증 방식, DB, CDN을 적고, **기능 분류표**를 만든다. 기능마다 "어디서 도나(서버 / 브라우저 안 / 정적 파일) · 결과물(페이지 / 기록 / 파일) · 공개 범위(공개 / 잠금 / 비공개) · 출처(주소)"를 적는다. 행동은 "되돌릴 수 있음 / TTL로 자동 만료 / 되돌릴 수 없음"도 분류한다. → `references/site-types.md` 0절
   - 서버가 페이지를 만들지 않는다(정적·손으로 쓴 HTML) → `site-types.md` 1절, `scripts/html-to-md.mjs`
   - 브라우저 안에서만 도는 기능이 있다 → **B단계를 바로 적용할 수 없다.** `site-types.md` 2절에서 길(딥링크 / 자료 공개 / 서버 행동)을 고르고 사용자에게 확인받는다
   - 결과물이 파일이다 → `references/files.md`
   - 잠금·비공개 내용이 있다 → `references/private-content.md`
   - 주소가 여러 개다 → `site-types.md` 4절. 표에 모든 주소를 적고 한 주소씩 적용한다
   - 쇼핑·숙박·항공·버스·택시·시간 예약처럼 흔한 흐름이다 → `references/patterns.md`의 공통 행동 이름을 쓰고, **이미 있는 서버 처리 함수에 연결만 한다**(가격·재고 계산을 다시 짜지 않는다)
   - 조건(재고·조식·취소·수하물)이 있는 상품·객실·항공권 → `patterns.md` "조건은 빈칸 없이 선언한다". 없는 조건은 "없음"이라고 적는다
   - 결제를 사이트가 직접 받지 않거나 에이전트 결제를 열지 않는다 → `patterns.md` "견적 주소: 건네고 멈춘다". 에이전트는 주소를 건네고 멈추고 사람이 결제한다
   - 결제가 있다 → `references/payments.md`. 기본은 건별 승인. 사전 한도(승인 없이 바로 결제)는 사용자가 명시적으로 고르고, 결제 대행사 약관과 법률 확인을 마친 뒤에만 실제 돈에 켠다
2. **페이지 모델 정의:** 페이지마다 로더가 `{title, summary, tables, actions, next, ugc}`를 돌려주게 한다. → `references/rules.md` 규칙 1~3
3. **협상과 직렬화:** `.md` 접미사, `?format=md`, `Accept`(q값 파싱) 순서로 html|md|json을 고르는 함수 하나와, 모든 페이지가 공유하는 Markdown 직렬화기 하나를 넣는다. → `reference-impl/core/negotiate.ts`, `markdown.ts`
4. **발견 경로:** HTML 응답 헤더의 `Link: <…md>; rel="alternate"`, `<head>`의 같은 link 태그, `/skill.md`(정본 진입점, `/llms.txt`는 색인). **화면으로 들어온 에이전트도 문서를 찾게** 첫 화면에 `/skill.md`로 가는 `<link>`와 보이는 글자 링크를 두고, `/skill.md` 첫 줄에 버전과 경계를 적는다. → `references/discovery.md`, `templates/skill.md`
5. **주체 구별:** 쿠키 세션 = 사람, `Authorization: Bearer` 에이전트 토큰 = 에이전트 #id. 토큰은 사람이 설정 화면에서 범위·만료를 정해 발급한다. → 규칙 6
6. **행동 계약:** CSRF(사람 폼)와 멱등성(모든 행동)을 **따로** 처리한다. 동시 점유는 DB 조건부 갱신으로 원자화한다. → `references/http-contract.md`, `reference-impl/core/csrf.ts`, `idempotency.ts`
7. **승인 흐름:** 대기 행(불변 레코드) + 1회용·단기 challenge + `userVerification: "required"` + 소유자 확인이 들어간 원자적 상태 전이 + 결제 멱등 키. → `references/approval.md`
8. **캐시:** 인증 정보(쿠키·Authorization)가 있는 요청의 응답은 `no-store`. 인증 없는 공개 응답만 `public`. 세션 쿠키 이름을 `principal`과 `cacheHeaders`에 똑같이 넘긴다. → 규칙 9
9. **실측과 점검:** `scripts/measure-tokens.mjs`로 HTML 대비 .md 크기를 재고, `references/checklist.md`를 하나씩 확인한다. 판을 올릴 때마다 고정 시험 세트를 다시 돌려 닫힌 불일치와 새 불일치를 나눠 적는다. → `references/trial-set.md`

## 반드시 지킬 것
- **문서와 실제가 같아야 한다.** `/skill.md`에는 실제로 되는 것만 적고, 범위(다루는 경로·다루지 않는 경로)와 버전을 적는다. 형식을 명시한 요청에 조용히 HTML을 주지 않는다. 배포 전에 `node scripts/check-site.mjs https://주소`를 돌려 실패 0을 확인한다.
- **경계는 문서에만 두지 않는다.** "결제하지 말고 멈출 것" 같은 경계는 `/skill.md` 첫 줄, `/llms.txt`, 그리고 에이전트가 실제로 지나가는 결제 화면에 글로 적는다. 화면만 보고 움직이는 에이전트는 문서를 읽지 않는다. 화면의 문장은 부탁이지 잠금이 아니므로, 실제 돈을 막아야 하면 패스키 승인을 쓴다.
- **없는 조건은 비워 두지 않는다.** "없음"(사이트가 확인) 또는 "미제공"(사이트에 정보 없음)이라고 적는다. 확인하지 않은 것을 "없음"이라고 쓰지 않는다.
- **간판과 거래 파이프라인을 한 문장으로 약속하지 않는다.** 발견 층(정적 파일과 HTML 몇 줄)은 곧바로 되지만, 견적·주문 조회·멱등성은 서버 작업이다. "한 줄 설치"는 간판까지만 맞는 말이다.
- 속도·토큰 수치는 측정한 것만 적고, 재지 않은 것은 가설이라고 적는다.
- 페이지마다 Markdown 템플릿을 따로 만들지 않는다. 사람 화면과 에이전트 화면이 조용히 어긋난다.
- 링크·URL·GET 요청만으로 상태가 바뀌는 일은 없다. 승인 URL은 화면을 찾는 식별자일 뿐 권한이 아니다.
- 이메일 링크나 토큰만으로 되돌릴 수 없는 행동을 승인하는 길(`/confirm/:token` 류)을 만들지 않는다.
- 사용자 작성 콘텐츠(UGC)는 라벨 붙은 블록에 격리하고, `next`·행동 목록에 절대 넣지 않는다.
- 효과를 말할 때 두 부류를 나눈다. HTTP로 읽는 에이전트에게는 .md·행동 설명이 효과이고, 브라우저 화면을 보고 움직이는 에이전트에게는 접근성 규칙(규칙 11)이 효과의 전부다.
- `.md`·JSON에는 HTML과 같은 접근 검사를 건다. 화면에서 가린 것(CSS 숨김, 펼치기, 브라우저 안 비밀번호)은 보호가 아니다. 정답·비공개 문항·개인 정보는 권한을 확인한 서버만 내보낸다.
- 붙일 POST 주소가 없는데 행동을 만들었다고 하지 않는다. 브라우저 안 기능은 길을 고른 뒤에만 진행하고, 못 한 것은 못 했다고 `/skill.md`와 보고에 적는다.
- 규격 상태를 단정하지 않는다. `references/standards.md`의 확인 날짜를 보고, 오래됐으면 다시 확인한다.

## 판단 기준 (의뢰인 조건)
| 조건 | 이 스킬이 지키는 방법 |
|---|---|
| 원리가 간단 | 새 파일은 페이지마다 로더 1개 + HTML 템플릿 1개. 나머지는 `core/` 공통 |
| 효과가 큼 | 지표 두 개: .md가 HTML보다 70% 이상 작음, 행동 1개를 끝내는 총 요청 수·토큰 수 |
| 지금 브라우저 | HTML form, HTTP 헤더, WebAuthn(주요 브라우저 지원)만 사용. WebMCP·Web Bot Auth는 쓰지 않음 |

패스키가 없는 사용자에게 되돌릴 수 없는 행동의 에이전트 경로는 **조건부**다. 대체 경로와 그 약점은 `references/approval.md`의 "패스키 없는 사용자"에 있다.

## 단계별 적용 (간단한 것부터)
모든 사이트가 전부 필요하지는 않다. 사이트에 있는 것만큼만 적용한다.
| 단계 | 사이트 조건 | 적용할 것 | 필요한 것 |
|---|---|---|---|
| 간판. 발견 | 어떤 사이트든 | `/llms.txt`, `robots.txt`의 문서 경로, 첫 화면의 `<link>`와 글자 링크, `/skill.md` 첫 줄의 버전·경계, 결제 화면의 경계 문장 | 정적 파일 2개 + HTML 몇 줄. 서버 수정 없음 |
| A. 읽기 | 어떤 사이트든 (정적 사이트 포함) | .md 쌍둥이, 발견 경로, `/skill.md`, `robots.txt`, 접근성 규칙 | 서버 코드 약간 또는 빌드 때 .md 생성(`scripts/html-to-md.mjs`). DB 없음 |
| A+. 딥링크 | 브라우저 안에서만 도는 기능이 있는 사이트 | 기능을 URL 쿼리로 재현되게 하고 `/skill.md`에 레시피로 적는다 | 화면 코드 수정 약간. 서버 없음 |
| A++. 견적 주소 | 사람이 직접 결제하는 사이트 (결제 수취·PG 연동 없음) | 조건 선언, 견적(조건) 주소를 건네고 멈춤, 로그인 없는 주문 상태 조회, 같은 견적의 중복 주문 방지 | 조건 주소만이면 화면 코드 약간. 견적 스냅샷·주문 조회는 서버 코드와 테이블 1~2개 |
| B. 행동 | 로그인과 POST가 있는 사이트 | 주체 구별, 에이전트 토큰, CSRF, 멱등 키, 원자적 점유, 봉투·오류 | 테이블 2~3개 (`agent_tokens`, `idempotency_keys`, `usage_log`) |
| C. 승인 | 결제·삭제·외부 발송이 있는 사이트 | 대기 행 + 패스키 승인 | 테이블 3개, WebAuthn 라이브러리, 패스키 등록 화면 |

A단계만으로 "토큰 절감" 효과는 이미 난다. B·C는 에이전트가 **행동**까지 해야 할 때만 한다. B·C는 **서버에 그 기능이 있어야** 한다. 없으면 A+로 가거나, 기능을 서버로 옮긴 뒤에 B를 한다.

## `core/`가 대신 해 주지 않는 것
참조 구현은 판단 규칙(협상, 직렬화, 봉투, 주체 판별, CSRF 검사, 멱등 흐름, 캐시)만 담는다. 아래는 서비스가 직접 만든다.
- 저장소 어댑터 (`IdempotencyStore`, 세션·토큰 조회)
- 에이전트 토큰 발급·폐기 화면, 패스키 등록 화면
- WebAuthn `/challenge`·`/verify` 핸들러 (검증된 라이브러리 사용)
- 주체별 한도와 동시 점유 상한
- `/skill.md` 본문 (행동 표는 페이지 모델의 `actions`에서 뽑아 만들면 어긋나지 않는다)

## 2단계 (행동이 10개를 넘을 때만)
- 별도 API 경로(`/api/v1`)나 MCP 도구를 얹을 때는 폼과 **같은 처리 함수**를 부르는 얇은 층으로만 만든다 → `references/http-contract.md` "별도 API 경로를 둘 때"
MCP 어댑터(Streamable HTTP 전송만)를 같은 행동 목록 위에 얹는다. 행동 정의는 페이지 모델의 `actions`를 그대로 재사용한다. 보류: WebMCP, Web Bot Auth 서명, A2A agent-card. → `references/standards.md`

## 파일 안내
- `references/rules.md` — 설계 규칙 14개 (무엇을, 왜)
- `references/discovery.md` — 발견 층: 에이전트가 문서를 먼저 읽게 하는 신호 다섯 가지, 화면의 경계 문장
- `references/trial-set.md` — 고정 시험 세트와 채점표, 판별 기록 형식
- `references/http-contract.md` — 헤더, 상태 코드, 오류 코드, 멱등 키 계약
- `references/approval.md` — 대기 행과 패스키 승인, 위협 모델
- `references/site-types.md` — 사이트 유형별 경로: 정적 사이트, 브라우저 안 기능, 여러 주소
- `references/files.md` — 결과물이 파일(PDF·zip)일 때의 응답 형식
- `references/private-content.md` — 잠금·비공개 내용, 문항·정답 보호
- `scripts/check-site.mjs` — 문서와 실제의 일치 점검: `/skill.md`가 말한 것과 사이트가 실제로 하는 것을 대조하고, 첫 화면의 발견 신호와 첫 줄의 경계를 확인한다 (GET만 보냄)
- `references/patterns.md` — 공통 패턴: 쇼핑, 숙박, 좌석 운송(항공·버스·기차), 호출(택시), 시간 예약. 조건 선언, 견적 주소, 주문 상태 조회
- `references/payments.md` — 에이전트 결제: 건별 승인, 사전 한도(위임), 시험 모드(모의 결제)
- `templates/robots-private.txt` — 비공개 시험판용 robots.txt (자동 수집은 막고 안내문은 열어 둠)
- `references/checklist.md` — 출시 전 점검표
- `references/standards.md` — 관련 규격 현황과 확인 날짜
- `templates/` — `skill.md`, `robots.txt`, `schema.sql` 견본
- `reference-impl/core/` — 프레임워크에 묶이지 않는 TypeScript 핵심 모듈 (Web 표준 `Request`/`Response`)
- `scripts/measure-tokens.mjs` — HTML 대 .md 크기·토큰 추정 비교
- `scripts/html-to-md.mjs` — 정적·손으로 쓴 HTML에서 .md 쌍둥이를 뽑는 도구
