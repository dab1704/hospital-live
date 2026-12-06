/**
 * The landing page story. Scroll progress runs from 0 (top) to 1 (bottom);
 * everything that changes with the story is decided here from that number.
 */

/** Hospitals the ambulance passes, and the scroll progress where it reaches each. */
export const STORY_HOSPITALS = [
  { name: 'KC General Hospital', progress: 0.17, height: 18 },
  { name: 'Bowring Hospital', progress: 0.37, height: 22 },
  { name: 'Fortis Hospital', progress: 0.64, height: 26 },
  { name: "St. John's Medical College", progress: 1, height: 30 },
];

/** Story stages, in order. Sounds and the flash fire when the stage changes. */
export const STAGES = { calling: 0, preAlert: 1, rerouted: 2, arrived: 3 };

export function stageAt(progress) {
  if (progress < 0.43) return STAGES.calling;
  if (progress < 0.6) return STAGES.preAlert;
  if (progress < 0.97) return STAGES.rerouted;
  return STAGES.arrived;
}

/** Text for the little status pill at the bottom of the screen. */
export function statusText(progress) {
  if (progress < 0.12) return 'Cardiac patient, ICU and ventilator needed';
  if (progress < 0.3) return 'Calling hospitals one by one';
  if (progress < 0.43) return "Ranked: Fortis first, St. John's second";
  if (progress < 0.6) return 'Pre-alert sent to Fortis, ETA 9 min';
  if (progress < 0.75) return "Fortis declined. Re-routed to St. John's";
  if (progress < 0.97) return "Bed held at St. John's, ETA 6 min";
  return "Arrived at St. John's";
}

/**
 * What the floating sign above hospital `index` says at this point in the story.
 * @returns {{ status: string, detail: string, bad: boolean, held: boolean }}
 */
export function hospitalSign(index, progress, holdCountdown) {
  switch (index) {
    case 0:
      return { status: 'ICU 0 free', detail: 'Updated 2 h 20 m ago', bad: true };
    case 1:
      return { status: 'ICU 1, no cardiac unit', detail: 'Updated 12 min ago', bad: false };
    case 2:
      if (progress < 0.43) return { status: 'ICU 2, ventilator 1', detail: 'Updated 26 min ago', bad: false };
      if (progress < 0.6) return { status: 'Pre-alert sent', detail: 'Waiting for the desk', bad: false };
      return { status: 'Declined, cath lab busy', detail: "Re-routed to St. John's", bad: true };
    default:
      if (progress < 0.6) return { status: 'ICU 2, ventilator 1', detail: 'Updated 3 min ago', bad: false };
      if (progress > 0.97) return { status: 'Patient arrived', detail: 'Bed handed over', bad: false, held: true };
      return { status: 'ICU bed held', detail: `Hold ends in ${holdCountdown}`, bad: false, held: true };
  }
}

/** The hospital the route line points at. */
export const targetHospitalIndex = (progress) => (progress < 0.6 ? 2 : 3);
