import type { Format } from "./types.ts";

export interface Negotiated {
  format: Format;
  /** .md 접미사를 뗀 경로 (라우팅에 쓴다) */
  path: string;
  /** Accept 헤더로 형식이 정해졌으면 true → 응답에 Vary: Accept */
  byAccept: boolean;
}

const MEDIA: Record<string, Format> = {
  "text/html": "html",
  "application/xhtml+xml": "html",
  "text/markdown": "md",
  "application/json": "json",
};

/**
 * 형식 판정 순서: ① 경로 끝 .md ② ?format=md|json ③ Accept(q값) ④ html
 * 주의: /skill.md, /llms.txt 같은 정적 문서는 이 함수보다 먼저 라우팅한다 (.md가 떼여 /skill이 되지 않게).
 */
export function negotiate(url: URL, accept: string | null): Negotiated {
  if (url.pathname.endsWith(".md")) {
    const base = url.pathname.slice(0, -3);
    return { format: "md", path: base === "" || base === "/index" ? "/" : base, byAccept: false };
  }
  const q = url.searchParams.get("format");
  if (q === "md" || q === "json" || q === "html") {
    return { format: q, path: url.pathname, byAccept: false };
  }
  return { format: fromAccept(accept), path: url.pathname, byAccept: true };
}

/**
 * Accept 헤더를 q값까지 파싱해 가장 선호하는 형식을 고른다.
 * 같은 q면 ① 구체적인 타입이 와일드카드(text/*, *\/*)를 이기고 ② 그래도 같으면 html 우선(사람 브라우저 보호).
 * 예: "application/json, *\/*" → json, "text/html, text/markdown" → html
 */
export function fromAccept(accept: string | null): Format {
  if (!accept) return "html";
  let best: { format: Format; q: number; spec: number; rank: number } | null = null;
  const rank: Record<Format, number> = { html: 0, md: 1, json: 2 };
  const order: Format[] = ["html", "md", "json"];
  // 1차: q=0으로 거부한 형식을 모은다 (와일드카드가 거부된 형식으로 떨어지지 않게)
  const refused = new Set<Format>();
  const items: { type: string; q: number }[] = [];
  for (const part of accept.split(",")) {
    const [rawType, ...params] = part.trim().split(";");
    const type = rawType.trim().toLowerCase();
    let qv = 1;
    for (const p of params) {
      const [k, v] = p.trim().split("=");
      if (k?.trim().toLowerCase() === "q") {
        const n = Number(v);
        qv = Number.isFinite(n) ? Math.min(Math.max(n, 0), 1) : 0;
      }
    }
    if (qv === 0 && MEDIA[type]) refused.add(MEDIA[type]);
    items.push({ type, q: qv });
  }
  for (const { type, q: qv } of items) {
    if (qv === 0) continue;
    const wildcard = type === "*/*" || type === "text/*";
    const pool = type === "text/*" ? order.filter((x) => x !== "json") : order;
    const f: Format | undefined = wildcard ? pool.find((x) => !refused.has(x)) : MEDIA[type];
    if (!f) continue;
    const spec = wildcard ? 0 : 1;
    if (
      !best || qv > best.q ||
      (qv === best.q && (spec > best.spec || (spec === best.spec && rank[f] < best.rank)))
    ) {
      best = { format: f, q: qv, spec, rank: rank[f] };
    }
  }
  return best?.format ?? "html";
}

/** 행동 엔드포인트: 본문 응답인가, 303 리다이렉트인가 */
export function wantsBodyResponse(req: Request): boolean {
  const ct = req.headers.get("content-type") ?? "";
  if (ct.toLowerCase().startsWith("application/json")) return true;
  const f = negotiate(new URL(req.url), req.headers.get("accept")).format;
  return f !== "html";
}
