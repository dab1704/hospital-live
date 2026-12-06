/**
 * Domain vocabulary shared by the browser app and the Node server.
 * Keep this file free of DOM or Node-only code so both sides can import it.
 */

/** Bed types a hospital reports, keyed by the short code used everywhere else. */
export const BED_TYPES = {
  icu: 'ICU',
  ven: 'Ventilator',
  o2: 'Oxygen',
  gen: 'General',
};

/** Specialties a hospital can be equipped for. */
export const SPECIALTIES = {
  stroke: 'Stroke',
  cardiac: 'Cardiac',
  trauma: 'Trauma',
  burns: 'Burns',
  paeds: 'Paediatric',
  o2: 'Oxygen',
};

/**
 * Patient cases a crew can pick. Each case needs one specialty and one bed type.
 * `findings` is the sample text shown to the hospital desk in a pre-alert.
 */
export const PATIENT_TYPES = [
  {
    key: 'stroke',
    label: 'Stroke',
    specialty: 'stroke',
    bed: 'icu',
    findings: 'Face droop, right arm weak, onset 18:02',
  },
  { key: 'cardiac', label: 'Heart attack', specialty: 'cardiac', bed: 'icu', findings: 'Chest pain 40 min, sweating' },
  {
    key: 'trauma',
    label: 'Road accident',
    specialty: 'trauma',
    bed: 'icu',
    findings: 'Two-wheeler crash, head injury',
  },
  { key: 'burns', label: 'Burns', specialty: 'burns', bed: 'icu', findings: 'Kitchen fire, about 20% burns' },
  { key: 'child', label: 'Child', specialty: 'paeds', bed: 'icu', findings: 'Age 6, high fever, drowsy' },
  { key: 'breath', label: 'Breathing', specialty: 'o2', bed: 'o2', findings: 'SpO₂ 86% on room air' },
];

/** Pickup areas the crew can choose from. */
export const PICKUP_AREAS = [
  { key: 'wf', name: 'Whitefield', lat: 12.9698, lng: 77.75 },
  { key: 'jn', name: 'Jayanagar', lat: 12.925, lng: 77.5938 },
  { key: 'hb', name: 'Hebbal', lat: 13.0358, lng: 77.597 },
  { key: 'ec', name: 'Electronic City', lat: 12.8456, lng: 77.6603 },
  { key: 'mj', name: 'Majestic', lat: 12.9767, lng: 77.5713 },
  { key: 'yl', name: 'Yelahanka', lat: 13.1007, lng: 77.5963 },
  { key: 'kr', name: 'Koramangala', lat: 12.9352, lng: 77.6245 },
];

/** How long a pre-alert holds a bed, in milliseconds. */
export const BED_HOLD_MS = 15 * 60 * 1000;

/** Data older than this many minutes is treated as stale. */
export const STALE_AFTER_MINUTES = 30;

export const findPatientType = (key) => PATIENT_TYPES.find((type) => type.key === key);
export const findArea = (key) => PICKUP_AREAS.find((area) => area.key === key);
