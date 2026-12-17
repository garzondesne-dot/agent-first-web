// 실행: node --test scripts/
import { test } from "node:test";
import assert from "node:assert/strict";
import { checkSite, blocksAll, listedPaths } from "./check-site.mjs";

const ORIGIN = "https://t.example";
const res = (status, type, body = "") => new Response(body, { status, headers: type ? { "content-type": type } : {} });
const ERR = (code) => JSON.stringify({ code, reason: "r", recoverable: false, suggested_fix: "f" });
const ERR_MD = "# 오류\n\n- code: NOT_FOUND\n- reason: r\n- recoverable: false\n- suggested_fix: f\n";
const ENV = JSON.stringify({ summary: "s", data: {}, truncated: false, next: [] });

function site(routes) {
  return async (url) => {
    const u = new URL(url);
    const key = u.pathname + u.search;
    const hit = routes[key] ?? routes[u.pathname + "|*"];
    return hit ? hit() : routes["|404"](u);
  };
}

const GOOD_SKILL = `---
name: t
description: 시험 사이트
version: 0.2.0
updated: 2026-12-17
canonical: ${ORIGIN}/skill.md
---
# 안내
## 범위
### 다루지 않는 경로
- /shop (시험 마켓, 사람 전용)
## 페이지 목록
| 경로 | 내용 |
|---|---|
| / | 홈 |
| /about | 소개 |
`;

const good = site({
  "/skill.md": () => res(200, "text/markdown; charset=utf-8", GOOD_SKILL),
  "/robots.txt": () => res(200, "text/plain", "User-Agent: *\nAllow: /\n"),
  "/llms.txt": () => res(200, "text/plain", "# t\n- [안내](/skill.md)\n"),
  "/": () => res(200, "text/html", `<a href="/about">소개</a><a href="/shop/items">마켓</a>`),
  "/index.md": () => res(200, "text/markdown", "# 홈"),
  "/?format=json": () => res(200, "application/json", ENV),
  "/about": () => res(200, "text/html", "<p>소개</p>"),
  "/about.md": () => res(200, "text/markdown", "# 소개"),
  "/about?format=json": () => res(200, "application/json", ENV),
  "|404": (u) => (u.pathname.endsWith(".md") ? res(404, "text/markdown", ERR_MD) : res(404, "application/json", ERR("NOT_FOUND"))),
});

test("check-site: 문서와 실제가 맞는 사이트는 실패가 없다", async () => {
  const r = await checkSite(ORIGIN, good);
  assert.deepEqual(r.filter((x) => x.level === "fail"), []);
  assert.ok(r.some((x) => x.text.includes("/about.md → Markdown")));
});

test("check-site: 2026-12-17 피드백의 다섯 가지 어긋남을 모두 잡는다", async () => {
  const bad = site({
    "/skill.md": () => res(200, "text/markdown", "# 안내\n\n모든 페이지는 .md 를 붙이면 됩니다. 상태를 바꾸는 행동이 없습니다.\n\n## 페이지 목록\n- / 홈\n"),
    "/robots.txt": () => res(200, "text/plain", "User-agent: *\nContent-Signal: ai-input=no\nDisallow: /\n"),
    "/llms.txt": () => res(301, "", ""),
    "/": () => res(200, "text/html", `<a href="/shop">마켓</a>`),
    "/index.md": () => res(200, "text/markdown", "# 홈"),
    "/?format=json": () => res(200, "application/json", JSON.stringify({ summary: "s", data: { next: [], actions: [] }, truncated: false, next: [] })),
    "/shop": () => res(200, "text/html", `<form method="post" action="/shop/order"><button>주문</button></form>`),
    "/shop?format=json": () => res(200, "text/html", "<html>"),
    "|404": () => res(404, "text/markdown", "# 찾을 수 없음\n\n이유: 없는 주소"),
  });
  const fails = (await checkSite(ORIGIN, bad)).filter((x) => x.level !== "ok").map((x) => x.text).join("\n");
  for (const needle of [
    "version 가 없습니다", "「범위」 절이 없습니다",                    // 5. 버전·범위
    "「접근 조건」 절이 없습니다",                                      // 4. robots 와 싸움
    "/shop 는 홈에서 링크되어 있는데",                                  // 1. 문서에 없는 마켓
    "POST 폼이 있습니다",                                               // 1. "행동 없음"이 거짓
    "/shop?format=json 이 200 text/html",                               // 2. 조용한 HTML
    "JSON 오류 4필드", "4필드 줄이 없습니다",                         // 3. 오류 형식
    "next·actions 가 data 안에도", "/llms.txt 가 리다이렉트",            // 그다음 개선
  ]) assert.ok(fails.includes(needle), `못 잡음: ${needle}\n${fails}`);
});

test("check-site: robots 와 경로 뽑기", () => {
  assert.equal(blocksAll("User-agent: *\nDisallow: /\n"), true);
  assert.equal(blocksAll("User-agent: *\nDisallow: /\nAllow: /skill.md\n"), false);
  assert.equal(blocksAll("User-agent: GPTBot\nDisallow: /\n\nUser-agent: *\nDisallow: /settings/\n"), false);
  assert.deepEqual(listedPaths(GOOD_SKILL, ORIGIN), ["/", "/about"]);
  assert.deepEqual(listedPaths(`## 페이지 목록\n- ${ORIGIN}/a 와 /rooms/{id}, /b.md, https://other.example/x`, ORIGIN), ["/a"]);
});
