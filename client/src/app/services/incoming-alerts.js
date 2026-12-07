/**
 * Live mode only: pre-alerts that arrive from an ambulance on another screen.
 *
 *   phone (crew) ──POST /api/alerts──▶ server ──alert:created──▶ laptop (desk)
 *   laptop (desk) ──PATCH /api/alerts/:id──▶ server ──alert:answered──▶ phone
 */
import { BED_TYPES, findArea, findPatientType } from '../../shared/constants.js';
import { state, findHospital, notifyChange } from '../state.js';
import { logActivity } from './activity-log.js';
import { answerPreAlert } from './trips.js';
import { api, currentUser } from './api.js';
import { playIncoming } from '../utils/beep.js';
import { afterAnswerInReception } from './reception.js';

/** A crew on another screen sent a pre-alert: show it on this desk. */
export function receiveAlert(alert) {
  const hospital = findHospital(alert.hospitalId);
  const patient = findPatientType(alert.patient);
  if (!hospital || !patient || state.incomingAlerts.some((item) => item.id === alert.id)) return;
  state.incomingAlerts.push({
    id: alert.id,
    hospitalId: hospital.id,
    patient,
    unit: alert.unit,
    etaMinutes: alert.etaMinutes,
    pickup: findArea(alert.pickup) ?? null,
    pickupName: findArea(alert.pickup)?.name ?? 'Unknown area',
    receivedAt: Date.now(),
  });
  state.deskHospitalId = hospital.id; // jump the desk to the hospital being asked
  logActivity(`Pre-alert received · ${patient.label} patient → ${hospital.name} · ${alert.unit}`, 'alert');
  playIncoming();
  notifyChange();
}

/**
 * A desk that signs in (or reloads) after an alert was sent missed the live
 * event, so ask the server for this hospital's alerts still waiting for an answer.
 */
export async function loadPendingAlerts() {
  if (currentUser()?.role !== 'desk') return;
  const result = await api.alerts();
  for (const alert of result?.data ?? []) {
    if (alert.status === 'pending') receiveAlert(alert);
  }
}

export const pendingAlertFor = (hospitalId) => state.incomingAlerts.find((alert) => alert.hospitalId === hospitalId);

/**
 * This desk answers an incoming alert. The server moves the held bed
 * (kept on accept, given back on decline) and broadcasts the new counts.
 */
export async function answerIncomingAlert(alertId, accepted, reason) {
  const alert = state.incomingAlerts.find((item) => item.id === alertId);
  if (!alert) return;
  const result = await api.answerAlert(alertId, accepted, accepted ? null : reason);
  if (result?.error && result.status !== 409) return; // not this hospital's desk: the login dialog is open
  state.incomingAlerts = state.incomingAlerts.filter((item) => item.id !== alertId);
  const hospital = findHospital(alert.hospitalId);
  if (result?.status === 409) logActivity(`Too late · ${result.error}`, 'flag');
  else if (accepted)
    logActivity(`Accepted · ${hospital.name} holds ${BED_TYPES[alert.patient.bed]} for ${alert.unit}`, 'alert');
  else logActivity(`Declined · ${hospital.name}: ${reason}`, 'flag');
  notifyChange();
  afterAnswerInReception();
}

/** Some desk answered an alert: if it was ours, move our trip on. */
export function handleAlertAnswered(alert) {
  state.incomingAlerts = state.incomingAlerts.filter((item) => item.id !== alert.id);
  if (state.trip?.alertId === alert.id) {
    answerPreAlert(alert.status === 'accepted', alert.reason || 'Declined by the hospital desk', { fromServer: true });
  } else {
    notifyChange();
  }
}

/** The desk opened our pre-alert: show "Seen" on the crew screen. */
export function handleAlertSeen(alert) {
  if (state.trip?.alertId !== alert.id) return;
  state.trip.seenAt = alert.seenAt;
  notifyChange();
}
