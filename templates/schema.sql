-- Agent-First 공통 테이블 (SQLite/PostgreSQL 공통에 가깝게 작성, 타입은 DB에 맞게 조정)
-- 도메인 테이블(rooms, slots 등)은 서비스마다 다르다. 아래 slots는 예시.

CREATE TABLE agent_tokens (
  id            TEXT PRIMARY KEY,           -- 공개 id (agt_xxx)
  user_id       TEXT NOT NULL,
  token_hash    TEXT NOT NULL UNIQUE,       -- 원문은 저장하지 않음
  label         TEXT NOT NULL,              -- 사람이 붙인 이름 ("내 비서")
  scopes        TEXT NOT NULL,              -- 공백 구분 (read hold confirm)
  expires_at    TIMESTAMP NOT NULL,
  revoked_at    TIMESTAMP,
  created_at    TIMESTAMP NOT NULL
);

CREATE TABLE idempotency_keys (
  principal       TEXT NOT NULL,            -- human:<user_id> | agent:<token_id>
  key             TEXT NOT NULL,
  method          TEXT NOT NULL,
  path            TEXT NOT NULL,
  body_hash       TEXT NOT NULL,
  status          TEXT NOT NULL CHECK (status IN ('in_progress','done')),
  locked_at       TIMESTAMP NOT NULL,       -- in_progress로 들어간 시각 (60초 넘으면 결과 불명)
  response_status INTEGER,
  response_headers TEXT,                    -- JSON: content-type, location, cache-control
  response_body   TEXT,
  created_at      TIMESTAMP NOT NULL,
  PRIMARY KEY (principal, key)
);

CREATE INDEX idempotency_keys_created ON idempotency_keys (created_at);   -- 24시간 지난 행 정리용

CREATE TABLE pending_actions (              -- 불변 레코드: payload_json, content_hash는 생성 후 수정 금지
  id            TEXT PRIMARY KEY,           -- 추측할 수 없는 무작위 값 (UUID v4). 순번 금지
  user_id       TEXT NOT NULL,
  requester     TEXT NOT NULL,              -- agent:<token_id>
  action        TEXT NOT NULL,
  payload_json  TEXT NOT NULL,
  content_hash  TEXT NOT NULL,
  amount        INTEGER,
  target        TEXT,
  status        TEXT NOT NULL CHECK (status IN ('pending','executing','done','failed','expired','rejected')),
  created_at    TIMESTAMP NOT NULL,
  expires_at    TIMESTAMP NOT NULL,
  executing_at  TIMESTAMP,                  -- 5분 넘게 executing이면 정리 작업이 결과를 조회해 맞춘다
  executed_at   TIMESTAMP,
  result_json   TEXT
);

CREATE INDEX pending_actions_status ON pending_actions (status, executing_at);  -- 멈춘 executing 행 정리용

-- 한 승인에 쓸 수 있는 challenge는 하나: 새로 만들기 전에 미사용 행을 지운다
CREATE TABLE approval_challenges (
  approval_id   TEXT NOT NULL REFERENCES pending_actions(id),
  challenge     TEXT NOT NULL,
  expires_at    TIMESTAMP NOT NULL,
  used_at       TIMESTAMP,
  PRIMARY KEY (approval_id, challenge)
);

CREATE TABLE passkeys (
  credential_id TEXT PRIMARY KEY,
  user_id       TEXT NOT NULL,
  public_key    BLOB NOT NULL,
  sign_count    INTEGER NOT NULL DEFAULT 0, -- 검증 성공 때마다 갱신
  transports    TEXT,                       -- JSON 배열 (internal, hybrid, usb ...). allowCredentials에 넣는다
  created_at    TIMESTAMP NOT NULL
);
CREATE INDEX passkeys_user ON passkeys (user_id);

CREATE TABLE usage_log (
  principal     TEXT NOT NULL,
  action        TEXT NOT NULL,              -- page:/rooms/3.md | action:hold
  bytes_out     INTEGER NOT NULL,
  status        INTEGER NOT NULL,
  at            TIMESTAMP NOT NULL
);
CREATE INDEX usage_log_principal_at ON usage_log (principal, at);

-- 예시 도메인
CREATE TABLE slots (
  id              TEXT PRIMARY KEY,
  room_id         TEXT NOT NULL,
  starts_at       TIMESTAMP NOT NULL,
  ends_at         TIMESTAMP NOT NULL,
  held_by         TEXT,                     -- principal
  hold_expires_at TIMESTAMP,
  version         INTEGER NOT NULL DEFAULT 1
);

-- 에이전트 결제 사전 한도 (references/payments.md 방식 나). 금액은 최소 화폐 단위 정수
CREATE TABLE payment_mandates (
  id                TEXT PRIMARY KEY,
  user_id           TEXT NOT NULL,
  token_id          TEXT NOT NULL,            -- 이 한도를 쓸 수 있는 에이전트 토큰 하나
  payment_method_id TEXT NOT NULL,            -- 결제 대행사가 준 토큰의 식별자. 카드 번호를 저장하지 않는다
  currency          TEXT NOT NULL,
  per_payment_max   INTEGER NOT NULL,
  period_max        INTEGER NOT NULL,
  period            TEXT NOT NULL,            -- day | week | month
  spent_in_period   INTEGER NOT NULL DEFAULT 0,
  period_started_at TIMESTAMP NOT NULL,
  allowed_actions   TEXT NOT NULL,            -- JSON 배열
  expires_at        TIMESTAMP NOT NULL,
  revoked_at        TIMESTAMP,
  created_at        TIMESTAMP NOT NULL        -- 만들 때 패스키 서명을 검증한다
);
CREATE INDEX payment_mandates_token ON payment_mandates (token_id);

CREATE TABLE quotes (
  id          TEXT PRIMARY KEY,
  principal   TEXT NOT NULL,
  payload     TEXT NOT NULL,                  -- 무엇을 얼마에: 정규화 JSON
  total       INTEGER NOT NULL,
  currency    TEXT NOT NULL,
  expires_at  TIMESTAMP NOT NULL,
  used_at     TIMESTAMP                       -- 견적은 한 번만 쓴다 (UPDATE ... WHERE used_at IS NULL)
);
