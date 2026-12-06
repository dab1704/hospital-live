/** Data access for pre-alerts (bed holds). In memory for now; see db/schema.sql. */
import { randomUUID } from 'node:crypto';

const alerts = new Map();

export const alertRepository = {
  async create(alert) {
    const record = { id: randomUUID(), status: 'pending', createdAt: Date.now(), ...alert };
    alerts.set(record.id, record);
    return record;
  },

  async findById(id) {
    return alerts.get(id) ?? null;
  },

  async findRecent(limit = 50) {
    return [...alerts.values()].sort((a, b) => b.createdAt - a.createdAt).slice(0, limit);
  },

  async update(id, changes) {
    const alert = alerts.get(id);
    if (!alert) return null;
    Object.assign(alert, changes);
    return alert;
  },
};
