#!/usr/bin/env node
// 정적·손으로 쓴 HTML에서 .md 쌍둥이를 뽑는다. 의존성 없음.
// 사용법: node html-to-md.mjs <사이트 폴더>        → 각 page.html 옆에 page.md 생성
//         node html-to-md.mjs <file.html> --stdout → 결과를 화면에 출력
// HTML에 붙이는 표시: <main>(있으면 그 안만), data-agent="skip"(뽑지 않음), data-agent="private"(자리 표시 한 줄만)
//
// 원칙: 헷갈리면 숨긴다(fail closed). 건너뛰는 요소는 **자기 닫는 태그**를 만나야만 끝난다.
// 닫는 태그가 빠졌거나 순서가 어긋난 HTML에서는 내용이 덜 나올 수는 있어도 숨긴 것이 새지는 않는다.
// 한계: 스크립트가 그리는 내용은 뽑지 못한다. data-agent="private"는 .md에서만 뺀다. HTML 소스에는 그대로 남는다.

import { readFileSync, writeFileSync, readdirSync, lstatSync } from "node:fs";
import { join, extname } from "node:path";
import { pathToFileURL } from "node:url";

const RAW = new Set(["script", "style", "textarea", "title", "xmp", "noembed", "noframes", "iframe"]);
const SKIP_TAGS = new Set(["select", "textarea", "script", "style", "noscript", "svg", "math", "template", "nav", "footer", "aside", "iframe", "head", "object", "embed", "xmp", "noembed", "noframes", "canvas", "audio", "video", "dialog"]);
const VOID = new Set(["br", "hr", "img", "input", "meta", "link", "source", "wbr", "col", "area", "base", "embed", "track", "param"]);
const BLOCK = new Set(["p", "div", "section", "article", "header", "ul", "ol", "dl", "dt", "dd", "fieldset", "blockquote", "figure", "figcaption", "details", "summary", "main", "body", "html", "address", "hgroup", "label", "tbody", "thead", "tfoot"]);
export const PRIVATE_LINE = "_[비공개 내용은 여기에 싣지 않았습니다]_";

/** HTML을 토큰으로 자른다. 주석·DOCTYPE은 버리고, script·style 같은 raw text 요소는 닫는 태그까지 통째로 한 토큰으로 본다. */
export function tokenize(html) {
  const tokens = [];
  const n = html.length;
  let i = 0;
  const pushText = (s) => { if (s) tokens.push({ type: "text", value: s }); };
  while (i < n) {
    const lt = html.indexOf("<", i);
    if (lt === -1) { pushText(html.slice(i)); break; }
    pushText(html.slice(i, lt));
    if (html.startsWith("<!--", lt)) {
      // HTML 규칙: "<!-->" 와 "<!--->" 는 그 자리에서 끝나는 빈 주석
      if (html.startsWith("<!-->", lt)) { i = lt + 5; continue; }
      if (html.startsWith("<!--->", lt)) { i = lt + 6; continue; }
      const end = html.indexOf("-->", lt + 4);
      i = end === -1 ? n : end + 3;
      continue;
    }
    const next = html[lt + 1] ?? "";
    if (next === "!" || next === "?") { const end = html.indexOf(">", lt); i = end === -1 ? n : end + 1; continue; }
    const closing = next === "/";
    const nameStart = lt + (closing ? 2 : 1);
    if (!/[a-zA-Z]/.test(html[nameStart] ?? "")) { pushText("<"); i = lt + 1; continue; }
    let j = nameStart;
    while (j < n && /[^\s/>]/.test(html[j])) j++;
    const tag = html.slice(nameStart, j).toLowerCase();
    // 속성 읽기: 따옴표 안의 > 는 태그 끝이 아니다. 같은 이름이 두 번 나오면 첫 번째만 쓴다(HTML 규칙).
    const attrs = new Map();
    while (j < n && html[j] !== ">") {
      if (/[\s/]/.test(html[j])) { j++; continue; }
      let k = j;
      while (k < n && /[^\s=>/]/.test(html[k])) k++;
      if (k === j) { j++; continue; }
      const name = html.slice(j, k).toLowerCase();
      j = k;
      while (j < n && /\s/.test(html[j])) j++;
      let value = "";
      if (html[j] === "=") {
        j++;
        while (j < n && /\s/.test(html[j])) j++;
        const q = html[j];
        if (q === '"' || q === "'") {
          const end = html.indexOf(q, j + 1);
          value = html.slice(j + 1, end === -1 ? n : end);
          j = end === -1 ? n : end + 1;
        } else {
          k = j;
          while (k < n && /[^\s>]/.test(html[k])) k++;
          value = html.slice(j, k);
          j = k;
        }
      }
      if (!attrs.has(name)) attrs.set(name, value);
    }
    i = j < n ? j + 1 : n;
    if (closing) { tokens.push({ type: "close", tag }); continue; }
    tokens.push({ type: "open", tag, attrs });
    if (RAW.has(tag)) {
      // 안에 무엇이 들어 있든(</div>, <title> …) 자기 닫는 태그까지는 글자일 뿐이다. 닫는 태그가 없으면 문서 끝까지.
      const m = new RegExp(`</${tag}(?=[\\s/>])`, "i").exec(html.slice(i));
      const end = m ? i + m.index : n;
      tokens.push({ type: "raw", tag, value: html.slice(i, end) });
      i = end;
    }
  }
  return tokens;
}

export function htmlToMarkdown(html) {
  const tokens = tokenize(html);
  const flag = (attrs, name) => (attrs.get(name) ?? "").trim().toLowerCase();
  const isSkipOpen = (t) => {
    const agent = flag(t.attrs, "data-agent");
    const priv = agent === "private";
    const skip = SKIP_TAGS.has(t.tag) || agent === "skip" || priv || t.attrs.has("hidden") || flag(t.attrs, "aria-hidden") === "true"
      || (t.tag === "input" && flag(t.attrs, "type") === "hidden");
    return { skip, priv };
  };

  // 1차: 숨겨지지 않은 <main>이 있는지, 제목과 설명은 무엇인지
  let hasMain = false, title = "", description = "";
  {
    const st = [];
    for (const t of tokens) {
      if (t.type === "open") {
        const inSkip = st.some((s) => s.skip && s.tag !== "head");
        const { skip } = isSkipOpen(t);
        if (t.tag === "main" && !inSkip && !skip) hasMain = true;
        if (t.tag === "meta" && !inSkip && flag(t.attrs, "name") === "description") description ||= oneLine(decode(t.attrs.get("content") ?? ""));
        if (t.tag === "body") dropHead(st);
        if (!VOID.has(t.tag)) st.push({ tag: t.tag, skip });
      } else if (t.type === "raw") {
        const inSkip = st.slice(0, -1).some((s) => s.skip && s.tag !== "head");
        if (t.tag === "title" && !inSkip) title ||= oneLine(decode(t.value));
      } else if (t.type === "close") {
        closeTag(st, t.tag);
      }
    }
  }

  const out = [];
  let cur = "";
  const stack = [];              // {tag, skip, main}
  const links = [], tables = [], forms = [], buttons = [];
  let pre = null, hasH1 = false;
  const skipping = () => stack.some((s) => s.skip);
  const visible = () => !skipping() && (!hasMain || stack.some((s) => s.main));
  const flush = () => { const t = cur.replace(/\s+/g, " ").trim(); if (t) out.push(t); cur = ""; };
  const table = () => tables[tables.length - 1];
  const endCell = () => { const tb = table(); if (tb && tb.cellStart !== null && tb.row) { tb.row.push(oneLine(cur.slice(tb.cellStart)).replace(/\|/g, "\\|")); cur = cur.slice(0, tb.cellStart); tb.cellStart = null; } };
  const endRow = () => { const tb = table(); if (!tb) return; endCell(); if (tb.row && tb.row.length) tb.rows.push(tb.row); tb.row = null; };
  const endTable = () => {
    endRow();
    const tb = tables.pop();
    if (!tb) return;
    cur = tb.before;
    if (tb.rows.length) {
      const width = Math.max(...tb.rows.map((r) => r.length));
      const line = (r) => `| ${Array.from({ length: width }, (_, i) => r[i] ?? "").join(" | ")} |`;
      const md = [line(tb.rows[0]), `|${Array.from({ length: width }, () => "---").join("|")}|`, ...tb.rows.slice(1).map(line)].join("\n");
      if (table()) cur += " " + tb.rows.map((r) => r.join(" / ")).join(" ; ") + " "; // 표 안의 표는 한 줄로 편다
      else { flush(); out.push(md); }
    }
  };
  const endForm = () => {
    const f = forms.pop();
    if (!f) return;
    flush();
    const fields = f.fields.map((x) => x.name + (x.required ? "" : "?")).join(", ");
    const action = safeUrl(f.action);
    out.push(`- 폼 · ${f.label || "보내기"} · ${f.method} ${action ?? "(이 페이지)"}${fields ? ` · 필드 ${fields}` : ""}`);
  };
  const onClosed = (entry) => {
    const tag = entry.tag;
    if (entry.skip || entry.silent) return;
    if (/^h[1-6]$/.test(tag) || tag === "li") flush();
    else if (tag === "a") {
      const l = links.pop();
      if (!l) return;
      const label = oneLine(cur.slice(l.start));
      const href = safeUrl(l.href);
      cur = cur.slice(0, l.start) + (label && href && links.length === 0 ? `[${label.replace(/[\[\]]/g, "\\$&")}](${href})` : label);
    }
    else if (tag === "strong" || tag === "b") cur += "**";
    else if (tag === "code" && !pre) cur += "`";
    else if (tag === "pre" && pre !== null) { out.push("```\n" + pre.replace(/```/g, "'''").replace(/^\n+|\s+$/g, "") + "\n```"); pre = null; }
    else if (tag === "td" || tag === "th") endCell();
    else if (tag === "tr") endRow();
    else if (tag === "table") endTable();
    else if (tag === "button") {
      const b = buttons.pop();
      if (b === undefined) return;
      const label = oneLine(cur.slice(b));
      cur = cur.slice(0, b);
      const f = forms[forms.length - 1];
      if (f) f.label ||= label; else if (label) cur += `[버튼: ${label}]`;
    }
    else if (tag === "form") endForm();
    else if (BLOCK.has(tag)) flush();
  };

  for (const t of tokens) {
    if (t.type === "text") {
      if (!visible()) continue;
      if (pre !== null) pre += decode(t.value); else cur += decode(t.value);
      continue;
    }
    if (t.type === "raw") continue; // script·style·title·textarea 내용은 본문에 넣지 않는다
    if (t.type === "close") {
      const closed = closeTag(stack, t.tag);
      for (const c of closed.reverse()) onClosed(c);
      continue;
    }
    // 여는 태그
    const { tag, attrs } = t;
    const { skip, priv } = isSkipOpen(t);
    const wasVisible = visible();
    if (priv && wasVisible) { flush(); out.push(PRIVATE_LINE); }
    if (VOID.has(tag)) {
      if (!wasVisible || skip) continue;
      if (tag === "br") { if (pre !== null) pre += "\n"; else cur += " "; }
      else if (tag === "hr") { flush(); out.push("---"); }
      else if (tag === "img") { const alt = oneLine(decode(attrs.get("alt") ?? "")); if (alt) cur += `[그림: ${alt}]`; }
      else if (tag === "input") addField(forms, attrs);
      continue;
    }
    if (tag === "body") dropHead(stack);   // </head>가 빠져도 <body>에서 head는 끝난다
    if ((tag === "select" || tag === "textarea") && wasVisible) addField(forms, attrs);
    // "/>" 는 void가 아닌 요소에서는 뜻이 없다(브라우저와 같게). 그대로 여는 태그로 본다.
    const entry = { tag, skip, main: tag === "main" && !skip && !skipping() };
    // 닫는 태그를 생략할 수 있는 요소: 같은 종류가 다시 열리면 앞의 것을 닫는다
    if (!skipping()) {
      if (tag === "p" || /^h[1-6]$/.test(tag) || BLOCK.has(tag) || tag === "table" || tag === "form" || tag === "pre" || tag === "li") implicitClose(["p"], [], true);
      if (tag === "li") implicitClose(["li"], ["ul", "ol"], false);
      if (tag === "td" || tag === "th") implicitClose(["td", "th"], ["table", "tr"], false);
      if (tag === "tr") implicitClose(["tr"], ["table"], false);
    }
    stack.push(entry);
    if (!visible()) { entry.silent = true; continue; }   // 보이지 않는 곳에서 열린 요소는 닫힐 때도 아무 일도 하지 않는다

    if (/^h[1-6]$/.test(tag)) { flush(); cur = "#".repeat(Number(tag[1])) + " "; if (tag === "h1") hasH1 = true; }
    else if (tag === "li") { flush(); cur = "- "; }
    else if (tag === "a") links.push({ href: decode(attrs.get("href") ?? ""), start: cur.length });
    else if (tag === "strong" || tag === "b") cur += "**";
    else if (tag === "code" && pre === null) cur += "`";
    else if (tag === "pre") { flush(); pre = ""; }
    else if (tag === "table") { tables.push({ rows: [], row: null, cellStart: null, before: cur }); cur = ""; }
    else if (tag === "tr") { const tb = table(); if (tb) tb.row = []; }
    else if (tag === "td" || tag === "th") { const tb = table(); if (tb) { tb.row ??= []; tb.cellStart = cur.length; } }
    else if (tag === "form") { flush(); forms.push({ method: (attrs.get("method") ?? "get").trim().toUpperCase() === "POST" ? "POST" : "GET", action: decode(attrs.get("action") ?? ""), fields: [], label: "" }); }
    else if (tag === "button") buttons.push(cur.length);
    else if (BLOCK.has(tag)) flush();
  }
  // 문서 끝: 닫히지 않은 것들을 안쪽부터 닫는다 (표·폼이 통째로 사라지지 않게)
  while (stack.length) onClosed(stack.pop());
  while (tables.length) endTable();
  while (forms.length) endForm();
  flush();

  /** 닫는 태그를 생략한 요소 닫기. 건너뛰는 요소나 경계(boundary)를 만나면 멈춘다. */
  function implicitClose(tags, boundary, stopAtBlock) {
    for (let i = stack.length - 1; i >= 0; i--) {
      const s = stack[i];
      if (s.skip) return;
      if (tags.includes(s.tag)) { for (const c of stack.splice(i).reverse()) onClosed(c); return; }
      if (boundary.includes(s.tag)) return;
      if (stopAtBlock && (BLOCK.has(s.tag) || ["form", "table", "td", "th", "li", "pre"].includes(s.tag))) return;
    }
  }

  const head = [];
  if (!hasH1 && title) head.push(`# ${title}`);
  const summary = description ? `요약: ${description}` : "";
  let blocks = out;
  const h1Index = out.findIndex((b) => b.startsWith("# "));
  if (summary) {
    if (hasH1 && h1Index !== -1) blocks = [...out.slice(0, h1Index + 1), summary, ...out.slice(h1Index + 1)];
    else head.push(summary);
  }
  return [...head, ...blocks].join("\n\n").replace(/\n{3,}/g, "\n\n") + "\n";
}

/**
 * 닫는 태그 처리. 같은 태그가 스택에 있으면 거기까지 닫되,
 * **그 사이에 건너뛰는 요소가 끼어 있으면 닫지 않는다** (숨긴 요소는 자기 닫는 태그로만 끝난다).
 */
function closeTag(stack, tag) {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i].tag === tag) return stack.splice(i);
    if (stack[i].skip) return [];
  }
  return [];
}

function dropHead(stack) {
  const i = stack.findIndex((s) => s.tag === "head");
  if (i !== -1) stack.splice(i);
}

function addField(forms, attrs) {
  const f = forms[forms.length - 1];
  const name = (attrs.get("name") ?? "").trim();
  const type = (attrs.get("type") ?? "").trim().toLowerCase();
  if (!f || !name || ["hidden", "submit", "button", "image", "reset", "password"].includes(type)) return;
  f.fields.push({ name: oneLine(name), required: attrs.has("required") });
}

/** http(s)·mailto·tel과 상대 주소만 남긴다. javascript:, data:, vbscript: 등은 버린다(null). */
export function safeUrl(raw) {
  // 브라우저처럼 제어 문자와 공백을 걷어 낸 뒤 스킴을 본다 ("java\tscript:" 우회 차단)
  const url = (raw ?? "").replace(/[\u0000-\u0020\u007f-\u009f\u2028\u2029]/g, "");
  if (!url) return null;
  const scheme = /^([a-zA-Z][a-zA-Z0-9+.-]*):/.exec(url)?.[1]?.toLowerCase();
  if (scheme && !["http", "https", "mailto", "tel"].includes(scheme)) return null;
  return url.replace(/[()<>]/g, encodeURIComponent);
}

function oneLine(s) { return s.replace(/\s+/g, " ").trim(); }

function decode(s) {
  const cp = (n) => (Number.isInteger(n) && n > 0 && n <= 0x10ffff && !(n >= 0xd800 && n <= 0xdfff) ? String.fromCodePoint(n) : "\ufffd");
  return s
    .replace(/&nbsp;/g, " ").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#0*39;|&apos;/g, "'")
    .replace(/&#(\d{1,8});/g, (_, n) => cp(Number(n)))
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, n) => cp(parseInt(n, 16)))
    .replace(/&amp;/g, "&");
}

function walk(dir, found = []) {
  for (const name of readdirSync(dir)) {
    if (name === "node_modules" || name.startsWith(".")) continue;
    const p = join(dir, name);
    const st = lstatSync(p);            // 심볼릭 링크는 따라가지 않는다 (순환 방지)
    if (st.isSymbolicLink()) continue;
    if (st.isDirectory()) walk(p, found);
    else if (extname(name).toLowerCase() === ".html") found.push(p);
  }
  return found;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const target = process.argv[2];
  if (!target) { console.error("사용법: node html-to-md.mjs <사이트 폴더 | file.html> [--stdout]"); process.exit(1); }
  const files = lstatSync(target).isDirectory() ? walk(target) : [target];
  for (const f of files) {
    const md = htmlToMarkdown(readFileSync(f, "utf8"));
    if (process.argv.includes("--stdout")) { process.stdout.write(md); continue; }
    const outPath = f.replace(/\.html$/i, ".md");
    writeFileSync(outPath, md);
    const hb = Buffer.byteLength(readFileSync(f)), mb = Buffer.byteLength(md);
    console.log(`${outPath}  ${hb} → ${mb} 바이트 (${hb ? (100 * (1 - mb / hb)).toFixed(0) : 0}% 감소)`);
  }
}
