/**
 * The ranking engine: which hospital should this ambulance go to?
 *
 * Score = bedScore × freshness × trust × driveTimeFactor
 *   bedScore        more free beds is better, capped at 3
 *   freshness       1.0 for data under 15 min old, falling to 0.35 by ~100 min
 *   trust           0..1, drops when crews report a bed that wasn't there
 *   driveTimeFactor 25 / (minutes + 25), so 25 minutes away halves the score
 */
import { BED_TYPES, SPECIALTIES, STALE_AFTER_MINUTES } from './constants.js';
import { distanceKm, driveMinutes } from './geo.js';

export const minutesSinceUpdate = (hospital, now = Date.now()) => (now - hospital.updatedAt) / 60_000;

export const isStale = (hospital, now = Date.now()) => minutesSinceUpdate(hospital, now) > STALE_AFTER_MINUTES;

export function freshness(hospital, now = Date.now()) {
  const minutes = minutesSinceUpdate(hospital, now);
  if (minutes <= 15) return 1;
  return Math.max(0.35, 1 - (minutes - 15) / 90);
}

/** Why a hospital can't take this patient, or null if it can. */
function exclusionReason(hospital, patient, trip) {
  const specialty = SPECIALTIES[patient.specialty].toLowerCase();
  const isCurrentTarget = trip?.hospitalId === hospital.id;
  if (!hospital.specialties.includes(patient.specialty)) return `not equipped for ${specialty}`;
  if (hospital.diverting.includes(patient.specialty)) return `diverting ${specialty} cases`;
  if (hospital.free[patient.bed] <= 0 && !isCurrentTarget) return `no ${BED_TYPES[patient.bed]} bed free`;
  if (trip?.triedHospitalIds.includes(hospital.id) && !isCurrentTarget) return 'declined this patient';
  return null;
}

/**
 * Rank every hospital for one patient.
 * @returns {{ eligible: Array, excluded: Array }} eligible is sorted best first;
 *          each entry is { hospital, reason, minutes, km, freeBeds, score, match }.
 */
export function rankHospitals({ hospitals, patient, pickup, night = false, trip = null, now = Date.now() }) {
  const eligible = [];
  const excluded = [];

  for (const hospital of hospitals) {
    const freeBeds = hospital.free[patient.bed];
    const minutes = driveMinutes(pickup, hospital, { night });
    const bedScore = 0.55 + 0.15 * Math.min(freeBeds, 3);
    const score = bedScore * freshness(hospital, now) * hospital.trust * (25 / (minutes + 25));
    const entry = {
      hospital,
      reason: exclusionReason(hospital, patient, trip),
      minutes,
      km: distanceKm(pickup, hospital),
      freeBeds,
      score,
    };
    (entry.reason ? excluded : eligible).push(entry);
  }

  eligible.sort((a, b) => b.score - a.score);
  const best = eligible[0]?.score || 1;
  for (const entry of eligible) entry.match = Math.round((entry.score / best) * 100);

  return { eligible, excluded };
}
