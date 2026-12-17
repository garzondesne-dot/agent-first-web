# 관련 규격 현황

> 이 표는 날짜가 지나면 틀릴 수 있다. 쓰기 전에 "확인 날짜"를 보고 오래됐으면 출처에서 다시 확인한다.
> 상태는 2026-12-17에 검증 담당 AI(안티그래비티)가 웹 검색으로 공식 문서를 확인한 결과다. 사람이 원문을 다시 대조한 것은 아니다.

## 이 스킬이 실제로 쓰는 것
| 규격 | 쓰임 | 상태 | 출처 |
|---|---|---|---|
| HTML form | 행동 | WHATWG HTML Living Standard | https://html.spec.whatwg.org |
| HTTP 303/409/412/422 (RFC 9110) | 상태 코드, 협상 | Internet Standard (STD 97) | https://www.rfc-editor.org/rfc/rfc9110 |
| HTTP 429 (RFC 6585) | 한도 초과 | Proposed Standard | https://www.rfc-editor.org/info/rfc6585 |
| `Link` 헤더 (RFC 8288) | 발견, canonical | Proposed Standard | https://www.rfc-editor.org/info/rfc8288 |
| WebAuthn (패스키) | 승인 | W3C 권고안. Level 3이 2026-08-25 권고안. Chrome·Edge·Safari·Firefox 지원 | https://www.w3.org/TR/webauthn-3/ |
| `Sunset` 헤더 (RFC 8594) | 폐기 예정 보조 알림 | Informational RFC | https://www.rfc-editor.org/info/rfc8594 |
| `Deprecation` 헤더 (RFC 9745) | 폐기 예정 보조 알림 | Proposed Standard. 값은 `@유닉스초` (예: `@1688169599`) | https://www.rfc-editor.org/info/rfc9745 |
| `Idempotency-Key` 헤더 | 행동 멱등성 | **아직 초안** (`draft-ietf-httpapi-idempotency-key-header-09`, 2026-11-21). 그래서 이 스킬은 키 형식·재시도 규칙을 자체 계약(`http-contract.md`)으로 정했다 | https://datatracker.ietf.org/doc/draft-ietf-httpapi-idempotency-key-header/ |
| Content-Signal (robots.txt) | 콘텐츠 사용 의사 | Cloudflare 제안 + contentsignals.org 명세. 기술적 차단이 아닌 의사 표시. 일부 옛 robots.txt 검사기가 문법 경고를 낼 수 있음. 법적 구속력은 확인 안 됨 | https://contentsignals.org |

## 선택 사항
| 규격 | 쓰임 | 상태 | 출처 |
|---|---|---|---|
| `RateLimit`·`RateLimit-Policy` 헤더 | 남은 한도 안내 | **초안** (`draft-ietf-httpapi-ratelimit-headers-12`, 2026-11-20). 옛 `RateLimit-Limit`/`-Remaining` 형식에서 바뀜 | https://datatracker.ietf.org/doc/draft-ietf-httpapi-ratelimit-headers/ |
| Secure Payment Confirmation | 결제 승인 창에 금액 표시 | W3C 후보 권고안 단계. Chromium 계열의 macOS·Windows·Android만. Safari·Firefox 미지원 → 기본 흐름에 넣지 않는다 | https://www.w3.org/TR/secure-payment-confirmation/ |
| Cloudflare Markdown for Agents | 비교 대상 (CDN이 HTML을 Markdown으로 변환) | 2026-02-12 출시 | https://developers.cloudflare.com/fundamentals/reference/markdown-for-agents/ |

## 2단계·보류
| 규격 | 상태 | 출처 |
|---|---|---|
| MCP | 최신 사양 2026-07-28 (무상태: `initialize`와 세션 ID 제거, `server/discover` 도입). HTTP 전송은 Streamable HTTP(옛 HTTP+SSE는 2025-03-26 사양에서 이미 대체됨). 로컬용 stdio 전송도 있음. 웹 어댑터는 Streamable HTTP로 만든다 | https://modelcontextprotocol.io/specification |
| WebMCP | W3C Web Machine Learning 커뮤니티 그룹 초안 (권고안 아님). Chrome은 플래그를 거쳐 Origin Trial 단계, Safari·Firefox는 일정 없음 → **보류 유지**. API 이름은 출처마다 다르다: 인수인계 문서는 `navigator.modelContext`, 2026-12-17 검증은 `document.modelContext`. **확인 안 됨. 쓰기 전에 초안 원문을 볼 것** | https://webmachinelearning.github.io/webmcp |
| A2A | Linux Foundation, v1.0 (2026-03-12). 경로 `/.well-known/agent-card.json` | https://a2a-protocol.org |
| Web Bot Auth | IETF webbotauth WG 초안 `-01` (2026-10-29), RFC 아님. 기반인 RFC 9421은 Proposed Standard. 정식이 되면 에이전트 토큰 자리에 끼운다 | https://datatracker.ietf.org/doc/draft-ietf-webbotauth-httpsig-protocol/ |
