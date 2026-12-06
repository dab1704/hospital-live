/**
 * Ambulance crew screen: pick the patient, see hospitals ranked for them,
 * send a pre-alert, and follow the trip.
 */
import { BED_TYPES, PATIENT_TYPES, PICKUP_AREAS, SPECIALTIES } from '../../shared/constants.js';
import { isStale } from '../../shared/ranking.js';
import { state, findHospital, notifyChange } from '../state.js';
import { currentArea, rankForCurrentPatient } from '../services/ranking-context.js';
import { endTrip, minutesLeft, reportBedMissing, sendPreAlert } from '../services/trips.js';
import { $, $$, escapeHtml, onButtonClick } from '../utils/dom.js';
import { animatedNumber, renderListWithFlip, runCountTweens } from '../utils/animate.js';
import { countdown, updatedAgoText } from '../utils/time.js';
import { renderMap } from './map-view.js';

const MAX_LISTED = 6;
const TRIP_STEPS = ['Alert sent', 'Accepted', 'En route', 'Arrived'];
const tripIsBusy = () => state.trip && state.trip.status !== 'arrived';

function hospitalCard(entry, index, patient) {
  const { hospital, freeBeds, minutes, km, match } = entry;
  const total = hospital.total[patient.bed];
  const bedIcons = Array.from(
    { length: Math.min(total, 8) },
    (_, i) => `<i class="${i < freeBeds ? 'f' : ''}"></i>`,
  ).join('');
  const stale = isStale(hospital);

  return `<article class="hc ${hospital.id === state.selectedHospitalId ? 'sel' : ''}" data-id="${hospital.id}">
    <div class="hrow">
      <span class="rk num">${index + 1}</span>
      <div><div class="hn">${escapeHtml(hospital.name)}</div><div class="ha">${escapeHtml(hospital.area)} · ${hospital.type} · match ${match}</div></div>
      <div class="eta num"><b>${animatedNumber('eta:' + hospital.id, minutes)} min</b><span>${km.toFixed(1)} km</span></div>
    </div>
    <div class="meter">
      <span class="beds" aria-hidden="true">${bedIcons}</span>
      <span class="num"><b>${animatedNumber('crew:' + hospital.id + patient.bed, freeBeds)}</b> ${BED_TYPES[patient.bed]} free of ${total}</span>
      <span class="age ${stale ? 'old' : ''}">updated ${updatedAgoText(hospital)} · ${hospital.source}</span>
    </div>
    <div class="why">${SPECIALTIES[patient.specialty]}-ready · trust <b>${Math.round(hospital.trust * 100)}%</b>${stale ? ' · <b>ranked lower: old data</b>' : ''}</div>
    <button class="btn ${index ? 'ghost' : ''}" data-alert="${hospital.id}" ${tripIsBusy() ? 'disabled' : ''}>Pre-alert and hold bed</button>
  </article>`;
}

function renderTripCard() {
  const box = $('#tripBox');
  const trip = state.trip;
  if (!trip) {
    box.innerHTML = '';
    return;
  }
  const hospital = findHospital(trip.hospitalId);
  const declined = trip.status === 'declined';
  const stepIndex = declined ? 0 : ['alert', 'accepted', 'enroute', 'arrived'].indexOf(trip.status);
  const secondsLeft = (trip.holdUntil - Date.now()) / 1000;
  const changeKey = trip.status + trip.hospitalId;
  const isNewStatus = changeKey !== trip.lastRenderedKey;
  trip.lastRenderedKey = changeKey;

  const headline = {
    alert: `Waiting for ${hospital.name} to answer`,
    declined: `${hospital.name} declined`,
    accepted: `${hospital.name} accepted`,
    enroute: `On the way to ${hospital.name}`,
    arrived: `Arrived at ${hospital.name}`,
  }[trip.status];

  const holdRing = `<svg viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="16" fill="none" stroke="currentColor" stroke-opacity=".25" stroke-width="4"/><circle cx="20" cy="20" r="16" fill="none" stroke="currentColor" stroke-width="4" stroke-linecap="round" pathLength="1" stroke-dasharray="1" stroke-dashoffset="${(1 - Math.max(0, secondsLeft) / 900).toFixed(4)}"/></svg>`;
  const detail = {
    alert: `<div class="hold">${holdRing}<span>Pre-alert sent with patient details. Bed held for <b class="num">${countdown(secondsLeft)}</b>.</span></div>`,
    declined: `${escapeHtml(trip.declineReason)}. Re-routing to the next hospital…`,
    accepted: 'ED team is preparing.',
    enroute: `<span class="num" id="tripEta">${minutesLeft(trip)}</span> min left · bed held for you`,
    arrived: 'Handover done. Hold closed and logged.',
  }[trip.status];

  const steps = TRIP_STEPS.map((label, i) => {
    const done = i <= stepIndex && !declined ? 'd' : '';
    const current = isNewStatus && i === stepIndex ? ' now' : '';
    return `<span class="${done}${current}">${label}</span>`;
  }).join('');

  let actions = '';
  if (trip.status === 'enroute') actions += `<button class="btn ghost" id="noBed">Bed wasn't there</button>`;
  if (trip.status === 'arrived' || trip.status === 'alert') {
    actions += `<button class="btn ghost" id="endTrip">${trip.status === 'arrived' ? 'New call' : 'Cancel alert'}</button>`;
  }

  box.innerHTML = `<div class="trip ${declined ? 'bad' : ''} ${isNewStatus ? 'in' : ''}">
    <div class="steps">${steps}</div><div class="big">${headline}</div><div>${detail}</div><div class="row">${actions}</div></div>`;
}

/** Shake the map once when a hospital declines. */
let lastJolt = null;
function joltMapOnDecline() {
  const decline = state.lastDecline;
  if (!decline || decline === lastJolt || Date.now() - decline.at > 1000) return;
  lastJolt = decline;
  const wrap = $('.mapwrap');
  wrap.classList.toggle('jolt', false);
  void wrap.offsetWidth; // restart the CSS animation
  wrap.classList.toggle('jolt', true);
  if (innerWidth < 700) wrap.scrollIntoView({ behavior: 'smooth', block: 'center' }); // phones: show the shockwave
}

export function renderCrewView() {
  $('#pts').innerHTML = PATIENT_TYPES.map(
    (type) =>
      `<button class="chip" data-key="${type.key}" aria-pressed="${type.key === state.patientKey}">${type.label}</button>`,
  ).join('');
  for (const button of $$('#tod button'))
    button.setAttribute('aria-pressed', String(button.dataset.night === String(state.night)));

  const { patient, eligible, excluded } = rankForCurrentPatient();
  renderListWithFlip(
    $('#list'),
    eligible.length
      ? eligible
          .slice(0, MAX_LISTED)
          .map((entry, i) => hospitalCard(entry, i, patient))
          .join('')
      : `<div class="empty">No hospital can take this patient right now. Widen the search or call the 108 command centre.</div>`,
  );

  $('#skipped').innerHTML = excluded.length
    ? `<details class="skip"><summary>${excluded.length} hospitals skipped</summary><ul>${excluded
        .map(
          ({ hospital, reason }) =>
            `<li><b>${escapeHtml(hospital.name)}</b>: ${reason}${isStale(hospital) ? `, data ${updatedAgoText(hospital)}` : ''}</li>`,
        )
        .join('')}</ul></details>`
    : '';

  renderTripCard();
  renderMap();
  joltMapOnDecline();

  $('#mapinfo').innerHTML =
    [
      `${patient.label} patient`,
      currentArea().name,
      state.night ? '2:00 am, light traffic' : '6:10 pm, peak traffic',
      `${eligible.length} hospitals can take`,
    ]
      .map((text) => `<span>${text}</span>`)
      .join('') + (state.trip?.status === 'enroute' ? '<span class="hot">Ambulance en route</span>' : '');

  runCountTweens($('#crew'));
}

/** Refresh only the bits that tick every second while a trip is running. */
export function refreshTripCard() {
  if (state.trip?.status === 'alert') renderTripCard();
}

export function updateTripEta() {
  const eta = $('#tripEta');
  if (eta && state.trip) eta.textContent = minutesLeft(state.trip);
}

export function initCrewView() {
  $('#area').innerHTML = PICKUP_AREAS.map((area) => `<option value="${area.key}">${area.name}</option>`).join('');

  onButtonClick($('#pts'), (button) => {
    if (tripIsBusy()) return; // patient can't change mid-trip
    state.patientKey = button.dataset.key;
    state.selectedHospitalId = null;
    notifyChange();
  });
  $('#area').addEventListener('change', (event) => {
    state.areaKey = event.target.value;
    notifyChange();
  });
  onButtonClick($('#tod'), (button) => {
    state.night = button.dataset.night === 'true';
    notifyChange();
  });
  $('#list').addEventListener('click', (event) => {
    const alertButton = event.target.closest('[data-alert]');
    if (alertButton) return sendPreAlert(alertButton.dataset.alert);
    const card = event.target.closest('.hc');
    if (card) {
      state.selectedHospitalId = card.dataset.id;
      notifyChange();
    }
  });
  $('#tripBox').addEventListener('click', (event) => {
    if (event.target.id === 'endTrip') endTrip();
    if (event.target.id === 'noBed') reportBedMissing();
  });
}

/** Select a hospital from the map and scroll its card into view. */
export function focusHospital(hospitalId) {
  state.selectedHospitalId = hospitalId;
  notifyChange();
  document.querySelector(`.hc[data-id="${hospitalId}"]`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
}
