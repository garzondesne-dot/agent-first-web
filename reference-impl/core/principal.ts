import type { Principal } from "./types.ts";
import { fail } from "./envelope.ts";

/** 저장소 의존 부분은 서비스가 채운다 */
export interface PrincipalDeps {
  /** 세션 쿠키 값 → user_id (없거나 만료면 null) */
  userIdFromSession(sid: string): Promise<string | null>;
  /** 토큰 원문의 SHA-256 hex → 토큰 정보 (폐기·만료면 null) */
  agentFromTokenHash(hash: string): Promise<{ tokenId: string; userId: string; scopes: string[] } | null>;
  sessionCookieName?: string;
}

/**
 * 쿠키 = 사람, Bearer = 에이전트. 둘 다 오면 주체가 모호하므로 400.
 * 토큰은 CSPRNG 32바이트 이상 + 접두사(agt_)로 만든다. 그만큼 길면 솔트 없는 SHA-256 해시 저장으로 충분하다.
 * (짧거나 사람이 고른 값을 토큰으로 쓰면 안 된다.)
 */
export async function resolvePrincipal(req: Request, deps: PrincipalDeps): Promise<Principal | Response> {
  const auth = req.headers.get("authorization");
  const cookieName = deps.sessionCookieName ?? "sid";
  const sid = readCookie(req, cookieName);
  // 값이 서로 다른 중복 쿠키는 readCookie가 null로 돌려주지만, "쿠키가 왔다"는 사실은 그대로다
  const cookiePresent = (req.headers.get("cookie") ?? "").split(";").some((c) => c.trim().startsWith(`${cookieName}=`));

  if (auth && cookiePresent) {
    return fail(400, {
      code: "AMBIGUOUS_PRINCIPAL",
      reason: "쿠키 세션과 Bearer 토큰이 함께 왔습니다.",
      recoverable: true,
      suggested_fix: "에이전트는 쿠키 없이 Authorization 헤더만 보내세요.",
    });
  }
  if (auth) {
    const m = /^Bearer\s+(\S+)$/i.exec(auth);
    const agent = m ? await deps.agentFromTokenHash(await sha256Hex(m[1])) : null;
    if (!agent) {
      return fail(401, {
        code: "AUTH_REQUIRED",
        reason: "토큰이 없거나 만료·폐기되었습니다.",
        recoverable: true,
        suggested_fix: "사용자에게 설정 화면에서 새 토큰을 발급받으세요.",
      }, { "www-authenticate": "Bearer" });
    }
    return { kind: "agent", ...agent };
  }
  if (sid) {
    const userId = await deps.userIdFromSession(sid);
    if (userId) return { kind: "human", userId };
  }
  return { kind: "anonymous" };
}

/** 사용량 기록·멱등 키에 쓰는 주체 문자열 */
export function principalKey(p: Principal): string {
  switch (p.kind) {
    case "human": return `human:${p.userId}`;
    case "agent": return `agent:${p.tokenId}`;
    default: return "anonymous";
  }
}

/** 에이전트가 쓸 수 없는 경로(승인 검증, 토큰 발급)에서 호출 */
export function humanOnly(p: Principal): Response | null {
  if (p.kind === "human") return null;
  return fail(403, {
    code: "FORBIDDEN_FOR_PRINCIPAL",
    reason: "이 경로는 로그인한 사람만 쓸 수 있습니다.",
    recoverable: false,
    suggested_fix: "approval_url을 사용자에게 전달하세요.",
  });
}

/** 범위(scope) 검사. 에이전트 토큰은 발급 때 정한 범위 안의 행동만 할 수 있다. 사람은 통과. */
export function requireScope(p: Principal, scope: string): Response | null {
  if (p.kind === "human") return null;
  if (p.kind === "agent" && p.scopes.includes(scope)) return null;
  return fail(p.kind === "anonymous" ? 401 : 403, {
    code: p.kind === "anonymous" ? "AUTH_REQUIRED" : "FORBIDDEN_FOR_PRINCIPAL",
    reason: `이 행동에는 '${scope}' 범위가 필요합니다.`,
    recoverable: p.kind === "anonymous",
    suggested_fix: "사용자에게 이 범위를 가진 토큰을 발급받으세요.",
  });
}

/** 같은 이름의 쿠키가 서로 다른 값으로 두 번 오면 어느 쪽이 진짜인지 알 수 없으므로 없는 것으로 본다 */
export function readCookie(req: Request, name: string): string | null {
  let found: string | null = null;
  for (const c of (req.headers.get("cookie") ?? "").split(";")) {
    const [k, ...v] = c.trim().split("=");
    if (k !== name) continue;
    const val = v.join("=");
    if (found !== null && found !== val) return null;
    found = val;
  }
  return found || null;
}

export async function sha256Hex(s: string): Promise<string> {
  const buf = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
}
