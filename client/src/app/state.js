/**
 * The single source of truth for the app. Views read from `state`;
 * services change it and then call `notifyChange()` so every view re-renders.
 */
import { createHospitals } from '../shared/seed-hospitals.js';
import { minutesAgo } from './utils/time.js';

export const state = {
  // what the user picked
  view: 'crew', // 'crew' | 'desk' | 'command'
  patientKey: 'stroke',
  areaKey: 'wf',
  night: false,
  selectedHospitalId: null,
  deskHospitalId: 'man',

  // data
  hospitals: [],
  activityLog: [], // newest first: { time, text, kind }
  holdsAudit: [], // newest first: { time, text, kind }
  telegramChat: [], // { fromMe, html }
  trip: null, // see services/trips.js
  incomingAlerts: [], // pre-alerts from crews on other screens (live mode)
  lastDecline: null, // { hospitalId, at } for the map shockwave

  // runtime
  simulationRunning: true,
  recentlyUpdated: {}, // hospitalId -> timestamp, used for the map "ping"
};

const listeners = new Set();

export function onChange(listener) {
  listeners.add(listener);
}

export function notifyChange() {
  for (const listener of listeners) listener();
}

export const findHospital = (id) => state.hospitals.find((hospital) => hospital.id === id);

/** Put the app back to the starting demo data. */
export function resetState() {
  state.hospitals = createHospitals();
  state.activityLog = [
    { time: minutesAgo(3), text: 'Discharge · ICU · Narayana Health City · HMS feed' },
    { time: minutesAgo(6), text: 'Admit · Oxygen · Victoria Hospital · desk' },
    { time: minutesAgo(9), text: 'Telegram · Indira Gandhi Child Health confirmed counts' },
    { time: minutesAgo(14), text: 'Admit · ICU · Aster CMI · HMS feed' },
  ];
  state.holdsAudit = [
    {
      time: minutesAgo(260),
      text: 'KA-05-X-2210 placed 3 holds in 22 min at 00:40 with no linked 108 call',
      kind: 'flag',
    },
    { time: minutesAgo(95), text: 'KA-01-G-4471 held ICU at Jayadeva · used, patient admitted' },
    { time: minutesAgo(41), text: 'KA-53-G-0932 held ICU at Aster CMI · expired after 15 min, released' },
  ];
  state.telegramChat = [
    {
      fromMe: false,
      html: 'Hi Nurse Lakshmi. Send /icu, /vent, /o2 or /gen with a number, or /same if nothing changed.',
    },
  ];
  state.trip = null;
  state.incomingAlerts = [];
  state.lastDecline = null;
  state.selectedHospitalId = null;
}
