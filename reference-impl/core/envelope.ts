import type { Link } from "./types.ts";

export interface NextStep {
  action: string;
  method: "GET" | "POST";
  href: string;
}

export interface Envelope<T> {
  summary: string;
  data: T;
  truncated: boolean;
  next: NextStep[];
}

export interface ApiError {
  code: string;
  reason: string;
  recoverable: boolean;
  suggested_fix: string;
  /** 아래는 선택 (http-contract.md "오류에 더 넣을 수 있는 필드") */
  field?: string;
  allowed_values?: (string | number)[];
  next_action?: string;
  request_id?: string;
}

export function ok<T>(
  status: number,
  summary: string,
  data: T,
  next: NextStep[] = [],
  headers: HeadersInit = {},
  opts: { truncated?: boolean } = {},
): Response {
  const body: Envelope<T> = { summary, data, truncated: opts.truncated ?? false, next };
  return json(status, body, headers);
}

export function fail(status: number, err: ApiError, headers: HeadersInit = {}): Response {
  return json(status, err, headers);
}

export function json(status: number, body: unknown, headers: HeadersInit = {}): Response {
  const h = new Headers(headers);
  h.set("content-type", "application/json; charset=utf-8");
  // 행동 응답과 오류는 주체마다 다르다. 따로 정하지 않았으면 저장 금지.
  if (!h.has("cache-control")) h.set("cache-control", "no-store");
  return new Response(JSON.stringify(body), { status, headers: h });
}

export function seeOther(location: string): Response {
  return new Response(null, { status: 303, headers: { location, "cache-control": "no-store" } });
}

export type { Link };
