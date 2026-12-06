/**
 * Starts the API on a random port for tests.
 * Runs on the in-memory store by default. To test against MySQL:
 *   DB_DRIVER=mysql MYSQL_DATABASE=hospital_live_test npm test
 * (the test database is wiped and re-seeded first).
 */
import http from 'node:http';
import { config } from '../src/config.js';
import { createApp } from '../src/app.js';
import { closeRepositories, openRepositories } from '../src/repositories/index.js';
import { prepareDatabase } from '../src/repositories/mysql/setup.js';

export async function startTestServer() {
  if (config.db.driver === 'mysql') await prepareDatabase(config, { reset: true });
  await openRepositories();
  const server = http.createServer(createApp());
  await new Promise((resolve) => server.listen(0, resolve));
  const base = `http://localhost:${server.address().port}/api`;

  /** call('POST', '/alerts', body, token) → { status, body } */
  const call = async (method, path, body, token) => {
    const headers = { 'Content-Type': 'application/json' };
    if (token) headers.Authorization = `Bearer ${token}`;
    const response = await fetch(base + path, { method, headers, body: body && JSON.stringify(body) });
    return { status: response.status, body: await response.json() };
  };

  const login = async (username) => {
    const { body } = await call('POST', '/auth/login', { username, password: config.auth.demoPassword });
    return body.token;
  };

  const stop = async () => {
    await new Promise((resolve) => server.close(resolve));
    await closeRepositories();
  };
  return { call, login, stop };
}
