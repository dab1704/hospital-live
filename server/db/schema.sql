-- HospitalLive database (MySQL 8).
--
-- The server creates these tables by itself on first start when DB_DRIVER=mysql,
-- and fills them with the sample hospitals and demo accounts (see db/setup.js).
-- `npm run db:reset` drops everything and starts again from the sample data.
--
-- Times are stored in UTC with millisecond precision: DATETIME(3).

-- Hospitals and when their counts were last confirmed by a person or feed.
CREATE TABLE IF NOT EXISTS hospitals (
  id           VARCHAR(8)   PRIMARY KEY,
  name         VARCHAR(120) NOT NULL,
  area         VARCHAR(80)  NOT NULL,
  type         ENUM('Govt', 'Private', 'Trust') NOT NULL,
  lat          DECIMAL(8,5) NOT NULL,
  lng          DECIMAL(8,5) NOT NULL,
  trust        DECIMAL(3,2) NOT NULL DEFAULT 0.90,   -- 0..1, lowered by "bed wasn't there" reports
  source       ENUM('HMS feed', 'Desk', 'Telegram', 'Manual') NOT NULL,
  updated_at   DATETIME(3)  NOT NULL                 -- set by the app, only when counts are confirmed
);

-- One row per hospital per bed type.
-- free_count is beds that are empty AND not held for an incoming ambulance.
CREATE TABLE IF NOT EXISTS bed_counts (
  hospital_id  VARCHAR(8) NOT NULL,
  bed_type     ENUM('icu', 'ven', 'o2', 'gen') NOT NULL,
  free_count   SMALLINT UNSIGNED NOT NULL,
  total_count  SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (hospital_id, bed_type),
  FOREIGN KEY (hospital_id) REFERENCES hospitals(id),
  CHECK (free_count <= total_count)
);

-- Which specialties each hospital offers, and whether it is diverting them right now.
CREATE TABLE IF NOT EXISTS hospital_specialties (
  hospital_id  VARCHAR(8) NOT NULL,
  specialty    ENUM('stroke', 'cardiac', 'trauma', 'burns', 'paeds', 'o2') NOT NULL,
  diverting    BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (hospital_id, specialty),
  FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
);

-- Login accounts. role decides what the account may do (see src/auth/roles.js).
CREATE TABLE IF NOT EXISTS users (
  id             INT AUTO_INCREMENT PRIMARY KEY,
  username       VARCHAR(40)  NOT NULL UNIQUE,
  name           VARCHAR(120) NOT NULL,
  password_hash  VARCHAR(200) NOT NULL,
  role           ENUM('crew', 'desk', 'command') NOT NULL,
  hospital_id    VARCHAR(8)   NULL,                 -- desk accounts: the hospital they run
  unit           VARCHAR(16)  NULL,                 -- crew accounts: the ambulance number plate
  FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
);

-- Pre-alerts. Creating one takes a bed out of free_count (a "hold");
-- declined, cancelled and expired alerts give it back.
--
--   pending ─accept─▶ accepted ─arrived─▶ used
--      │                 ├─bed missing─▶ missing
--      ├─decline─▶ declined
--      └──────────────── cancel / 15 min pass ─▶ cancelled / expired
CREATE TABLE IF NOT EXISTS alerts (
  id           CHAR(36)    PRIMARY KEY,
  hospital_id  VARCHAR(8)  NOT NULL,
  patient      VARCHAR(16) NOT NULL,
  bed_type     ENUM('icu', 'ven', 'o2', 'gen') NOT NULL,
  unit         VARCHAR(16) NOT NULL,              -- ambulance number plate
  pickup       VARCHAR(8)  NULL,
  eta_minutes  SMALLINT UNSIGNED NULL,
  client_id    VARCHAR(16) NULL,                  -- which browser tab sent it
  status       ENUM('pending', 'accepted', 'declined', 'cancelled', 'expired', 'used', 'missing')
               NOT NULL DEFAULT 'pending',
  reason       VARCHAR(200) NULL,
  hold_until   DATETIME(3)  NOT NULL,
  created_at   DATETIME(3)  NOT NULL,
  answered_at  DATETIME(3)  NULL,
  FOREIGN KEY (hospital_id) REFERENCES hospitals(id),
  INDEX idx_alerts_status_hold (status, hold_until), -- finds expired holds quickly
  INDEX idx_alerts_unit_time (unit, created_at)      -- flags suspicious hold patterns
);

-- Every change to a free bed count, for audits.
CREATE TABLE IF NOT EXISTS bed_events (
  id           BIGINT AUTO_INCREMENT PRIMARY KEY,
  hospital_id  VARCHAR(8) NOT NULL,
  bed_type     ENUM('icu', 'ven', 'o2', 'gen') NOT NULL,
  change_by    SMALLINT NOT NULL,                 -- -1 admit or hold, +1 discharge or release
  reason       VARCHAR(40) NOT NULL,              -- 'Desk', 'Telegram', 'hold', 'release', ...
  alert_id     CHAR(36) NULL,
  created_at   DATETIME(3) NOT NULL,
  FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
);
