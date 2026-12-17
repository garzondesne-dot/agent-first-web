import { fail } from "./envelope.ts";
import { sha256Hex } from "./principal.ts";

export interface IdempotencyRecord {
  method: string;
  path: string;
  bodyHash: string;
  status: "in_progress" | "done";
  /** in_progress로 들어간 시각 (ms). 오래된 in_progress를 가려내는 데 쓴다 */
  lockedAt: number;
  responseStatus?: number;
  responseBody?: string;
  responseHeaders?: Record<string, string>;
}

/** 저장소는 서비스가 구현한다. insertInProgress는 (principal,key) 유니크 제약으로 원자적이어야 한다. */
export interface IdempotencyStore {
  /** 새로 넣었으면 true, 이미 있으면 false */
  insertInProgress(rec: { principal: string; key: string; method: string; path: string; bodyHash: string; lockedAt: number }): Promise<boolean>;
  get(principal: string, key: string): Promise<IdempotencyRecord | null>;
  complete(principal: string, key: string, status: number, body: string, headers: Record<string, string>): Promise<void>;
  remove(principal: string, key: string): Promise<void>;
}

export interface IdempotentRequest {
  method: string;
  path: string;
  canonicalBody: string;
  /** 키가 어디서 왔나: 에이전트의 Idempotency-Key 헤더인가, 사람 폼의 hidden request_id인가 */
  keySource?: "header" | "form";
}

const KEY_RE = /^[\x21-\x7E]{1,255}$/;
/** 이 시간이 지나도 in_progress면 서버가 처리 도중 죽은 것으로 본다 */
const STALE_AFTER_MS = 60_000;
/** 저장하고 되돌려주는 응답 헤더 */
const KEPT_HEADERS = ["content-type", "location", "cache-control"];

/**
 * 행동 하나를 멱등하게 실행한다.
 * - 에이전트: Idempotency-Key 헤더 (필수)
 * - 사람 폼: 서버가 심은 hidden request_id (CSRF 토큰과 별개)
 * - 익명 주체는 받지 않는다 (서로 다른 사람의 키가 섞인다). 상태를 바꾸는 행동은 인증이 전제다.
 */
export async function runIdempotent(
  store: IdempotencyStore,
  principal: string,
  key: string | null,
  req: IdempotentRequest,
  run: () => Promise<Response>,
  now: () => number = Date.now,
): Promise<Response> {
  if (principal === "anonymous") {
    return fail(401, {
      code: "AUTH_REQUIRED",
      reason: "상태를 바꾸는 행동은 로그인 또는 에이전트 토큰이 필요합니다.",
      recoverable: true,
      suggested_fix: "Authorization: Bearer 토큰을 넣어 다시 보내세요.",
    });
  }
  if (!key || !KEY_RE.test(key)) {
    return fail(400, {
      code: "INVALID_FIELD",
      reason: req.keySource === "form" ? "request_id가 없거나 형식이 틀렸습니다." : "Idempotency-Key가 없거나 형식이 틀렸습니다.",
      recoverable: true,
      suggested_fix: req.keySource === "form"
        ? "페이지를 새로 고친 뒤 다시 제출하세요."
        : "Idempotency-Key 헤더에 새 UUID v4를 넣어 다시 보내세요.",
    });
  }
  const bodyHash = await sha256Hex(req.canonicalBody);

  // 넣기 → 실패하면 기존 행 판정. 그 사이 행이 지워졌으면(실패 후 해제) 한 번만 더 시도한다.
  for (let attempt = 0; attempt < 2; attempt++) {
    const inserted = await store.insertInProgress({ principal, key, method: req.method, path: req.path, bodyHash, lockedAt: now() });
    if (inserted) return execute(store, principal, key, run);

    const prev = await store.get(principal, key);
    if (!prev) continue;

    if (prev.method !== req.method || prev.path !== req.path || prev.bodyHash !== bodyHash) {
      return fail(422, {
        code: "IDEMPOTENCY_KEY_REUSED",
        reason: "같은 키가 다른 요청에 이미 쓰였습니다.",
        recoverable: false,
        suggested_fix: "새 요청에는 새 UUID를 쓰세요.",
      });
    }
    if (prev.status === "in_progress") {
      if (now() - prev.lockedAt > STALE_AFTER_MS) {
        // 서버가 처리 도중 죽었을 수 있다. 실행됐는지 알 수 없으므로 자동으로 다시 실행하지 않는다.
        return fail(409, {
          code: "REQUEST_OUTCOME_UNKNOWN",
          reason: "앞선 같은 요청의 결과를 알 수 없습니다.",
          recoverable: true,
          suggested_fix: "대상 페이지의 .md로 현재 상태를 확인하고, 실행되지 않았으면 새 키로 다시 보내세요.",
        });
      }
      return fail(409, {
        code: "REQUEST_IN_PROGRESS",
        reason: "같은 요청을 처리하는 중입니다.",
        recoverable: true,
        suggested_fix: "Retry-After 뒤에 같은 키로 다시 보내세요.",
      }, { "retry-after": "1" });
    }
    const headers = new Headers(prev.responseHeaders ?? {});
    if (!headers.has("cache-control")) headers.set("cache-control", "no-store");
    headers.set("idempotent-replayed", "true");
    return new Response(prev.responseBody ?? null, { status: prev.responseStatus ?? 200, headers });
  }
  return fail(409, {
    code: "REQUEST_IN_PROGRESS",
    reason: "같은 키의 요청이 겹쳤습니다.",
    recoverable: true,
    suggested_fix: "Retry-After 뒤에 같은 키로 다시 보내세요.",
  }, { "retry-after": "1" });
}

async function execute(store: IdempotencyStore, principal: string, key: string, run: () => Promise<Response>): Promise<Response> {
  let res: Response;
  try {
    res = await run();
  } catch (e) {
    await store.remove(principal, key); // 처리 전 실패 → 같은 키 재시도 허용
    throw e;
  }
  if (res.status >= 500) {
    await store.remove(principal, key);
    return res;
  }
  const body = await res.clone().text();
  const headers: Record<string, string> = {};
  for (const k of KEPT_HEADERS) {
    const v = res.headers.get(k);
    if (v !== null) headers[k] = v;
  }
  await store.complete(principal, key, res.status, body, headers);
  return res;
}

/** body_hash용 정규화: 객체 키를 정렬한다. undefined 값은 빼고, toJSON이 있으면(Date 등) 그 결과를 쓴다. */
export function canonicalJson(v: unknown): string {
  if (v !== null && typeof v === "object" && typeof (v as { toJSON?: unknown }).toJSON === "function") {
    return canonicalJson((v as { toJSON(): unknown }).toJSON());
  }
  if (Array.isArray(v)) return `[${v.map((x) => (x === undefined ? "null" : canonicalJson(x))).join(",")}]`;
  if (v && typeof v === "object") {
    const o = v as Record<string, unknown>;
    return `{${Object.keys(o).filter((k) => o[k] !== undefined).sort().map((k) => `${JSON.stringify(k)}:${canonicalJson(o[k])}`).join(",")}}`;
  }
  return JSON.stringify(v) ?? "null";
}

/** 폼 본문 정규화: csrf, request_id를 빼고 필드 이름순 */
export function canonicalForm(fd: URLSearchParams, exclude: string[] = ["csrf", "request_id"]): string {
  return [...fd.entries()]
    .filter(([k]) => !exclude.includes(k))
    .sort(([a, av], [b, bv]) => (a === b ? (av < bv ? -1 : av > bv ? 1 : 0) : a < b ? -1 : 1))
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v)}`)
    .join("&");
}
