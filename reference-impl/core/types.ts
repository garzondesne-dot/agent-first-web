// 페이지 모델: 로더가 돌려주는 단 하나의 원천. HTML 템플릿과 Markdown 직렬화기가 둘 다 이것을 그린다.

export interface ActionField {
  name: string;
  required: boolean;
  /** 고를 수 있는 값 (예: 빈 슬롯 id들). 없으면 자유 입력 */
  choices?: string[];
  description?: string;
  /** 바꾸면 안 되는 값(폼의 hidden 칸). 이 값 그대로 보낸다 */
  value?: string;
  /** 같은 이름으로 여러 값을 보낼 수 있다(체크박스 묶음 등) */
  multiple?: boolean;
}

export interface Action {
  /** 행동 이름 (/skill.md 행동 표의 이름과 같다) */
  name: string;
  /** 사람이 읽는 이름. 맥락을 넣는다 ("14:00–15:00 점유하기") */
  label: string;
  /** GET 은 상태를 바꾸지 않는 조회(검색·다음 화면 열기). href 에 필드를 쿼리로 붙여 연다 */
  method: "GET" | "POST";
  href: string;
  fields: ActionField[];
  /**
   * 서버가 Idempotency-Key 헤더를 지키는가. 기본 true.
   * 추출기로 만든 행동(서버가 이 계약을 모름)은 false → Markdown 에 헤더를 적지 않는다.
   */
  idempotencyHeader?: boolean;
  /**
   * 사람이 해야 하는 행동(결제·구매·삭제·발송). 서버 승인 장치가 없어도 기본으로 에이전트를 멈춰 세운다.
   * Markdown 은 필드를 적지 않고 "멈추고 handoffUrl 을 사용자에게 건네라"고 적는다. 강제력은 없다(서버 승인은 규칙 10).
   */
  needsHuman?: boolean;
  /** needsHuman 일 때 사용자에게 건넬 주소(보통 지금 페이지) */
  handoffUrl?: string;
  /** 사람 패스키 승인이 필요한가 */
  needsApproval?: boolean;
  /** If-Match로 보낼 ETag (리소스 단위) */
  ifMatch?: string;
  /**
   * 행동이 어디서 도는가. 기본 "server".
   * "browser": 계산이 브라우저 안에서만 돈다(예: WebAssembly 엔진, 파일을 그 자리에서 만들어 내려받기).
   * 서버 엔드포인트가 없으므로 에이전트 경로가 없다. Markdown은 "사람 화면에서만"으로 적고 href는 그 화면 주소다.
   */
  runsIn?: "server" | "browser";
}

export interface Table {
  caption?: string;
  columns: string[];
  rows: (string | number)[][];
}

/** 표로 담기 어려운 본문(문단·목록). 페이지가 설명하는 글을 잃지 않게 한다 */
export interface Section {
  /** 빈 문자열이면 제목 없이 본문만 */
  heading: string;
  /** 화면 순서대로: 문단(p) 또는 목록(list) */
  blocks: SectionBlock[];
}
export type SectionBlock = { p: string } | { list: string[] };

/** 행동 결과로 생긴 파일. 본문에 파일을 싣지 않고 내려받을 주소를 준다 */
export interface FileRef {
  name: string;
  media_type: string;
  /** GET 주소. 같은 인증으로 받는다. URL 안에 비밀을 넣지 않는다 */
  href: string;
  bytes?: number;
  /** ISO 8601. 지나면 410 */
  expires_at?: string;
}

export interface Link {
  label: string;
  href: string;
}

/** 다른 사용자가 쓴 글. Markdown에서 라벨 블록으로 격리되고, next·actions에 절대 들어가지 않는다 */
export interface UgcBlock {
  author: string;
  text: string;
}

export interface PageModel {
  title: string;
  /** 한두 문장 요약 */
  summary: string;
  sections?: Section[];
  tables?: Table[];
  actions?: Action[];
  next?: Link[];
  ugc?: UgcBlock[];
  /** 목록이 잘렸는가 */
  truncated?: boolean;
  /** 리소스 하나를 나타내는 페이지면 그 ETag */
  etag?: string;
}

export type Format = "html" | "md" | "json";

export type Principal =
  | { kind: "anonymous" }
  | { kind: "human"; userId: string }
  | { kind: "agent"; tokenId: string; userId: string; scopes: string[] };
