/**
 * Pre-alerts in MySQL, and the two operations that must never race:
 *
 * holdBed: one conditional UPDATE does the check and the change together:
 *     UPDATE bed_counts SET free_count = free_count - 1 WHERE ... AND free_count > 0
 *   MySQL locks the row while it runs. If two ambulances ask for the last ICU
 *   bed at the same moment, the second UPDATE waits, then sees free_count = 0
 *   and changes nothing (affectedRows = 0), so that request gets "no bed".
 *
 * transition: SELECT ... FOR UPDATE locks the alert row until the transaction
 *   ends, so if a desk clicks Accept on two screens at once, the second click
 *   waits, then sees the status is no longer 'pending' and is refused.
 */
import { randomUUID } from 'node:crypto';

const toAlert = (row) =>
  row && {
    id: row.id,
    hospitalId: row.hospital_id,
    patient: row.patient,
    bed: row.bed_type,
    unit: row.unit,
    pickup: row.pickup,
    etaMinutes: row.eta_minutes,
    clientId: row.client_id,
    status: row.status,
    reason: row.reason,
    holdUntil: row.hold_until.getTime(),
    createdAt: row.created_at.getTime(),
    answeredAt: row.answered_at?.getTime() ?? null,
  };

async function logBedEvent(db, { hospitalId, bed, change, reason, alertId }) {
  await db.query(
    'INSERT INTO bed_events (hospital_id, bed_type, change_by, reason, alert_id, created_at) VALUES (?, ?, ?, ?, ?, ?)',
    [hospitalId, bed, change, reason, alertId, new Date()],
  );
}

export function createAlertRepository(pool, transaction, hospitals) {
  async function findById(id, db = pool) {
    const [rows] = await db.query('SELECT * FROM alerts WHERE id = ?', [id]);
    return toAlert(rows[0]) ?? null;
  }

  async function findRecent({ hospitalId, unit, limit = 50 } = {}) {
    const [rows] = await pool.query(
      `SELECT * FROM alerts
        WHERE (? IS NULL OR hospital_id = ?) AND (? IS NULL OR unit = ?)
        ORDER BY created_at DESC LIMIT ?`,
      [hospitalId ?? null, hospitalId ?? null, unit ?? null, unit ?? null, limit],
    );
    return rows.map(toAlert);
  }

  async function holdBed({
    hospitalId,
    bed,
    patient,
    unit,
    pickup = null,
    etaMinutes = null,
    clientId = null,
    holdUntil,
  }) {
    return transaction(async (db) => {
      const [taken] = await db.query(
        'UPDATE bed_counts SET free_count = free_count - 1 WHERE hospital_id = ? AND bed_type = ? AND free_count > 0',
        [hospitalId, bed],
      );
      if (taken.affectedRows === 0) return null; // no free bed left: nothing to undo

      const id = randomUUID();
      await db.query(
        `INSERT INTO alerts (id, hospital_id, patient, bed_type, unit, pickup, eta_minutes, client_id, hold_until, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        [id, hospitalId, patient, bed, unit, pickup, etaMinutes, clientId, new Date(holdUntil), new Date()],
      );
      await logBedEvent(db, { hospitalId, bed, change: -1, reason: 'hold', alertId: id });
      return { alert: await findById(id, db), hospital: await hospitals.findById(hospitalId, db) };
    });
  }

  async function transition(id, { from, to, reason = null, releaseBed = false, trustPenalty = 0 }) {
    return transaction(async (db) => {
      const [rows] = await db.query('SELECT * FROM alerts WHERE id = ? FOR UPDATE', [id]);
      const alert = toAlert(rows[0]);
      if (!alert || !from.includes(alert.status)) return null;

      await db.query('UPDATE alerts SET status = ?, reason = COALESCE(?, reason), answered_at = ? WHERE id = ?', [
        to,
        reason,
        new Date(),
        id,
      ]);
      if (releaseBed) {
        await db.query(
          'UPDATE bed_counts SET free_count = LEAST(free_count + 1, total_count) WHERE hospital_id = ? AND bed_type = ?',
          [alert.hospitalId, alert.bed],
        );
        await logBedEvent(db, {
          hospitalId: alert.hospitalId,
          bed: alert.bed,
          change: 1,
          reason: 'release',
          alertId: id,
        });
      }
      if (trustPenalty) {
        await db.query('UPDATE hospitals SET trust = GREATEST(0.3, trust - ?) WHERE id = ?', [
          trustPenalty,
          alert.hospitalId,
        ]);
      }
      return { alert: await findById(id, db), hospital: await hospitals.findById(alert.hospitalId, db) };
    });
  }

  async function expireOverdue(now = Date.now()) {
    const [rows] = await pool.query(
      "SELECT id FROM alerts WHERE status IN ('pending', 'accepted') AND hold_until <= ?",
      [new Date(now)],
    );
    const results = [];
    for (const { id } of rows) {
      // transition() re-checks the status under a lock, so a desk answering right now is safe
      const result = await transition(id, {
        from: ['pending', 'accepted'],
        to: 'expired',
        reason: 'Hold ran out',
        releaseBed: true,
      });
      if (result) results.push(result);
    }
    return results;
  }

  return { findById, findRecent, holdBed, transition, expireOverdue };
}
