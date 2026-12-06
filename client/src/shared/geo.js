/** Distance helpers. Good enough at city scale, no map service needed. */

const KM_PER_DEGREE_LNG = 108.4; // at Bengaluru's latitude
const KM_PER_DEGREE_LAT = 110.6;

/** Straight-line distance in km between two {lat, lng} points. */
export function distanceKm(from, to) {
  const dx = (from.lng - to.lng) * KM_PER_DEGREE_LNG;
  const dy = (from.lat - to.lat) * KM_PER_DEGREE_LAT;
  return Math.hypot(dx, dy);
}

/**
 * Rough drive time in minutes. Roads are about 35% longer than a straight line;
 * average speed is 16 km/h at evening peak and 34 km/h at night, plus 3 minutes
 * to load the patient. The real build would ask OSRM for routed times.
 */
export function driveMinutes(from, to, { night = false } = {}) {
  const roadKm = distanceKm(from, to) * 1.35;
  const speedKmh = night ? 34 : 16;
  return Math.round((roadKm / speedKmh) * 60 + 3);
}
