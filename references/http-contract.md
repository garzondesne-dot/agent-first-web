# HTTP 계약

## 응답 헤더
| 응답 | 헤더 |
|---|---|
| HTML 페이지 | `Link: </path.md>; rel="alternate"; type="text/markdown"`, `Vary: Accept` (Accept로 형식이 바뀔 때) |
| Markdown 페이지 | `Content-Type: text/markdown; charset=utf-8`, `Link: <https://host/path>; rel="canonical"`, `ETag`(리소스가 하나일 때) |
| 인증 있는 요청의 모든 응답 | `Cache-Control: no-store` |
| 인증 없는 공개 응답 | `Cache-Control: public, max-age=60` (값은 서비스가 정함) |
| 승인 페이지 | `Cache-Control: no-store`, `Referrer-Policy: same-origin`, `X-Robots-Tag: noindex`, `X-Frame-Options: DENY` (또는 CSP `frame-ancestors 'none'`) |
| 폐기 예정 행동 | `Deprecation: @1767225600` (RFC 9745, `@유닉스초` 형식. HTTP 날짜나 `true`가 아님), `Sunset: <HTTP-date>` (RFC 8594), `Link: </skill.md>; rel="deprecation"` (모두 보조 알림) |
| 사용량 | 남은 한도 안내는 선택 사항. `RateLimit`·`RateLimit-Policy` 헤더는 아직 IETF 초안이라 형식이 바뀔 수 있다. 확실한 것은 429 + `Retry-After`뿐이다 |
| 승인 대기(202) | 본문 `data.poll_after_seconds`로 상태 확인 간격을 알린다. 202에는 `Retry-After`를 쓰지 않는다 (HTTP가 뜻을 정한 곳은 429·503·3xx뿐) |
| 409 `REQUEST_IN_PROGRESS` | `Retry-After: 1`. HTTP 표준이 409에 뜻을 정한 것은 아니고, **이 계약이 정한 힌트**다 ("1초 뒤 같은 키로 다시") |

## 본문 형식 판정 (행동 엔드포인트)
- 요청 `Content-Type`이 `application/json`이거나, 협상 결과가 json|md → **본문 응답** (201/202/4xx + 봉투)
- 그 밖(HTML form 전송) → **303 See Other** + `Location`
- 303은 새로고침 시 POST 재전송을 피하게 해 줄 뿐, 중복 실행 방지 장치가 아니다. 중복 방지는 아래 멱등 키가 맡는다.

## 상태 코드와 오류 코드
| 상황 | 상태 | code | recoverable |
|---|---|---|---|
| 성공 (새 리소스) | 201 + `Location` | — | — |
| 대기 행 생성 (승인 필요) | 202 | — | — |
| 입력 오류 | 400 | `INVALID_FIELD` | true |
| 쿠키와 Bearer가 함께 옴 | 400 | `AMBIGUOUS_PRINCIPAL` | true |
| 인증 없음 | 401 | `AUTH_REQUIRED` | true |
| 범위 밖 토큰 / 에이전트 금지 경로 | 403 | `FORBIDDEN_FOR_PRINCIPAL` | false |
| 다른 출처의 쿠키 요청 / CSRF 토큰 틀림 | 403 | `CSRF_REJECTED` | true |
| 사용자가 패스키를 등록하지 않음 | 403 | `PASSKEY_REQUIRED` | true |
| 이미 점유됨 등 상태 충돌 | 409 | `SLOT_TAKEN` (도메인별) | true |
| 같은 멱등 키 요청이 처리 중 | 409 + `Retry-After` | `REQUEST_IN_PROGRESS` | true |
| 같은 멱등 키 요청이 60초 넘게 처리 중 (서버가 죽었을 수 있음) | 409 | `REQUEST_OUTCOME_UNKNOWN` | true |
| 행동 종료 | 410 | `ACTION_REMOVED` | false |
| `If-Match` 불일치 | 412 | `STALE_VERSION` | true |
| 같은 멱등 키에 다른 본문 | 422 | `IDEMPOTENCY_KEY_REUSED` | false |
| 주체별 한도 초과 | 429 + `Retry-After` | `RATE_LIMITED` / `HOLD_LIMIT` | true |
| 승인 만료·재사용 | 410 | `APPROVAL_EXPIRED` / `APPROVAL_USED` | false |
| 파일 주소 만료 | 410 | `FILE_EXPIRED` | true |
| 요청이 너무 큼 | 413 | `TOO_LARGE` | true |
| 작업 실패 (상태 페이지 안) | 200 | `JOB_FAILED` | 경우에 따라 |

오류 본문은 항상 같은 이름의 4필드 `code, reason, recoverable, suggested_fix`를 싣는다. JSON 요청과 행동에는 객체로, `.md` 요청에는 Markdown의 `- code: …` 줄 네 개로(`errorMarkdown`, 잠긴 페이지는 `lockedMarkdown`). 없는 주소(404 `NOT_FOUND`)와 형식을 명시했는데 줄 수 없을 때(406 `FORMAT_NOT_AVAILABLE`)도 같다. 200에 다른 형식을 주지 않는다. `suggested_fix`에는 에이전트가 바로 할 수 있는 요청을 적는다(예: `GET /rooms/3.md로 빈 슬롯을 다시 확인`).

## 멱등 키 계약
**누가 만드나**
- 에이전트: `Idempotency-Key` 헤더. 1~255자의 보이는 ASCII. UUID v4 권장. 상태를 바꾸는 모든 POST에 **필수**(없으면 400 `INVALID_FIELD`). 예외는 사람 전용인 `/approvals/:id/challenge`와 `/verify`뿐이다(`approval.md` 참고).
- 사람 폼: 서버가 렌더할 때 hidden `request_id`(UUID)를 심는다. CSRF 토큰과는 별개 필드다.

**저장** — `idempotency_keys(principal, key, method, path, body_hash, status, locked_at, response_status, response_headers, response_body, created_at)`, 유니크 `(principal, key)`. `response_headers`에는 `Content-Type`, `Location`, `Cache-Control`을 넣는다(없으면 201·303 재응답에서 `Location`을 못 돌려준다).

**익명 요청** — 상태를 바꾸는 행동은 인증이 전제다. 익명 주체는 401로 돌려보낸다(서로 다른 사람의 키가 섞이는 것을 막는다).

**처리 규칙**
1. 새 키: `status='in_progress'`로 INSERT(유니크 충돌이면 2로) → 행동 실행 → 응답을 저장하고 `status='done'`.
2. 기존 키, `method+path+body_hash`가 다름 → 422 `IDEMPOTENCY_KEY_REUSED`.
3. 기존 키, `in_progress` → 409 `REQUEST_IN_PROGRESS` + `Retry-After: 1`. 단 `locked_at`이 60초 넘게 지났으면 서버가 처리 도중 죽은 것으로 보고 409 `REQUEST_OUTCOME_UNKNOWN`을 돌려준다. 실행됐는지 알 수 없으므로 서버가 자동으로 다시 실행하지 않는다. 에이전트는 대상 페이지 `.md`로 현재 상태를 확인하고, 실행되지 않았으면 새 키로 보낸다. 이중 실행은 도메인 쪽 제약(예: 슬롯 조건부 UPDATE)이 마지막으로 막는다.
4. 기존 키, `done` → 저장한 응답을 그대로 돌려준다(실행하지 않음).
5. 실행 중 **5xx 또는 처리 전 실패** → 키 행을 지운다(같은 키로 재시도 허용). **4xx** → 응답을 저장한다(같은 키는 같은 오류).
6. 보관 기간 24시간. 지나면 지운다.

`body_hash`는 JSON이면 키를 정렬해 직렬화한 뒤, 폼이면 `csrf`·`request_id`를 빼고 필드를 이름순으로 정렬한 뒤 SHA-256.

## CSRF (쿠키 요청만)
- 세션 쿠키: `HttpOnly; Secure; SameSite=Lax`.
- 상태를 바꾸는 쿠키 요청은 ① `Origin` 헤더가 자기 출처와 **정확히** 같고(없으면 `new URL(referer).origin`으로 대신, 둘 다 없으면 거절. `startsWith` 비교 금지) ② CSRF 토큰이 세션 값과 같아야 한다. 토큰은 폼이면 `csrf` 필드, `fetch`면 `X-CSRF-Token` 헤더로 보낸다. → `reference-impl/core/csrf.ts`
- `Authorization: Bearer`로 온 요청은 쿠키를 무시한다. 둘 다 있으면 400으로 거절한다(주체가 모호해짐).

## 동시 점유 (예: 슬롯)
```sql
-- 한 문장으로 확인과 점유를 함께 한다
UPDATE slots
   SET held_by = :principal, hold_expires_at = :exp, version = version + 1
 WHERE id = :slot
   AND (held_by IS NULL OR hold_expires_at < :now)
   AND (:if_match IS NULL OR version = :if_match);
```
**사람 폼과 If-Match:** HTML form은 `If-Match` 헤더를 보낼 수 없다. 폼에는 hidden `version` 필드를 심고, 서버는 `If-Match` 헤더가 없으면 `version` 필드를 같은 뜻으로 쓴다. 둘 다 없으면 버전 검사 없이 "비어 있으면 점유"만 한다(그래도 원자적이다).

바뀐 행이 0이면 다시 읽어 판정한다: version이 다르면 412, 남이 점유 중이면 409. 주체별 동시 점유 수는 같은 트랜잭션에서 `COUNT`로 확인한다(상한 초과 429 `HOLD_LIMIT`).
