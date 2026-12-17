---
name: agent-first-web
description: 사람에게는 평범한 HTML 화면을, AI 에이전트에게는 토큰이 적게 드는 Markdown·JSON 통로를 한 백엔드에서 함께 주는 "조용한 이중 구조" 웹사이트를 설계·구현·점검할 때 사용한다. .md 쌍둥이 URL, 진짜 HTML form 하나로 된 행동, 멱등 키, 사람의 패스키(WebAuthn) 승인이 필요한 되돌릴 수 없는 행동, /skill.md 온보딩, 응답 봉투와 오류 4필드를 다룬다. Use when building or retrofitting a website so AI agents can read pages as Markdown and perform actions safely (agent-friendly web, llms.txt, markdown twin, agent actions, human approval with passkeys), in any framework (Cloudflare Workers/Hono, SvelteKit, Next.js, plain Node).
---

# Agent-First 조용한 이중 구조 웹

한 백엔드, 두 표현. 사람은 지금처럼 HTML을 보고, 에이전트는 같은 데이터를 Markdown으로 읽고 같은 엔드포인트로 행동한다. 새 표준이나 브라우저 기능을 기다리지 않는다. 오늘의 HTTP와 HTML만 쓴다.

## 세 줄 원리
1. **모든 페이지에 .md 쌍둥이가 있다.** `/rooms/3` ↔ `/rooms/3.md`. 로더가 만든 **페이지 모델** 하나를 HTML 템플릿과 공통 Markdown 직렬화기가 각각 그린다.
2. **모든 행동은 진짜 `<form method="post">` 하나다.** 같은 엔드포인트가 폼 전송과 JSON을 둘 다 받는다. Markdown 쌍둥이는 그 폼을 글로 적어 준다. (폼은 헤더를 못 보내므로 `If-Match`·`Idempotency-Key` 자리에 hidden `version`·`request_id` 필드를 쓴다.)
3. **되돌릴 수 없는 행동(결제·삭제·외부 발송)은 "대기 행"만 만든다.** 실행은 사람이 승인 페이지에서 패스키로 재확인할 때만 일어난다. 서버를 못 고치는 동안에는 .md 에서 「⛔ 사람 확인 필요」로 멈추고 사용자에게 화면 주소를 건네게 한다(안내일 뿐 강제는 아님, 규칙 13).

## 작업 순서
이 스킬을 쓸 때는 아래 순서를 따른다. 각 단계의 세부 규칙은 `references/`에 있다.

1. **현황 파악:** 프레임워크, 라우팅 방식, 세션·인증 방식, DB, CDN, 페이지 목록, 행동(POST) 목록을 표로 정리한다. 행동마다 "되돌릴 수 있음 / TTL로 자동 만료 / 되돌릴 수 없음"을 분류한다. 함께 적을 것: 로더가 있나(없으면 규칙 13), 사이트가 잠겨 있나·비공개 기간인가(규칙 15), 행동이 서버에서 도나 브라우저 안에서만 도나(규칙 16), 결과가 파일인가(규칙 17), 하위 주소가 여럿인가(규칙 18).
2. **페이지 모델 정의:** 페이지마다 로더가 `{title, summary, sections, tables, actions, next, ugc}`를 돌려주게 한다. 로더가 없는 정적 사이트는 `extractPageModel`(HTML → 모델)을 쓴다. → `references/rules.md` 규칙 1~3, 13, 14
3. **협상과 직렬화:** `.md` 접미사, `?format=md`, `Accept`(q값 파싱) 순서로 html|md|json을 고르는 함수 하나와, 모든 페이지가 공유하는 Markdown 직렬화기 하나를 넣는다. → `reference-impl/core/negotiate.ts`, `markdown.ts`
4. **발견 경로:** HTML 응답 헤더의 `Link: <…md>; rel="alternate"`, `<head>`의 같은 link 태그, `/skill.md`(정본 진입점, `/llms.txt`는 별칭). → `templates/skill.md`
5. **주체 구별:** 쿠키 세션 = 사람, `Authorization: Bearer` 에이전트 토큰 = 에이전트 #id. 토큰은 사람이 설정 화면에서 범위·만료를 정해 발급한다. → 규칙 6
6. **행동 계약:** CSRF(사람 폼)와 멱등성(모든 행동)을 **따로** 처리한다. 동시 점유는 DB 조건부 갱신으로 원자화한다. → `references/http-contract.md`, `reference-impl/core/csrf.ts`, `idempotency.ts`
7. **승인 흐름:** 대기 행(불변 레코드) + 1회용·단기 challenge + `userVerification: "required"` + 소유자 확인이 들어간 원자적 상태 전이 + 결제 멱등 키. → `references/approval.md`
8. **캐시:** 인증 정보(쿠키·Authorization)가 있는 요청의 응답은 `no-store`. 인증 없는 공개 응답만 `public`. 세션 쿠키 이름을 `principal`과 `cacheHeaders`에 똑같이 넘긴다. → 규칙 9
9. **실측과 점검:** `scripts/measure-tokens.mjs`로 HTML 대비 .md 크기를 재고, `references/checklist.md`를 하나씩 확인한다.

## 반드시 지킬 것
- 페이지마다 Markdown 템플릿을 따로 만들지 않는다. 사람 화면과 에이전트 화면이 조용히 어긋난다.
- 링크·URL·GET 요청만으로 상태가 바뀌는 일은 없다. 승인 URL은 화면을 찾는 식별자일 뿐 권한이 아니다.
- 이메일 링크나 토큰만으로 되돌릴 수 없는 행동을 승인하는 길(`/confirm/:token` 류)을 만들지 않는다.
- 사용자 작성 콘텐츠(UGC)는 라벨 붙은 블록에 격리하고, `next`·행동 목록에 절대 넣지 않는다.
- 효과를 말할 때 두 부류를 나눈다. HTTP로 읽는 에이전트에게는 .md·행동 설명이 효과이고, 브라우저 화면을 보고 움직이는 에이전트에게는 접근성 규칙(규칙 11)이 효과의 전부다.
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
| A. 읽기 | 어떤 사이트든 (정적 사이트 포함) | .md 쌍둥이, 발견 경로, `/skill.md`, `robots.txt`, 접근성 규칙 | 서버 코드 약간 또는 빌드 때 .md 생성(`scripts/html-to-md.mjs`). DB 없음 |
| B. 행동 | 로그인과 POST가 있는 사이트 | 주체 구별, 에이전트 토큰, CSRF, 멱등 키, 원자적 점유, 봉투·오류 | 테이블 2~3개 (`agent_tokens`, `idempotency_keys`, `usage_log`) |
| C. 승인 | 결제·삭제·외부 발송이 있는 사이트 | 대기 행 + 패스키 승인 | 테이블 3개, WebAuthn 라이브러리, 패스키 등록 화면 |

A단계만으로 "토큰 절감" 효과는 이미 난다. B·C는 에이전트가 **행동**까지 해야 할 때만 한다.

**붙이기만 하면 되는 범위:** A단계는 `core/`와 `scripts/`만으로 된다. B·C단계는 아래 "`core/`가 대신 해 주지 않는 것"을 서비스가 만들어야 한다. 기능이 브라우저 안에서만 돌면(규칙 16) B·C단계를 붙일 서버 행동 자체가 없다.

## `core/`가 대신 해 주지 않는 것
참조 구현은 판단 규칙(협상, 직렬화, 봉투, 주체 판별, CSRF 검사, 멱등 흐름, 캐시)만 담는다. 아래는 서비스가 직접 만든다.
- 저장소 어댑터 (`IdempotencyStore`, 세션·토큰 조회)
- 에이전트 토큰 발급·폐기 화면, 패스키 등록 화면
- WebAuthn `/challenge`·`/verify` 핸들러 (검증된 라이브러리 사용)
- 주체별 한도와 동시 점유 상한
- `/skill.md` 본문 (행동 표는 페이지 모델의 `actions`에서 뽑아 만들면 어긋나지 않는다)

## 2단계 (행동이 10개를 넘을 때만)
MCP 어댑터(Streamable HTTP 전송만)를 같은 행동 목록 위에 얹는다. 행동 정의는 페이지 모델의 `actions`를 그대로 재사용한다. 보류: WebMCP, Web Bot Auth 서명, A2A agent-card. → `references/standards.md`

## 파일 안내
- `references/rules.md` — 설계 규칙 18개 (무엇을, 왜)
- `references/http-contract.md` — 헤더, 상태 코드, 오류 코드, 멱등 키 계약
- `references/approval.md` — 대기 행과 패스키 승인, 위협 모델
- `references/checklist.md` — 출시 전 점검표
- `references/standards.md` — 관련 규격 현황과 확인 날짜
- `references/deploy.md` — 런타임별 붙이는 법 (Node, Workers, 정적 호스팅)
- `templates/` — `skill.md`, `robots.txt`, `robots-private.txt`(비공개 기간), `schema.sql` 견본
- `reference-impl/core/` — 프레임워크에 묶이지 않는 TypeScript 핵심 모듈 (Web 표준 `Request`/`Response`)
- `scripts/measure-tokens.mjs` — HTML 대 .md 크기·토큰 추정 비교 (`-H`로 쿠키·토큰)
- `scripts/html-to-md.mjs` — 정적 HTML 에서 .md 쌍둥이 만들기
- `reference-impl/core/extract.ts` — HTML → 페이지 모델 (로더 없는 사이트용)
