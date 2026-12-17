// 실행: node --test reference-impl/core/
import { test } from "node:test";
import assert from "node:assert/strict";
import { extractPageModel } from "./extract.ts";
import { toMarkdown } from "./markdown.ts";

const PAGE = `<!DOCTYPE html><html lang="ko"><head><title>별빛 도서관 · 소개</title>
<meta name="description" content="동네 작은 도서관 소개 페이지입니다.">
<style>.x{color:red}</style><script>var notText = "<p>숨김</p>";</script></head>
<body><header><nav><a href="#top">처음</a><a href="/hours">여는 시간</a></nav></header>
<main><section class="hero"><p class="eyebrow">누구나 오는 곳</p><h1>책 한 권씩, <span class="g">동네가 자란다</span></h1>
<p class="lead">어린이 열람실과 &amp; 스터디룸이 있습니다.</p>
<div class="stage" aria-hidden="true"><p>꾸밈 글</p></div></section>
<section><h2>이용 순서</h2><ul class="steps"><li><b>회원증</b><span>처음 한 번 만듭니다.</span></li><li><b>대출</b><span>한 번에 5권.</span></li></ul>
<div class="card"><span>카드 안에 그냥 적힌 안내 글, 열람실에서는 조용히</span></div></section>
<section><h2>스터디룸</h2><table><caption>오늘 빈자리</caption><tr><th>방</th><th>상태</th></tr><tr><td>1번</td><td>빈자리</td></tr><tr><td>2번</td><td>점유됨</td></tr></table>
<form method="post" action="/rooms/hold"><input type="hidden" name="csrf" value="t"><label for="room">방</label>
<select id="room" name="room" required><option value="r1">1번</option><option value="r2">2번</option></select>
<label><span hidden>메모</span><input name="memo" maxlength="20" aria-label="메모"></label><button>오늘 스터디룸 점유하기</button></form>
<form method="get" action="/search"><input name="q"><button>찾기</button></form></section>
<div class="cards"><a class="card" href="/b/1"><span>1권</span><b>입문</b></a><a class="card" href="/b/2"><span>2권</span><b>심화</b></a></div><a class="btn" href="https://other.example/join">회원 가입 (다른 사이트)</a><a href="javascript:void 0">무시</a>
<img src="a.png" alt="도서관 사진"></main><footer>만든 곳: 별빛 팀</footer>
<script>document.write("x")</script></body></html>`;

test("extract: 제목·요약·구역·목록·표·링크·행동을 의미 태그로 뽑는다", () => {
  const m = extractPageModel(PAGE);
  assert.equal(m.title, "별빛 도서관 · 소개");
  assert.equal(m.summary, "동네 작은 도서관 소개 페이지입니다.");
  const h = m.sections!.map((s) => s.heading);
  assert.deepEqual(h.filter(Boolean), ["책 한 권씩, 동네가 자란다", "이용 순서", "스터디룸"]);
  const hero = m.sections!.find((s) => s.heading.startsWith("책"))!;
  assert.deepEqual(hero.blocks, [{ p: "누구나 오는 곳" }, { p: "어린이 열람실과 & 스터디룸이 있습니다." }], "제목 위 짧은 머리글은 그 구역으로");
  const steps = m.sections!.find((s) => s.heading === "이용 순서")!;
  assert.deepEqual(steps.blocks, [{ list: ["회원증 처음 한 번 만듭니다.", "대출 한 번에 5권."] }, { p: "카드 안에 그냥 적힌 안내 글, 열람실에서는 조용히" }], "화면 순서 그대로, li 안의 칸은 한 항목");
  const all = JSON.stringify(m);
  assert.ok(!all.includes("꾸밈 글"), "aria-hidden 은 뺀다");
  assert.ok(!all.includes("숨김") && !all.includes("color:red") && !all.includes("document.write"), "script·style 은 뺀다");
  assert.deepEqual(m.tables, [{ caption: "오늘 빈자리", columns: ["방", "상태"], rows: [["1번", "빈자리"], ["2번", "점유됨"]] }]);
  assert.deepEqual(m.next!.map((l) => l.href), ["/hours", "/b/1", "/b/2", "https://other.example/join"]);
  assert.ok(JSON.stringify(m.sections).includes('{"p":"1권 입문"},{"p":"2권 심화"}'), "글 덩어리 밖 링크 카드는 하나씩");
  assert.equal(m.actions!.length, 1, "GET 폼은 행동이 아니다");
  const a = m.actions![0];
  assert.equal(a.href, "/rooms/hold");
  assert.equal(a.label, "오늘 스터디룸 점유하기");
  assert.deepEqual(a.fields.map((f) => f.name), ["room", "memo"], "hidden csrf 는 뺀다");
  assert.deepEqual(a.fields[0].choices, ["r1", "r2"]);
  assert.equal(a.fields[0].required, true);
  assert.equal(a.fields[0].description, "방");
  assert.match(a.fields[1].description!, /메모.*20자/);
  assert.ok(all.includes("만든 곳: 별빛 팀"));
  assert.ok(all.includes("도서관 사진"), "그림 alt 는 글로 남긴다");
});

test("extract → toMarkdown: HTML 보다 훨씬 작고 구역이 살아 있다", () => {
  const md = toMarkdown(extractPageModel(PAGE));
  assert.match(md, /^# 별빛 도서관 · 소개/);
  assert.match(md, /## 이용 순서\n\n- 회원증 처음 한 번 만듭니다\.\n- 대출 한 번에 5권\.\n\n카드 안에 그냥 적힌 안내 글, 열람실에서는 조용히/);
  assert.ok(!md.includes("처음 여는 시간"), "메뉴 글은 본문에 넣지 않는다");
  assert.ok(md.length < PAGE.length * 0.8);
  assert.match(md, /\*\*오늘 빈자리\*\*/);
  assert.match(md, /rooms_hold · 오늘 스터디룸 점유하기 · POST \/rooms\/hold · 필드 room \(r1\|r2\), memo\?/);
});

test("toMarkdown: 브라우저 안에서만 도는 행동은 에이전트 경로 없음으로 적는다", () => {
  const md = toMarkdown({ title: "t", summary: "s", actions: [{ name: "make", label: "보고서 PDF 만들기", method: "POST", href: "/maker", fields: [], runsIn: "browser" }] });
  assert.match(md, /make · 보고서 PDF 만들기 · 사람 화면에서만 \(브라우저 안에서 계산, 에이전트 경로 없음\) · \/maker/);
  assert.ok(!md.includes("Idempotency-Key"));
});
