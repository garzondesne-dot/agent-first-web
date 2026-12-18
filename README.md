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
| `references/rules.md` | 설계 규칙 14개와 이유 |
| `references/discovery.md` | 발견 층: 에이전트가 문서를 먼저 읽게 하는 신호, 화면의 경계 문장 |
| `references/trial-set.md` | 고정 시험 세트와 채점표 |
| `references/http-contract.md` | 헤더, 상태 코드, 오류 코드, 멱등 키 계약 |
| `references/approval.md` | 대기 행 + 패스키 승인, 위협 모델 |
| `references/site-types.md` | 정적 사이트, 브라우저 안에서만 도는 기능, 여러 주소 |
| `references/files.md` | 결과물이 파일(PDF·zip)일 때 |
| `references/private-content.md` | 잠금·비공개 내용, 문항·정답 보호 |
| `scripts/check-site.mjs` | `/skill.md`가 말한 것과 실제 사이트를 대조하는 점검 도구 |
| `references/patterns.md` | 공통 패턴: 쇼핑, 숙박, 항공·버스·기차, 택시 호출, 시간 예약 |
| `references/payments.md` | 에이전트 결제: 건별 승인, 사전 한도(위임) |
| `references/checklist.md` | 출시 전 점검표 |
| `references/standards.md` | 관련 규격 현황과 확인 날짜 |
| `templates/` | `/skill.md`, `robots.txt`, DB 스키마 견본 |
| `reference-impl/core/` | 프레임워크에 묶이지 않는 TypeScript 핵심 모듈 |
| `scripts/measure-tokens.mjs` | HTML 대 .md 크기 비교 |
| `scripts/html-to-md.mjs` | 정적 HTML에서 .md 쌍둥이 뽑기 |

## 참조 구현 테스트
Node 22.18 이상에서:

```
node --test reference-impl/core/*.test.ts scripts/*.test.mjs
```

## 상태
- v0.6 (2026-12-18). 시험 사이트에서 에이전트에게 구매·숙소 예약을 시킨 시험 2건의 결과를 반영했습니다. 에이전트는 두 번 다 안내 문서를 읽지 않고 화면만으로 일을 끝냈고, 문서에만 있던 "결제하지 말고 멈출 것"은 지켜지지 않았습니다. 그래서 발견 층(`references/discovery.md`), 없는 조건의 선언("없음"·"미제공"), 견적 주소를 건네고 멈추는 방식, 로그인 없는 주문 상태 조회, 날짜 입력 칸 규칙, 고정 시험 세트(`references/trial-set.md`)를 더했습니다. 웹사이트 본체를 바꾸지 않고 추가만으로 되는 것들입니다. **이 판의 내용이 실제로 통하는지는 아직 시험하지 않았습니다.**
- v0.5 (2026-12-17). 시험 사이트에서 0.3판을 써 본 에이전트의 설계 제안을 반영했습니다: 매개변수 없는 목록의 기본값 응답(`applied_defaults`), 묶음 견적, 견적 번호로 주문 찾기, 시험 모드(모의 결제), 토큰 폐기·교체, 오류의 선택 필드, 별도 API 경로·MCP를 얹는 법.
- v0.4 (2026-12-17). 실제 사이트 안내문(0.1)에 대한 에이전트 피드백을 반영했습니다: 안내문에 머리말·범위·접근 조건을 두고, 형식을 명시한 요청이 조용히 HTML로 떨어지지 않게 하고, 오류 필드 이름을 형식과 상관없이 하나로 맞췄습니다. `scripts/check-site.mjs`로 문서와 실제가 맞는지 대조할 수 있습니다.
- v0.3 (2026-12-17). 쇼핑·숙박·교통·호출·시간 예약의 공통 패턴과 에이전트 결제(건별 승인, 사전 한도) 문서를 더했습니다. 설계 문서이며 실제 결제 대행사와 연결해 시험한 적은 없습니다. 사전 한도 방식은 결제 대행사 약관과 법률 확인이 먼저입니다.
- v0.2 (2026-12-17). 첫 실제 사이트 시험에서 드러난 한계 다섯 가지를 보완했습니다: 브라우저 안에서만 도는 기능, 파일 결과물, 서버가 페이지를 만들지 않는 정적 사이트, 잠금·비공개 내용, 여러 주소로 나뉜 서비스.
- v0.1은 "서버가 페이지를 만들고 POST 주소가 있는 사이트"만 다뤘습니다.
- 참조 구현은 핵심 모듈(협상, 직렬화, 봉투, 주체, CSRF, 멱등성, 캐시)만 있습니다. 승인(WebAuthn) 검증 코드는 포함하지 않았습니다. 검증된 라이브러리를 쓰세요.
- 실제 사이트에서 끝까지 확인된 것은 읽기(A단계)뿐입니다. 행동(B)·승인(C)·딥링크·파일 응답은 아직 실제 사이트에서 시험하지 않았습니다.
- `references/standards.md`의 규격 상태는 AI가 웹 검색으로 확인한 것입니다. 중요한 결정 전에는 출처 원문을 다시 확인하세요.
