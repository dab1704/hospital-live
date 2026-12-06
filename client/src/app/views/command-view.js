/** City command screen: totals, every hospital's numbers, live feed and holds audit. */
import { BED_TYPES } from '../../shared/constants.js';
import { isStale } from '../../shared/ranking.js';
import { state } from '../state.js';
import { $, escapeHtml } from '../utils/dom.js';
import { animatedNumber } from '../utils/animate.js';
import { clockTime, updatedAgoText } from '../utils/time.js';

const totalFree = (bed) => state.hospitals.reduce((sum, hospital) => sum + hospital.free[bed], 0);

function feedRows(entries, limit, { prefixFlags = false } = {}) {
  return entries
    .slice(0, limit)
    .map((entry) => {
      const flagged = entry.kind === 'flag';
      const prefix = prefixFlags && flagged ? 'Flagged: ' : '';
      return `<div><time class="num">${clockTime(entry.time)}</time><span class="${flagged ? 'fl' : ''}">${prefix}${entry.text}</span></div>`;
    })
    .join('');
}

export function renderCommandView() {
  const stale = state.hospitals.filter((hospital) => isStale(hospital));
  const activeAlerts = state.trip && ['alert', 'enroute'].includes(state.trip.status) ? 1 : 0;

  $('#cmdTitle').textContent = `${totalFree('icu')} ICU beds free across ${state.hospitals.length} hospitals`;
  $('#cmdSub').textContent = stale.length
    ? `${stale.length} hospital${stale.length > 1 ? 's have' : ' has'} data older than 30 minutes: ${stale.map((h) => h.name).join(', ')}. They rank lower until someone updates.`
    : 'Every hospital has updated in the last 30 minutes.';

  const kpis = [
    [totalFree('icu'), 'ICU beds free'],
    [totalFree('ven'), 'Ventilators free'],
    [totalFree('o2'), 'Oxygen beds free'],
    [stale.length, 'Stale feeds, over 30 min', stale.length > 0],
    [activeAlerts, 'Active pre-alerts'],
  ];
  $('#kpis').innerHTML = kpis
    .map(
      ([value, label, warn]) =>
        `<div class="kpi ${warn ? 'bad' : ''}"><b class="num">${animatedNumber('kpi:' + label, value, { silentFirstRender: true })}</b><span>${label}</span></div>`,
    )
    .join('');

  $('#tbl').innerHTML = [...state.hospitals]
    .sort((a, b) => a.name.localeCompare(b.name))
    .map((hospital) => {
      const bedCells = Object.keys(BED_TYPES)
        .map(
          (bed) =>
            `<td class="r num ${hospital.free[bed] === 0 ? 'zero' : ''}" data-l="${BED_TYPES[bed]}">${animatedNumber('table:' + hospital.id + bed, hospital.free[bed])}</td>`,
        )
        .join('');
      return `<tr>
        <td data-l="Hospital"><b>${escapeHtml(hospital.name)}</b></td><td data-l="Type">${hospital.type}</td>${bedCells}
        <td data-l="Updated"><span class="age ${isStale(hospital) ? 'old' : ''}">${updatedAgoText(hospital)}</span></td>
        <td data-l="Source">${hospital.source}</td><td class="r num" data-l="Trust">${Math.round(hospital.trust * 100)}%</td>
      </tr>`;
    })
    .join('');

  $('#feed').innerHTML = feedRows(state.activityLog, 30);
  $('#audit').innerHTML = feedRows(state.holdsAudit, 20, { prefixFlags: true });
}
