/**
 * Builds the 3D world and moves it every frame. main.js calls
 * `createLandingScene(canvas)`, then `scene.setStory(story)` once the
 * visitor picks a patient, then `scene.render(frame)` every frame.
 *
 * Two camera modes blend into each other:
 *   overview  high above the city: every hospital's bed pillar glows (the "living city")
 *   street    chasing the ambulance through the story as you scroll
 */
import * as THREE from '../vendor/three.js';
import { STORY_STOPS, hospitalSign, targetStopIndex } from '../story.js';
import { createRoute, buildRoad, showRouteBetween, LANE_OFFSET, SAMPLES } from './road.js';
import { buildCity } from './city.js';
import { createHospitalSite, animateSite, nameSite, redrawSigns } from './hospitals.js';
import { createAmbulance } from './ambulance.js';
import { cameraOffsetAt, framingShift } from './camera-rig.js';
import { seededRandom, windowTexture } from './textures.js';

// The ambulance drives from START_U to END_U along the route (0..1) as you scroll.
const START_U = 0.16;
const END_U = 0.955;
const routeU = (progress) => START_U + progress * (END_U - START_U);
const ROUTE_SITE_HEIGHTS = [18, 22, 26, 30];
const OFF_ROUTE_SITES = 9;

const smoothstep = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));

/** Pick spots for hospitals away from the road, not too close to each other. */
function offRouteSpots(route, random, count) {
  const spots = [];
  for (let attempt = 0; spots.length < count && attempt < 4000; attempt++) {
    const i = Math.floor(random() * SAMPLES);
    const side = random() < 0.5 ? 1 : -1;
    const distance = 55 + random() * 70;
    const p = route.points[i];
    const n = route.normals[i];
    const spot = new THREE.Vector3(p.x + n.x * distance * side, 0, p.z + n.z * distance * side);
    const nearRoad = route.points.some((q, k) => k % 4 === 0 && q.distanceTo(spot) < 40);
    const nearOther = spots.some((s) => s.distanceTo(spot) < 60);
    if (!nearRoad && !nearOther) spots.push(spot);
  }
  return spots;
}

export function createLandingScene(canvas, { reducedMotion }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0f0e0d);
  const fog = new THREE.FogExp2(0x15110f, 0.0062);
  scene.fog = fog;
  scene.add(new THREE.HemisphereLight(0x7d8fb0, 0x1a1410, 0.32));
  const moon = new THREE.DirectionalLight(0xb9c7ff, 0.55);
  moon.position.set(-60, 90, -40);
  scene.add(moon);

  const camera = new THREE.PerspectiveCamera(42, 1, 0.1, 1400);
  const random = seededRandom(7);
  const windows = windowTexture(random);

  // ---- world ----
  const route = createRoute();
  const routeLine = buildRoad(scene, route);
  const stopU = STORY_STOPS.map(routeU);

  // four sites beside the route (the story stops), nine more around the city
  const sites = stopU.map((u, i) => {
    const index = Math.round(Math.min(0.999, u + 0.012) * SAMPLES);
    const roadPoint = route.points[index];
    const away = route.normals[index].clone().negate();
    const position = roadPoint.clone().addScaledVector(away, 30);
    return createHospitalSite(scene, { height: ROUTE_SITE_HEIGHTS[i], position, facing: roadPoint, windows });
  });
  for (const spot of offRouteSpots(route, random, OFF_ROUTE_SITES)) {
    const facing = spot.clone().add(new THREE.Vector3(random() - 0.5, 0, random() - 0.5));
    sites.push(createHospitalSite(scene, { height: 14 + random() * 14, position: spot, facing, windows }));
  }
  buildCity(scene, { route, hospitals: sites, windows, random });
  // the overhead camera circles the middle of all the hospitals
  const overviewCenter = sites
    .reduce((sum, site) => sum.add(site.root.position), new THREE.Vector3())
    .divideScalar(sites.length);
  const ambulance = createAmbulance(scene, random);
  document.fonts?.ready.then(() => redrawSigns(sites));

  // a red light beam over the ambulance so it's easy to spot from the sky
  const beacon = new THREE.Mesh(
    new THREE.CylinderGeometry(1.6, 3.2, 90, 20, 1, true).translate(0, 45, 0),
    new THREE.MeshBasicMaterial({
      color: 0xef5d3f,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
    }),
  );
  scene.add(beacon);

  // a red shockwave ring when the ambulance skids to a stop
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

  // ---- story ----
  let story = null;
  let siteHospitals = []; // which hospital record each site shows
  let revealTime = null; // when the ranking reveal started (seconds)

  /** Assign hospitals to sites for this patient: the four story stops first. */
  function setStory(nextStory, time) {
    story = nextStory;
    const stopIds = new Set(story.stops.map((h) => h.id));
    const others = story.hospitals.filter((h) => !stopIds.has(h.id));
    siteHospitals = [...story.stops, ...others].map((h) => ({ ...h, free: { ...h.free } }));
    siteHospitals.forEach((hospital, i) => nameSite(sites[i], hospital.name));
    revealTime = time;
    shockwaveAge = Infinity;
  }

  /** A pretend admit or discharge somewhere: one pillar grows or shrinks. */
  function simulateBedChange() {
    if (!story) return;
    const i = Math.floor(Math.random() * siteHospitals.length);
    if (i === 2 || i === 3) return; // keep the story hospitals' numbers steady
    const hospital = siteHospitals[i];
    const bed = story.patient.bed;
    const next = hospital.free[bed] + (Math.random() < 0.5 ? -1 : 1);
    if (next < 0 || next > hospital.total[bed]) return;
    hospital.free[bed] = next;
    sites[i].flash = 1;
  }
  setInterval(simulateBedChange, 1400);

  // ---- sizing ----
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

  // ---- per frame ----
  const up = new THREE.Vector3(0, 1, 0);
  const cameraPosition = new THREE.Vector3();
  const cameraTarget = new THREE.Vector3();
  let cameraReady = false;
  let previousU = 0.003;
  let speed = 0; // metres per second, smoothed

  /**
   * @param frame.progress       0..1 smoothed scroll progress
   * @param frame.delta          seconds since last frame
   * @param frame.time           seconds since load
   * @param frame.holdCountdown  "14:32" text for the held-bed sign
   * @returns {{ speed: number }} 0..1 speed for the sound engine
   */
  function render({ progress, delta, time, holdCountdown }) {
    // how far the reveal has run: 0 = waiting for the call, 1 = ambulance arrived at the start
    const sinceReveal = revealTime === null ? -1 : time - revealTime;
    const intro = sinceReveal < 0 ? 0 : reducedMotion ? 1 : Math.min(1, sinceReveal / 2.8);
    // overview weight: fully overhead until the visitor scrolls, then dive to the street
    const overview = 1 - smoothstep(progress / 0.12);

    // 1. ambulance position: waits off at the start, races in during the reveal
    const introEase = 1 - (1 - intro) ** 3;
    let u = 0.003 + (routeU(progress) - 0.003) * introEase;
    u = Math.min(0.999, Math.max(0, u || 0));
    const point = route.curve.getPointAt(u);
    const forward = route.curve.getTangentAt(u);
    const sideways = new THREE.Vector3(forward.z, 0, -forward.x).normalize();
    ambulance.root.position.set(point.x + sideways.x * LANE_OFFSET, 0, point.z + sideways.z * LANE_OFFSET);
    ambulance.root.lookAt(ambulance.root.position.x + forward.x, 0, ambulance.root.position.z + forward.z);
    ambulance.root.scale.setScalar(1 + overview * 2.2); // easier to spot from the sky
    beacon.position.copy(ambulance.root.position);
    beacon.material.opacity = overview * (0.35 + 0.25 * Math.sin(time * 6) ** 2);

    const distance = (u - previousU) * route.length;
    previousU = u;
    speed += (Math.abs(distance) / Math.max(delta, 0.001) - speed) * (1 - Math.exp(-delta * 6));

    // 2. body motion: skid during the intro, lean and bounce with speed
    const skid = reducedMotion || sinceReveal < 0 ? 0 : (1 - intro) ** 2;
    ambulance.model.rotation.y = Math.sin(time * 7) * 0.45 * skid;
    ambulance.model.rotation.z =
      Math.sin(time * 7 + 1) * 0.08 * skid + Math.sin(time * 3) * 0.004 * Math.min(1, speed / 40);
    ambulance.model.position.y =
      Math.abs(Math.sin(time * 14)) * 0.02 * Math.min(1, speed / 20) + 0.01 * Math.sin(time * 2);
    ambulance.spinWheels(distance);
    ambulance.flashLights(time);
    ambulance.updateStreaks(time, reducedMotion ? 0 : Math.min(1, speed / 70) * (1 - overview));

    // 3. route line: races from the ambulance to the chosen hospital during the reveal
    if (story) {
      const targetU = stopU[targetStopIndex(progress)] + 0.012;
      const race = reducedMotion ? 1 : smoothstep((sinceReveal - 1.2) / 1.6);
      showRouteBetween(routeLine, u, u + (targetU - u) * race);
      routeLine.scale.y = 1;
      routeLine.material.opacity = 0.55 + 0.35 * Math.sin(time * 5) ** 2;
      routeLine.visible = true;
    } else {
      routeLine.visible = false;
    }

    // 4. shockwave when the ambulance stops
    if (intro >= 1 && shockwaveAge === Infinity && !reducedMotion && story) shockwaveAge = 0;
    if (shockwaveAge < 1.4) {
      shockwaveAge += delta;
      const k = shockwaveAge / 1.4;
      shockwave.position.set(ambulance.root.position.x, 0.08, ambulance.root.position.z);
      shockwave.scale.setScalar(2 + k * 28 * (1 + overview * 2));
      shockwave.material.opacity = (1 - k) * 0.9;
    } else shockwave.material.opacity = 0;

    // 5. hospitals: bed pillars, signs, and which one the camera should frame
    let nearest = -1;
    let nearestWeight = 0;
    const bed = story?.patient.bed ?? 'icu';
    sites.forEach((site, index) => {
      const hospital = siteHospitals[index];
      const isStop = index < 4;
      const free = hospital ? hospital.free[bed] : 2 + Math.round(2 * Math.sin(time * 0.7 + index));
      // during the reveal, hospitals that can't take the patient turn red one after another
      const revealed = story && sinceReveal > 0.15 * index;
      const cannotTake =
        revealed && hospital && (index === 0 || index === 1 || !hospital.specialties.includes(story.patient.specialty));
      const best = revealed && index === 2 && progress < 0.6;
      const pillarTarget = site.height + 6 + free * 9 + (best ? 30 : 0);

      let sign = null;
      let signOpacity = 0;
      if (story && isStop) {
        sign = hospitalSign(index, progress, holdCountdown, story);
        const approach = smoothstep((u - (stopU[index] - 0.2)) / 0.09);
        signOpacity = Math.max(approach, index === 2 ? overview * smoothstep((sinceReveal - 2.6) / 0.6) : 0);
        const weight = 1 - Math.min(1, Math.abs(u - stopU[index]) / 0.07);
        if (weight > nearestWeight) [nearest, nearestWeight] = [index, weight];
      }
      animateSite(site, {
        time,
        index,
        delta,
        sign,
        signOpacity,
        pillarTarget,
        pillarBad: cannotTake,
        pillarGlow: 0.35 + overview * 0.65,
      });
    });
    nearestWeight = smoothstep(nearestWeight) * (1 - overview);

    // 6. camera: overhead orbit blending into the street chase
    const zoom = width < height ? 1.75 : width < 900 ? 1.25 : 1;
    const right = new THREE.Vector3().crossVectors(up, forward).normalize().negate();
    const offset = cameraOffsetAt(progress);
    const wantPosition = ambulance.root.position
      .clone()
      .addScaledVector(right, offset.side * zoom)
      .addScaledVector(up, offset.up * zoom)
      .addScaledVector(forward, offset.forward * zoom);
    const wantTarget = ambulance.root.position
      .clone()
      .addScaledVector(up, 1.4)
      .addScaledVector(forward, offset.lookAhead);

    if (nearest >= 0 && nearestWeight > 0) {
      const building = sites[nearest].root.position;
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
      hospitalTarget.y = sites[nearest].height * 0.5;
      wantPosition.lerp(hospitalShot, nearestWeight);
      wantTarget.lerp(hospitalTarget, nearestWeight);
    }

    if (overview > 0) {
      const angle = time * 0.05;
      const sky = overviewCenter
        .clone()
        .add(new THREE.Vector3(Math.cos(angle) * 260, 360 * zoom, Math.sin(angle) * 260));
      wantPosition.lerp(sky, overview);
      wantTarget.lerp(overviewCenter, overview);
    }
    fog.density = 0.0062 * (1 - overview * 0.75);
    applyFraming(1 - Math.max(nearestWeight * 0.85, overview * 0.6));

    if (!cameraReady) {
      cameraPosition.copy(wantPosition);
      cameraTarget.copy(wantTarget);
      cameraReady = true;
    }
    const follow = 1 - Math.exp(-delta * (overview > 0.01 ? 2.2 : 3.2));
    cameraPosition.lerp(wantPosition, follow);
    cameraTarget.lerp(wantTarget, follow);
    camera.position.copy(cameraPosition);
    if (!reducedMotion) {
      const shake = (0.35 * skid + 0.02 * Math.min(1, speed / 60)) * (1 - overview);
      camera.position.x += (Math.random() - 0.5) * shake;
      camera.position.y += (Math.random() - 0.5) * shake;
    }
    camera.lookAt(cameraTarget);

    renderer.render(scene, camera);
    return { speed: Math.min(1, speed / 60) };
  }

  return { render, setStory };
}
