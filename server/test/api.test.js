/** Starts the API on a random port and checks the main endpoints. */
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createApp } from '../src/app.js';

let server;
let base;
before(async () => {
  server = http.createServer(createApp());
  await new Promise((resolve) => server.listen(0, resolve));
  base = `http://localhost:${server.address().port}/api`;
});
after(() => server.close());

const call = async (method, path, body) => {
  const response = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body && JSON.stringify(body),
  });
  return { status: response.status, body: await response.json() };
};

test('GET /hospitals lists all hospitals', async () => {
  const { status, body } = await call('GET', '/hospitals');
  assert.equal(status, 200);
  assert.equal(body.length, 13);
});

test('PATCH /hospitals/:id/beds updates counts and rejects bad input', async () => {
  const ok = await call('PATCH', '/hospitals/man/beds', { free: { icu: 3 }, source: 'Desk' });
  assert.equal(ok.status, 200);
  assert.equal(ok.body.free.icu, 3);
  const bad = await call('PATCH', '/hospitals/man/beds', { free: { icu: -1 } });
  assert.equal(bad.status, 400);
});

test('GET /hospitals/ranking ranks for a patient', async () => {
  const { status, body } = await call('GET', '/hospitals/ranking?patient=stroke&area=wf');
  assert.equal(status, 200);
  assert.ok(body.eligible.length > 0);
});

test('pre-alert can be created and answered once', async () => {
  const created = await call('POST', '/alerts', { hospitalId: 'stj', patient: 'cardiac', unit: 'KA-53-G-1087' });
  assert.equal(created.status, 201);
  const answered = await call('PATCH', `/alerts/${created.body.id}`, { accepted: false, reason: 'Cath lab busy' });
  assert.equal(answered.body.status, 'declined');
  const again = await call('PATCH', `/alerts/${created.body.id}`, { accepted: true });
  assert.equal(again.status, 409);
});

test('GET /info lists Wi-Fi addresses for pairing a phone', async () => {
  const { status, body } = await call('GET', '/info');
  assert.equal(status, 200);
  assert.ok(Array.isArray(body.lanUrls));
});
