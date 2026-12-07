/**
 * The real Bengaluru road network under the crew map, drawn on a <canvas>.
 *
 * Style after Aureon's digital twin (github.com/RMP2005/Aureon, MIT licence,
 * (c) 2026 Mayank Prakash): a dark void, roads as monochrome hairlines whose
 * brightness shows the road class, so only live things (hospitals, the
 * patient, the route) carry colour.
 *
 * Road data: arterial skeleton of OpenStreetMap (c) OpenStreetMap contributors,
 * ODbL, exported by Aureon and compacted into data/roads.json:
 *   { origin: [west, south], scale, tiers: [[x0, y0, dx1, dy1, ...], ...] }
 * where x, y are degrees * scale from the origin. Tier 0 = trunk, 1 = primary,
 * 2 = secondary. The canvas is redrawn only when the map is resized.
 */

const TIER_STYLE = [
  { color: '205 217 236', opacity: 0.9, width: 1.3 }, // trunk / expressway: titanium white
  { color: '118 136 159', opacity: 0.6, width: 0.9 }, // primary arterial
  { color: '68 81 106', opacity: 0.38, width: 0.7 }, // secondary
];

let roads = null;
let loading = null;
let lastKey = '';

function loadRoads(onReady) {
  loading ??= fetch(new URL('../data/roads.json', import.meta.url))
    .then((response) => (response.ok ? response.json() : null))
    .then((data) => {
      roads = data;
      lastKey = '';
      onReady();
    })
    .catch(() => {
      /* no road data: the map still works, just without streets */
    });
}

/**
 * Draw the roads to fit `project` (the same [lat, lng] -> pixels function the
 * SVG markers use, so roads and hospitals line up exactly).
 * @param onReady  called once the road data has loaded, to trigger a redraw
 */
export function drawRoads(canvas, width, height, project, onReady) {
  if (!roads) {
    loadRoads(onReady);
    return;
  }
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const key = `${width}x${height}@${ratio}`;
  if (key === lastKey) return; // already drawn at this size
  lastKey = key;

  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
  ctx.clearRect(0, 0, width, height);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  const [west, south] = roads.origin;
  const scale = roads.scale;
  // secondary roads first, so the bright trunk roads sit on top
  for (let tier = roads.tiers.length - 1; tier >= 0; tier--) {
    const style = TIER_STYLE[tier];
    ctx.strokeStyle = `rgb(${style.color} / ${style.opacity})`;
    ctx.lineWidth = style.width;
    ctx.beginPath();
    for (const line of roads.tiers[tier]) {
      let x = line[0];
      let y = line[1];
      let [px, py] = project(south + y / scale, west + x / scale);
      ctx.moveTo(px, py);
      for (let i = 2; i < line.length; i += 2) {
        x += line[i];
        y += line[i + 1];
        [px, py] = project(south + y / scale, west + x / scale);
        ctx.lineTo(px, py);
      }
    }
    ctx.stroke();
  }
}
