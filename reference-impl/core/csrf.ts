import { fail } from "./envelope.ts";

/**
 * 쿠키 요청의 CSRF 검사. Bearer 요청에는 쓰지 않는다 (쿠키를 안 쓰므로 대상이 아니다).
 * ① Origin이 자기 출처와 정확히 같다 (없으면 Referer의 origin으로 대신, 둘 다 없으면 거절)
 * ② 요청의 CSRF 토큰(폼 필드 csrf 또는 X-CSRF-Token 헤더)이 세션에 묶인 값과 같다
 * 세션 쿠키는 HttpOnly; Secure; SameSite=Lax 로 낸다.
 */
export function checkCsrf(req: Request, selfOrigin: string, sessionToken: string, submittedToken: string | null): Response | null {
  const origin = req.headers.get("origin") ?? originOf(req.headers.get("referer"));
  if (origin !== selfOrigin) return reject("요청 출처가 이 사이트가 아닙니다.");
  const sent = req.headers.get("x-csrf-token") ?? submittedToken;
  if (!sent || !timingSafeEqual(sent, sessionToken)) return reject("CSRF 토큰이 없거나 틀렸습니다.");
  return null;
}

/** startsWith 비교는 https://site.example.evil.test 를 통과시킨다. 반드시 origin 전체를 비교한다. */
function originOf(url: string | null): string | null {
  if (!url) return null;
  try { return new URL(url).origin; } catch { return null; }
}

function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

function reject(reason: string): Response {
  return fail(403, { code: "CSRF_REJECTED", reason, recoverable: true, suggested_fix: "페이지를 새로 고친 뒤 다시 제출하세요." });
}
