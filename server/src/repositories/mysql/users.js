/** Login accounts in MySQL. */

const toUser = (row) =>
  row && {
    id: row.id,
    username: row.username,
    name: row.name,
    passwordHash: row.password_hash,
    role: row.role,
    hospitalId: row.hospital_id,
    unit: row.unit,
  };

export function createUserRepository(pool) {
  return {
    async findByUsername(username) {
      const [rows] = await pool.query('SELECT * FROM users WHERE username = ?', [username]);
      return toUser(rows[0]) ?? null;
    },
    async create({ username, name, passwordHash, role, hospitalId = null, unit = null }) {
      const [result] = await pool.query(
        'INSERT INTO users (username, name, password_hash, role, hospital_id, unit) VALUES (?, ?, ?, ?, ?, ?)',
        [username, name, passwordHash, role, hospitalId, unit],
      );
      return { id: result.insertId, username, name, role, hospitalId, unit };
    },
    async count() {
      const [[{ count }]] = await pool.query('SELECT COUNT(*) AS count FROM users');
      return count;
    },
  };
}
