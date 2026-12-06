/** Hospitals in MySQL. A hospital is spread over three tables; `assemble` joins them back into one object. */

const SELECT_HOSPITALS = 'SELECT * FROM hospitals ORDER BY name';
const SELECT_BEDS = 'SELECT * FROM bed_counts';
const SELECT_SPECIALTIES = 'SELECT * FROM hospital_specialties ORDER BY specialty';

function assemble(hospitalRows, bedRows, specialtyRows) {
  return hospitalRows.map((row) => {
    const beds = bedRows.filter((bed) => bed.hospital_id === row.id);
    const specialties = specialtyRows.filter((s) => s.hospital_id === row.id);
    return {
      id: row.id,
      name: row.name,
      area: row.area,
      type: row.type,
      lat: row.lat,
      lng: row.lng,
      specialties: specialties.map((s) => s.specialty),
      diverting: specialties.filter((s) => s.diverting).map((s) => s.specialty),
      free: Object.fromEntries(beds.map((bed) => [bed.bed_type, bed.free_count])),
      total: Object.fromEntries(beds.map((bed) => [bed.bed_type, bed.total_count])),
      source: row.source,
      trust: row.trust,
      updatedAt: row.updated_at.getTime(),
    };
  });
}

export function createHospitalRepository(pool, transaction) {
  async function findAll(db = pool) {
    const [[hospitalRows], [bedRows], [specialtyRows]] = await Promise.all([
      db.query(SELECT_HOSPITALS),
      db.query(SELECT_BEDS),
      db.query(SELECT_SPECIALTIES),
    ]);
    return assemble(hospitalRows, bedRows, specialtyRows);
  }

  /** `db` can be a connection inside a transaction, so callers see their own uncommitted changes. */
  async function findById(id, db = pool) {
    const [hospitalRows] = await db.query('SELECT * FROM hospitals WHERE id = ?', [id]);
    if (hospitalRows.length === 0) return null;
    const [bedRows] = await db.query('SELECT * FROM bed_counts WHERE hospital_id = ?', [id]);
    const [specialtyRows] = await db.query('SELECT * FROM hospital_specialties WHERE hospital_id = ?', [id]);
    return assemble(hospitalRows, bedRows, specialtyRows)[0];
  }

  async function update(id, { free, source, diverting }) {
    return transaction(async (db) => {
      const now = new Date();
      if (free) {
        // lock the rows so a pre-alert can't take a bed half-way through the update
        const [current] = await db.query('SELECT * FROM bed_counts WHERE hospital_id = ? FOR UPDATE', [id]);
        for (const row of current) {
          const next = free[row.bed_type];
          if (next === undefined || next === row.free_count) continue;
          await db.query('UPDATE bed_counts SET free_count = ? WHERE hospital_id = ? AND bed_type = ?', [
            next,
            id,
            row.bed_type,
          ]);
          await db.query(
            'INSERT INTO bed_events (hospital_id, bed_type, change_by, reason, created_at) VALUES (?, ?, ?, ?, ?)',
            [id, row.bed_type, next - row.free_count, source ?? 'Desk', now],
          );
        }
      }
      if (diverting) {
        await db.query('UPDATE hospital_specialties SET diverting = (specialty IN (?)) WHERE hospital_id = ?', [
          diverting.length ? diverting : [''],
          id,
        ]);
      }
      await db.query('UPDATE hospitals SET updated_at = ?, source = COALESCE(?, source) WHERE id = ?', [
        now,
        source ?? null,
        id,
      ]);
      return findById(id, db);
    });
  }

  return { findAll, findById, update };
}
