/**
 * In-memory storage. Everything is lost when the server stops.
 *
 * Why holdBed and transition are safe here without locks: Node runs our
 * JavaScript on one thread, and these functions check and change the data
 * with no `await` in between. A second request can only run before or after,
 * never in the middle. (The MySQL version needs real locks; see mysql/.)
 */
import { randomUUID } from 'node:crypto';
import { createHospitals } from '../../../../client/src/shared/seed-hospitals.js';
import { hashPassword } from '../../auth/passwords.js';
import { demoUsers } from '../demo-users.js';

export async function open(config) {
  const hospitalList = createHospitals();
  const alertMap = new Map();
  const userList = [];

  const findHospital = (id) => hospitalList.find((hospital) => hospital.id === id) ?? null;
  const copy = (value) => (value ? structuredClone(value) : null); // callers never share our objects
  const release = (hospital, bed) => {
    hospital.free[bed] = Math.min(hospital.total[bed], hospital.free[bed] + 1);
  };

  const hospitals = {
    async findAll() {
      return copy(hospitalList);
    },
    async findById(id) {
      return copy(findHospital(id));
    },
    async update(id, changes) {
      const hospital = findHospital(id);
      if (!hospital) return null;
      if (changes.free) hospital.free = { ...hospital.free, ...changes.free };
      if (changes.source) hospital.source = changes.source;
      if (changes.diverting) hospital.diverting = [...changes.diverting];
      hospital.updatedAt = Date.now();
      return copy(hospital);
    },
  };

  const alerts = {
    async findById(id) {
      return copy(alertMap.get(id));
    },
    async findRecent({ hospitalId, unit, limit = 50 } = {}) {
      return copy(
        [...alertMap.values()]
          .filter((alert) => (!hospitalId || alert.hospitalId === hospitalId) && (!unit || alert.unit === unit))
          .sort((a, b) => b.createdAt - a.createdAt)
          .slice(0, limit),
      );
    },
    async holdBed(fields) {
      const hospital = findHospital(fields.hospitalId);
      if (!hospital || hospital.free[fields.bed] < 1) return null;
      hospital.free[fields.bed] -= 1;
      const alert = {
        id: randomUUID(),
        status: 'pending',
        reason: null,
        createdAt: Date.now(),
        answeredAt: null,
        ...fields,
      };
      alertMap.set(alert.id, alert);
      return { alert: copy(alert), hospital: copy(hospital) };
    },
    async transition(id, { from, to, reason = null, releaseBed = false, trustPenalty = 0 }) {
      const alert = alertMap.get(id);
      if (!alert || !from.includes(alert.status)) return null;
      const hospital = findHospital(alert.hospitalId);
      Object.assign(alert, { status: to, reason: reason ?? alert.reason, answeredAt: Date.now() });
      if (releaseBed) release(hospital, alert.bed);
      if (trustPenalty) hospital.trust = Math.max(0.3, Number((hospital.trust - trustPenalty).toFixed(2)));
      return { alert: copy(alert), hospital: copy(hospital) };
    },
    async expireOverdue(now = Date.now()) {
      const overdue = [...alertMap.values()].filter(
        (alert) => ['pending', 'accepted'].includes(alert.status) && alert.holdUntil <= now,
      );
      const results = [];
      for (const alert of overdue) {
        const rule = { from: ['pending', 'accepted'], to: 'expired', reason: 'Hold ran out', releaseBed: true };
        const result = await this.transition(alert.id, rule);
        if (result) results.push(result);
      }
      return results;
    },
  };

  const users = {
    async findByUsername(username) {
      return copy(userList.find((user) => user.username === username));
    },
    async create(user) {
      const record = { id: userList.length + 1, hospitalId: null, unit: null, ...user };
      userList.push(record);
      return copy(record);
    },
    async count() {
      return userList.length;
    },
  };

  for (const user of demoUsers()) {
    await users.create({ ...user, passwordHash: await hashPassword(config.auth.demoPassword) });
  }

  return { hospitals, alerts, users, close: async () => {} };
}
