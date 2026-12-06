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
import { currentArea } from '../services/ranking-context.js';
import { $, escapeHtml, onButtonClick } from '../utils/dom.js';
import { animatedNumber } from '../utils/animate.js';
import { updatedAgoText } from '../utils/time.js';

let renderedChatLength = 0;

function preAlertPanel(hospital) {
  const trip = state.trip;
  if (trip?.hospitalId === hospital.id && trip.status === 'alert') {
    return `<div class="alert" style="animation-delay:-${Date.now() % 1800}ms">
      <b style="font-size:20px">${trip.patient.label} patient, ${Math.max(1, Math.round(trip.etaMinutes))} min out</b>
      <dl class="k">
        <dt>Patient</dt><dd>Male, about 64</dd>
        <dt>Findings</dt><dd>${trip.patient.findings}</dd>
        <dt>Vitals</dt><dd class="num">BP 172/96 · HR 104 · SpO₂ 94%</dd>
        <dt>From</dt><dd>${currentArea().name} · ${trip.unit}</dd>
        <dt>Needs</dt><dd>${BED_TYPES[trip.patient.bed]} bed (held 15 min)</dd>
      </dl>
      <div style="display:flex;gap:8px;flex-wrap:wrap"><button class="btn" id="acc">Accept</button><button class="btn warn" id="dec">Decline, no bed</button></div>
    </div>`;
  }
  if (trip?.hospitalId === hospital.id && trip.status === 'enroute') {
    return `<div class="empty"><b>${trip.patient.label} patient on the way.</b> About ${minutesLeft(trip)} min out.</div>`;
  }
  return `<div class="empty">No ambulances heading here. Pre-alerts from crews appear here.</div>`;
}

export function renderDeskView() {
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
  $('#inbox').addEventListener('click', (event) => {
    if (event.target.id === 'acc') answerPreAlert(true);
    if (event.target.id === 'dec') answerPreAlert(false, 'No bed on arrival, declined by desk');
  });
  $('#tgf').addEventListener('submit', (event) => {
    event.preventDefault();
    handleTelegramMessage($('#tgi').value);
    $('#tgi').value = '';
  });
}
