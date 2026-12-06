/**
 * Settings read from environment variables (or a .env file next to package.json),
 * with safe defaults for local development. See .env.example.
 */
import { existsSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const here = path.dirname(fileURLToPath(import.meta.url));
const envFile = path.resolve(here, '../.env');
if (existsSync(envFile) && !process.env.NODE_TEST_CONTEXT) process.loadEnvFile(envFile);

const env = process.env;

export const config = {
  port: Number(env.PORT) || 3000,
  /** The browser app the server hosts at http://localhost:PORT/ */
  clientDir: path.resolve(here, '../../client'),

  db: {
    /** 'mysql' for the real database, 'memory' to run with no database installed (data resets on restart) */
    driver: env.DB_DRIVER || 'memory',
    host: env.MYSQL_HOST || 'localhost',
    port: Number(env.MYSQL_PORT) || 3306,
    user: env.MYSQL_USER || 'root',
    password: env.MYSQL_PASSWORD || '',
    database: env.MYSQL_DATABASE || 'hospital_live',
  },

  auth: {
    /** Signs login tokens. Without JWT_SECRET a random one is used and everyone is logged out on restart. */
    secret: env.JWT_SECRET || randomBytes(32).toString('hex'),
    tokenLifetime: '12h',
    /** Password for the seeded demo accounts. Prototype only. */
    demoPassword: env.DEMO_PASSWORD || 'hospitallive',
  },

  /** How often expired bed holds are released. */
  holdSweepMs: 30_000,
};
