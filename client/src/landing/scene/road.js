/**
 * The route the ambulance drives: a smooth curve through Bengaluru-ish
 * points, sampled into a road surface, pavements, lane dashes and lamps.
 */
import * as THREE from '../vendor/three.js';

const ROUTE_POINTS = [
  [0, -300],
  [0, -150],
  [4, -40],
  [30, 50],
  [90, 100],
  [160, 110],
  [210, 170],
  [205, 250],
  [150, 310],
  [100, 380],
  [125, 460],
  [200, 505],
  [280, 500],
];
export const SAMPLES = 700; // how finely the curve is cut into road segments
export const LANE_OFFSET = -2.7; // the ambulance drives in the left lane

export function createRoute() {
  const curve = new THREE.CatmullRomCurve3(
    ROUTE_POINTS.map(([x, z]) => new THREE.Vector3(x, 0, z)),
    false,
    'centripetal',
  );
  const points = [];
  const normals = []; // sideways direction at each sample
  for (let i = 0; i <= SAMPLES; i++) {
    const u = i / SAMPLES;
    const tangent = curve.getTangentAt(u);
    points.push(curve.getPointAt(u));
    normals.push(new THREE.Vector3(tangent.z, 0, -tangent.x).normalize());
  }
  return { curve, length: curve.getLength(), points, normals };
}

/** A flat ribbon that follows the route, `offset` to the side, `halfWidth` wide. */
export function ribbonGeometry(route, halfWidth, offset, y) {
  const positions = [];
  const indices = [];
  route.points.forEach((p, i) => {
    const n = route.normals[i];
    positions.push(p.x + n.x * (offset + halfWidth), y, p.z + n.z * (offset + halfWidth));
    positions.push(p.x + n.x * (offset - halfWidth), y, p.z + n.z * (offset - halfWidth));
    if (i < SAMPLES) {
      const a = i * 2;
      indices.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}

const flat = (color) => new THREE.MeshStandardMaterial({ color, roughness: 0.85, side: THREE.DoubleSide });

/** Road, pavements, centre dashes and street lamps. Returns the glowing route line. */
export function buildRoad(scene, route) {
  scene.add(new THREE.Mesh(ribbonGeometry(route, 7, 0, 0), flat(0x1c1a18)));
  scene.add(new THREE.Mesh(ribbonGeometry(route, 1.6, 10.5, 0.01), flat(0x262320)));
  scene.add(new THREE.Mesh(ribbonGeometry(route, 1.6, -10.5, 0.01), flat(0x262320)));

  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const one = new THREE.Vector3(1, 1, 1);

  // centre-line dashes
  const dashCount = Math.floor(SAMPLES / 3);
  const dashes = new THREE.InstancedMesh(
    new THREE.BoxGeometry(0.25, 0.02, 2.4),
    new THREE.MeshBasicMaterial({ color: 0xd8d2c8 }),
    dashCount,
  );
  for (let k = 0; k < dashCount; k++) {
    const p = route.points[k * 3];
    const n = route.normals[k * 3];
    rotation.setFromAxisAngle(up, Math.atan2(n.x, n.z) + Math.PI / 2);
    dashes.setMatrixAt(k, matrix.compose(new THREE.Vector3(p.x, 0.03, p.z), rotation, one));
  }
  scene.add(dashes);

  // street lamps on both sides: pole, bulb, and a pool of light on the ground
  const lampCount = Math.floor(SAMPLES / 10) * 2;
  const poles = new THREE.InstancedMesh(
    new THREE.CylinderGeometry(0.12, 0.16, 8, 6),
    new THREE.MeshStandardMaterial({ color: 0x3d3934 }),
    lampCount,
  );
  const bulbs = new THREE.InstancedMesh(
    new THREE.SphereGeometry(0.28, 10, 8),
    new THREE.MeshBasicMaterial({ color: 0xffd08a }),
    lampCount,
  );
  const pools = new THREE.InstancedMesh(
    new THREE.CircleGeometry(3.6, 20),
    new THREE.MeshBasicMaterial({ color: 0xffb860, transparent: true, opacity: 0.08, depthWrite: false }),
    lampCount,
  );
  const flatOnGround = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2);
  for (let k = 0; k < lampCount; k++) {
    const i = (k >> 1) * 10;
    const side = k % 2 ? 1 : -1;
    const p = route.points[i];
    const n = route.normals[i];
    const x = p.x + n.x * 12.5 * side;
    const z = p.z + n.z * 12.5 * side;
    poles.setMatrixAt(k, matrix.makeTranslation(x, 4, z));
    bulbs.setMatrixAt(k, matrix.makeTranslation(x - n.x * side * 1.2, 8.1, z - n.z * side * 1.2));
    pools.setMatrixAt(
      k,
      matrix.compose(new THREE.Vector3(x - n.x * side * 2, 0.05, z - n.z * side * 2), flatOnGround, one),
    );
  }
  scene.add(poles, bulbs, pools);

  // the glowing red route line; its draw range is updated every frame
  const routeLine = new THREE.Mesh(
    ribbonGeometry(route, 0.55, LANE_OFFSET, 0.04),
    new THREE.MeshBasicMaterial({
      color: 0xef5d3f,
      transparent: true,
      opacity: 0.85,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  scene.add(routeLine);
  return routeLine;
}

/** Show the route line only between two points along the curve (0..1). */
export function showRouteBetween(routeLine, fromU, toU) {
  const start = Math.floor(fromU * SAMPLES);
  const end = Math.min(SAMPLES, Math.ceil(toU * SAMPLES));
  routeLine.geometry.setDrawRange(start * 6, Math.max(0, end - start) * 6);
}
