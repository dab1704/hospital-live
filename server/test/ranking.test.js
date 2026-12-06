/** Run with: npm test */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findArea, findPatientType } from '../../client/src/shared/constants.js';
import { rankHospitals, freshness } from '../../client/src/shared/ranking.js';
import { createHospitals } from '../../client/src/shared/seed-hospitals.js';

const now = Date.now();
const rank = (patientKey, areaKey = 'wf') =>
  rankHospitals({
    hospitals: createHospitals(now),
    patient: findPatientType(patientKey),
    pickup: findArea(areaKey),
    now,
  });

test('a stroke patient is never sent to a hospital without a stroke unit', () => {
  const { eligible, excluded } = rank('stroke');
  assert.ok(eligible.every((e) => e.hospital.specialties.includes('stroke')));
  const vydehi = excluded.find((e) => e.hospital.id === 'vyd');
  assert.equal(vydehi.reason, 'not equipped for stroke');
});

test('hospitals diverting a specialty are skipped', () => {
  const { excluded } = rank('trauma');
  assert.equal(excluded.find((e) => e.hospital.id === 'for').reason, 'diverting trauma cases');
});

test('results are sorted best first and the best match is 100', () => {
  const { eligible } = rank('cardiac');
  assert.equal(eligible[0].match, 100);
  for (let i = 1; i < eligible.length; i++) assert.ok(eligible[i - 1].score >= eligible[i].score);
});

test('freshness drops for old data but never below 0.35', () => {
  assert.equal(freshness({ updatedAt: now - 5 * 60_000 }, now), 1);
  assert.ok(freshness({ updatedAt: now - 60 * 60_000 }, now) < 1);
  assert.equal(freshness({ updatedAt: now - 600 * 60_000 }, now), 0.35);
});
