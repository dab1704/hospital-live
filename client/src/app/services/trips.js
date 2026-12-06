/**
 * The life of one ambulance trip:
 *
 *   alert ──accept──▶ enroute ──(drive)──▶ arrived
 *     │
 *     └─decline──▶ declined ──(1.8 s)──▶ alert at the next ranked hospital
 *
 * A pre-alert holds the bed for 15 minutes. If the desk doesn't answer within
 * 6 seconds (demo speed), it answers automatically based on free beds.
 */
import { BED_HOLD_MS, BED_TYPES } from '../../shared/constants.js';
import { state, findHospital, notifyChange } from '../state.js';
import { logActivity, logHold } from './activity-log.js';
import { lowerTrust } from './hospitals.js';
import { currentPatient, etaMinutes, rankForCurrentPatient } from './ranking-context.js';
import { api } from './api.js';

const AMBULANCE_UNIT = 'KA-53-G-1087';
const AUTO_ANSWER_MS = 6000;
const REROUTE_DELAY_MS = 1800;
const DRIVE_DURATION_MS = { normal: 30_000, demo: 9000 };

export function sendPreAlert(hospitalId, { autoAnswer = true, fast = false } = {}) {
  const hospital = findHospital(hospitalId);
  const patient = currentPatient();
  const previouslyTried = state.trip?.triedHospitalIds ?? [];

  state.trip = {
    hospitalId,
    status: 'alert',
    patient,
    triedHospitalIds: [...previouslyTried, hospitalId],
    holdUntil: Date.now() + BED_HOLD_MS,
    etaMinutes: etaMinutes(hospital),
    progress: 0,
    unit: AMBULANCE_UNIT,
    fast,
  };
  state.selectedHospitalId = hospitalId;
  state.deskHospitalId = hospitalId;

  logActivity(`Pre-alert · ${patient.label} patient → ${hospital.name} · ${AMBULANCE_UNIT}`, 'alert');
  logHold(`${AMBULANCE_UNIT} held ${BED_TYPES[patient.bed]} at ${hospital.name} · 15 min`);
  api.createAlert({ hospitalId, patient: patient.key, unit: AMBULANCE_UNIT }).then((saved) => {
    if (saved && state.trip?.hospitalId === hospitalId) state.trip.alertId = saved.id;
  });

  if (autoAnswer) {
    setTimeout(() => {
      const trip = state.trip;
      if (trip?.hospitalId === hospitalId && trip.status === 'alert') {
        answerPreAlert(findHospital(hospitalId).free[patient.bed] > 0, 'ICU bed taken by an internal transfer');
      }
    }, AUTO_ANSWER_MS);
  }
  notifyChange();
}

/** The hospital desk accepts or declines the current pre-alert. */
export function answerPreAlert(accepted, reason = 'No bed after all') {
  const trip = state.trip;
  if (!trip || trip.status !== 'alert') return;
  const hospital = findHospital(trip.hospitalId);
  if (trip.alertId) api.answerAlert(trip.alertId, accepted, accepted ? null : reason);

  if (accepted) {
    hospital.free[trip.patient.bed] = Math.max(0, hospital.free[trip.patient.bed] - 1);
    hospital.updatedAt = Date.now();
    trip.status = 'enroute';
    api.updateBeds(hospital.id, hospital.free, hospital.source);
    logActivity(`Accepted · ${hospital.name} is expecting a ${trip.patient.label.toLowerCase()} patient`, 'alert');
  } else {
    trip.status = 'declined';
    trip.declineReason = reason;
    logActivity(`Declined · ${hospital.name}: ${reason}`, 'flag');
    setTimeout(rerouteToNextHospital, REROUTE_DELAY_MS);
  }
  notifyChange();
}

/** Send a new pre-alert to the best hospital not tried yet. */
export function rerouteToNextHospital() {
  if (!state.trip) return;
  const next = rankForCurrentPatient().eligible.find(
    (entry) => !state.trip.triedHospitalIds.includes(entry.hospital.id),
  );
  if (next) sendPreAlert(next.hospital.id, { fast: state.trip.fast });
  else {
    state.trip = null;
    notifyChange();
  }
}

/** Crew arrived and found no bed: lower that hospital's trust and re-route. */
export function reportBedMissing() {
  const trip = state.trip;
  if (!trip) return;
  lowerTrust(trip.hospitalId);
  trip.status = 'alert';
  answerPreAlert(false, 'Crew reported no bed on arrival');
}

export function endTrip() {
  state.trip = null;
  notifyChange();
}

/** Move the ambulance along its route. Call every animation frame. Returns true if it arrived. */
export function advanceTrip(elapsedMs) {
  const trip = state.trip;
  if (!trip || trip.status !== 'enroute') return false;
  const duration = trip.fast ? DRIVE_DURATION_MS.demo : DRIVE_DURATION_MS.normal;
  trip.progress = Math.min(1, trip.progress + elapsedMs / duration);
  if (trip.progress < 1) return false;

  const hospital = findHospital(trip.hospitalId);
  trip.status = 'arrived';
  logActivity(`Arrived · handover at ${hospital.name}`, 'alert');
  logHold(`${trip.unit} hold at ${hospital.name} · used, patient admitted`);
  notifyChange();
  return true;
}

export const minutesLeft = (trip) => Math.max(1, Math.round(trip.etaMinutes * (1 - trip.progress)));
