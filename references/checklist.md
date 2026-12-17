# 출시 전 점검표

## 효과 (숫자로 기록)
- [ ] 대표 페이지 5개에서 .md가 HTML보다 70% 이상 작다 (`scripts/measure-tokens.mjs`, 한국어 페이지 포함)
- [ ] 에이전트가 `/skill.md` → 페이지 `.md` → 행동 → (승인 요청)까지 요청 4번 안에 끝낸다
- [ ] 행동 1개를 끝내는 데 든 총 바이트(요청+응답)를 기록했다

## 표현
- [ ] 모든 공개 페이지에 `.md` 쌍둥이가 있고, HTML 응답 헤더에 `Link: …; rel="alternate"`가 있다
- [ ] `Accept: text/markdown;q=0, text/html` 요청이 HTML을 받는다 (q값 파싱)
- [ ] `Accept: application/json, */*`와 `Accept: text/markdown, */*`가 각각 JSON, Markdown을 받는다
- [ ] 페이지별 Markdown 템플릿 파일이 없다 (공통 직렬화기만)
- [ ] HTML의 form 목록과 .md의 "행동" 절이 같은 `actions`에서 나온다
- [ ] UGC는 라벨 블록 안에만 있고 `next`·행동에 UGC 링크가 없다

- [ ] 로더가 없는 페이지는 `extractPageModel`(또는 `scripts/html-to-md.mjs`)로 만든 `.md`를 사람이 한 번 훑어 빠진 글·뒤섞인 순서가 없는지 봤다
- [ ] 설명 글이 표에 억지로 들어가지 않고 `sections`에 있다
- [ ] 검색·다음 화면 GET 폼이 .md 행동에 칸 이름과 함께 나온다. hidden 칸이 「고정 값」으로 나온다
- [ ] 결제·삭제 단추가 .md 에서 「⛔ 사람 확인 필요」로 나오고, 건넬 주소를 새 브라우저에서 열면 같은 결제 화면이 나온다(쿠키에만 있는 장바구니는 실패 → 규칙 13)

## 행동
- [ ] 같은 `Idempotency-Key` 두 번 → 실행 1번, 같은 응답
- [ ] 같은 키 + 다른 본문 → 422
- [ ] 같은 키 동시 2건 → 하나는 409 `REQUEST_IN_PROGRESS`
- [ ] 사람 폼 이중 클릭 → 실행 1번 (`request_id`)
- [ ] 낡은 `If-Match` → 412, 남이 점유 → 409, 동시 점유 경쟁 테스트(병렬 20건)에서 성공 1건
- [ ] 주체별 동시 점유 상한 초과 → 429

- [ ] 브라우저 안에서만 도는 기능은 `runsIn: "browser"`로 "사람 화면에서만"이라고 적혀 있다
- [ ] 결과가 파일인 행동은 `data.files`(`FileRef`)로 주소를 주고, 파일 GET 이 같은 인증·`no-store`다

## 보안
- [ ] 다른 출처에서 보낸 쿠키 폼 POST가 거절된다 (Origin·CSRF)
- [ ] 쿠키와 Bearer가 함께 온 요청이 400
- [ ] 에이전트 토큰으로 `/approvals/*/verify`, 토큰 발급 화면 접근 → 403
- [ ] 쿠키 세션만으로 `/approvals/:id/verify` 통과 불가
- [ ] 같은 challenge 두 번 → 두 번째 거절, 만료 challenge 거절
- [ ] 승인 대기 중 payload를 바꾸면 실행 거절 (`content_hash`)
- [ ] 승인 동시 2건 → 결제 1번
- [ ] `GET /approvals/:id`가 상태를 바꾸지 않는다
- [ ] 다른 사용자의 승인 페이지·`/challenge`·`/verify` → 404
- [ ] 승인 성공 뒤 `passkeys.sign_count`가 갱신된다
- [ ] 세션 쿠키 이름이 `principal`과 `cacheHeaders`에서 같다
- [ ] `robots.txt`가 `/approvals/`를 막지 않고, 승인 페이지에 `X-Robots-Tag: noindex`가 있다 (비공개 기간 전체 차단이면 해당 없음, 규칙 15)
- [ ] 잠긴 사이트: `.md`·json 요청이 HTML 로그인 화면이 아니라 401 오류 4필드(또는 짧은 Markdown)를 받는다

## 캐시
- [ ] 쿠키나 Authorization이 있는 요청의 응답이 전부 `no-store` (멱등 재응답 포함)
- [ ] CDN에서 로그인 응답이 캐시되지 않는 것을 실제 요청으로 확인했다
- [ ] 공개 `.md`는 캐시된다 (응답이 요청마다 달라지는 값이 없다)

## 문서
- [ ] 하위 주소가 여럿이면 홈 `/skill.md`에 주소별 안내 표가 있다
- [ ] `/skill.md` 행동 표에 모든 행동의 상태·지원 종료일·대체 행동이 있다
- [ ] `robots.txt`와 `/skill.md`의 콘텐츠 사용 의사가 같다
- [ ] 버튼·링크 이름에 맥락이 있고, 상태가 텍스트로 쓰여 있다
