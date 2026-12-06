/** Logging in, and each role only doing its own job. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

let api;
before(async () => (api = await startTestServer()));
after(() => api.stop());

test('login gives a token with the right role; a wrong password is refused', async () => {
  const good = await api.call('POST', '/auth/login', { username: 'desk-stj', password: 'hospitallive' });
  assert.equal(good.status, 200);
  assert.equal(good.body.user.role, 'desk');
  assert.equal(good.body.user.hospitalId, 'stj');
  assert.equal(good.body.user.passwordHash, undefined);

  const bad = await api.call('POST', '/auth/login', { username: 'desk-stj', password: 'guess' });
  assert.equal(bad.status, 401);
});

test('changing beds needs a login, and the desk of that hospital', async () => {
  const change = { free: { gen: 5 }, source: 'Desk' };
  assert.equal((await api.call('PATCH', '/hospitals/stj/beds', change)).status, 401);
  assert.equal((await api.call('PATCH', '/hospitals/stj/beds', change, await api.login('crew'))).status, 403);
  assert.equal((await api.call('PATCH', '/hospitals/stj/beds', change, await api.login('desk-man'))).status, 403);
  assert.equal((await api.call('PATCH', '/hospitals/stj/beds', change, await api.login('desk-stj'))).status, 200);
  assert.equal((await api.call('PATCH', '/hospitals/stj/beds', change, await api.login('command'))).status, 200);
});

test('only crews send pre-alerts; only the right desk answers them', async () => {
  const body = { hospitalId: 'stj', patient: 'cardiac' };
  assert.equal((await api.call('POST', '/alerts', body, await api.login('desk-stj'))).status, 403);

  const created = await api.call('POST', '/alerts', body, await api.login('crew'));
  assert.equal(created.status, 201);
  assert.equal(created.body.unit, 'KA-53-G-1087', 'the unit comes from the login, not the request');

  const path = `/alerts/${created.body.id}`;
  assert.equal((await api.call('PATCH', path, { accepted: true }, await api.login('command'))).status, 403);
  assert.equal((await api.call('PATCH', path, { accepted: true }, await api.login('desk-man'))).status, 403);
  assert.equal((await api.call('PATCH', path, { accepted: true }, await api.login('desk-stj'))).status, 200);
});

test('a crew can only close its own alerts', async () => {
  const created = await api.call('POST', '/alerts', { hospitalId: 'vic', patient: 'trauma' }, await api.login('crew'));
  const other = await api.call('POST', `/alerts/${created.body.id}/cancel`, {}, await api.login('crew2'));
  assert.equal(other.status, 403);
  const own = await api.call('POST', `/alerts/${created.body.id}/cancel`, {}, await api.login('crew'));
  assert.equal(own.status, 200);
  assert.equal(own.body.status, 'cancelled');
});

test('only the right desk can mark an alert as seen', async () => {
  const created = await api.call('POST', '/alerts', { hospitalId: 'nim', patient: 'stroke' }, await api.login('crew'));
  const path = `/alerts/${created.body.id}/seen`;
  assert.equal((await api.call('POST', path, {}, await api.login('desk-man'))).status, 403);
  const seen = await api.call('POST', path, {}, await api.login('desk-nim'));
  assert.equal(seen.status, 200);
  assert.ok(seen.body.seenAt);
});
