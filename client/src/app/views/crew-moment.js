/**
 * The crew's side of the two-screen moment (live mode, crew login).
 * When the crew sends a pre-alert, the phone becomes one big status screen:
 *
 *   sending  radar pulses toward the hospital, ticks fill in:
 *            Sent ✓  Bed locked ✓  Seen by the desk ✓✓  then "Waiting for answer"
 *   declined red flash, shockwave, phone vibrates, "Re-routing…"
 *   accepted green "Bed locked" with the ETA, phone vibrates twice
 *
 * "Show map" folds it away; the normal trip card stays underneath.
 */
import { BED_TYPES } from '../../shared/constants.js';
import { state, findHospital } from '../state.js';
import { currentUser, isOnline } from '../services/api.js';
import { $, escapeHtml } from '../utils/dom.js';

let shownKey = null; // which trip + status is on screen
let foldedKey = null; // the crew pressed "Show map" for this one
let timer = null;

const vibrate = (pattern) => navigator.vibrate?.(pattern);
const clock = (seconds) => `${Math.floor(seconds / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;

function isOurScreen() {
  return isOnline() && currentUser()?.role === 'crew';
}

function tick(label, done, extra = '') {
  return `<li class="${done ? 'done' : ''}"><i>${done ? '✓' : ''}</i>${label}${extra}</li>`;
}

function sendingScreen(trip, hospital) {
  const bed = BED_TYPES[trip.patient.bed];
  return `
    <div class="m-head"><span class="m-tag">Pre-alert</span><span class="num" data-m="hold"></span></div>
    <div class="radar" aria-hidden="true"><span></span><span></span><span></span><b>+</b></div>
    <p class="m-small">Asking</p>
    <h2>${escapeHtml(hospital.name)}</h2>
    <ul class="ticks">
      ${tick('Sent with patient details', true)}
      ${tick(`${bed} bed locked for you`, Boolean(trip.alertId))}
      ${tick('Seen by the hospital desk', Boolean(trip.seenAt), trip.seenAt ? ' <em>✓✓</em>' : '')}
      <li class="wait"><i></i>Waiting for an answer <span class="num" data-m="waited">0:00</span></li>
    </ul>`;
}

function declinedScreen(trip, hospital) {
  return `
    <div class="m-head"><span class="m-tag">Declined</span></div>
    <div class="m-shock" aria-hidden="true"><span></span><span></span><span></span></div>
    <h2>${escapeHtml(hospital.name)} said no</h2>
    <p class="m-reason">${escapeHtml(trip.declineReason)}</p>
    <p class="m-small">Re-routing to the next best hospital…</p>`;
}

function acceptedScreen(trip, hospital) {
  return `
    <div class="m-head"><span class="m-tag">Accepted</span></div>
    <div class="lock" aria-hidden="true">
      <svg viewBox="0 0 48 48"><rect x="10" y="21" width="28" height="21" rx="4"/><path d="M16 21v-6a8 8 0 0 1 16 0v6"/></svg>
    </div>
    <h2>Bed locked</h2>
    <p class="m-reason">${escapeHtml(hospital.name)} is expecting you</p>
    <p class="m-eta"><span class="num">${Math.max(1, Math.round(trip.etaMinutes))}</span> min · drive safe</p>
    <button class="btn" type="button" data-m-fold>Show route</button>`;
}

export function renderCrewMoment() {
  const box = $('#crewMoment');
  const trip = state.trip;
  const status = trip?.status === 'enroute' ? 'accepted' : trip?.status;
  const screens = { alert: sendingScreen, declined: declinedScreen, accepted: acceptedScreen };

  if (!isOurScreen() || !trip || !screens[status]) {
    box.hidden = true;
    shownKey = null;
    return;
  }
  const key = `${trip.hospitalId}:${trip.triedHospitalIds.length}:${status}:${trip.alertId ? 1 : 0}:${trip.seenAt ? 1 : 0}`;
  if (key === shownKey) return;
  const statusChanged = !shownKey || shownKey.split(':').slice(0, 3).join() !== key.split(':').slice(0, 3).join();
  shownKey = key;
  if (foldedKey && foldedKey === `${trip.hospitalId}:${status}`) return;

  box.className = `moment crew-moment ${status}`;
  box.innerHTML = `<div class="m-card">${screens[status](trip, findHospital(trip.hospitalId))}</div>`;
  box.hidden = false;
  if (statusChanged && status === 'declined') vibrate([220, 90, 220, 90, 400]);
  if (statusChanged && status === 'accepted') vibrate([90, 60, 90]);
}

/** Live timers on the sending screen: how long we've waited, and the hold left. */
function updateTimers() {
  const trip = state.trip;
  const box = $('#crewMoment');
  if (box.hidden || !trip) return;
  const waited = box.querySelector('[data-m="waited"]');
  const hold = box.querySelector('[data-m="hold"]');
  const sentAt = trip.holdUntil - 15 * 60_000;
  if (waited) waited.textContent = clock(Math.floor((Date.now() - sentAt) / 1000));
  if (hold) hold.textContent = `hold ${clock(Math.floor((trip.holdUntil - Date.now()) / 1000))}`;
}

export function initCrewMoment() {
  const box = document.createElement('div');
  box.id = 'crewMoment';
  box.hidden = true;
  box.setAttribute('role', 'status');
  document.body.append(box);
  box.addEventListener('click', (event) => {
    if (!event.target.closest('[data-m-fold]')) return;
    foldedKey = `${state.trip.hospitalId}:accepted`;
    box.hidden = true;
  });
  clearInterval(timer);
  timer = setInterval(updateTimers, 500);
}
