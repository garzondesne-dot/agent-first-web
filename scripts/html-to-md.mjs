#!/usr/bin/env node
// 로더가 없는 정적 사이트용: HTML 파일에서 페이지 모델을 뽑아 .md 쌍둥이를 만든다 (빌드 때 한 번).
// 사용법: node scripts/html-to-md.mjs <html 파일> [--json] [--base https://host/] > out.md
//   폴더 통째로: node scripts/html-to-md.mjs --dir site/   → 각 a.html 옆에 a.md, index.html 옆에 index.md
// Node 22.18 이상 (TypeScript 를 그대로 읽음).
import { readFileSync, writeFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { extractPageModel } from "../reference-impl/core/extract.ts";
import { toMarkdown } from "../reference-impl/core/markdown.ts";

const args = process.argv.slice(2);
const flag = (n) => { const i = args.indexOf(n); if (i === -1) return null; const v = args[i + 1]; args.splice(i, 2); return v; };
const asJson = args.includes("--json"); if (asJson) args.splice(args.indexOf("--json"), 1);
const base = flag("--base") ?? undefined;
const dir = flag("--dir");

const conv = (html) => { const m = extractPageModel(html, { baseUrl: base }); return asJson ? JSON.stringify(m, null, 1) + "\n" : toMarkdown(m); };

if (dir) {
  const walk = (d) => readdirSync(d).flatMap((f) => { const p = join(d, f); return statSync(p).isDirectory() ? walk(p) : [p]; });
  let n = 0;
  for (const f of walk(dir).filter((f) => f.endsWith(".html"))) {
    const out = f.replace(/\.html$/, asJson ? ".json" : ".md");
    writeFileSync(out, conv(readFileSync(f, "utf8")));
    n++;
  }
  console.error(`${n}개 만듦. 서버(또는 정적 호스팅)가 /a.md · /a(Accept: text/markdown) 에 이 파일을 주게 하고, HTML 응답에 Link 헤더를 붙이세요.`);
} else if (args[0]) {
  process.stdout.write(conv(readFileSync(args[0], "utf8")));
} else {
  console.error("사용법: node scripts/html-to-md.mjs <html 파일> [--json] [--base URL]  |  --dir <폴더>");
  process.exit(1);
}
