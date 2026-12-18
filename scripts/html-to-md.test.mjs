// 실행: node --test scripts/*.test.mjs
import { test } from "node:test";
import assert from "node:assert/strict";
import { htmlToMarkdown, safeUrl, PRIVATE_LINE } from "./html-to-md.mjs";

const page = `<!doctype html><html><head><title>모두의 수업 · 홈</title>
<meta name="description" content="고1 수학 차시팩을 만드는 곳입니다.">
<style>.x{color:red}</style><script>var secret = "<h1>스크립트 안</h1>";</script></head>
<body>
<nav><a href="/">홈</a><a href="/about">소개</a></nav>
<main>
  <h1>차시팩 <b>만들기</b></h1>
  <p>단원을 고르면 &amp; 학습지를 묶어 줍니다.<br>아래 <a href="/units">단원 목록</a>을 보세요.</p>
  <div data-agent="skip"><p>장식 문구</p></div>
  <ul><li>3단원 · 빈자리</li><li><a href="javascript:void(0)">열기</a></li></ul>
  <table><tr><th>단원</th><th>차시</th></tr><tr><td>집합</td><td>5</td></tr><tr><td>명제|조건</td></tr></table>
  <section data-agent="private"><h2>정답</h2><p>1번: ③</p></section>
  <div hidden>숨긴 글</div>
  <form method="post" action="/packs">
    <input type="hidden" name="csrf" value="t"><input name="unit" required>
    <select name="level"><option>기초</option></select>
    <button>3단원 차시팩 만들기</button>
  </form>
  <img src="a.png" alt="던전 지도">
</main>
<footer>저작권 안내</footer>
</body></html>`;

test("html-to-md: 본문만, 표·링크·폼, 건너뛰기와 비공개", () => {
  const md = htmlToMarkdown(page);
  assert.match(md, /^# 차시팩 \*\*만들기\*\*\n\n요약: 고1 수학 차시팩을 만드는 곳입니다\.\n/);
  assert.ok(md.includes("단원을 고르면 & 학습지를 묶어 줍니다. 아래 [단원 목록](/units)을 보세요."));
  assert.ok(md.includes("- 3단원 · 빈자리"));
  assert.ok(md.includes("- 열기") && !md.includes("javascript:"));
  assert.ok(md.includes("| 단원 | 차시 |\n|---|---|\n| 집합 | 5 |\n| 명제\\|조건 |  |"));
  assert.ok(md.includes("- 폼 · 3단원 차시팩 만들기 · POST /packs · 필드 unit, level?"), md);
  assert.ok(md.includes("[그림: 던전 지도]"));
  // 새면 안 되는 것
  for (const leak of ["장식 문구", "1번: ③", "정답", "숨긴 글", "저작권 안내", "소개", "스크립트 안", "color:red", "csrf"]) {
    assert.ok(!md.includes(leak), `새어 나옴: ${leak}`);
  }
  assert.equal(md.split(PRIVATE_LINE).length - 1, 1);
});

test("html-to-md: main과 h1이 없으면 body와 title을 쓴다", () => {
  const md = htmlToMarkdown(`<html><head><title>공지</title></head><body><p>내일 쉽니다.</p><p>닫는 태그 없는 문단<p>다음 문단</body></html>`);
  assert.equal(md, "# 공지\n\n내일 쉽니다.\n\n닫는 태그 없는 문단\n\n다음 문단\n");
});

test("html-to-md: 비공개 안에 중첩된 요소와 속성 안의 > 문자", () => {
  const md = htmlToMarkdown(`<main><h1>문항</h1><div data-agent="private"><div><p>비밀 <b>하나</b></p></div><p>비밀 둘</p></div><p title="a > b">공개 글</p></main>`);
  assert.ok(!md.includes("비밀"));
  assert.ok(md.includes("공개 글"));
});

// 2026-12-17 검증에서 나온 누출 사례. 하나라도 새면 실패한다.
const LEAKS = [
  ['main 자체가 private', `<main data-agent="private"><p>SECRET</p></main>`],
  ['속성값 대문자', `<main><div data-agent="PRIVATE"><p>SECRET</p></div><div aria-hidden="TRUE"><p>SECRET</p></div></main>`],
  ['앞 속성값 안의 가짜 속성', `<main><div title='x data-agent="public"' data-agent="private"><p>SECRET</p></div></main>`],
  ['따옴표 없는 값 안의 작은따옴표', `<main><div title=it's data-agent="private"><p>SECRET</p></div></main>`],
  ['void가 아닌 요소의 />', `<main><div data-agent="private" /><p>SECRET</p></div></main>`],
  ['/> 와 붙은 값', `<main><div data-agent="private" data-x=a/><p>SECRET</p></div></main>`],
  ['닫는 태그 순서 어긋남', `<main><div><section data-agent="private"><p>x</div><p>SECRET</p></section></main>`],
  ['빈 주석 <!-->', `<main><!--><div data-agent="private"><p>중간-->SECRET</p></div></main>`],
  ['속성 안의 주석 기호', `<main><p title="<!--">a</p><div data-agent="private"><span title="-->"></span><p>SECRET</p></div></main>`],
  ['private 안의 title', `<body><div data-agent="private"><title>SECRET</title></div><p>공개</p></body>`],
  ['script 안의 </div>', `<main><div><script>const s = "</div>SECRET";</script></div></main>`],
  ['style 안의 </div>', `<main><div><style>/* </div> */ .SECRET{}</style></div></main>`],
  ['script />', `<main><script src="a.js" />const SECRET = 123;</script><p>공개</p></main>`],
  ['script 안의 title', `<html><head><script>const x="<title>SECRET</title>";</script></head><body><p>공개</p></body></html>`],
  ['닫히지 않은 private', `<main><p>공개</p><div data-agent="private"><p>SECRET<p>SECRET</main><p>SECRET</p>`],
  ['hidden 속성', `<main><div hidden><p>SECRET</p></div><input type="hidden" name="k" value="SECRET"></main>`],
  ['textarea와 noscript', `<main><textarea name="t">SECRET</textarea><noscript><p>SECRET</div></p></noscript><p>공개</p></main>`],
  ['main 밖', `<body><p>SECRET</p><main><p>공개</p></main><p>SECRET</p></body>`],
  ['private 안의 표와 폼과 링크', `<main><div data-agent="private"><table><tr><td>SECRET</td></tr></table><form action="/SECRET"><input name="SECRET"><button>SECRET</button></form><a href="/SECRET">SECRET</a></div><p><a href="/ok">공개</a></p></main>`],
  ['숨긴 main은 main으로 치지 않는다', `<body><main hidden><p>SECRET</p></main><p>공개</p></body>`],
];
for (const [name, html] of LEAKS) {
  test(`누출 없음: ${name}`, () => {
    const md = htmlToMarkdown(html);
    assert.ok(!/SECRET/i.test(md), md);
  });
}

test("공개 글은 살아 있다 (지나치게 숨기지 않는다)", () => {
  assert.ok(htmlToMarkdown(`<html><head><title>T</title><body><p>공개</p></body></html>`).includes("공개")); // </head> 생략
  assert.ok(htmlToMarkdown(`<main><div class="not hidden"><p>공개</p></div></main>`).includes("공개"));
  const f = htmlToMarkdown(`<main><form method="post" action="/a"><input name="q" placeholder="not required"><button>보내기</button></form></main>`);
  assert.ok(f.includes("필드 q?"), f);
  assert.ok(htmlToMarkdown(`<main><p>a &#9999999999; b &#xD800; c</p></main>`).includes("a"));
});

test("safeUrl: 위험한 스킴은 버린다", () => {
  for (const bad of [" javascript:alert(1)", "\njavascript:alert(1)", "java\tscript:alert(1)", "JAVASCRIPT:alert(1)", "vbscript:x", "data:text/html,x", "file:///etc/passwd"]) {
    assert.equal(safeUrl(bad), null, bad);
  }
  assert.equal(safeUrl("/units"), "/units");
  assert.equal(safeUrl("https://a.kr/x?y=1"), "https://a.kr/x?y=1");
  assert.equal(safeUrl("mailto:a@b.kr"), "mailto:a@b.kr");
  const md = htmlToMarkdown(`<main><a href="&#10;javascript:alert(1)">열기</a> <a href="java&#9;script:alert(1)">둘</a><form action="javascript:alert(1)"><button>셋</button></form></main>`);
  assert.ok(!/script:/i.test(md), md);
});

test("닫는 태그가 빠진 표·폼, 중첩 표, 링크 안의 링크, pre", () => {
  const t = htmlToMarkdown(`<main><table><tr><td>A<td>B<tr><td>C<td>D</main>`);
  assert.ok(t.includes("| A | B |\n|---|---|\n| C | D |"), t);
  const nested = htmlToMarkdown(`<main><table><tr><td>바깥1</td><td><table><tr><td>안1</td><td>안2</td></tr></table></td></tr><tr><td>바깥2</td><td>끝</td></tr></table></main>`);
  assert.ok(nested.includes("바깥1") && nested.includes("안1 / 안2") && nested.includes("| 바깥2 | 끝 |"), nested);
  const f = htmlToMarkdown(`<main><form method="post" action="/x"><input name="a" required><button>보내기`);
  assert.ok(f.includes("- 폼 · 보내기 · POST /x · 필드 a"), f);
  const l = htmlToMarkdown(`<main><p><a href="/out">바깥 <a href="/in">안</a> 글</a></p></main>`);
  assert.ok(l.includes("바깥") && l.includes("안") && !l.includes("](/in)](") , l);
  const p = htmlToMarkdown(`<main><pre>줄1\n  줄2</pre><p>문장 <code>x = 1</code></p><td>표 밖 칸</td><button>밖 버튼</button></main>`);
  assert.ok(p.includes("\`\`\`\n줄1\n  줄2\n\`\`\`") && p.includes("\`x = 1\`") && p.includes("[버튼: 밖 버튼]"), p);
});
