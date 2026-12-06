/**
 * The life of one ambulance trip:
 *
 *   alert ──accept──▶ enroute ──(drive)──▶ arrived
 *     │
 *     └─decline──▶ declined ──(1.8 s)──▶ alert at the next ranked hospital
 *
 * A pre-alert holds the bed for 15 minutes: the bed leaves the free count as
 * soon as the alert is sent, so no other ambulance is sent to it. A decline
 * or a cancel gives it back; "arrived" means the patient now has it.
 *
 * In demo mode a pretend desk answers after 6 seconds. In live mode the
 * server does the holding (server/src/controllers/alerts.controller.js), a
 * real desk answers from another screen (incoming-alerts.js), and if nobody
 * answers within 3 minutes the crew cancels and tries the next hospital.
 */
import { BED_HOLD_MS, BED_TYPES } from '../../shared/constants.js';
import { state, findHospital, notifyChange } from '../state.js';
import { logActivity, logHold } from './activity-log.js';
import { lowerTrust } from './hospitals.js';
import { currentPatient, etaMinutes, rankForCurrentPatient } from './ranking-context.js';
import { api, currentUser, isOnline } from './api.js';
import { playAccepted, playDeclined } from '../utils/beep.js';

const DEMO_UNIT = 'KA-53-G-1087';
const AUTO_ANSWER_MS = { demo: 6000, live: 3 * 60_000 }; // live: a real person needs time to answer
const REROUTE_DELAY_MS = 1800;
const DRIVE_DURATION_MS = { normal: 30_000, demo: 9000 };

/** In live mode the ambulance number comes from the crew's login. */
const ourUnit = () => (currentUser()?.role === 'crew' ? currentUser().unit : DEMO_UNIT);

/** Take or give back one bed on this screen (the server does the same in live mode). */
function changeFreeBeds(hospital, bed, delta) {
  hospital.free[bed] = Math.min(hospital.total[bed], Math.max(0, hospital.free[bed] + delta));
}

export async function sendPreAlert(hospitalId, { autoAnswer = true, fast = false } = {}) {
  const hospital = findHospital(hospitalId);
  const patient = currentPatient();
  const previouslyTried = state.trip?.triedHospitalIds ?? [];
  const unit = ourUnit();

  const trip = {
    hospitalId,
    status: 'alert',
    patient,
    triedHospitalIds: [...previouslyTried, hospitalId],
    holdUntil: Date.now() + BED_HOLD_MS,
    etaMinutes: etaMinutes(hospital),
    progress: 0,
    unit,
    fast,
    gotBed: hospital.free[patient.bed] > 0, // demo mode: a hospital with no free bed will decline
  };
  state.trip = trip;
  state.selectedHospitalId = hospitalId;
  state.deskHospitalId = hospitalId;
  if (trip.gotBed) changeFreeBeds(hospital, patient.bed, -1);
  logActivity(`Pre-alert · ${patient.label} patient → ${hospital.name} · ${unit}`, 'alert');
  logHold(`${unit} held ${BED_TYPES[patient.bed]} at ${hospital.name} · 15 min`);
  notifyChange();

  const saved = await api.createAlert({
    hospitalId,
    patient: patient.key,
    pickup: state.areaKey,
    etaMinutes: trip.etaMinutes,
  });
  if (state.trip !== trip) return; // the crew already moved on
  if (saved?.data) trip.alertId = saved.data.id;
  if (saved?.status === 409) {
    // another ambulance took the last bed a moment before us: the server has the true count
    return declineTrip(saved.error, { releaseBed: false });
  }
  if (saved?.error) {
    // not logged in as a crew: undo, the login dialog is already open
    if (trip.gotBed) changeFreeBeds(hospital, patient.bed, +1);
    state.trip = null;
    return notifyChange();
  }

  if (autoAnswer) {
    setTimeout(
      () => {
        if (state.trip !== trip || trip.status !== 'alert') return;
        if (isOnline()) {
          api.closeAlert(trip.alertId, 'cancel');
          declineTrip('No answer from the desk in 3 minutes');
        } else {
          answerPreAlert(trip.gotBed, 'ICU bed taken by an internal transfer');
        }
      },
      isOnline() ? AUTO_ANSWER_MS.live : AUTO_ANSWER_MS.demo,
    );
  }
}

/**
 * The hospital desk accepts or declines the current pre-alert.
 * `fromServer` is true when the answer came from a desk on another screen.
 */
export async function answerPreAlert(accepted, reason = 'No bed after all', { fromServer = false } = {}) {
  const trip = state.trip;
  if (!trip || trip.status !== 'alert') return;
  if (trip.alertId && !fromServer) {
    const result = await api.answerAlert(trip.alertId, accepted, accepted ? null : reason);
    if (result?.error) return; // e.g. this screen isn't logged in as that hospital's desk
  }
  if (state.trip !== trip || trip.status !== 'alert') return;

  if (accepted) {
    const hospital = findHospital(trip.hospitalId);
    trip.status = 'enroute';
    logActivity(`Accepted · ${hospital.name} is expecting a ${trip.patient.label.toLowerCase()} patient`, 'alert');
    playAccepted();
    notifyChange();
  } else {
    declineTrip(reason);
  }
}

/** This hospital can't take the patient: show it on the map, then try the next one. */
function declineTrip(reason, { releaseBed = true } = {}) {
  const trip = state.trip;
  const hospital = findHospital(trip.hospitalId);
  if (releaseBed && trip.gotBed) changeFreeBeds(hospital, trip.patient.bed, +1);
  trip.status = 'declined';
  trip.declineReason = reason;
  logActivity(`Declined · ${hospital.name}: ${reason}`, 'flag');
  state.lastDecline = { hospitalId: hospital.id, at: Date.now() }; // drives the map shockwave
  playDeclined();
  setTimeout(rerouteToNextHospital, REROUTE_DELAY_MS);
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
  if (trip.alertId) api.closeAlert(trip.alertId, 'bed-missing');
  lowerTrust(trip.hospitalId);
  declineTrip('Crew reported no bed on arrival', { releaseBed: false }); // the bed never existed
}

/** "Cancel alert" or "New call". A cancelled hold gives the bed back. */
export function endTrip() {
  const trip = state.trip;
  if (trip && ['alert', 'enroute'].includes(trip.status)) {
    if (trip.alertId) api.closeAlert(trip.alertId, 'cancel');
    if (trip.gotBed) changeFreeBeds(findHospital(trip.hospitalId), trip.patient.bed, +1);
    logHold(`${trip.unit} cancelled its hold at ${findHospital(trip.hospitalId).name}`);
  }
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
  if (trip.alertId) api.closeAlert(trip.alertId, 'arrived');
  logActivity(`Arrived · handover at ${hospital.name}`, 'alert');
  logHold(`${trip.unit} hold at ${hospital.name} · used, patient admitted`);
  notifyChange();
  return true;
}

export const minutesLeft = (trip) => Math.max(1, Math.round(trip.etaMinutes * (1 - trip.progress)));
