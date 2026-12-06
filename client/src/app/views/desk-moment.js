/**
 * The hospital's side of the two-screen moment (live mode, desk login).
 * When an ambulance's pre-alert arrives, the desk screen is taken over:
 *
 *   ┌ INCOMING AMBULANCE · KA-53-G-1087 ─────────────── ETA 11:42 ┐
 *   │ patient card     │  approach map:        │  bed lock:        │
 *   │ (lines appear    │  ambulance moving in  │  ICU free 2 → 1   │
 *   │  one by one)     │  from its real side   │  🔒 held 15:00    │
 *   └ [ Accept ]   Decline: [No bed] [CT down] [Cath lab busy] ───┘
 *
 * An alarm rings until someone answers. Opening it tells the ambulance
 * "seen by the desk". The answer goes to the server and the phone reacts.
 */
import { BED_TYPES } from '../../shared/constants.js';
import { findHospital } from '../state.js';
import { api, currentUser, isOnline } from '../services/api.js';
import { answerIncomingAlert, pendingAlertFor } from '../services/incoming-alerts.js';
import { $, escapeHtml } from '../utils/dom.js';
import { playAlarm, playLock } from '../utils/beep.js';

const DECLINE_REASONS = ['No bed free right now', 'CT scanner down', 'Cath lab busy', 'Trauma bay full'];
const MAP = { size: 300, centre: 150, maxRadius: 128 };

let shownId = null;
let result = null; // { id, accepted } shown for a moment after answering
let alarmTimer = null;
let tickTimer = null;

const clock = (seconds) =>
  `${Math.floor(Math.max(0, seconds) / 60)}:${String(Math.max(0, seconds) % 60).padStart(2, '0')}`;

/** Where the ambulance starts on the approach map: real compass direction, distance by ETA. */
function approachStart(alert, hospital) {
  const pickup = alert.pickup ?? { lat: hospital.lat - 0.05, lng: hospital.lng + 0.05 };
  const dx = pickup.lng - hospital.lng;
  const dy = -(pickup.lat - hospital.lat);
  const length = Math.hypot(dx, dy) || 1;
  const radius = Math.min(MAP.maxRadius, 40 + alert.etaMinutes * 4);
  return { x: MAP.centre + (dx / length) * radius, y: MAP.centre + (dy / length) * radius };
}

function approachMap(alert, hospital) {
  const start = approachStart(alert, hospital);
  const { centre } = MAP;
  // a gentle curve so it reads as a road, not a ruler line
  const bend = {
    x: (start.x + centre) / 2 + (start.y - centre) * 0.25,
    y: (start.y + centre) / 2 - (start.x - centre) * 0.25,
  };
  const path = `M${start.x.toFixed(1)},${start.y.toFixed(1)} Q${bend.x.toFixed(1)},${bend.y.toFixed(1)} ${centre},${centre}`;
  return `<svg class="approach" viewBox="0 0 ${MAP.size} ${MAP.size}" aria-label="Ambulance approaching from ${escapeHtml(alert.pickupName)}">
    ${[40, 80, 120].map((r) => `<circle class="m-ring" cx="${centre}" cy="${centre}" r="${r}"/>`).join('')}
    <path class="road" d="${path}"/>
    <path class="route" d="${path}" pathLength="1"/>
    <circle class="amb-glow" r="12"><animateMotion dur="${Math.max(20, alert.etaMinutes * 60)}s" fill="freeze" path="${path}"/></circle>
    <circle class="amb" r="6"><animateMotion dur="${Math.max(20, alert.etaMinutes * 60)}s" fill="freeze" path="${path}"/></circle>
    <text class="from" x="${start.x.toFixed(1)}" y="${(start.y - 14).toFixed(1)}" text-anchor="${start.x > MAP.centre + 40 ? 'end' : start.x < MAP.centre - 40 ? 'start' : 'middle'}">${escapeHtml(alert.pickupName)}</text>
    <g class="hosp" transform="translate(${centre} ${centre})"><circle r="18"/><path d="M-3-10h6v7h7v6h-7v7h-6v-7h-7v-6h7z"/></g>
  </svg>`;
}

function incomingScreen(alert, hospital) {
  const bed = alert.patient.bed;
  const freeNow = hospital.free[bed];
  return `
    <header class="m-bar">
      <span class="m-live"></span><b>Incoming ambulance</b><span class="num">${escapeHtml(alert.unit)}</span>
      <span class="m-eta">ETA <b class="num" data-d="eta"></b></span>
    </header>
    <div class="m-grid">
      <section class="m-patient">
        <p class="m-label">Patient</p>
        <h2>${escapeHtml(alert.patient.label)}</h2>
        <dl>
          <dt>Findings</dt><dd>${escapeHtml(alert.patient.findings)}</dd>
          <dt>Vitals</dt><dd class="num">BP 172/96 · HR 104 · SpO₂ 94%</dd>
          <dt>From</dt><dd>${escapeHtml(alert.pickupName)}</dd>
          <dt>Needs</dt><dd>${BED_TYPES[bed]} bed</dd>
        </dl>
      </section>
      <section class="m-map">${approachMap(alert, hospital)}</section>
      <section class="m-bed">
        <p class="m-label">${BED_TYPES[bed]} beds free</p>
        <div class="flip num"><span class="was">${freeNow + 1}</span><span class="now">${freeNow}</span></div>
        <div class="held">
          <svg viewBox="0 0 48 48" aria-hidden="true"><rect x="10" y="21" width="28" height="21" rx="4"/><path d="M16 21v-6a8 8 0 0 1 16 0v6"/></svg>
          <span>1 bed locked for <b class="num">${escapeHtml(alert.unit)}</b><br />hold ends in <b class="num" data-d="hold"></b></span>
        </div>
      </section>
    </div>
    <footer class="m-actions">
      <button class="btn m-accept" type="button" data-d-answer="accept">Accept patient</button>
      <span class="m-or">or decline:</span>
      ${DECLINE_REASONS.map((reason) => `<button class="btn ghost m-decline" type="button" data-d-answer="decline" data-reason="${reason}">${reason}</button>`).join('')}
    </footer>`;
}

function resultScreen(accepted, hospital) {
  return accepted
    ? `<div class="m-result"><h2>Accepted</h2><p>The ambulance has been told. ${escapeHtml(hospital.name)} ED team: prepare the bay.</p></div>`
    : `<div class="m-result"><h2>Declined</h2><p>The bed is released and the ambulance is re-routing to the next hospital.</p></div>`;
}

function stopAlarm() {
  clearInterval(alarmTimer);
  alarmTimer = null;
}

export function renderDeskMoment() {
  const box = $('#deskMoment');
  const user = currentUser();
  const isDesk = isOnline() && user?.role === 'desk';
  const hospital = isDesk ? findHospital(user.hospitalId) : null;
  const alert = hospital ? pendingAlertFor(hospital.id) : null;

  if (result) return; // the answer screen is showing; it closes itself
  if (!alert) {
    box.hidden = true;
    shownId = null;
    stopAlarm();
    return;
  }
  if (alert.id === shownId) return;

  shownId = alert.id;
  box.className = 'moment desk-moment';
  box.innerHTML = `<div class="m-card">${incomingScreen(alert, hospital)}</div>`;
  box.hidden = false;
  box.dataset.alertId = alert.id;
  box.dataset.eta = String(Math.round(alert.etaMinutes * 60));
  box.dataset.received = String(alert.receivedAt);
  api.markSeen(alert.id); // the phone shows "Seen by the hospital desk"
  setTimeout(playLock, 900); // in time with the counter flip
  stopAlarm();
  playAlarm();
  alarmTimer = setInterval(playAlarm, 2400);
}

function updateCountdowns() {
  const box = $('#deskMoment');
  if (box.hidden || result) return;
  const elapsed = Math.floor((Date.now() - Number(box.dataset.received)) / 1000);
  const eta = box.querySelector('[data-d="eta"]');
  const hold = box.querySelector('[data-d="hold"]');
  if (eta) eta.textContent = clock(Number(box.dataset.eta) - elapsed);
  if (hold) hold.textContent = clock(15 * 60 - elapsed);
}

export function initDeskMoment() {
  const box = document.createElement('div');
  box.id = 'deskMoment';
  box.hidden = true;
  box.setAttribute('role', 'alertdialog');
  box.setAttribute('aria-label', 'Incoming ambulance');
  document.body.append(box);

  box.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-d-answer]');
    if (!button || result) return;
    const accepted = button.dataset.dAnswer === 'accept';
    const hospital = findHospital(currentUser().hospitalId);
    stopAlarm();
    result = { accepted };
    box.className = `moment desk-moment ${accepted ? 'accepted' : 'declined'}`;
    box.querySelector('.m-card').insertAdjacentHTML('beforeend', resultScreen(accepted, hospital));
    if (accepted) playLock();
    await answerIncomingAlert(box.dataset.alertId, accepted, button.dataset.reason);
    setTimeout(() => {
      result = null;
      box.hidden = true;
      shownId = null;
      renderDeskMoment(); // another ambulance may be waiting
    }, 2800);
  });
  clearInterval(tickTimer);
  tickTimer = setInterval(updateCountdowns, 500);
}
