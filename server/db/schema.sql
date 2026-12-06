-- HospitalLive database (MySQL 8).
-- The server currently keeps data in memory (src/repositories/). To move to
-- MySQL, create these tables, load db/seed.sql, and rewrite the repository
-- functions with the `mysql2` package. Nothing else in the code changes.

CREATE DATABASE IF NOT EXISTS hospital_live;
USE hospital_live;

CREATE TABLE hospitals (
  id           VARCHAR(8)   PRIMARY KEY,
  name         VARCHAR(120) NOT NULL,
  area         VARCHAR(80)  NOT NULL,
  type         ENUM('Govt', 'Private', 'Trust') NOT NULL,
  lat          DECIMAL(8,5) NOT NULL,
  lng          DECIMAL(8,5) NOT NULL,
  trust        DECIMAL(3,2) NOT NULL DEFAULT 0.90,   -- 0..1, lowered by "bed wasn't there" reports
  source       ENUM('HMS feed', 'Desk', 'Telegram', 'Manual') NOT NULL,
  updated_at   TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
);

-- One row per hospital per bed type: free and total counts.
CREATE TABLE bed_counts (
  hospital_id  VARCHAR(8) NOT NULL,
  bed_type     ENUM('icu', 'ven', 'o2', 'gen') NOT NULL,
  free_count   SMALLINT UNSIGNED NOT NULL,
  total_count  SMALLINT UNSIGNED NOT NULL,
  PRIMARY KEY (hospital_id, bed_type),
  FOREIGN KEY (hospital_id) REFERENCES hospitals(id),
  CHECK (free_count <= total_count)
);

-- Which specialties each hospital offers, and whether it is diverting them right now.
CREATE TABLE hospital_specialties (
  hospital_id  VARCHAR(8) NOT NULL,
  specialty    ENUM('stroke', 'cardiac', 'trauma', 'burns', 'paeds', 'o2') NOT NULL,
  diverting    BOOLEAN NOT NULL DEFAULT FALSE,
  PRIMARY KEY (hospital_id, specialty),
  FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
);

-- Pre-alerts: an ambulance asks a hospital to hold a bed for 15 minutes.
CREATE TABLE alerts (
  id           CHAR(36)    PRIMARY KEY,
  hospital_id  VARCHAR(8)  NOT NULL,
  patient      VARCHAR(16) NOT NULL,
  unit         VARCHAR(16) NOT NULL,              -- ambulance number plate
  status       ENUM('pending', 'accepted', 'declined', 'expired', 'used') NOT NULL DEFAULT 'pending',
  reason       VARCHAR(200),
  hold_until   TIMESTAMP   NOT NULL,
  created_at   TIMESTAMP   NOT NULL DEFAULT CURRENT_TIMESTAMP,
  answered_at  TIMESTAMP   NULL,
  FOREIGN KEY (hospital_id) REFERENCES hospitals(id),
  INDEX idx_alerts_unit_time (unit, created_at)     -- used to flag suspicious hold patterns
);

-- Every change to a bed count, for the live feed and audits.
CREATE TABLE bed_events (
  id           BIGINT AUTO_INCREMENT PRIMARY KEY,
  hospital_id  VARCHAR(8) NOT NULL,
  bed_type     ENUM('icu', 'ven', 'o2', 'gen') NOT NULL,
  change_by    SMALLINT NOT NULL,                  -- -1 admit, +1 discharge, or a correction
  source       ENUM('HMS feed', 'Desk', 'Telegram', 'Manual') NOT NULL,
  created_at   TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (hospital_id) REFERENCES hospitals(id)
);
