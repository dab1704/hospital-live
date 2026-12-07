/**
 * Packs Bengaluru's main roads into a small binary file for the browser:
 *   client/assets/data/bengaluru-roads.bin  (about 0.7 MB instead of 3 MB of JSON)
 *
 * Input: bangalore-city.json from the Aureon project (MIT licence), which was
 * extracted from OpenStreetMap: { bbox, segments: [[lng1, lat1, lng2, lat2, tier], ...] }
 * tier 0 = trunk/expressway, 1 = primary, 2 = secondary.
 *
 *   node scripts/make-road-data.mjs path/to/bangalore-city.json
 *
 * File layout (little-endian):
 *   4 × Float64   minLat, maxLat, minLng, maxLng
 *   1 × Uint32    segment count N
 *   N × 4 Uint16  lng1, lat1, lng2, lat2, scaled to 0..65535 inside the box (about 1 m steps)
 *   N × Uint8     tier
 */
import { readFileSync, writeFileSync } from 'node:fs';

const [input] = process.argv.slice(2);
if (!input) throw new Error('Usage: node scripts/make-road-data.mjs bangalore-city.json');
const { bbox, segments } = JSON.parse(readFileSync(input, 'utf8'));
const output = new URL('../client/assets/data/bengaluru-roads.bin', import.meta.url);

const count = segments.length;
const buffer = new ArrayBuffer(32 + 4 + count * 8 + count);
const view = new DataView(buffer);
[bbox.minLat, bbox.maxLat, bbox.minLng, bbox.maxLng].forEach((value, i) => view.setFloat64(i * 8, value, true));
view.setUint32(32, count, true);

const scale = (value, min, max) => Math.round(((value - min) / (max - min)) * 65535);
const coords = new Uint16Array(buffer, 36, count * 4);
const tiers = new Uint8Array(buffer, 36 + count * 8, count);
segments.forEach(([lng1, lat1, lng2, lat2, tier], i) => {
  coords[i * 4] = scale(lng1, bbox.minLng, bbox.maxLng);
  coords[i * 4 + 1] = scale(lat1, bbox.minLat, bbox.maxLat);
  coords[i * 4 + 2] = scale(lng2, bbox.minLng, bbox.maxLng);
  coords[i * 4 + 3] = scale(lat2, bbox.minLat, bbox.maxLat);
  tiers[i] = tier;
});

writeFileSync(output, new Uint8Array(buffer));
console.log(`Wrote ${count} road segments, ${(buffer.byteLength / 1e6).toFixed(2)} MB`);
