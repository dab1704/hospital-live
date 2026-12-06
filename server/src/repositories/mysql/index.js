/** MySQL storage: opens a connection pool, creates the tables if needed, and builds the repositories. */
import mysql from 'mysql2/promise';
import { connectionOptions, prepareDatabase } from './setup.js';
import { createHospitalRepository } from './hospitals.js';
import { createAlertRepository } from './alerts.js';
import { createUserRepository } from './users.js';

export async function open(config) {
  await prepareDatabase(config);
  const pool = mysql.createPool({
    ...connectionOptions(config.db),
    database: config.db.database,
    connectionLimit: 10,
    decimalNumbers: true, // DECIMAL columns come back as numbers, not strings
  });

  /**
   * Run `work(connection)` inside a transaction: all of it is saved, or none.
   * Rows locked with SELECT ... FOR UPDATE stay locked until it ends, so
   * a second request touching the same rows waits its turn.
   */
  async function transaction(work) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      throw error;
    } finally {
      connection.release();
    }
  }

  const hospitals = createHospitalRepository(pool, transaction);
  return {
    hospitals,
    alerts: createAlertRepository(pool, transaction, hospitals),
    users: createUserRepository(pool),
    close: () => pool.end(),
  };
}
