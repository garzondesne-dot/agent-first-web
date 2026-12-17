/**
 * 캐시 규칙 하나: 인증 정보가 있는 요청의 응답은 no-store. 인증 없는 공개 응답만 public.
 * 개인화 여부를 페이지마다 판단하지 않는다. 판단을 빼먹는 일이 사고의 원인이기 때문이다.
 */
export function cacheHeaders(
  req: Request,
  opts: { publicMaxAge?: number; sessionCookieName?: string } = {},
): Record<string, string> {
  const publicMaxAge = opts.publicMaxAge ?? 60;
  // sessionCookieName은 principal.ts에 넘기는 이름과 반드시 같아야 한다 (다르면 로그인 응답이 public이 된다).
  if (hasCredentials(req, opts.sessionCookieName ?? "sid")) return { "cache-control": "no-store" };
  return { "cache-control": `public, max-age=${publicMaxAge}` };
}

export function hasCredentials(req: Request, sessionCookieName = "sid"): boolean {
  if (req.headers.has("authorization")) return true;
  const cookie = req.headers.get("cookie") ?? "";
  return cookie.split(";").some((c) => c.trim().startsWith(`${sessionCookieName}=`));
}
