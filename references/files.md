# 결과물이 파일일 때 (PDF, zip, 이미지 …)

행동의 결과가 파일이면 JSON 봉투 안에 파일을 넣지 않는다(base64 금지: 토큰을 크게 쓴다). 봉투에는 **파일을 받을 주소**를 넣는다.

## 바로 만들어지는 파일
```http
POST /packs            (Bearer, Idempotency-Key, JSON)
→ 201 Created
Location: /packs/p_8f2
```
```json
{
  "summary": "3단원 5차시 팩을 만들었습니다. 학습지 PDF 1개와 전체 zip 1개가 있습니다.",
  "data": {
    "pack_id": "p_8f2",
    "files": [
      {"name": "3단원-학습지.pdf", "href": "/packs/p_8f2/files/worksheet.pdf",
       "media_type": "application/pdf", "bytes": 482113, "sha256": "…", "expires_at": null},
      {"name": "3단원-전체.zip", "href": "/packs/p_8f2/files/all.zip",
       "media_type": "application/zip", "bytes": 1930221, "sha256": "…", "expires_at": null}
    ]
  },
  "truncated": false,
  "next": [{"action": "view", "method": "GET", "href": "/packs/p_8f2.md"}]
}
```
- `files[]` 항목: `name`, `href`, `media_type`, `bytes`는 필수. `sha256`, `expires_at`, `auth`는 선택.
- 파일 받기(기본, `auth: "same"`): `href`는 **이 사이트의 주소**다. 행동과 같은 방법으로 인증한다(에이전트는 Bearer, 사람 브라우저는 쿠키. 둘을 함께 보내면 400). 서버는 파일마다 요청 주체가 그 파일의 주인인지 확인한다. 응답은 `Content-Type`, `Content-Length`, `Content-Disposition: attachment; filename*=UTF-8''…`, `Cache-Control: no-store`.
- **토큰은 이 사이트 주소로만 보낸다.** `href`가 다른 주소(스토리지의 서명된 임시 주소)면 항목에 `"auth": "none"`을 적고, 에이전트는 **Authorization 헤더 없이** 받는다. 다른 주소로 Bearer를 보내면 토큰이 새어 나간다. `/skill.md`에도 이 규칙을 적는다.
- 서명된 임시 주소를 쓸 때는 `expires_at`을 채우고, 유효 시간을 짧게(분 단위) 잡고, 만료되면 페이지 `.md`에서 새 주소를 받게 한다. 이 주소는 그 자체가 권한이므로 로그에 남기지 않는다. 가능하면 이 사이트 주소(`auth: "same"`)로 내려 주는 쪽을 쓴다.
- 페이지 `.md`에는 파일을 "## 파일" 절로 적는다: `- 3단원-학습지.pdf · application/pdf · 471 KB · /packs/p_8f2/files/worksheet.pdf`
- 사람 화면의 내려받기 링크도 같은 `href`를 쓴다(한 원천).

## 만드는 데 시간이 걸리는 파일
```http
POST /packs  → 202 Accepted
```
```json
{
  "summary": "팩을 만드는 중입니다. 보통 20초쯤 걸립니다.",
  "data": {"job_id": "j_19c", "status": "running", "poll_after_seconds": 5},
  "truncated": false,
  "next": [{"action": "status", "method": "GET", "href": "/jobs/j_19c.md"}]
}
```
- 상태 페이지(`/jobs/j_19c.md` 또는 `?format=json`)의 `status`: `running` → `done` | `failed`. `done`이면 위의 `files[]`가 들어 있다.
- 실패한 작업의 상태 조회는 **조회 자체는 성공**이므로 200과 정상 봉투를 쓰고, 실패 내용은 `data.error`에 오류 4필드로 넣는다:
  ```json
  {"summary": "팩 만들기에 실패했습니다.", "data": {"job_id": "j_19c", "status": "failed",
    "error": {"code": "JOB_FAILED", "reason": "…", "recoverable": true, "suggested_fix": "새 Idempotency-Key로 다시 요청하세요."}},
   "truncated": false, "next": []}
  ```
- 같은 `Idempotency-Key`로 다시 보내면 같은 `job_id`를 돌려준다(작업이 두 번 돌지 않는다).
- 승인 대기(202)와 헷갈리지 않게 `data.status`로 구분한다: 작업은 `running`, 승인은 `pending` + `approval_url`.

## 서버가 파일을 만들 수 없을 때
브라우저 기능으로만 만들어지는 파일이면 `files[]` 대신 딥링크를 돌려준다(`site-types.md` 2절 "가").
```json
{
  "summary": "팩 구성을 저장했습니다. 아래 주소를 열면 브라우저에서 PDF가 만들어집니다.",
  "data": {"pack_id": "p_8f2", "open_url": "https://make.example.kr/print?pack=p_8f2&auto=1"},
  "truncated": false,
  "next": []
}
```
에이전트는 `open_url`을 사용자에게 건넨다. `summary`에 "사람이 열어야 한다"는 사실을 적는다.

## 오류 코드
| 상황 | 상태 | code |
|---|---|---|
| 파일 주소 만료 | 410 | `FILE_EXPIRED` (`suggested_fix`: 페이지 `.md`를 다시 읽어 새 주소를 받는다) |
| 작업 실패 | 200 (상태 페이지) | 봉투의 `data.status: "failed"`, `data.error.code: "JOB_FAILED"` |
| 너무 큰 요청 | 413 | `TOO_LARGE` |
