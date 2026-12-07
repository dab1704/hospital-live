/**
 * The city itself: every main road of Bengaluru as a thin line, in three
 * brightness levels (expressways brightest). Monochrome on purpose, so the
 * only colours on screen are the ones that mean something.
 */
import * as THREE from '../vendor/three.js';

// Road tones as used in Aureon's city twin (see client/assets/data/README.md)
const TIER_STYLE = [
  { color: 0xcdd9ec, opacity: 0.85 }, // expressway
  { color: 0x76889f, opacity: 0.5 }, // main road
  { color: 0x44516a, opacity: 0.3 }, // secondary road
];

export function buildRoadMap(scene, roads, projection) {
  const perTier = TIER_STYLE.map(() => []);
  for (let i = 0; i < roads.count; i++) {
    const [lat1, lng1, lat2, lng2] = roads.segment(i);
    const a = projection.toWorld(lat1, lng1);
    const b = projection.toWorld(lat2, lng2);
    perTier[roads.tier(i)].push(a.x, 0, a.z, b.x, 0, b.z);
  }
  // draw secondary roads first so expressways sit on top
  for (let tier = TIER_STYLE.length - 1; tier >= 0; tier--) {
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(perTier[tier], 3));
    const { color, opacity } = TIER_STYLE[tier];
    const lines = new THREE.LineSegments(
      geometry,
      new THREE.LineBasicMaterial({ color, transparent: true, opacity, depthWrite: false }),
    );
    lines.frustumCulled = false;
    lines.renderOrder = -1;
    scene.add(lines);
  }
}
