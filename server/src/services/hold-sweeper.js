/**
 * Every 30 seconds, gives back beds whose 15-minute hold ran out without the
 * ambulance arriving, and tells every screen.
 */
import * as repo from '../repositories/index.js';
import { announceAlert, broadcast } from '../realtime.js';

export async function releaseExpiredHolds(now = Date.now()) {
  const expired = await repo.alerts.expireOverdue(now);
  for (const { alert, hospital } of expired) {
    broadcast('hospital:updated', hospital);
    announceAlert('alert:answered', alert);
  }
  return expired.length;
}

export function startHoldSweeper(everyMs) {
  const timer = setInterval(
    () => releaseExpiredHolds().catch((error) => console.error('Hold sweep failed', error)),
    everyMs,
  );
  timer.unref(); // don't keep the process alive just for this
  return timer;
}
