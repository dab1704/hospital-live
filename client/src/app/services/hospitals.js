/**
 * Everything a hospital desk can change: bed counts, "nothing changed",
 * and which specialties are diverting. Each change updates local state,
 * writes to the activity log, and (in live mode) tells the server.
 */
import { BED_TYPES, SPECIALTIES } from '../../shared/constants.js';
import { state, findHospital, notifyChange } from '../state.js';
import { logActivity } from './activity-log.js';
import { api } from './api.js';

function markUpdated(hospital, source) {
  hospital.updatedAt = Date.now();
  hospital.source = source;
  state.recentlyUpdated[hospital.id] = Date.now();
}

/** Change one bed count by +1 / -1 from the desk screen. */
export function stepBedCount(hospitalId, bed, delta) {
  const hospital = findHospital(hospitalId);
  hospital.free[bed] = clamp(hospital.free[bed] + delta, 0, hospital.total[bed]);
  markUpdated(hospital, 'Desk');
  logActivity(`Desk · ${hospital.name} set ${BED_TYPES[bed]} to ${hospital.free[bed]}`, 'desk');
  api.updateBeds(hospital.id, hospital.free, 'Desk');
  notifyChange();
}

/** Set a bed count to an exact number (used by the Telegram bot). */
export function setBedCount(hospitalId, bed, count, source) {
  const hospital = findHospital(hospitalId);
  hospital.free[bed] = clamp(count, 0, hospital.total[bed]);
  markUpdated(hospital, source);
  api.updateBeds(hospital.id, hospital.free, source);
  return hospital.free[bed];
}

/** "Nothing changed": refresh the timestamp so the data counts as fresh. */
export function confirmCounts(hospitalId, source) {
  const hospital = findHospital(hospitalId);
  markUpdated(hospital, source ?? (hospital.source === 'HMS feed' ? 'HMS feed' : 'Desk'));
  api.confirmCounts(hospital.id, hospital.source);
}

/** Start or stop diverting one specialty. Returns true if now diverting. */
export function setDiverting(hospitalId, specialty, diverting, source) {
  const hospital = findHospital(hospitalId);
  hospital.diverting = hospital.diverting.filter((item) => item !== specialty);
  if (diverting) hospital.diverting.push(specialty);
  markUpdated(hospital, source ?? hospital.source);
  api.setDiverting(hospital.id, hospital.diverting);
  return diverting;
}

export function toggleDiverting(hospitalId, specialty) {
  const hospital = findHospital(hospitalId);
  const nowDiverting = setDiverting(hospitalId, specialty, !hospital.diverting.includes(specialty));
  const action = nowDiverting ? 'diverting' : 'accepting';
  logActivity(
    `Desk · ${hospital.name} ${action} ${SPECIALTIES[specialty].toLowerCase()}`,
    nowDiverting ? 'flag' : 'desk',
  );
  notifyChange();
}

/** Lower trust after a crew reports the bed wasn't there. */
export function lowerTrust(hospitalId) {
  const hospital = findHospital(hospitalId);
  hospital.trust = Math.max(0.3, hospital.trust - 0.15);
  logActivity(
    `Crew report · bed not available at ${hospital.name} · trust now ${Math.round(hospital.trust * 100)}%`,
    'flag',
  );
}

/** Merge an update that arrived from the server over Socket.io. */
export function applyRemoteUpdate(remote) {
  const hospital = findHospital(remote.id);
  if (!hospital) return;
  Object.assign(hospital, remote);
  state.recentlyUpdated[hospital.id] = Date.now();
  notifyChange();
}

const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
