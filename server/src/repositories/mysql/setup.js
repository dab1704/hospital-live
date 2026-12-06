/**
 * Creates the database and tables (db/schema.sql) if they don't exist,
 * then loads the sample hospitals and demo accounts into empty tables.
 * `reset: true` drops every table first (npm run db:reset).
 */
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import mysql from 'mysql2/promise';
import { createHospitals } from '../../../../client/src/shared/seed-hospitals.js';
import { hashPassword } from '../../auth/passwords.js';
import { demoUsers } from '../demo-users.js';

const SCHEMA_FILE = fileURLToPath(new URL('../../../db/schema.sql', import.meta.url));
const TABLES_CHILD_FIRST = ['bed_events', 'alerts', 'users', 'hospital_specialties', 'bed_counts', 'hospitals'];

/**
 * Connection settings shared by the pool and the setup connection.
 * MySQL 8 logs in with a key it sends over the connection. Fetching that key
 * is only safe when nobody can sit in between, so we allow it for a database
 * on this same computer and require TLS (MYSQL_SSL=true) anywhere else.
 */
export function connectionOptions({ host, port, user, password }) {
  const local = ['localhost', '127.0.0.1', '::1'].includes(host);
  return {
    host,
    port,
    user,
    password,
    timezone: 'Z', // every DATETIME is UTC
    allowPublicKeyRetrieval: local,
    ssl: process.env.MYSQL_SSL === 'true' ? {} : undefined,
  };
}

export async function prepareDatabase(config, { reset = false } = {}) {
  const { database } = config.db;
  const connection = await mysql.createConnection({ ...connectionOptions(config.db), multipleStatements: true });
  try {
    await connection.query(`CREATE DATABASE IF NOT EXISTS \`${database}\``);
    await connection.changeUser({ database });
    if (reset) await connection.query(TABLES_CHILD_FIRST.map((table) => `DROP TABLE IF EXISTS ${table};`).join('\n'));
    await connection.query(await readFile(SCHEMA_FILE, 'utf8'));

    const [[{ count }]] = await connection.query('SELECT COUNT(*) AS count FROM hospitals');
    if (count === 0) await seed(connection, config);
  } finally {
    await connection.end();
  }
}

async function seed(connection, config) {
  for (const h of createHospitals()) {
    await connection.query(
      'INSERT INTO hospitals (id, name, area, type, lat, lng, trust, source, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
      [h.id, h.name, h.area, h.type, h.lat, h.lng, h.trust, h.source, new Date(h.updatedAt)],
    );
    for (const bed of Object.keys(h.free)) {
      await connection.query(
        'INSERT INTO bed_counts (hospital_id, bed_type, free_count, total_count) VALUES (?, ?, ?, ?)',
        [h.id, bed, h.free[bed], h.total[bed]],
      );
    }
    for (const specialty of h.specialties) {
      await connection.query('INSERT INTO hospital_specialties (hospital_id, specialty, diverting) VALUES (?, ?, ?)', [
        h.id,
        specialty,
        h.diverting.includes(specialty),
      ]);
    }
  }
  for (const user of demoUsers()) {
    await connection.query(
      'INSERT INTO users (username, name, password_hash, role, hospital_id, unit) VALUES (?, ?, ?, ?, ?, ?)',
      [
        user.username,
        user.name,
        await hashPassword(config.auth.demoPassword),
        user.role,
        user.hospitalId ?? null,
        user.unit ?? null,
      ],
    );
  }
}
