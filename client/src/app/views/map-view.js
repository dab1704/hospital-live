/**
 * The hand-drawn SVG map of Bengaluru on the crew screen: roads, lakes,
 * a bed-count marker per hospital, the route and the moving ambulance.
 */
import { BED_TYPES } from '../../shared/constants.js';
import { isStale } from '../../shared/ranking.js';
import { LAKES, MAP_BOUNDS, OUTER_RING_ROAD, PARKS, PLACE_LABELS, RADIAL_ROADS } from '../data/map-geometry.js';
import { state, findHospital } from '../state.js';
import { currentArea, rankForCurrentPatient } from '../services/ranking-context.js';
import { $, escapeHtml } from '../utils/dom.js';
import { updatedAgoText } from '../utils/time.js';

const MARKER = { width: 34, height: 24 };
const PADDING = 24;
let routePath = null;

/** Build a function that turns [lat, lng] into SVG pixels for the current size. */
function createProjection(width, height) {
  const scale = Math.min((width - 2 * PADDING) / MAP_BOUNDS.widthKm, (height - 2 * PADDING) / MAP_BOUNDS.heightKm);
  const offsetX = (width - MAP_BOUNDS.widthKm * scale) / 2;
  const offsetY = (height - MAP_BOUNDS.heightKm * scale) / 2;
  const project = (lat, lng) => [
    offsetX + (lng - MAP_BOUNDS.west) * 108.4 * scale,
    offsetY + (MAP_BOUNDS.north - lat) * 110.6 * scale,
  ];
  return { project, scale };
}

function drawBaseMap(width, height, project, scale) {
  const point = (lat, lng) =>
    project(lat, lng)
      .map((v) => v.toFixed(1))
      .join(' ');
  const polyline = (points) => 'M' + points.map(([lat, lng]) => point(lat, lng)).join(' L');
  const roadWidth = Math.max(3, scale * 0.32);
  const ringWidth = Math.max(5, scale * 0.55);

  let svg = `<rect width="${width}" height="${height}" fill="var(--map)"/>
    <defs><pattern id="dots" width="22" height="22" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1.1" fill="var(--mute)" opacity=".35"/></pattern></defs>
    <rect width="${width}" height="${height}" fill="url(#dots)"/>`;

  svg += PARKS.map(([lat, lng, rx, ry]) => {
    const [x, y] = project(lat, lng);
    return `<rect x="${x - rx * scale}" y="${y - ry * scale}" width="${2 * rx * scale}" height="${2 * ry * scale}" rx="6" fill="var(--park)"/>`;
  }).join('');
  svg += LAKES.map(([lat, lng, rx, ry]) => {
    const [x, y] = project(lat, lng);
    return `<ellipse cx="${x}" cy="${y}" rx="${rx * scale}" ry="${ry * scale}" fill="var(--water)"/>`;
  }).join('');

  // road casings first, then road fills on top
  const road = (points, stroke, w) =>
    `<path d="${polyline(points)}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
  svg +=
    RADIAL_ROADS.map((r) => road(r, 'var(--line)', roadWidth + 2.5)).join('') +
    road(OUTER_RING_ROAD, 'var(--line)', ringWidth + 3);
  svg +=
    RADIAL_ROADS.map((r) => road(r, 'var(--road)', roadWidth)).join('') +
    road(OUTER_RING_ROAD, 'var(--road)', ringWidth);

  const [ringX, ringY] = project(12.95, 77.521);
  svg += `<text x="${ringX - 8}" y="${ringY}" text-anchor="end" font-size="12" fill="var(--mute)">Outer Ring Road</text>`;
  if (width > 520) {
    svg += PLACE_LABELS.map(([name, lat, lng]) => {
      const [x, y] = project(lat, lng);
      return `<text x="${x}" y="${y}" font-size="13" fill="var(--mute)" text-anchor="middle">${name}</text>`;
    }).join('');
  }
  return svg;
}

function drawRoute(from, project) {
  const trip = state.trip;
  if (!trip) return '';
  const hospital = findHospital(trip.hospitalId);
  const [ax, ay] = from;
  const [hx, hy] = project(hospital.lat, hospital.lng);
  const curve = `M${ax} ${ay} Q${(ax + hx) / 2 - (hy - ay) * 0.18} ${(ay + hy) / 2 + (hx - ax) * 0.18} ${hx} ${hy}`;
  const waiting = trip.status === 'alert';
  let svg = `<path id="route" class="ants" d="${curve}" fill="none" stroke="var(--brick)" stroke-width="3.5" stroke-linecap="round" stroke-dasharray="2 8" opacity="${waiting ? 1 : 0.55}"/>`;
  if (!['alert', 'declined'].includes(trip.status)) {
    svg += `<path id="done" d="${curve}" fill="none" stroke="var(--brick)" stroke-width="5.5" stroke-linecap="round" pathLength="1" stroke-dasharray="1 1" stroke-dashoffset="${1 - trip.progress}"/>`;
  }
  return svg;
}

function drawPatient([x, y]) {
  return `<circle class="pulse" style="animation-delay:-${Date.now() % 2000}ms" cx="${x}" cy="${y}" r="12" fill="var(--brick)"/>
    <circle cx="${x}" cy="${y}" r="7" fill="var(--brick)" stroke="var(--panel)" stroke-width="2.5"/>
    <text x="${x}" y="${y + 24}" font-size="13" font-weight="700" fill="var(--brick)" text-anchor="middle">Patient</text>`;
}

function drawHospitals(project, width, ranking) {
  const { patient, eligible, excluded } = ranking;
  const rankById = new Map(eligible.map((entry, index) => [entry.hospital.id, index + 1]));
  const excludedIds = new Set(excluded.map((entry) => entry.hospital.id));
  const trip = state.trip;
  const showsName = (id) => (trip ? trip.hospitalId === id : rankById.get(id) <= 3 || id === state.selectedHospitalId);
  // draw named hospitals last so their labels sit on top
  const ordered = [...state.hospitals].sort((a, b) => showsName(a.id) - showsName(b.id));

  return ordered
    .map((hospital) => {
      const [x, y] = project(hospital.lat, hospital.lng);
      const blocked = excludedIds.has(hospital.id);
      const stale = isStale(hospital);
      const selected = hospital.id === state.selectedHospitalId || trip?.hospitalId === hospital.id;
      const free = hospital.free[patient.bed];
      const rank = rankById.get(hospital.id);
      const { width: w, height: h } = MARKER;
      const pingAge = Date.now() - (state.recentlyUpdated[hospital.id] || 0);

      let svg = `<g class="hg" data-id="${hospital.id}" opacity="${stale && !selected ? 0.6 : 1}">
      <title>${escapeHtml(hospital.name)}: ${free} ${BED_TYPES[patient.bed]} free, updated ${updatedAgoText(hospital)}</title>`;
      const shockAge = state.lastDecline?.hospitalId === hospital.id ? Date.now() - state.lastDecline.at : Infinity;
      if (shockAge < 2400) {
        // the "declined" shockwave: three red rings bursting out of the hospital
        for (const offset of [0, 250, 500]) {
          svg += `<circle class="shock" style="animation-delay:-${shockAge - offset}ms" cx="${x}" cy="${y}" r="16" fill="none" stroke="var(--brick)" stroke-width="3"/>`;
        }
      }
      if (pingAge < 1600)
        svg += `<circle class="ping" style="animation-delay:-${pingAge}ms" cx="${x}" cy="${y}" r="17" fill="none" stroke="var(--ink)" stroke-width="2"/>`;
      if (trip?.hospitalId === hospital.id && trip.status === 'alert')
        svg += `<circle class="ring" style="animation-delay:-${Date.now() % 1400}ms" cx="${x}" cy="${y}" r="18" fill="var(--brick)" opacity=".55"/>`;
      svg += `<rect x="${x - w / 2}" y="${y - h / 2 + 3}" width="${w}" height="${h}" rx="5" fill="#000" opacity=".13"/>
      <rect x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" rx="5" fill="${blocked ? 'var(--brickbg)' : 'var(--panel)'}" stroke="${blocked ? 'var(--brick)' : 'var(--ink)'}" stroke-width="${selected ? 3 : 1.6}" ${stale ? 'stroke-dasharray="4 3"' : ''}/>
      <text x="${x}" y="${y + 5}" font-size="14" font-weight="800" text-anchor="middle" fill="${blocked ? 'var(--brick)' : 'var(--ink)'}" style="stroke:none">${free}</text>`;
      if (rank && rank <= 3) {
        svg += `<circle cx="${x - w / 2}" cy="${y - h / 2}" r="9" fill="var(--ink)"/><text x="${x - w / 2}" y="${y - h / 2 + 4}" font-size="11" font-weight="800" fill="var(--panel)" text-anchor="middle" style="stroke:none">${rank}</text>`;
      }
      if (showsName(hospital.id)) {
        const labelOnRight = x < width - 150;
        svg += `<text x="${labelOnRight ? x + w / 2 + 6 : x - w / 2 - 6}" y="${y + 5}" font-size="13" font-weight="700" text-anchor="${labelOnRight ? 'start' : 'end'}" fill="var(--ink)">${escapeHtml(hospital.name)}</text>`;
      }
      return svg + '</g>';
    })
    .join('');
}

const AMBULANCE_ICON = `<g id="amb"><ellipse cx="0" cy="12" rx="15" ry="3.5" fill="#000" opacity=".18"/><rect x="-16" y="-9" width="32" height="19" rx="5" fill="var(--panel)" stroke="var(--brick)" stroke-width="2.5"/><path d="M-4.5 .5h9M0 -4v9" stroke="var(--brick)" stroke-width="2.6"/><rect class="beacon" x="-6" y="-14.5" width="12" height="4.5" rx="2" fill="var(--brick)"/></g>`;

function drawScaleBar(width, height, scale) {
  const length = 5 * scale;
  return `<g transform="translate(${width - length - 22} ${height - 20})"><path d="M0 0h${length}M0 -5v10M${length} -5v10" stroke="var(--ink)" stroke-width="2"/><text x="${length / 2}" y="-9" font-size="12" font-weight="600" text-anchor="middle" fill="var(--ink)">5 km</text></g>`;
}

export function renderMap() {
  const svgEl = $('#map');
  const width = svgEl.clientWidth;
  const height = svgEl.clientHeight;
  if (!width || !height) return;

  const { project, scale } = createProjection(width, height);
  const pickup = project(currentArea().lat, currentArea().lng);
  const ranking = rankForCurrentPatient();
  const driving = state.trip && !['alert', 'declined'].includes(state.trip.status);

  svgEl.innerHTML =
    drawBaseMap(width, height, project, scale) +
    drawRoute(pickup, project) +
    drawPatient(pickup) +
    drawHospitals(project, width, ranking) +
    (driving ? AMBULANCE_ICON : '') +
    drawScaleBar(width, height, scale);

  routePath = svgEl.querySelector('#route');
  placeAmbulance();
}

/** Move the ambulance icon along the route without redrawing the whole map. */
export function placeAmbulance() {
  const trip = state.trip;
  const progressLine = $('#done');
  if (progressLine && trip) progressLine.setAttribute('stroke-dashoffset', 1 - trip.progress);
  const ambulance = $('#amb');
  if (!ambulance || !routePath || !trip) return;
  const point = routePath.getPointAtLength(routePath.getTotalLength() * trip.progress);
  ambulance.setAttribute('transform', `translate(${point.x} ${point.y})`);
}

export function initMap({ onHospitalClick }) {
  const svgEl = $('#map');
  const resizeObserver = new ResizeObserver(renderMap);
  resizeObserver.observe(svgEl);
  svgEl.addEventListener('click', (event) => {
    const marker = event.target.closest('.hg');
    if (marker) onHospitalClick(marker.dataset.id);
  });
}
