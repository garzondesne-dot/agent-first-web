// 페이지 모델: 로더가 돌려주는 단 하나의 원천. HTML 템플릿과 Markdown 직렬화기가 둘 다 이것을 그린다.

export interface ActionField {
  name: string;
  required: boolean;
  /** 고를 수 있는 값 (예: 빈 슬롯 id들). 없으면 자유 입력 */
  choices?: string[];
  description?: string;
}

export interface Action {
  /** 행동 이름 (/skill.md 행동 표의 이름과 같다) */
  name: string;
  /** 사람이 읽는 이름. 맥락을 넣는다 ("14:00–15:00 점유하기") */
  label: string;
  method: "POST";
  href: string;
  fields: ActionField[];
  /** 사람 패스키 승인이 필요한가 */
  needsApproval?: boolean;
  /** If-Match로 보낼 ETag (리소스 단위) */
  ifMatch?: string;
}

export interface Table {
  caption?: string;
  columns: string[];
  rows: (string | number)[][];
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
