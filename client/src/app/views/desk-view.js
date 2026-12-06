/**
 * Hospital desk screen: correct bed counts, confirm nothing changed,
 * divert specialties, answer pre-alerts, and the Telegram bot.
 */
import { BED_TYPES, SPECIALTIES } from '../../shared/constants.js';
import { state, findHospital, notifyChange } from '../state.js';
import { confirmCounts, stepBedCount, toggleDiverting } from '../services/hospitals.js';
import { logActivity } from '../services/activity-log.js';
import { answerPreAlert, minutesLeft } from '../services/trips.js';
import { handleTelegramMessage } from '../services/telegram-bot.js';
import { answerIncomingAlert, pendingAlertFor } from '../services/incoming-alerts.js';
import { currentArea } from '../services/ranking-context.js';
import { $, escapeHtml, onButtonClick } from '../utils/dom.js';
import { animatedNumber } from '../utils/animate.js';
import { updatedAgoText } from '../utils/time.js';
import { currentUser } from '../services/api.js';

let renderedChatLength = 0;

/** The pre-alert card with patient details and Accept / Decline buttons. */
function alertCard({ patient, etaMinutes, pickupName, unit, alertId = '' }) {
  return `<div class="alert" style="animation-delay:-${Date.now() % 1800}ms">
      <b style="font-size:20px">${patient.label} patient, ${Math.max(1, Math.round(etaMinutes))} min out</b>
      <dl class="k">
        <dt>Patient</dt><dd>Male, about 64</dd>
        <dt>Findings</dt><dd>${patient.findings}</dd>
        <dt>Vitals</dt><dd class="num">BP 172/96 · HR 104 · SpO₂ 94%</dd>
        <dt>From</dt><dd>${escapeHtml(pickupName)} · ${escapeHtml(unit)}</dd>
        <dt>Needs</dt><dd>${BED_TYPES[patient.bed]} bed (held 15 min)</dd>
      </dl>
      <div style="display:flex;gap:8px;flex-wrap:wrap">
        <button class="btn" data-answer="accept" data-alert-id="${alertId}">Accept</button>
        <button class="btn warn" data-answer="decline" data-alert-id="${alertId}">Decline, no bed</button>
      </div>
    </div>`;
}

function preAlertPanel(hospital) {
  const remote = pendingAlertFor(hospital.id); // from a crew on another screen
  if (remote) return alertCard({ ...remote, alertId: remote.id });

  const trip = state.trip; // from the crew screen in this same browser
  if (trip?.hospitalId === hospital.id && trip.status === 'alert') {
    return alertCard({ ...trip, pickupName: currentArea().name });
  }
  if (trip?.hospitalId === hospital.id && trip.status === 'enroute') {
    return `<div class="empty"><b>${trip.patient.label} patient on the way.</b> About ${minutesLeft(trip)} min out.</div>`;
  }
  return `<div class="empty">No ambulances heading here. Pre-alerts from crews appear here.</div>`;
}

export function renderDeskView() {
  // a desk login runs exactly one hospital
  const user = currentUser();
  if (user?.role === 'desk') state.deskHospitalId = user.hospitalId;
  $('#deskSel').disabled = user?.role === 'desk';
  const hospital = findHospital(state.deskHospitalId);

  $('#deskSel').innerHTML = state.hospitals
    .map((h) => `<option value="${h.id}" ${h.id === hospital.id ? 'selected' : ''}>${escapeHtml(h.name)}</option>`)
    .join('');
  $('#deskSrc').innerHTML =
    `Last update <b>${updatedAgoText(hospital)}</b> via ${hospital.source}${hospital.source === 'HMS feed' ? ', from admit and discharge events' : ''}.`;

  $('#steppers').innerHTML = Object.entries(BED_TYPES)
    .map(
      ([bed, label]) => `
    <div class="stp">
      <div class="lab" style="margin:0">${label} free</div>
      <div class="n num">${animatedNumber('desk:' + hospital.id + bed, hospital.free[bed])} <small>of ${hospital.total[bed]}</small></div>
      <div class="pm">
        <button data-bed="${bed}" data-delta="-1" aria-label="One fewer ${label}">−</button>
        <button data-bed="${bed}" data-delta="1" aria-label="One more ${label}">+</button>
      </div>
    </div>`,
    )
    .join('');

  $('#caps').innerHTML = hospital.specialties
    .map((specialty) => {
      const diverting = hospital.diverting.includes(specialty);
      return `<div class="cap"><span>${SPECIALTIES[specialty]}</span><button class="tog ${diverting ? 'div' : ''}" data-specialty="${specialty}">${diverting ? 'Diverting' : 'Accepting'}</button></div>`;
    })
    .join('');

  $('#inbox').innerHTML = preAlertPanel(hospital);

  const chat = $('#chat');
  chat.innerHTML = state.telegramChat
    .map((message, i) => {
      const isNew = renderedChatLength && i >= renderedChatLength ? ' in' : '';
      return `<div class="msg ${message.fromMe ? 'me' : 'bot'}${isNew}">${message.html}</div>`;
    })
    .join('');
  renderedChatLength = state.telegramChat.length;
  chat.scrollTop = chat.scrollHeight;
}

export function initDeskView() {
  $('#deskSel').addEventListener('change', (event) => {
    state.deskHospitalId = event.target.value;
    notifyChange();
  });
  onButtonClick($('#steppers'), (button) =>
    stepBedCount(state.deskHospitalId, button.dataset.bed, Number(button.dataset.delta)),
  );
  $('#same').addEventListener('click', () => {
    confirmCounts(state.deskHospitalId);
    logActivity(`Desk · ${findHospital(state.deskHospitalId).name} confirmed counts`, 'desk');
    notifyChange();
  });
  onButtonClick($('#caps'), (button) => toggleDiverting(state.deskHospitalId, button.dataset.specialty));
  onButtonClick($('#inbox'), (button) => {
    const accepted = button.dataset.answer === 'accept';
    const reason = 'No bed on arrival, declined by desk';
    if (button.dataset.alertId) answerIncomingAlert(button.dataset.alertId, accepted, reason);
    else answerPreAlert(accepted, reason);
  });
  $('#tgf').addEventListener('submit', (event) => {
    event.preventDefault();
    handleTelegramMessage($('#tgi').value);
    $('#tgi').value = '';
  });
}
