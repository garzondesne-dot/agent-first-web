# 올리기 메모 (참조 구현은 TypeScript)

`reference-impl/core/`는 Web 표준 `Request`/`Response`만 쓰는 TypeScript 다. 런타임에 따라 이렇게 붙인다.

| 런타임 | 하는 법 |
|---|---|
| Node 22.18+ | `.ts`를 그대로 import (타입 지우기 내장). 시험: `node --test reference-impl/core/*.test.ts` |
| Cloudflare Workers (wrangler) | wrangler 가 TypeScript 를 묶어 준다. `import { negotiate } from "./core/negotiate.ts"` |
| Workers 를 API·대시보드로 직접 올릴 때 | 한 파일로 묶는다: `npx esbuild worker.ts --bundle --format=esm --charset=utf8 --outfile=dist/worker.js` (한국어를 `\uXXXX`로 바꾸지 않게 `--charset=utf8`) |
| Deno · Bun | `.ts` 그대로 |
| 정적 호스팅만 (서버 코드 없음) | 빌드 때 `node scripts/html-to-md.mjs --dir site/`로 `.md`를 만들어 같이 올린다. 이때 `Accept` 협상과 `Link` 헤더는 호스팅의 헤더 설정(예: `_headers` 파일)으로만 가능하다 |

HTML 문자열을 서버 코드에 묶어 넣을 때(esbuild `--loader:.html=text`) `<head>`에 `<link rel="alternate" type="text/markdown" href="….md">` 한 줄을 빌드 단계에서 넣으면 원본 HTML 을 고치지 않아도 된다.
