#!/usr/bin/env node
// 문서와 실제의 일치 점검: /skill.md가 말한 것과 사이트가 실제로 하는 것을 대조한다. 의존성 없음.
// 사용법: node check-site.mjs https://example.kr
// 읽기 요청(GET)만 보낸다. 상태를 바꾸는 요청은 보내지 않는다. 실패(✖)가 하나라도 있으면 종료 코드 1.

import { pathToFileURL } from "node:url";

const MAX_PAGES = 20;
const ERROR_FIELDS = ["code", "reason", "recoverable", "suggested_fix"];
const ENVELOPE_FIELDS = ["summary", "data", "truncated", "next"];

/** @returns {Promise<{level:"ok"|"warn"|"fail", text:string}[]>} */
export async function checkSite(base, fetchImpl = fetch) {
  const origin = new URL(base).origin;
  const results = [];
  const ok = (text) => results.push({ level: "ok", text });
  const warn = (text) => results.push({ level: "warn", text });
  const fail = (text) => results.push({ level: "fail", text });
  const get = async (path, headers = {}) => {
    try {
      const res = await fetchImpl(new URL(path, origin), { redirect: "manual", headers: { "User-Agent": "agent-first-web-check", ...headers } });
      const type = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      const body = res.status >= 300 && res.status < 400 ? "" : await res.text();
      return { status: res.status, type, body, location: res.headers.get("location") };
    } catch (e) {
      return { status: 0, type: "", body: "", error: String(e?.message ?? e) };
    }
  };
  const json = (body) => { try { return JSON.parse(body); } catch { return undefined; } };

  // 1. 안내 문서
  const skill = await get("/skill.md");
  if (skill.status !== 200) { fail(`/skill.md 가 ${skill.status || skill.error} 입니다. 안내 문서가 없으면 나머지를 확인할 수 없습니다.`); return results; }
  if (skill.type === "text/markdown") ok("/skill.md 가 text/markdown 으로 옵니다.");
  else fail(`/skill.md 의 Content-Type 이 ${skill.type || "없음"} 입니다 (text/markdown 이어야 함).`);
  const front = /^---\r?\n([\s\S]*?)\r?\n---/.exec(skill.body)?.[1] ?? "";
  for (const key of ["name", "description", "version", "updated", "canonical"]) {
    if (new RegExp(`^${key}\\s*:\\s*\\S`, "m").test(front)) ok(`안내 문서 머리말에 ${key} 가 있습니다.`);
    else fail(`안내 문서 머리말(frontmatter)에 ${key} 가 없습니다.`);
  }
  const canonical = /^canonical\s*:\s*(\S+)/m.exec(front)?.[1];
  if (canonical && !canonical.startsWith(origin)) warn(`canonical(${canonical})이 점검한 주소(${origin})와 다릅니다.`);
  if (/^##\s*범위/m.test(skill.body)) ok("안내 문서에 「범위」 절이 있습니다.");
  else fail("안내 문서에 「범위」 절이 없습니다. 다루는 경로와 다루지 않는 경로를 적어야 합니다.");

  // 2. robots.txt 와의 관계
  const robots = await get("/robots.txt");
  if (robots.status === 200) {
    const blocked = blocksAll(robots.body);
    if (!blocked) ok("robots.txt 가 /skill.md 를 막지 않습니다.");
    else if (/^##\s*접근 조건/m.test(skill.body)) warn("robots.txt 가 전체를 막고 있습니다. 안내 문서의 「접근 조건」 절로 설명되어 있습니다.");
    else fail("robots.txt 가 전체를 막는데(Disallow: /) 안내 문서에 「접근 조건」 절이 없습니다. robots 를 지키는 에이전트는 이 문서를 읽으러 오지 않습니다.");
  } else warn(`/robots.txt 가 ${robots.status} 입니다.`);

  // 3. 안내 문서가 말한 페이지: .md 와 ?format=json 이 실제로 되는가
  const listed = listedPaths(skill.body, origin);
  if (!listed.length) warn("안내 문서에서 페이지 경로를 찾지 못했습니다. 「페이지 목록」 절에 경로를 적으세요.");
  for (const path of listed.slice(0, MAX_PAGES)) {
    const html = await get(path);
    if (html.status !== 200) { fail(`안내 문서에 있는 ${path} 가 ${html.status} 입니다.`); continue; }
    const md = await get(twin(path));
    if (md.status === 200 && md.type === "text/markdown") ok(`${twin(path)} → Markdown`);
    else fail(`${twin(path)} 가 ${md.status} ${md.type} 입니다. 안내 문서는 .md 를 붙이면 Markdown 이 온다고 했습니다.`);
    await checkJson(path, true);
  }

  // 4. 안내 문서에 없는 페이지: 홈에서 걸려 있는 같은 사이트 링크
  const home = await get("/");
  const linked = home.status === 200 ? htmlLinks(home.body, origin) : [];
  const unlisted = linked.filter((p) => !listed.includes(p) && !excluded(skill.body, p));
  let postForms = /<form\b[^>]*\bmethod\s*=\s*["']?post/i.test(home.body) ? ["/"] : [];
  for (const path of unlisted.slice(0, MAX_PAGES)) {
    fail(`${path} 는 홈에서 링크되어 있는데 안내 문서의 페이지 목록에도, 「다루지 않는 경로」에도 없습니다.`);
    const page = await get(path);
    if (/<form\b[^>]*\bmethod\s*=\s*["']?post/i.test(page.body)) postForms.push(path);
    await checkJson(path, false);
  }
  if (/행동 없음|상태를 바꾸는 행동이 없/.test(skill.body) && postForms.length) {
    fail(`안내 문서는 상태를 바꾸는 행동이 없다고 하는데 ${postForms.join(", ")} 에 POST 폼이 있습니다.`);
  }

  // 5. 오류 형식
  const missingJson = await get("/__agent_first_check__/none?format=json");
  const errJson = json(missingJson.body);
  if (missingJson.status === 404 && missingJson.type === "application/json" && errJson && ERROR_FIELDS.every((k) => k in errJson)) ok("없는 페이지 + ?format=json → 404 와 오류 4필드");
  else fail(`없는 페이지 + ?format=json 이 ${missingJson.status} ${missingJson.type} 입니다. 404 와 JSON 오류 4필드(${ERROR_FIELDS.join(", ")})여야 합니다.`);
  const missingMd = await get("/__agent_first_check__/none.md");
  if (missingMd.status === 404 && missingMd.type === "text/markdown" && ERROR_FIELDS.every((k) => new RegExp(`^- ${k}:`, "m").test(missingMd.body))) ok("없는 페이지 .md → 404 와 같은 이름의 오류 4필드");
  else fail(`없는 페이지 .md 가 ${missingMd.status} ${missingMd.type} 이거나 본문에 "- code:" 같은 4필드 줄이 없습니다. 오류 필드 이름은 형식이 달라도 같아야 합니다.`);

  // 6. llms.txt
  const llms = await get("/llms.txt");
  if (llms.status === 200 && /skill\.md/.test(llms.body)) ok("/llms.txt 가 색인이고 /skill.md 를 가리킵니다.");
  else if (llms.status >= 300 && llms.status < 400) warn("/llms.txt 가 리다이렉트입니다. 링크 목록을 담은 색인 파일로 두는 편이 관례에 맞습니다.");
  else warn(`/llms.txt 가 ${llms.status} 입니다.`);

  // 7. 발견 층: 화면으로 들어온 에이전트가 문서를 찾을 수 있는가 (references/discovery.md)
  if (home.status === 200) {
    const headLink = [...home.body.matchAll(/<link\b[^>]*>/gi)].some((m) => /\brel\s*=\s*["']?alternate/i.test(m[0]) && /\bhref\s*=\s*["'][^"']*skill\.md/i.test(m[0]));
    const textLink = /<a\b[^>]*\bhref\s*=\s*["'][^"']*(?:skill\.md|llms\.txt)/i.test(home.body);
    if (headLink && textLink) ok("첫 화면에 안내 문서로 가는 <link rel=\"alternate\"> 와 글자 링크가 둘 다 있습니다.");
    else if (headLink) warn("첫 화면에 안내 문서로 가는 글자 링크(<a href=\"/skill.md\">AI 에이전트용 안내</a>)가 없습니다. 화면을 보는 에이전트는 <head> 를 보지 못합니다.");
    else if (textLink) warn("첫 화면 <head> 에 <link rel=\"alternate\" type=\"text/markdown\" href=\"/skill.md\"> 가 없습니다.");
    else fail("첫 화면에 안내 문서로 가는 신호가 하나도 없습니다 (<head> 의 link 도, 글자 링크도 없음). 화면으로 들어온 에이전트는 /skill.md 를 읽지 않고 지나갑니다.");
  }
  if (robots.status === 200) {
    if (blocksPath(robots.body, "/skill.md") && !blocksAll(robots.body)) fail("robots.txt 의 Disallow 규칙에 /skill.md 가 걸립니다. Allow: /skill.md 를 적으세요.");
    if (llms.status === 200 && blocksPath(robots.body, "/llms.txt")) warn("robots.txt 의 Disallow 규칙에 /llms.txt 가 걸립니다. Allow: /llms.txt 를 적으세요.");
  }
  const lead = leadLines(skill.body, 5);
  const version = /^version\s*:\s*(\S+)/m.exec(front)?.[1];
  if (version && lead[0]?.includes(version)) ok("안내 문서 본문 첫 줄에 버전이 있습니다.");
  else warn("안내 문서 본문 첫 줄에 버전이 없습니다. 머리말을 읽지 않는 에이전트도 버전을 보게 첫 줄에 적으세요.");
  if (TRADE.test(skill.body)) {
    if (lead.some((l) => BOUNDARY.test(l))) ok("안내 문서 첫머리에 거래 경계(어디서 멈출지)가 있습니다.");
    else warn("안내 문서가 결제·주문을 다루는데 첫 다섯 줄 안에 경계 문장(예: \"결제하지 말고 견적 주소를 건네고 멈추세요\")이 없습니다. 끝까지 읽지 않으면 경계를 놓칩니다.");
    if (llms.status === 200 && !BOUNDARY.test(llms.body)) warn("/llms.txt 에 거래 경계 한 줄이 없습니다.");
  }

  return results;

  async function checkJson(path, mustWork) {
    const res = await get(path + (path.includes("?") ? "&" : "?") + "format=json");
    const body = json(res.body);
    if (res.status === 200 && res.type === "application/json" && body && ENVELOPE_FIELDS.every((k) => k in body)) {
      if (body.data && typeof body.data === "object" && ("next" in body.data || "actions" in body.data)) warn(`${path}?format=json: next·actions 가 data 안에도 있습니다. 최상위 한 곳에만 두세요.`);
      else ok(`${path}?format=json → 봉투 4필드`);
    } else if (res.status === 200 && res.type !== "application/json") {
      fail(`${path}?format=json 이 200 ${res.type || "형식 없음"} 으로 옵니다. JSON 을 달라고 했는데 조용히 다른 형식을 주면 안 됩니다 (JSON 을 주거나 406 오류 4필드).`);
    } else if (res.status === 406 && body && ERROR_FIELDS.every((k) => k in body)) {
      if (mustWork) fail(`${path}?format=json 이 406 입니다. 안내 문서의 페이지 목록에 있으면 JSON 이 와야 합니다.`); else ok(`${path}?format=json → 406 오류 4필드 (범위 밖 페이지)`);
    } else fail(`${path}?format=json 이 ${res.status} ${res.type} 입니다.`);
  }
}

/** robots.txt 에서 User-agent: * 묶음이 사이트 전체를 막는가 */
export function blocksAll(text) {
  let applies = false, lastWasAgent = false, blocked = false, allowSkill = false;
  for (const raw of text.split(/\r?\n/)) {
    const line = raw.replace(/#.*/, "").trim();
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(line);
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === "user-agent") { applies = lastWasAgent ? applies || value === "*" : value === "*"; lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (!applies) continue;
    if (key === "disallow" && value === "/") blocked = true;
    if (key === "allow" && (value === "/skill.md" || value === "/")) allowSkill = true;
  }
  return blocked && !allowSkill;
}

const TRADE = /결제|주문|예약/;
const BOUNDARY = /멈추|하지 마|하지 않|금지|stop/i;

/** robots.txt 의 User-agent: * 묶음에서 이 경로가 막히는가 (가장 긴 규칙이 이기고, 길이가 같으면 Allow) */
export function blocksPath(text, path) {
  let applies = false, lastWasAgent = false, best = { len: -1, allow: true };
  for (const raw of text.split(/\r?\n/)) {
    const m = /^([A-Za-z-]+)\s*:\s*(.*)$/.exec(raw.replace(/#.*/, "").trim());
    if (!m) continue;
    const key = m[1].toLowerCase(), value = m[2].trim();
    if (key === "user-agent") { applies = lastWasAgent ? applies || value === "*" : value === "*"; lastWasAgent = true; continue; }
    lastWasAgent = false;
    if (!applies || !value || (key !== "allow" && key !== "disallow") || /[*$]/.test(value)) continue;
    if (!path.startsWith(value)) continue;
    const allow = key === "allow";
    if (value.length > best.len || (value.length === best.len && allow)) best = { len: value.length, allow };
  }
  return !best.allow;
}

/** 머리말과 주석을 뺀 본문의 첫 n줄 (빈 줄 제외) */
export function leadLines(md, n) {
  return md.replace(/^---\r?\n[\s\S]*?\r?\n---/, "").replace(/<!--[\s\S]*?-->/g, "")
    .split(/\r?\n/).map((l) => l.trim()).filter(Boolean).slice(0, n);
}

/** 안내 문서의 「페이지 목록」 절(없으면 문서 전체)에서 이 사이트의 경로를 뽑는다. {틀} 이 든 경로와 파일은 뺀다. */
export function listedPaths(md, origin) {
  const section = /^##\s*페이지 목록[^\n]*\n([\s\S]*?)(?=^##\s|\s*$(?![\s\S]))/m.exec(md)?.[1] ?? md;
  const found = new Set();
  for (const m of section.matchAll(/(?:https?:\/\/[^\s)|`<>"']+|(?<![\w.:/])\/[^\s)|`<>"',]*)/g)) {
    let path = m[0];
    if (path.startsWith("http")) { if (!path.startsWith(origin)) continue; path = path.slice(origin.length) || "/"; }
    path = path.replace(/[.,;]+$/, "").replace(/\?.*$/, "");
    if (/[{}*]/.test(path) || /\.(md|txt|xml|json|pdf|zip|png|jpg|svg|css|js|ico)$/i.test(path)) continue;
    found.add(path);
  }
  return [...found];
}

function excluded(md, path) {
  const section = /^###?\s*다루지 않는[^\n]*\n([\s\S]*?)(?=^##|\s*$(?![\s\S]))/m.exec(md)?.[1] ?? "";
  return [...section.matchAll(/(?<![\w.:])\/[^\s)|`<>"',]*/g)].some((m) => {
    const prefix = m[0].replace(/\*$/, "");
    return path === prefix || path.startsWith(prefix.endsWith("/") ? prefix : prefix + "/");
  });
}

function htmlLinks(html, origin) {
  const found = new Set();
  for (const m of html.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"'#]+)/gi)) {
    let url;
    try { url = new URL(m[1], origin + "/"); } catch { continue; }
    if (url.origin !== origin || url.pathname === "/" || /\.[a-z0-9]{2,4}$/i.test(url.pathname)) continue;
    found.add(url.pathname);
  }
  return [...found];
}

function twin(path) { return path === "/" ? "/index.md" : path.replace(/\/$/, "") + ".md"; }

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const base = process.argv[2];
  if (!base) { console.error("사용법: node check-site.mjs https://example.kr"); process.exit(1); }
  const results = await checkSite(base);
  const mark = { ok: "✔", warn: "△", fail: "✖" };
  for (const r of results) console.log(`${mark[r.level]} ${r.text}`);
  const fails = results.filter((r) => r.level === "fail").length;
  console.log(`\n통과 ${results.filter((r) => r.level === "ok").length} · 주의 ${results.filter((r) => r.level === "warn").length} · 실패 ${fails}`);
  process.exit(fails ? 1 : 0);
}
