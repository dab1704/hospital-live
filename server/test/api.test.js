/** The main endpoints, called over HTTP like the browser does. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startTestServer } from './helpers.js';

let api;
let desk; // token for Manipal's desk
before(async () => {
  api = await startTestServer();
  desk = await api.login('desk-man');
});
after(() => api.stop());

test('GET /hospitals lists all hospitals without logging in', async () => {
  const { status, body } = await api.call('GET', '/hospitals');
  assert.equal(status, 200);
  assert.equal(body.length, 13);
});

test('GET /hospitals/ranking ranks for a patient', async () => {
  const { status, body } = await api.call('GET', '/hospitals/ranking?patient=stroke&area=wf');
  assert.equal(status, 200);
  assert.ok(body.eligible.length > 0);
});

test('PATCH /hospitals/:id/beds updates counts and rejects bad input', async () => {
  const ok = await api.call('PATCH', '/hospitals/man/beds', { free: { icu: 3 }, source: 'Desk' }, desk);
  assert.equal(ok.status, 200);
  assert.equal(ok.body.free.icu, 3);
  const bad = await api.call('PATCH', '/hospitals/man/beds', { free: { icu: -1 } }, desk);
  assert.equal(bad.status, 400);
});

test('GET /info says where data is stored and that it is sample data', async () => {
  const { status, body } = await api.call('GET', '/info');
  assert.equal(status, 200);
  assert.ok(Array.isArray(body.lanUrls));
  assert.equal(body.sampleData, true);
});
