# agent-first-web

사람에게는 평범한 HTML 화면을, AI 에이전트에게는 토큰이 적게 드는 Markdown·JSON 통로를 **한 백엔드에서** 함께 주는 웹사이트를 만들기 위한 Claude 스킬입니다. 새 표준이나 브라우저 기능을 기다리지 않고 오늘의 HTTP와 HTML만 씁니다.

## 세 줄 원리
1. 모든 페이지에 `.md` 쌍둥이 URL이 있다 (`/rooms/3` ↔ `/rooms/3.md`). 페이지 모델 하나를 HTML 템플릿과 공통 Markdown 직렬화기가 각각 그린다.
2. 모든 행동은 진짜 `<form method="post">` 하나다. 같은 엔드포인트가 폼과 JSON을 둘 다 받는다.
3. 되돌릴 수 없는 행동은 "대기 행"만 만들고, 사람이 패스키로 재확인할 때만 실행된다.

## 설치
Claude Code에서 쓰려면 이 폴더를 스킬 폴더에 넣습니다.

```
git clone https://github.com/garzondesne-dot/agent-first-web ~/.claude/skills/agent-first-web
```

프로젝트 하나에서만 쓰려면 그 프로젝트의 `.claude/skills/agent-first-web`에 넣습니다. 그 뒤 "이 사이트를 에이전트 친화적으로 만들어 줘", "페이지에 .md 쌍둥이를 붙여 줘"처럼 요청하면 스킬이 불립니다.

## 구성
| 경로 | 내용 |
|---|---|
| `SKILL.md` | 스킬 본문: 원리, 작업 순서, 반드시 지킬 것 |
| `references/rules.md` | 설계 규칙 12개와 이유 |
| `references/http-contract.md` | 헤더, 상태 코드, 오류 코드, 멱등 키 계약 |
| `references/approval.md` | 대기 행 + 패스키 승인, 위협 모델 |
| `references/checklist.md` | 출시 전 점검표 |
| `references/standards.md` | 관련 규격 현황과 확인 날짜 |
| `templates/` | `/skill.md`, `robots.txt`, DB 스키마 견본 |
| `reference-impl/core/` | 프레임워크에 묶이지 않는 TypeScript 핵심 모듈 |
| `scripts/measure-tokens.mjs` | HTML 대 .md 크기 비교 |

## 참조 구현 테스트
Node 22.18 이상에서:

```
node --test reference-impl/core/
```

## 상태
- v0.1 (2026-12-17). 설계 검토 3회(자체 검토, GPT 반박 검토, 안티그래비티 검증 12건)를 반영했습니다.
- 참조 구현은 핵심 모듈(협상, 직렬화, 봉투, 주체, CSRF, 멱등성, 캐시)만 있습니다. 승인(WebAuthn) 검증 코드는 포함하지 않았습니다. 검증된 라이브러리를 쓰세요.
- 실제 서비스에 적용해 실험한 결과는 아직 없습니다.
- `references/standards.md`의 규격 상태는 AI가 웹 검색으로 확인한 것입니다. 중요한 결정 전에는 출처 원문을 다시 확인하세요.
