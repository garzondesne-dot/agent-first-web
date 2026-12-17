#!/usr/bin/env node
// HTML 대 .md 크기 비교. 사용법: node measure-tokens.mjs https://host/rooms/3 [https://host/other ...]
// 토큰 수는 추정치다. 실제 토크나이저로 잰 값으로 바꿔 기록할 것 (한국어는 글자 수 기준 추정이 크게 빗나간다).
// 추정: UTF-8 바이트 / 4 (상한 쪽 대략치). 실측 전 임시 값으로만 쓴다.

const argv = process.argv.slice(2);
const extra = {};
for (let i = 0; i < argv.length; i++) {
  if (argv[i] === "-H" || argv[i] === "--header") {
    const h = argv[i + 1] ?? "", c = h.indexOf(":");
    if (c > 0) extra[h.slice(0, c).trim().toLowerCase()] = h.slice(c + 1).trim();
    argv.splice(i, 2); i--;
  }
}
const urls = argv;
if (!urls.length) {
  console.error("사용법: node measure-tokens.mjs <페이지 URL> [...]");
  process.exit(1);
}

const enc = new TextEncoder();
const rows = [];
for (const u of urls) {
  const parsed = new URL(u);
  parsed.pathname = (parsed.pathname.replace(/\/$/, "") || "/index") + ".md"; // "/" → "/index.md"
  const mdUrl = parsed.toString();
  const [html, md] = await Promise.all([fetchText(u, "text/html"), fetchText(mdUrl, "text/markdown")]);
  const hb = enc.encode(html).length;
  const mb = enc.encode(md).length;
  rows.push({
    page: u,
    html_bytes: hb,
    md_bytes: mb,
    html_tok_est: Math.round(hb / 4),
    md_tok_est: Math.round(mb / 4),
    reduction: hb ? `${(100 * (1 - mb / hb)).toFixed(1)}%` : "-",
    pass_70: hb ? (1 - mb / hb) >= 0.7 : false,
  });
}
console.table(rows);
const failed = rows.filter((r) => !r.pass_70);
if (failed.length) {
  console.log(`70% 기준 미달: ${failed.length}개`);
  process.exitCode = 2;
}

async function fetchText(url, accept) {
  const r = await fetch(url, { headers: { ...extra, accept }, redirect: "manual" });
  if (r.status === 401 || r.status === 403 || (r.status >= 300 && r.status < 400)) throw new Error(`${url} → ${r.status} (잠긴 사이트면 -H "cookie: …" 를 넣으세요)`);
  if (!r.ok) throw new Error(`${url} → ${r.status}`);
  return r.text();
}
