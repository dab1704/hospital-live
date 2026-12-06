/** Append entries to the live feed and the bed-holds audit (newest first). */
import { state } from '../state.js';

const MAX_LOG_ENTRIES = 60;

export function logActivity(text, kind) {
  state.activityLog.unshift({ time: new Date(), text, kind });
  state.activityLog.length = Math.min(state.activityLog.length, MAX_LOG_ENTRIES);
}

export function logHold(text, kind) {
  state.holdsAudit.unshift({ time: new Date(), text, kind });
}
