import type { PageModel, Section, Table, Link, Action, ActionField } from "./types.ts";

/**
 * 로더가 없는 사이트(손으로 쓴 정적 HTML, CMS 결과물)에서 페이지 모델을 뽑는다.
 * 클래스 이름에 기대지 않고 의미 태그만 본다: title·meta description·h1~h3·p·li·table·a·form.
 * 빌드 때 한 번 돌려 .md 를 만들거나(scripts/html-to-md.mjs), 서버가 HTML 을 내보낼 때 같이 돌린다.
 *
 * 빼는 것: script·style·noscript·template·svg·canvas·iframe, aria-hidden="true"·hidden 속성이 붙은 덩어리,
 * 같은 페이지 안 앵커(#…)·javascript: 링크, form 의 submit 칸. (hidden 칸은 「고정 값」으로 남긴다: 실제 사이트는 여기에 주문 정보를 싣는다)
 * GET 폼(검색·다음 화면)도 행동으로 남긴다(method GET). 결제·삭제 같은 POST 는 needsHuman 으로 멈춰 세운다.
 * 정확한 HTML 파서가 아니다. 잘 짜인 HTML 을 가정한다. 결과가 이상하면 그 페이지는 로더를 직접 쓴다.
 */
export interface ExtractOptions {
  /** 상대 주소를 이 출처 기준으로 그대로 둘지(기본) 절대 주소로 바꿀지 */
  baseUrl?: string;
  /** 같은 사이트 링크도 next 에 넣을지 (기본 true) */
  includeInternalLinks?: boolean;
  /** next 최대 개수 (기본 30) */
  maxLinks?: number;
  /** 이 페이지 주소. 사람 확인이 필요한 행동에서 사용자에게 건넬 주소로 쓴다 */
  pageUrl?: string;
  /** 사람 확인이 필요한 POST 를 가리는 글 (단추 글·주소). 기본 IRREVERSIBLE */
  irreversible?: RegExp;
}

/** 되돌리기 어려운 행동: 결제·구매·주문 확정·예약 확정·송금·삭제·탈퇴·발송 */
export const IRREVERSIBLE = /결제|구매|주문하기|주문 확정|예약 확정|송금|이체|삭제|탈퇴|해지|발송|보내기|\bpay|checkout|purchase|\bbuy\b|place.?order|delete|remove.?account|unsubscribe|send/i;

const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr"]);
const SKIP = new Set(["script", "style", "noscript", "template", "svg", "canvas", "iframe", "head", "title"]);
const BLOCK = new Set(["p", "li", "h1", "h2", "h3", "h4", "h5", "h6", "td", "th", "caption", "figcaption", "dt", "dd", "blockquote", "div", "section", "article", "header", "footer", "main", "nav", "ul", "ol", "table", "tr", "form", "figure", "aside", "label", "button", "select", "option"]);

/** 제목 바로 위 문단이 이 글자 수 이하면 머리글로 보고 다음 구역에 붙인다 */
const KICKER_MAX = 20;
const INLINE_GAP = new Set(["b", "strong", "span", "small", "em", "i", "a", "code", "mark"]);

interface Tok { t: "open" | "close" | "text"; name?: string; attrs?: Record<string, string>; text?: string; self?: boolean }

function tokenize(html: string): Tok[] {
  const out: Tok[] = [];
  const re = /<!--[\s\S]*?-->|<!\[CDATA\[[\s\S]*?\]\]>|<![^>]*>|<\/([a-zA-Z][\w:-]*)\s*>|<([a-zA-Z][\w:-]*)((?:\s+[^\s"'>\/=]+(?:\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+))?)*)\s*(\/?)>/g;
  let last = 0, m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    if (m.index > last) out.push({ t: "text", text: html.slice(last, m.index) });
    last = re.lastIndex;
    if (m[1]) out.push({ t: "close", name: m[1].toLowerCase() });
    else if (m[2]) {
      const attrs: Record<string, string> = {};
      const ar = /([^\s"'>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;
      let a: RegExpExecArray | null;
      while ((a = ar.exec(m[3] || ""))) attrs[a[1].toLowerCase()] = decode(a[2] ?? a[3] ?? a[4] ?? "");
      out.push({ t: "open", name: m[2].toLowerCase(), attrs, self: !!m[4] });
    }
  }
  if (last < html.length) out.push({ t: "text", text: html.slice(last) });
  return out;
}

const ENT: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", middot: "·", hellip: "…", ndash: "–", mdash: "—", rarr: "→", larr: "←", times: "×" };
function decode(s: string): string {
  return s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (all, e: string) => {
    if (e[0] === "#") { const n = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) ? String.fromCodePoint(n) : all; }
    return ENT[e.toLowerCase()] ?? all;
  });
}
const clean = (s: string) => s.replace(/\s+/g, " ").trim();

export function extractPageModel(html: string, opts: ExtractOptions = {}): PageModel {
  const toks = tokenize(html);
  const maxLinks = opts.maxLinks ?? 30;
  let title = "", description = "", firstH1 = "";
  // <head> 에서 title · description 만 먼저
  for (let i = 0; i < toks.length; i++) {
    const k = toks[i];
    if (k.t === "open" && k.name === "title") { let s = ""; for (let j = i + 1; j < toks.length && !(toks[j].t === "close" && toks[j].name === "title"); j++) s += toks[j].text ?? ""; title = clean(decode(s)); }
    if (k.t === "open" && k.name === "meta" && (k.attrs!.name || "").toLowerCase() === "description") description = clean(k.attrs!.content || "");
  }

  const sections: Section[] = [{ heading: "", blocks: [] }];
  const tables: Table[] = [];
  const links: Link[] = [];
  const actions: Action[] = [];
  const seenHref = new Set<string>();
  const labels = new Map<string, string>(); // for=id → 글

  // 상태
  const stack: string[] = [];
  let skipDepth = 0;                 // SKIP·숨김 덩어리 안이면 > 0
  let buf = "";                      // 지금 모으는 글
  let blockKind = "";                // 글이 들어갈 곳 (p, li, h2 …)
  let listOpen = false;              // 지금 목록 안인가 (이어지는 li 를 한 목록으로)
  let link: { href: string; text: string; aria: string } | null = null;
  let table: Table | null = null, row: string[] | null = null, cell: string | null = null, inCaption = false, rowIsHead = false;
  let form: Action | null = null, formFields: { f: ActionField; id?: string; aria?: string }[] = [];
  let labelFor: string | null = null, labelText = "";
  let optionText = "", inOption = false, select: ActionField | null = null, btnText = "", optLabels: string[] = [];
  const linkOnly = new WeakSet<object>(); // 글 덩어리 밖 링크 하나로만 된 문단 (머리글로 보지 않음)
  let flushingLink = false, blockLinkText = ""; // 지금 글 덩어리 안 링크 글 (글 전체가 링크면 머리글로 보지 않음)

  const sec = () => sections[sections.length - 1];
  const flush = () => {
    const s = clean(buf); buf = "";
    const lt = blockLinkText; blockLinkText = "";
    if (!s) return;
    if (/^h[1-3]$/.test(blockKind)) {
      if (blockKind === "h1" && !firstH1) firstH1 = s;
      // 제목 바로 위의 짧은 머리글(eyebrow·kicker)은 새 구역 것으로 본다
      const prev = sec().blocks, lastP = prev[prev.length - 1];
      const kicker = lastP && "p" in lastP && lastP.p.length <= KICKER_MAX && !linkOnly.has(lastP) ? [prev.pop()!] : [];
      sections.push({ heading: s, blocks: kicker }); listOpen = false; return;
    }
    const bl = sec().blocks, lastB = bl[bl.length - 1];
    if (blockKind !== "li" && lastB && "p" in lastB && lastB.p === s) return; // 그림 alt 와 설명이 같으면 한 번만
    if (blockKind === "li") { if (lastB && "list" in lastB && listOpen) lastB.list.push(s); else bl.push({ list: [s] }); listOpen = true; }
    else { const b = { p: s }; bl.push(b); if (flushingLink || (lt && clean(lt) === s)) linkOnly.add(b); listOpen = false; }
  };
  const addText = (s: string) => {
    if (skipDepth) return;
    // 폼 안의 글(보기·이름표·단추)은 표 칸 안에 있어도 먼저 챙긴다
    if (inOption) { optionText += s; return; }
    if (labelFor !== null) labelText += s;
    if (form && stack.includes("button")) btnText += s;
    if (cell !== null) { if (!(form && (stack.includes("button") || stack.includes("select")))) cell += s; return; }
    if (inCaption && table) { table.caption = (table.caption ?? "") + s; return; }
    if (link) link.text += s;
    if (form && !blockKind) return; // 폼 안의 맨 글(단추 글 등)은 본문에 넣지 않음
    if (stack.includes("nav")) return; // 메뉴 글은 next 링크로만
    buf += s;
  };

  for (const k of toks) {
    if (k.t === "text") { addText(decode(k.text!)); continue; }
    const name = k.name!;
    if (k.t === "open") {
      const a = k.attrs!;
      const hiddenBlock = SKIP.has(name) || a["aria-hidden"] === "true" || "hidden" in a;
      if (skipDepth || hiddenBlock) { if (!VOID.has(name) && !k.self) { stack.push(name); skipDepth++; } continue; }
      if (name === "br") { addText(" "); continue; }
      if (name === "img") { const alt = clean(a.alt || ""); if (alt && cell === null) addText(` ${alt} `); else if (alt && cell !== null) cell += alt; continue; }
      if (BLOCK.has(name) && cell === null && !inCaption) {
        if (/^(p|li|h[1-6]|dt|dd|blockquote|figcaption)$/.test(name)) { flush(); blockKind = name === "h4" || name === "h5" || name === "h6" ? "p" : name; }
        else if (name !== "label" && name !== "option" && name !== "select" && name !== "button" && !(stack.includes("li") && !/^(ul|ol|table)$/.test(name))) { flush(); blockKind = ""; }
      }
      if (name === "a") {
        const href = a.href || "";
        link = { href, text: "", aria: clean(a["aria-label"] || a.title || "") };
      }
      if (name === "table") { flush(); table = { columns: [], rows: [] }; }
      if (name === "caption" && table) inCaption = true;
      if (name === "tr" && table) { row = []; rowIsHead = false; }
      if ((name === "td" || name === "th") && row) { cell = ""; if (name === "th" && !table!.rows.length && !table!.columns.length) rowIsHead = true; }
      if (name === "form") {
        const method = (a.method || "get").toUpperCase();
        form = { name: "", label: "", method: method === "POST" ? "POST" : "GET", href: a.action || "", fields: [], idempotencyHeader: false }; formFields = [];
      }
      if (name === "label") { labelFor = a.for ?? ""; labelText = ""; }
      if (form && (name === "input" || name === "select" || name === "textarea")) {
        const type = (a.type || "text").toLowerCase();
        if (name === "input" && type === "submit" && a.value) form.label = clean(a.value);
        if (a.name && type === "hidden") formFields.push({ f: { name: a.name, required: true, value: a.value ?? "" } }); // 바꾸면 안 되는 값: 그대로 보낸다
        else if (a.name && !["submit", "button", "reset", "image"].includes(type)) {
          const f: ActionField = { name: a.name, required: "required" in a };
          const hint = [type !== "text" && name === "input" ? type : "", a.min ? `최소 ${a.min}` : "", a.max ? `최대 ${a.max}` : "", a.maxlength ? `${a.maxlength}자 안` : ""].filter(Boolean).join(", ");
          if (hint) f.description = hint;
          if (type === "radio" || type === "checkbox") {
            const prev = formFields.find((x) => x.f.name === a.name);
            if (prev) { prev.f.choices = [...(prev.f.choices ?? []), a.value ?? "on"]; if (type === "checkbox") prev.f.multiple = true; }
            else { f.choices = [a.value ?? "on"]; formFields.push({ f, id: a.id, aria: a["aria-label"] }); }
          } else formFields.push({ f, id: a.id, aria: a["aria-label"] });
          if (name === "select") select = f;
        }
        if (labelFor !== null && !labelFor && a.id) labelFor = a.id; // <label><input id=…>
      }
      if (name === "option" && select) { inOption = true; optionText = ""; (select as any)._v = a.value; }
      if (name === "select" && form) optLabels = [];
      if (!VOID.has(name) && !k.self) stack.push(name);
      continue;
    }
    // close
    const idx = stack.lastIndexOf(name);
    if (idx === -1) continue;
    const closing = stack.splice(idx);
    if (skipDepth) { skipDepth -= closing.length; if (skipDepth < 0) skipDepth = 0; continue; }
    // 꾸밈 칸(b·span …)이 붙어 있어도 화면에서는 떨어져 보이는 일이 많다 → 닫힐 때 띄어 쓴다 (단점: "<b>5</b>권" → "5 권")
    if (INLINE_GAP.has(name)) addText(" ");
    if (name === "a" && link) {
      const href = link.href, label = clean(link.aria || link.text);
      if (blockKind) blockLinkText += " " + clean(link.text);
      link = null;
      if (href && !href.startsWith("#") && !/^javascript:/i.test(href) && !/^mailto:|^tel:/i.test(href) && label) {
        const internal = !/^https?:\/\//i.test(href);
        const abs = opts.baseUrl ? new URL(href, opts.baseUrl).toString() : href;
        if ((internal ? opts.includeInternalLinks !== false : true) && !seenHref.has(abs) && links.length < maxLinks) { seenHref.add(abs); links.push({ label, href: abs }); }
      }
    }
    if ((name === "td" || name === "th") && row && cell !== null) { row.push(clean(cell)); cell = null; }
    if (name === "tr" && table && row) { if (rowIsHead && !table.columns.length) table.columns = row; else if (row.length) table.rows.push(row); row = null; }
    if (name === "caption") inCaption = false;
    if (name === "table" && table) {
      if (table.caption) table.caption = clean(table.caption);
      if (!table.columns.length && table.rows.length) table.columns = table.rows[0].map((_, i) => `칸 ${i + 1}`);
      if (table.rows.length || table.columns.length) tables.push(table);
      table = null;
    }
    if (name === "option" && select && inOption) {
      inOption = false;
      const v = (select as any)._v ?? clean(optionText);
      select.choices = [...(select.choices ?? []), String(v)];
      const txt = clean(optionText);
      if (txt && txt !== String(v)) optLabels.push(`${v}=${txt}`);
    }
    if (name === "select") {
      if (select) { delete (select as any)._v; if (optLabels.length) (select as any)._opts = optLabels.slice(0, 12).join("; "); }
      select = null;
    }
    if (name === "label" && labelFor !== null) { if (labelFor) labels.set(labelFor, clean(labelText)); labelFor = null; }
    if (name === "button" && form) { const b = clean(btnText); if (b) form.label = b; btnText = ""; }
    if (name === "form" && form) {
      for (const x of formFields) {
        const l = (x.id && labels.get(x.id)) || x.aria;
        if (l) x.f.description = x.f.description ? `${l} (${x.f.description})` : l;
        const o = (x.f as any)._opts; if (o) { x.f.description = x.f.description ? `${x.f.description} · 보기 ${o}` : `보기 ${o}`; delete (x.f as any)._opts; }
        form.fields.push(x.f);
      }
      const path = form.href || "(이 페이지)";
      const base = path.replace(/^https?:\/\/[^/]+/, "").replace(/\?.*$/, "").replace(/[^\w]+/g, "_").replace(/^_|_$/g, "") || "submit";
      form.name = form.method === "GET" ? `get_${base}` : base;
      form.label = form.label || `${form.method} ${path}`;
      if (form.method === "POST" && (opts.irreversible ?? IRREVERSIBLE).test(`${form.label} ${form.href}`)) {
        form.needsHuman = true;
        if (opts.pageUrl) form.handoffUrl = opts.pageUrl;
      }
      // 같은 이름 행동이 이미 있으면 번호를 붙인다
      if (actions.some((x) => x.name === form!.name)) form.name += `_${actions.filter((x) => x.name.startsWith(form!.name)).length + 1}`;
      actions.push(form); form = null;
    }
    if (/^(ul|ol)$/.test(name)) listOpen = false;
    if (name === "a" && !blockKind) { flushingLink = true; flush(); flushingLink = false; } // 글 덩어리 밖의 링크(카드·단추)는 하나씩 따로
    if (/^(p|li|h[1-6]|dt|dd|blockquote|figcaption)$/.test(name) || (/^(div|section|article|header|footer|main|ul|ol|figure|aside|nav)$/.test(name) && !stack.includes("li"))) { flush(); blockKind = stack.includes("li") ? "li" : ""; }
  }
  flush();

  const kept = sections.filter((s) => s.heading || s.blocks.length);
  return {
    title: title || firstH1 || "(제목 없음)",
    summary: description || (kept.flatMap((s) => s.blocks).find((b) => "p" in b) as { p: string } | undefined)?.p || "",
    sections: kept,
    tables,
    actions,
    next: links,
  };
}

