/**
 * Pretends to be the hospitals' own systems (HMS): every few seconds a
 * patient is admitted or discharged somewhere and a bed count moves by one.
 * In the real build these events arrive from each hospital's HMS feed.
 */
import { BED_TYPES } from '../../shared/constants.js';
import { state, notifyChange } from '../state.js';
import { logActivity } from './activity-log.js';

const EVENT_EVERY_MS = 4500;
const BEDS_BY_LIKELIHOOD = ['icu', 'o2', 'gen', 'gen', 'ven'];
const pick = (list) => list[Math.floor(Math.random() * list.length)];

function simulateOneEvent() {
  if (!state.simulationRunning) return;
  const candidates = state.hospitals.filter(
    (hospital) => hospital.source === 'HMS feed' && state.trip?.hospitalId !== hospital.id,
  );
  const hospital = pick(candidates);
  if (!hospital) return;

  const bed = pick(BEDS_BY_LIKELIHOOD);
  const isAdmit = Math.random() < 0.5;
  const next = hospital.free[bed] + (isAdmit ? -1 : 1);
  if (next < 0 || next > hospital.total[bed]) return;

  hospital.free[bed] = next;
  hospital.updatedAt = Date.now();
  state.recentlyUpdated[hospital.id] = Date.now();
  logActivity(`${isAdmit ? 'Admit' : 'Discharge'} · ${BED_TYPES[bed]} · ${hospital.name} · HMS feed`, 'adt');
  notifyChange();
}

export function startAdmitDischargeSimulator() {
  setInterval(simulateOneEvent, EVENT_EVERY_MS);
}
