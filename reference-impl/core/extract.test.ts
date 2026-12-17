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
  assert.equal(m.actions!.length, 2, "POST 폼과 GET 검색 폼");
  const a = m.actions![0];
  assert.equal(a.href, "/rooms/hold");
  assert.equal(a.label, "오늘 스터디룸 점유하기");
  assert.deepEqual(a.fields.map((f) => f.name), ["csrf", "room", "memo"]);
  assert.equal(a.fields[0].value, "t", "hidden 칸은 고정 값으로 남는다");
  assert.deepEqual(a.fields[1].choices, ["r1", "r2"]);
  assert.equal(a.fields[1].required, true);
  assert.equal(a.fields[1].description, "방 · 보기 r1=1번; r2=2번");
  assert.equal(a.idempotencyHeader, false, "추출한 행동은 서버가 멱등 키를 지키는지 모른다");
  assert.equal(m.actions![1].method, "GET");
  assert.equal(m.actions![1].name, "get_search");
  const memo = a.fields[2];
  assert.match(memo.description!, /메모.*20자/);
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
  assert.match(md, /rooms_hold · 오늘 스터디룸 점유하기 · POST \/rooms\/hold · 필드 room \(r1\|r2\), memo\? · 고정 값 csrf=t\n/);
  assert.match(md, /get_search · 찾기 · GET \/search \(쿼리로\) · 필드 q\?/);
  assert.ok(!md.includes("Idempotency-Key"), "서버가 모르는 헤더는 적지 않는다");
});

test("toMarkdown: 브라우저 안에서만 도는 행동은 에이전트 경로 없음으로 적는다", () => {
  const md = toMarkdown({ title: "t", summary: "s", actions: [{ name: "make", label: "보고서 PDF 만들기", method: "POST", href: "/maker", fields: [], runsIn: "browser" }] });
  assert.match(md, /make · 보고서 PDF 만들기 · 사람 화면에서만 \(브라우저 안에서 계산, 에이전트 경로 없음\) · \/maker/);
  assert.ok(!md.includes("Idempotency-Key"));
});

const SHOP = `<html><head><title>가상 가게</title></head><body>
<p><a class="btn" href="/hotel/">숙소 보기</a></p><h2>항공권</h2><p>하루 3편</p>
<form method="get" action="/checkout"><input type="hidden" name="type" value="flight"><input type="hidden" name="seat" value="1A"><input type="hidden" name="seat" value="1B">
<label><input type="checkbox" name="extra" value="bag"> 짐</label><label><input type="checkbox" name="extra" value="meal"> 식사</label><button>좌석 선택 완료 · 결제로</button></form>
<form method="post" action="/checkout"><input type="hidden" name="nonce" value="n1"><input name="name" required>
<label><input type="radio" name="payment" value="card_ok" checked> 카드</label><button>52,000원 결제하기</button></form></body></html>`;

test("extract: GET 폼·hidden 묶음·체크박스 여러 개, 결제 단추는 사람 확인으로 멈춘다", () => {
  const m = extractPageModel(SHOP, { pageUrl: "https://x/checkout?type=flight" });
  const [go, pay] = m.actions!;
  assert.equal(go.method, "GET");
  assert.deepEqual(go.fields.filter((f) => f.value !== undefined).map((f) => `${f.name}=${f.value}`), ["type=flight", "seat=1A", "seat=1B"]);
  const extra = go.fields.find((f) => f.name === "extra")!;
  assert.equal(extra.multiple, true);
  assert.deepEqual(extra.choices, ["bag", "meal"]);
  assert.equal(go.needsHuman, undefined, "GET 은 멈추지 않는다");
  assert.equal(pay.needsHuman, true);
  assert.equal(pay.handoffUrl, "https://x/checkout?type=flight");
  const md = toMarkdown(m);
  assert.match(md, /get_checkout · 좌석 선택 완료 · 결제로 · GET \/checkout \(쿼리로\) · 필드 extra\[\]\? \(bag\|meal\) · 고정 값 type=flight, seat=1A, seat=1B/);
  assert.match(md, /checkout · 52,000원 결제하기 · ⛔ 사람 확인 필요: 에이전트는 이 요청을 보내지 말고 멈추세요\. 사용자에게 이 주소를 건네세요 https:\/\/x\/checkout\?type=flight/);
  assert.ok(!/nonce|card_ok/.test(md), "멈춘 행동의 필드는 적지 않는다");
  // 링크 하나로 된 문단은 다음 제목의 머리글로 옮기지 않는다
  assert.deepEqual(m.sections![0].blocks, [{ p: "숙소 보기" }]);
  assert.deepEqual(m.sections![1], { heading: "항공권", blocks: [{ p: "하루 3편" }] });
});

test("extract: 표 칸 안의 폼도 단추 글·보기를 챙긴다", () => {
  const m = extractPageModel(`<table><tr><th>상품</th><th>수량</th></tr><tr><td>머그</td><td><form method="post" action="/cart/update"><input type="hidden" name="option" value="navy">
<select name="qty"><option>1</option><option selected>2</option></select><button>변경</button></form></td></tr></table>`);
  const a = m.actions![0];
  assert.equal(a.label, "변경");
  assert.deepEqual(a.fields.find((f) => f.name === "qty")!.choices, ["1", "2"]);
  assert.deepEqual(m.tables![0].rows, [["머그", ""]], "단추 글·보기는 표 칸에 섞지 않는다");
});
