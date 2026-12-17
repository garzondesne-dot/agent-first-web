# agent-first-web

사람에게는 평범한 HTML 화면을, AI 에이전트에게는 토큰이 적게 드는 Markdown·JSON 통로를 **한 백엔드에서** 함께 주는 웹사이트를 만들기 위한 Claude 스킬입니다. 새 표준이나 브라우저 기능을 기다리지 않고 오늘의 HTTP와 HTML만 씁니다.

## 세 줄 원리
1. 모든 페이지에 `.md` 쌍둥이 URL이 있다 (`/rooms/3` ↔ `/rooms/3.md`). 페이지 모델 하나를 HTML 템플릿과 공통 Markdown 직렬화기가 각각 그린다.
2. 모든 행동은 진짜 `<form method="post">` 하나다. 같은 엔드포인트가 폼과 JSON을 둘 다 받는다.
3. 되돌릴 수 없는 행동은 "대기 행"만 만들고, 사람이 패스키로 재확인할 때만 실행된다.

## 설치
Claude Code(2.1.275 이상)에서 아래 한 줄을 입력합니다.

```
/plugin install agent-first-web --marketplace garzondesne-dot/agent-first-web
```

터미널에서 설치하려면:

```
claude plugin marketplace add garzondesne-dot/agent-first-web
claude plugin install agent-first-web@agent-first-web-market
```

설치한 뒤 Claude Code를 새로 열고 "agent-first-web 스킬로 이 사이트를 에이전트 친화적으로 만들어 줘"처럼 요청하거나 `/agent-first-web:agent-first-web`을 입력합니다.

### AI 에이전트에게 (사용자가 "agent-first-web 설치해 줘"라고 했을 때)
위의 터미널 명령 두 줄을 차례로 실행하세요. `claude` 명령이 없으면 대신 아래처럼 스킬 폴더에 직접 넣으세요.

```
git clone https://github.com/garzondesne-dot/agent-first-web ~/.claude/skills/agent-first-web
```

## 구성
| 경로 | 내용 |
|---|---|
| `SKILL.md` | 스킬 본문: 원리, 작업 순서, 반드시 지킬 것 |
| `references/rules.md` | 설계 규칙 18개와 이유 |
| `references/http-contract.md` | 헤더, 상태 코드, 오류 코드, 멱등 키 계약 |
| `references/approval.md` | 대기 행 + 패스키 승인, 위협 모델 |
| `references/checklist.md` | 출시 전 점검표 |
| `references/standards.md` | 관련 규격 현황과 확인 날짜 |
| `templates/` | `/skill.md`, `robots.txt`, DB 스키마 견본 |
| `reference-impl/core/` | 프레임워크에 묶이지 않는 TypeScript 핵심 모듈 |
| `scripts/measure-tokens.mjs` | HTML 대 .md 크기 비교 (`-H`로 쿠키·토큰) |
| `scripts/html-to-md.mjs` | 정적 HTML 에서 .md 쌍둥이 만들기 |
| `references/deploy.md` | 런타임별 붙이는 법 |

## 참조 구현 테스트
Node 22.18 이상에서:

```
node --test reference-impl/core/*.test.ts
```

## 상태
- v0.3 (2026-12-17): 업계 표준 방식 시험 쇼핑몰(상품·숙소·항공, 모의 결제)에 v0.2 를 붙여 본 결과 세 흐름 모두 첫 단계에서 막혀, 추출기를 고쳤습니다. GET 폼을 행동으로, hidden 칸을 고정 값으로 남기고, 서버가 모르는 멱등 키 헤더는 적지 않으며, 결제·삭제 POST 는 「⛔ 사람 확인 필요」로 멈추고 사용자에게 건넬 주소를 줍니다. 다시 시험한 결과 숙소·항공은 에이전트가 결제 화면 앞까지 가고 사용자가 건네받은 주소에서 모의 결제를 마쳤습니다. 상품은 장바구니가 에이전트 쿠키에만 있어 건넨 주소가 빈 장바구니로 열립니다(규칙 13).
- v0.2 (2026-12-17): 실제 사이트(잠긴 정적 소개 페이지 + 브라우저 안에서 도는 도구) 적용 시험에서 드러난 빈틈을 메웠습니다. 로더 없는 사이트용 HTML → 페이지 모델 추출기, 본문 `sections`, 브라우저 전용 행동 표시, 파일 결과(`FileRef`), 잠긴 사이트·비공개 기간·여러 하위 주소 규칙, 측정 도구 `-H`.
- 아직 남은 한계: B·C단계(에이전트 토큰 발급 화면, 패스키 승인, 저장소 어댑터)는 여전히 서비스가 직접 만들어야 합니다. 브라우저 안에서만 도는 기능에는 에이전트 행동을 붙일 수 없습니다(규칙 16).
- v0.1 (2026-12-17). 설계 검토 3회(자체 검토, GPT 반박 검토, 안티그래비티 검증 12건)를 반영했습니다.
- 참조 구현은 핵심 모듈(협상, 직렬화, 봉투, 주체, CSRF, 멱등성, 캐시)만 있습니다. 승인(WebAuthn) 검증 코드는 포함하지 않았습니다. 검증된 라이브러리를 쓰세요.
- 실제 서비스에 적용해 실험한 결과는 아직 없습니다.
- `references/standards.md`의 규격 상태는 AI가 웹 검색으로 확인한 것입니다. 중요한 결정 전에는 출처 원문을 다시 확인하세요.
