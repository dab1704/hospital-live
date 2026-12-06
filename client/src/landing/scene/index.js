/**
 * Builds the 3D world and moves it every frame. The page's main.js only
 * calls `createLandingScene(canvas)` and then `scene.render(frameInfo)`.
 */
import * as THREE from '../vendor/three.js';
import { STORY_HOSPITALS, hospitalSign, targetHospitalIndex } from '../story.js';
import { createRoute, buildRoad, showRouteBetween, LANE_OFFSET } from './road.js';
import { buildCity } from './city.js';
import { createHospital, animateHospital, redrawSigns } from './hospitals.js';
import { createAmbulance } from './ambulance.js';
import { cameraOffsetAt, framingShift } from './camera-rig.js';
import { seededRandom, windowTexture } from './textures.js';

// The ambulance drives from START_U to END_U along the route (0..1) as you scroll.
const START_U = 0.16;
const END_U = 0.955;
const routeU = (progress) => START_U + progress * (END_U - START_U);

export function createLandingScene(canvas, { reducedMotion }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f0e0d);
  scene.fog = new THREE.FogExp2(0x15110f, 0.0062);
  scene.add(new THREE.HemisphereLight(0x7d8fb0, 0x1a1410, 0.32));
  const moon = new THREE.DirectionalLight(0xb9c7ff, 0.55);
  moon.position.set(-60, 90, -40);
  scene.add(moon);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 900);
  const random = seededRandom(7);
  const windows = windowTexture(random);

  // world
  const route = createRoute();
  const routeLine = buildRoad(scene, route);
  const hospitalU = STORY_HOSPITALS.map((h) => routeU(h.progress));
  const hospitals = STORY_HOSPITALS.map((story, i) => {
    const index = Math.round(Math.min(0.999, hospitalU[i] + 0.012) * (route.points.length - 1));
    return createHospital(scene, story, route.points[index], route.normals[index].clone().negate(), windows);
  });
  buildCity(scene, { route, hospitals, windows, random });
  const ambulance = createAmbulance(scene, random);
  document.fonts?.ready.then(() => redrawSigns(hospitals));

  // a red shockwave ring when the intro skid stops
  const shockwave = new THREE.Mesh(
    new THREE.RingGeometry(0.92, 1, 64),
    new THREE.MeshBasicMaterial({
      color: 0xef5d3f,
      transparent: true,
      opacity: 0,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  shockwave.rotation.x = -Math.PI / 2;
  scene.add(shockwave);
  let shockwaveAge = Infinity;

  // sizing
  let width = 0;
  let height = 0;
  let shift = { x: 0, y: 0 };
  let appliedShift = null;
  function applyFraming(strength) {
    const k = Math.round(strength * 50) / 50;
    if (k === appliedShift) return;
    appliedShift = k;
    camera.setViewOffset(width, height, width * shift.x * k, height * shift.y * k, width, height);
    camera.updateProjectionMatrix();
  }
  function resize() {
    width = innerWidth;
    height = innerHeight;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    shift = framingShift(width);
    appliedShift = null;
    applyFraming(1);
  }
  addEventListener('resize', resize);
  resize();

  // per-frame state
  const up = new THREE.Vector3(0, 1, 0);
  const cameraPosition = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  let cameraReady = false;
  let previousU = routeU(0);
  let speed = 0; // metres per second, smoothed

  /**
   * @param frame.progress   0..1 smoothed scroll progress
   * @param frame.intro      0..1 how far the opening animation has run
   * @param frame.delta      seconds since last frame
   * @param frame.time       seconds since load
   * @param frame.holdCountdown  "14:32" text for the held-bed sign
   * @returns {{ speed: number }} 0..1 speed for the sound engine
   */
  function render({ progress, intro, delta, time, holdCountdown }) {
    // 1. where is the ambulance on the route?
    const introEase = 1 - (1 - intro) ** 3;
    let u = intro < 1 ? 0.003 + (routeU(progress) - 0.003) * introEase : routeU(progress);
    u = Math.min(0.999, Math.max(0, u || 0));
    const point = route.curve.getPointAt(u);
    const forward = route.curve.getTangentAt(u);
    const sideways = new THREE.Vector3(forward.z, 0, -forward.x).normalize();
    ambulance.root.position.set(point.x + sideways.x * LANE_OFFSET, 0, point.z + sideways.z * LANE_OFFSET);
    ambulance.root.lookAt(ambulance.root.position.x + forward.x, 0, ambulance.root.position.z + forward.z);

    const distance = (u - previousU) * route.length;
    previousU = u;
    speed += (Math.abs(distance) / Math.max(delta, 0.001) - speed) * (1 - Math.exp(-delta * 6));
    const speed01 = Math.min(1, speed / 60);

    // 2. body motion: skid during the intro, lean and bounce with speed
    const skid = reducedMotion ? 0 : (1 - intro) ** 2;
    ambulance.model.rotation.y = Math.sin(time * 7) * 0.45 * skid;
    ambulance.model.rotation.z =
      Math.sin(time * 7 + 1) * 0.08 * skid + Math.sin(time * 3) * 0.004 * Math.min(1, speed / 40);
    ambulance.model.position.y =
      Math.abs(Math.sin(time * 14)) * 0.02 * Math.min(1, speed / 20) + 0.01 * Math.sin(time * 2);
    ambulance.spinWheels(distance);
    ambulance.flashLights(time);
    ambulance.updateStreaks(time, reducedMotion ? 0 : Math.min(1, speed / 70));

    // 3. route line from the ambulance to the hospital it is heading for
    showRouteBetween(routeLine, u, hospitalU[targetHospitalIndex(progress)] + 0.012);
    routeLine.material.opacity = 0.55 + 0.35 * Math.sin(time * 5) ** 2;

    // 4. shockwave when the intro finishes
    if (intro >= 1 && shockwaveAge === Infinity && !reducedMotion) shockwaveAge = 0;
    if (shockwaveAge < 1.4) {
      shockwaveAge += delta;
      const k = shockwaveAge / 1.4;
      shockwave.position.set(ambulance.root.position.x, 0.08, ambulance.root.position.z);
      shockwave.scale.setScalar(2 + k * 28);
      shockwave.material.opacity = (1 - k) * 0.9;
    } else shockwave.material.opacity = 0;

    // 5. hospitals rise as we approach; find the nearest one for the camera
    let nearest = -1;
    let nearestWeight = 0;
    hospitals.forEach((hospital, index) => {
      const approach = Math.min(1, Math.max(0, (u - (hospitalU[index] - 0.2)) / 0.09));
      animateHospital(hospital, { approach, time, index, delta, sign: hospitalSign(index, progress, holdCountdown) });
      const weight = 1 - Math.min(1, Math.abs(u - hospitalU[index]) / 0.07);
      if (weight > nearestWeight) [nearest, nearestWeight] = [index, weight];
    });
    nearestWeight = nearestWeight * nearestWeight * (3 - 2 * nearestWeight);

    // 6. camera: follow the keyframes, swing to show a hospital when passing one
    const zoom = width < height ? 1.75 : width < 900 ? 1.25 : 1;
    const right = new THREE.Vector3().crossVectors(up, forward).normalize().negate();
    const offset = cameraOffsetAt(progress);
    const wantPosition = ambulance.root.position
      .clone()
      .addScaledVector(right, offset.side * zoom)
      .addScaledVector(up, offset.up * zoom)
      .addScaledVector(forward, offset.forward * zoom);
    if (intro < 1 && !reducedMotion) wantPosition.addScaledVector(forward, 4 * (1 - introEase));
    const wantTarget = ambulance.root.position
      .clone()
      .addScaledVector(up, 1.4)
      .addScaledVector(forward, offset.lookAhead);

    if (nearest >= 0 && nearestWeight > 0) {
      const building = hospitals[nearest].root.position;
      const towardBuilding = new THREE.Vector3(
        building.x - ambulance.root.position.x,
        0,
        building.z - ambulance.root.position.z,
      ).normalize();
      const hospitalShot = ambulance.root.position
        .clone()
        .addScaledVector(towardBuilding, -9)
        .addScaledVector(up, 11 * zoom)
        .addScaledVector(forward, -38 * zoom);
      const hospitalTarget = ambulance.root.position.clone().lerp(building, 0.5);
      hospitalTarget.y = hospitals[nearest].height * 0.5;
      wantPosition.lerp(hospitalShot, nearestWeight);
      wantTarget.lerp(hospitalTarget, nearestWeight);
    }
    applyFraming(1 - nearestWeight * 0.85);

    if (!cameraReady) {
      cameraPosition.copy(wantPosition);
      cameraTarget.copy(wantTarget);
      cameraReady = true;
    }
    const follow = 1 - Math.exp(-delta * (intro < 1 ? 6 : 3.2));
    cameraPosition.lerp(wantPosition, follow);
    cameraTarget.lerp(wantTarget, follow);
    camera.position.copy(cameraPosition);
    if (!reducedMotion) {
      const shake = 0.35 * skid + 0.02 * Math.min(1, speed / 60);
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
    }
    camera.lookAt(cameraTarget);

    renderer.render(scene, camera);
    return { speed: speed01 };
  }

  return { render };
}
