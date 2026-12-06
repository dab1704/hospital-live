/** Formatting helpers for times and ages. */
import { minutesSinceUpdate } from '../../shared/ranking.js';

/** "18:42" style clock time. */
export const clockTime = (date) => date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

/** A Date that is `minutes` in the past. */
export const minutesAgo = (minutes) => new Date(Date.now() - minutes * 60_000);

/** "just now", "12 min ago" or "2.3 h ago" for a hospital's last update. */
export function updatedAgoText(hospital) {
  const minutes = minutesSinceUpdate(hospital);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${Math.floor(minutes)} min ago`;
  return `${(minutes / 60).toFixed(1)} h ago`;
}

/** "14:05" style countdown from a number of seconds. */
export function countdown(seconds) {
  const safe = Math.max(0, Math.round(seconds));
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, '0')}`;
}
