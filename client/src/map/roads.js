/**
 * Bengaluru's main roads (from OpenStreetMap), shared by the landing page
 * and the app's crew map. See client/assets/data/README.md for the source
 * and scripts/make-road-data.mjs for the file format.
 *
 *   const roads = await loadRoads();
 *   roads.count                    number of straight road segments
 *   roads.segment(i) → [lat1, lng1, lat2, lng2]
 *   roads.tier(i)    → 0 expressway, 1 main road, 2 secondary road
 */
const ROADS_URL = new URL('../../assets/data/bengaluru-roads.bin', import.meta.url);

let loading = null;

export function loadRoads() {
  loading ??= fetch(ROADS_URL)
    .then((response) => {
      if (!response.ok) throw new Error(`Road map missing (HTTP ${response.status})`);
      return response.arrayBuffer();
    })
    .then(decode);
  return loading;
}

function decode(buffer) {
  const view = new DataView(buffer);
  const [minLat, maxLat, minLng, maxLng] = [0, 1, 2, 3].map((i) => view.getFloat64(i * 8, true));
  const count = view.getUint32(32, true);
  const coords = new Uint16Array(buffer, 36, count * 4);
  const tiers = new Uint8Array(buffer, 36 + count * 8, count);
  const lat = (v) => minLat + (v / 65535) * (maxLat - minLat);
  const lng = (v) => minLng + (v / 65535) * (maxLng - minLng);

  return {
    count,
    bounds: { minLat, maxLat, minLng, maxLng },
    tier: (i) => tiers[i],
    segment: (i) => [lat(coords[i * 4 + 1]), lng(coords[i * 4]), lat(coords[i * 4 + 3]), lng(coords[i * 4 + 2])],
  };
}
