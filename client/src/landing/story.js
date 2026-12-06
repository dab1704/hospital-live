/**
 * The landing page story. The visitor answers a 108 call and picks what is
 * wrong with the patient; `buildStory()` then runs the real ranking engine
 * (the same one the app and server use) to decide which hospitals the
 * ambulance passes, which one declines and which one takes the patient.
 *
 * Scroll progress runs from 0 (top) to 1 (bottom); everything that changes
 * along the way is decided here from that number.
 */
import { BED_TYPES, SPECIALTIES, findArea, findPatientType } from '../shared/constants.js';
import { minutesSinceUpdate, rankHospitals } from '../shared/ranking.js';
import { createHospitals } from '../shared/seed-hospitals.js';

/** Where the story hospitals sit along the scroll: stale, skipped, first choice, final choice. */
export const STORY_STOPS = [0.17, 0.37, 0.64, 1];
const PICKUP = findArea('mj'); // Majestic, central Bengaluru

/** Why the first-choice hospital turns the ambulance away, per patient type. */
const DECLINE_REASONS = {
  stroke: 'CT scanner down',
  cardiac: 'cath lab busy',
  trauma: 'trauma bay full',
  burns: 'burns unit full',
  child: 'paediatric ICU full',
  breath: 'oxygen beds just taken',
};

const ageText = (minutes) =>
  minutes < 60 ? `${Math.round(minutes)} min` : `${Math.floor(minutes / 60)} h ${Math.round(minutes % 60)} m`;

/** Run the ranking for this patient and pick the four hospitals of the story. */
export function buildStory(patientKey = 'cardiac') {
  const patient = findPatientType(patientKey);
  const hospitals = createHospitals();
  const { eligible, excluded } = rankHospitals({ hospitals, patient, pickup: PICKUP });
  const [first, second] = eligible;
  const used = new Set([first.hospital.id, second.hospital.id]);

  const stale = hospitals
    .filter((h) => !used.has(h.id))
    .sort((a, b) => minutesSinceUpdate(b) - minutesSinceUpdate(a))[0];
  used.add(stale.id);
  const skippedEntry = excluded.find((e) => !used.has(e.hospital.id)) ?? eligible.find((e) => !used.has(e.hospital.id));
  const skipped = skippedEntry.hospital;
  const skippedReason = skippedEntry.reason ?? 'ranked lower';

  const bed = BED_TYPES[patient.bed];
  return {
    patient,
    bed,
    pickupName: PICKUP.name,
    canTake: eligible.length,
    total: hospitals.length,
    hospitals, // all 13, for the living-city pillars
    stops: [stale, skipped, first.hospital, second.hospital],
    first: { ...first, name: first.hospital.name },
    second: { ...second, name: second.hospital.name },
    stale: { name: stale.name, free: stale.free[patient.bed], age: ageText(minutesSinceUpdate(stale)) },
    skipped: { name: skipped.name, reason: skippedReason },
    declineReason: DECLINE_REASONS[patient.key],
    specialty: SPECIALTIES[patient.specialty],
  };
}

/** Story stages, in order. Sounds and the flash fire when the stage changes. */
export const STAGES = { calling: 0, preAlert: 1, rerouted: 2, arrived: 3 };

export function stageAt(progress) {
  if (progress < 0.43) return STAGES.calling;
  if (progress < 0.6) return STAGES.preAlert;
  if (progress < 0.97) return STAGES.rerouted;
  return STAGES.arrived;
}

/** Text for the status pill at the bottom of the screen. */
export function statusText(progress, story) {
  const { patient, first, second } = story;
  if (progress < 0.12) return `${patient.label} patient, ${story.bed} bed needed`;
  if (progress < 0.3) return 'The old way: calling hospitals one by one';
  if (progress < 0.43) return `Ranked: ${first.name} first, ${second.name} second`;
  if (progress < 0.6) return `Pre-alert sent to ${first.name}, ETA ${first.minutes} min`;
  if (progress < 0.75) return `${first.name} declined. Re-routed to ${second.name}`;
  if (progress < 0.97) return `Bed held at ${second.name}, ETA ${second.minutes} min`;
  return `Arrived at ${second.name}`;
}

/**
 * What the floating sign above story hospital `index` says.
 * @returns {{ status: string, detail: string, bad: boolean, held?: boolean }}
 */
export function hospitalSign(index, progress, holdCountdown, story) {
  const { bed, stale, skipped, first } = story;
  switch (index) {
    case 0:
      return { status: `${bed} ${stale.free} free`, detail: `Updated ${stale.age} ago`, bad: true };
    case 1:
      return { status: 'Skipped', detail: capitalise(skipped.reason), bad: true };
    case 2:
      if (progress < 0.43) return { status: `${bed} ${first.freeBeds} free`, detail: 'Ranked first', bad: false };
      if (progress < 0.6) return { status: 'Pre-alert sent', detail: 'Waiting for the desk', bad: false };
      return { status: `Declined, ${story.declineReason}`, detail: `Re-routed to ${story.second.name}`, bad: true };
    default:
      if (progress < 0.6)
        return { status: `${bed} ${story.second.freeBeds} free`, detail: 'Ranked second', bad: false };
      if (progress > 0.97) return { status: 'Patient arrived', detail: 'Bed handed over', bad: false, held: true };
      return { status: `${bed} bed held`, detail: `Hold ends in ${holdCountdown}`, bad: false, held: true };
  }
}

/** The hospital the route line points at. */
export const targetStopIndex = (progress) => (progress < 0.6 ? 2 : 3);

const capitalise = (text) => text.charAt(0).toUpperCase() + text.slice(1);
