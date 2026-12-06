/**
 * Data access for hospitals. Controllers only talk to this file, never to
 * storage directly, so switching from memory to MySQL means rewriting only
 * these functions (see server/db/schema.sql for the matching tables).
 *
 * Every function is async, exactly like a real database call would be.
 */
import { createHospitals } from '../../../client/src/shared/seed-hospitals.js';

const hospitals = createHospitals();

export const hospitalRepository = {
  async findAll() {
    return hospitals;
  },

  async findById(id) {
    return hospitals.find((hospital) => hospital.id === id) ?? null;
  },

  /** Merge `changes` into the hospital and stamp it as updated now. */
  async update(id, changes) {
    const hospital = await this.findById(id);
    if (!hospital) return null;
    Object.assign(hospital, changes, { updatedAt: Date.now() });
    return hospital;
  },
};
