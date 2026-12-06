/**
 * Bed holds: a pre-alert takes the bed, and the last bed can never be given
 * to two ambulances, even when their requests arrive at the same moment.
 */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';
import { releaseExpiredHolds } from '../src/services/hold-sweeper.js';

let api;
let crew;
let crew2;
let desk;
const icuAt = async (id) => (await api.call('GET', `/hospitals/${id}`)).body.free.icu;
const setIcu = (id, count) => api.call('PATCH', `/hospitals/${id}/beds`, { free: { icu: count } }, desk);

before(async () => {
  api = await startTestServer();
  [crew, crew2, desk] = await Promise.all([api.login('crew'), api.login('crew2'), api.login('command')]);
});
after(() => api.stop());

test('a pre-alert takes one bed; a decline gives it back', async () => {
  await setIcu('stj', 2);
  const created = await api.call('POST', '/alerts', { hospitalId: 'stj', patient: 'cardiac' }, crew);
  assert.equal(created.status, 201);
  assert.equal(await icuAt('stj'), 1);

  const stjDesk = await api.login('desk-stj');
  await api.call('PATCH', `/alerts/${created.body.id}`, { accepted: false, reason: 'Cath lab busy' }, stjDesk);
  assert.equal(await icuAt('stj'), 2);
});

test('two ambulances, one last ICU bed: exactly one gets it', async () => {
  await setIcu('stj', 1);
  const results = await Promise.all([
    api.call('POST', '/alerts', { hospitalId: 'stj', patient: 'cardiac' }, crew),
    api.call('POST', '/alerts', { hospitalId: 'stj', patient: 'cardiac' }, crew2),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [201, 409]);
  assert.match(results.find((r) => r.status === 409).body.error, /No ICU bed left/);
  assert.equal(await icuAt('stj'), 0);
});

test('ten requests at once for three beds: three holds, never below zero', async () => {
  await setIcu('man', 3);
  const results = await Promise.all(
    Array.from({ length: 10 }, (_, i) =>
      api.call('POST', '/alerts', { hospitalId: 'man', patient: 'stroke' }, i % 2 ? crew : crew2),
    ),
  );
  assert.equal(results.filter((r) => r.status === 201).length, 3);
  assert.equal(results.filter((r) => r.status === 409).length, 7);
  assert.equal(await icuAt('man'), 0);
});

test('the desk clicking Accept and Decline at the same time: only one counts', async () => {
  await setIcu('for', 2);
  const created = await api.call('POST', '/alerts', { hospitalId: 'for', patient: 'cardiac' }, crew);
  const forDesk = await api.login('desk-for');
  const path = `/alerts/${created.body.id}`;
  const results = await Promise.all([
    api.call('PATCH', path, { accepted: true }, forDesk),
    api.call('PATCH', path, { accepted: false, reason: 'Full' }, forDesk),
  ]);
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409]);
  const winner = results.find((r) => r.status === 200).body.status;
  assert.equal(await icuAt('for'), winner === 'accepted' ? 1 : 2, 'the bed is released only if declined');
});

test('arrival keeps the bed taken; an expired hold gives it back', async () => {
  await setIcu('vic', 2);
  const vicDesk = await api.login('desk-vic');
  const first = await api.call('POST', '/alerts', { hospitalId: 'vic', patient: 'trauma' }, crew);
  await api.call('PATCH', `/alerts/${first.body.id}`, { accepted: true }, vicDesk);
  const arrived = await api.call('POST', `/alerts/${first.body.id}/arrived`, {}, crew);
  assert.equal(arrived.body.status, 'used');

  await api.call('POST', '/alerts', { hospitalId: 'vic', patient: 'trauma' }, crew2);
  assert.equal(await icuAt('vic'), 0);
  const released = await releaseExpiredHolds(Date.now() + 16 * 60_000); // pretend 16 minutes passed
  assert.ok(released >= 1);
  assert.equal(await icuAt('vic'), 1, 'only the unused hold came back');
});

test('"bed missing" on arrival lowers the hospital trust score', async () => {
  await setIcu('bow', 1);
  const before = (await api.call('GET', '/hospitals/bow')).body.trust;
  const created = await api.call('POST', '/alerts', { hospitalId: 'bow', patient: 'trauma' }, crew);
  await api.call('PATCH', `/alerts/${created.body.id}`, { accepted: true }, await api.login('desk-bow'));
  const missing = await api.call('POST', `/alerts/${created.body.id}/bed-missing`, {}, crew);
  assert.equal(missing.body.status, 'missing');
  const after = (await api.call('GET', '/hospitals/bow')).body.trust;
  assert.ok(after < before);
});
