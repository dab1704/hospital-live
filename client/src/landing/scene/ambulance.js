/**
 * The ambulance, built from simple boxes and cylinders (forward is +z).
 * It has a livery decal, flashing red/blue light bars that also light the
 * road, a headlight beam, spinning wheels and speed streaks.
 */
import * as THREE from '../vendor/three.js';
import { ambulanceDecal } from './textures.js';

const WHEEL_RADIUS = 0.5;
const STREAK_COUNT = 70;

export function createAmbulance(scene, random) {
  const root = new THREE.Group(); // follows the road
  const model = new THREE.Group(); // wobbles and leans inside it
  root.add(model);
  scene.add(root);

  const white = new THREE.MeshStandardMaterial({ color: 0xf4f1ec, roughness: 0.35, metalness: 0.15 });
  const livery = new THREE.MeshStandardMaterial({ map: ambulanceDecal(), roughness: 0.35, metalness: 0.1 });
  const glass = new THREE.MeshStandardMaterial({ color: 0x10151c, roughness: 0.08, metalness: 0.9 });
  const black = new THREE.MeshStandardMaterial({ color: 0x151413, roughness: 0.8 });
  const brick = new THREE.MeshStandardMaterial({ color: 0xc8371e, roughness: 0.4 });
  const addBox = (w, h, d, material, x, y, z) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    mesh.position.set(x, y, z);
    model.add(mesh);
    return mesh;
  };

  // body: rear box (livery on both sides), cab, bonnet
  addBox(2.5, 2.6, 4.4, [livery, livery, white, white, white, white], 0, 1.85, -0.9);
  addBox(2.4, 1.75, 1.7, white, 0, 1.4, 2.1);
  addBox(2.4, 0.95, 1.1, white, 0, 0.98, 3.45);
  addBox(2.42, 0.24, 6.2, brick, 0, 0.62, 0.1); // red skirt stripe
  addBox(2.36, 0.55, 0.08, black, 0, 0.75, 4.0); // grille
  addBox(2.2, 1.0, 0.08, glass, 0, 1.95, 3.0).rotation.x = -0.45; // windscreen
  addBox(2.44, 0.7, 1.0, glass, 0, 1.85, 2.0); // side windows
  addBox(2.3, 0.32, 6.3, black, 0, 0.42, 0.1); // chassis
  addBox(1.9, 0.1, 0.6, black, 0, 3.2, -0.9); // roof vent
  for (const x of [-0.8, 0.8]) addBox(0.5, 0.24, 0.06, new THREE.MeshBasicMaterial({ color: 0xfff6dd }), x, 1.1, 4.02);
  for (const x of [-0.95, 0.95])
    addBox(0.3, 0.5, 0.06, new THREE.MeshBasicMaterial({ color: 0xff2a14 }), x, 1.2, -3.12);

  // light bars: front on the cab, small ones on the rear corners
  const redLight = new THREE.MeshBasicMaterial({ color: 0xff2a14 });
  const blueLight = new THREE.MeshBasicMaterial({ color: 0x2a6bff });
  addBox(0.9, 0.26, 0.5, redLight, -0.5, 2.42, 2.1);
  addBox(0.9, 0.26, 0.5, blueLight, 0.5, 2.42, 2.1);
  addBox(0.5, 0.22, 0.3, redLight, -0.95, 3.25, -3.0);
  addBox(0.5, 0.22, 0.3, blueLight, 0.95, 3.25, -3.0);

  // wheels with a hub bar so you can see them spin
  const wheelGeometry = new THREE.CylinderGeometry(WHEEL_RADIUS, WHEEL_RADIUS, 0.38, 20).rotateZ(Math.PI / 2);
  const hub = new THREE.MeshStandardMaterial({ color: 0x9a958e, metalness: 0.6, roughness: 0.3 });
  const wheels = [
    [-1.2, 2.9],
    [1.2, 2.9],
    [-1.2, -2.2],
    [1.2, -2.2],
  ].map(([x, z]) => {
    const wheel = new THREE.Mesh(wheelGeometry, black);
    wheel.position.set(x, WHEEL_RADIUS, z);
    wheel.add(new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.55, 0.12), hub));
    model.add(wheel);
    return wheel;
  });

  const shadow = new THREE.Mesh(
    new THREE.PlaneGeometry(3.6, 7.4),
    new THREE.MeshBasicMaterial({ color: 0, transparent: true, opacity: 0.5, depthWrite: false }),
  );
  shadow.rotation.x = -Math.PI / 2;
  shadow.position.y = 0.02;
  root.add(shadow);

  // real lights: the flashers colour the road, the headlight makes a beam
  const redGlow = new THREE.PointLight(0xff2a14, 0, 20, 2);
  const blueGlow = new THREE.PointLight(0x2a6bff, 0, 20, 2);
  redGlow.position.set(-1.5, 3.4, 0);
  blueGlow.position.set(1.5, 3.4, 0);
  const headlight = new THREE.SpotLight(0xfff1d6, 3, 70, 0.5, 0.6, 1.2);
  headlight.position.set(0, 1.2, 4);
  const headlightTarget = new THREE.Object3D();
  headlightTarget.position.set(0, 0, 20);
  headlight.target = headlightTarget;
  root.add(redGlow, blueGlow, headlight, headlightTarget);

  // speed streaks: short lines that rush past when the ambulance is fast
  const streakSeeds = Array.from({ length: STREAK_COUNT }, () => [
    (random() - 0.5) * 14,
    random() * 5 + 0.2,
    random() * 40 - 20,
    2 + random() * 5,
  ]);
  const streakPositions = new Float32Array(STREAK_COUNT * 6);
  const streakGeometry = new THREE.BufferGeometry();
  streakGeometry.setAttribute('position', new THREE.BufferAttribute(streakPositions, 3));
  const streakMaterial = new THREE.LineBasicMaterial({
    color: 0xffe9d0,
    transparent: true,
    opacity: 0,
    depthWrite: false,
  });
  root.add(new THREE.LineSegments(streakGeometry, streakMaterial));

  return {
    root,
    model,

    /** Flash pattern: red double-flash, then blue double-flash. */
    flashLights(time) {
      const phase = (time * 2.2) % 1;
      const red = phase < 0.12 || (phase > 0.2 && phase < 0.32);
      const blue = (phase > 0.5 && phase < 0.62) || (phase > 0.7 && phase < 0.82);
      redGlow.intensity = red ? 2.6 : 0;
      blueGlow.intensity = blue ? 3.2 : 0;
      redLight.color.setHex(red ? 0xff3a22 : 0x3a0c08);
      blueLight.color.setHex(blue ? 0x4a86ff : 0x0b1530);
    },

    spinWheels(distance) {
      for (const wheel of wheels) wheel.rotation.x += distance / WHEEL_RADIUS;
    },

    /** `intensity` 0..1 controls how visible and long the streaks are. */
    updateStreaks(time, intensity) {
      streakMaterial.opacity = intensity * 0.75;
      streakSeeds.forEach(([x, y, z0, length], i) => {
        const z = ((((z0 - time * 90 * (0.4 + intensity)) % 40) + 40) % 40) - 20;
        streakPositions.set([x, y, z, x, y, z + length * (0.3 + intensity * 2)], i * 6);
      });
      streakGeometry.attributes.position.needsUpdate = true;
    },
  };
}
