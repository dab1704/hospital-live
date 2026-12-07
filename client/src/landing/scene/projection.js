/**
 * Turns map coordinates into 3D world coordinates. One world unit is one
 * kilometre; the origin is the pickup point; north is -z, east is +x.
 */
import * as THREE from '../vendor/three.js';

const KM_PER_DEGREE_LAT = 110.6;
const KM_PER_DEGREE_LNG = 108.4; // at Bengaluru's latitude

export function createProjection(origin) {
  const toWorld = (lat, lng, y = 0) =>
    new THREE.Vector3((lng - origin.lng) * KM_PER_DEGREE_LNG, y, (origin.lat - lat) * KM_PER_DEGREE_LAT);
  const toLatLng = (point) => ({
    lat: origin.lat - point.z / KM_PER_DEGREE_LAT,
    lng: origin.lng + point.x / KM_PER_DEGREE_LNG,
  });
  return { toWorld, toLatLng };
}
