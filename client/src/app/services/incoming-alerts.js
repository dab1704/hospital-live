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
import { api } from './api.js';
import { playIncoming } from '../utils/beep.js';

/** A crew on another screen sent a pre-alert: show it on this desk. */
export function receiveAlert(alert) {
  const hospital = findHospital(alert.hospitalId);
  const patient = findPatientType(alert.patient);
  if (!hospital || !patient) return;
  state.incomingAlerts.push({
    id: alert.id,
    hospitalId: hospital.id,
    patient,
    unit: alert.unit,
    etaMinutes: alert.etaMinutes,
    pickupName: findArea(alert.pickup)?.name ?? 'Unknown area',
  });
  state.deskHospitalId = hospital.id; // jump the desk to the hospital being asked
  logActivity(`Pre-alert received · ${patient.label} patient → ${hospital.name} · ${alert.unit}`, 'alert');
  playIncoming();
  notifyChange();
}

export const pendingAlertFor = (hospitalId) => state.incomingAlerts.find((alert) => alert.hospitalId === hospitalId);

/** This desk answers an incoming alert. */
export function answerIncomingAlert(alertId, accepted, reason) {
  const alert = state.incomingAlerts.find((item) => item.id === alertId);
  if (!alert) return;
  state.incomingAlerts = state.incomingAlerts.filter((item) => item.id !== alertId);
  const hospital = findHospital(alert.hospitalId);
  if (accepted) {
    hospital.free[alert.patient.bed] = Math.max(0, hospital.free[alert.patient.bed] - 1);
    api.updateBeds(hospital.id, hospital.free, hospital.source);
    logActivity(`Accepted · ${hospital.name} holds ${BED_TYPES[alert.patient.bed]} for ${alert.unit}`, 'alert');
  } else {
    logActivity(`Declined · ${hospital.name}: ${reason}`, 'flag');
  }
  api.answerAlert(alertId, accepted, accepted ? null : reason);
  notifyChange();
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
