/** Hundreds of night-time buildings, drawn as one instanced mesh for speed. */
import * as THREE from '../vendor/three.js';

const BUILDING_COUNT = 520;

/** Fill the area around the route with buildings, keeping clear of the road and hospitals. */
export function buildCity(scene, { route, hospitals, windows, random }) {
  const material = new THREE.MeshStandardMaterial({
    color: 0x9c958b,
    map: windows,
    emissive: 0xffffff,
    emissiveMap: windows,
    emissiveIntensity: 0.45,
    roughness: 0.8,
  });
  const blocks = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), material, BUILDING_COUNT);
  const matrix = new THREE.Matrix4();
  const rotation = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);

  const tooCloseToRoad = (x, z, size) => {
    for (let i = 0; i < route.points.length; i += 4) {
      const p = route.points[i];
      if (Math.hypot(p.x - x, p.z - z) < 16 + size * 0.7) return true;
    }
    return false;
  };
  const tooCloseToHospital = (x, z) =>
    hospitals.some((h) => Math.hypot(h.root.position.x - x, h.root.position.z - z) < 36);

  let placed = 0;
  for (let attempt = 0; placed < BUILDING_COUNT && attempt < 9000; attempt++) {
    const x = -160 + random() * 560;
    const z = -320 + random() * 900;
    const width = 8 + random() * 14;
    const depth = 8 + random() * 14;
    const height = 6 + random() * random() * 60; // mostly low, a few towers
    if (tooCloseToRoad(x, z, Math.max(width, depth)) || tooCloseToHospital(x, z)) continue;
    rotation.setFromAxisAngle(up, random() * 0.4);
    blocks.setMatrixAt(
      placed++,
      matrix.compose(new THREE.Vector3(x, height / 2, z), rotation, new THREE.Vector3(width, height, depth)),
    );
  }
  blocks.count = placed;
  scene.add(blocks);

  const ground = new THREE.Mesh(
    new THREE.PlaneGeometry(1600, 1600),
    new THREE.MeshStandardMaterial({ color: 0x0d0c0b, roughness: 1 }),
  );
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(140, -0.02, 200);
  scene.add(ground);
}
