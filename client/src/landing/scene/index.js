/**
 * The landing page map: Bengaluru's real road network seen from above, the
 * 13 hospitals with their free-bed bars, and the ambulance driving a real
 * route along the roads as you scroll.
 *
 * main.js calls `createLandingScene(canvas)`, then `scene.setStory(story)`
 * once the visitor picks a patient, then `scene.render(frame)` every frame.
 *
 * Along the scroll (see story.js for the text):
 *   0    – 0.12  the whole city; the best route races out after the reveal
 *   0.12 – 0.43  the camera visits the stale hospital, then the skipped one
 *   0.43 – 0.6   pre-alert sent; the ambulance drives toward the first choice
 *   0.6          the first choice declines; a new route to the second appears
 *   0.6  – 1     the ambulance drives the new route and arrives
 */
import * as THREE from '../vendor/three.js';
import { findArea } from '../../shared/constants.js';
import { createHospitals } from '../../shared/seed-hospitals.js';
import { loadRoads } from '../../map/roads.js';
import { createRouteFinder } from '../../map/route-finder.js';
import { hospitalSign } from '../story.js';
import { createProjection } from './projection.js';
import { buildRoadMap } from './road-map.js';
import { RouteRibbon } from './route-ribbon.js';
import { COLORS, createAmbulanceMarker, createHospitalMarker, createPickupMarker } from './markers.js';
import { framingShift } from './camera-rig.js';

const PICKUP = findArea('mj');
const SPLIT = 0.5; // how far toward the first hospital the ambulance gets before it declines
const TILT = (36 * Math.PI) / 180; // camera angle from straight down

const clamp01 = (t) => Math.min(1, Math.max(0, t));
const smoothstep = (t) => {
  const x = clamp01(t);
  return x * x * (3 - 2 * x);
};
/** 0 outside [from, to], 1 inside, with soft edges `fade` wide. */
const window01 = (p, from, to, fade = 0.03) => smoothstep((p - from) / fade) * (1 - smoothstep((p - to) / fade));

export function createLandingScene(canvas, { reducedMotion }) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.outputEncoding = THREE.sRGBEncoding;

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x0a0c10);
  const camera = new THREE.PerspectiveCamera(40, 1, 0.05, 400);
  const projection = createProjection(PICKUP);

  // ---- world ----
  const hospitalsById = new Map(createHospitals().map((h) => [h.id, h]));
  const markers = new Map();
  for (const hospital of hospitalsById.values()) {
    markers.set(hospital.id, createHospitalMarker(scene, projection.toWorld(hospital.lat, hospital.lng)));
  }
  const pickupPoint = projection.toWorld(PICKUP.lat, PICKUP.lng);
  const pickup = createPickupMarker(scene, pickupPoint);
  const ambulance = createAmbulanceMarker(scene);
  const cityCentre = [...markers.values()]
    .reduce((sum, m) => sum.add(m.root.position), new THREE.Vector3())
    .divideScalar(markers.size);

  const routes = {
    firstPlan: new RouteRibbon(scene, COLORS.brick, 0.35),
    firstDriven: new RouteRibbon(scene, COLORS.brick),
    firstAbandoned: new RouteRibbon(scene, COLORS.dim, 0.5),
    secondPlan: new RouteRibbon(scene, COLORS.brick, 0.35),
    secondDriven: new RouteRibbon(scene, COLORS.brick),
  };

  let finder = null;
  loadRoads()
    .then((roads) => {
      buildRoadMap(scene, roads, projection);
      finder = createRouteFinder(roads);
      planRoutes();
    })
    .catch((error) => console.warn('Road map unavailable, showing hospitals only.', error));

  // ---- story ----
  let story = null;
  let stopIds = [];
  let revealTime = null;
  let routesReady = false;

  /** Driving routes along real roads: pickup → first choice, then from the decline point → second choice. */
  function planRoutes() {
    if (!finder || !story) return;
    const toPoints = (path) => path.map(([lat, lng]) => projection.toWorld(lat, lng));
    const [, , first, second] = story.stops;
    const firstPath = toPoints(finder.route(PICKUP, first));
    for (const name of ['firstPlan', 'firstDriven', 'firstAbandoned']) routes[name].setPath(firstPath);
    const turnAround = projection.toLatLng(routes.firstPlan.pointAt(SPLIT).position);
    const secondPath = toPoints(finder.route(turnAround, second));
    routes.secondPlan.setPath(secondPath);
    routes.secondDriven.setPath(secondPath);
    routesReady = true;
  }

  function setStory(nextStory, time) {
    story = nextStory;
    stopIds = story.stops.map((h) => h.id);
    for (const hospital of story.hospitals) hospitalsById.set(hospital.id, { ...hospital, free: { ...hospital.free } });
    revealTime = time;
    routesReady = false;
    planRoutes();
  }

  /** A pretend admit or discharge somewhere: one bed bar grows or shrinks. */
  function simulateBedChange() {
    if (!story) return;
    const hospitals = [...hospitalsById.values()].filter((h) => !stopIds.includes(h.id));
    const hospital = hospitals[Math.floor(Math.random() * hospitals.length)];
    const bed = story.patient.bed;
    const next = hospital.free[bed] + (Math.random() < 0.5 ? -1 : 1);
    if (next < 0 || next > hospital.total[bed]) return;
    hospital.free[bed] = next;
    markers.get(hospital.id).ping();
  }
  if (!reducedMotion) setInterval(simulateBedChange, 1800);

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

  // ---- where things are at a given scroll progress ----
  function ambulanceAt(progress) {
    if (!routesReady || progress < 0.43) return { position: pickupPoint.clone(), onFirst: 0, onSecond: 0 };
    if (progress < 0.6) {
      const onFirst = SPLIT * smoothstep((progress - 0.43) / 0.17);
      return { position: routes.firstPlan.pointAt(onFirst).position, onFirst, onSecond: 0 };
    }
    const onSecond = clamp01((progress - 0.6) / 0.37);
    return { position: routes.secondPlan.pointAt(onSecond).position, onFirst: SPLIT, onSecond };
  }

  /** What the camera looks at, and from how far, along the scroll. */
  function focusAt(progress, ambulancePosition) {
    const at = (id) => markers.get(id)?.root.position ?? pickupPoint;
    const keyframes = [
      [0.12, pickupPoint, 11],
      [0.17, at(stopIds[0]), 6.5],
      [0.3, pickupPoint, 9],
      [0.37, at(stopIds[1]), 6.5],
      [0.45, ambulancePosition, 7],
      [1, ambulancePosition, 6],
    ];
    let i = 0;
    while (i < keyframes.length - 2 && progress > keyframes[i + 1][0]) i++;
    const [p0, target0, d0] = keyframes[i];
    const [p1, target1, d1] = keyframes[i + 1];
    const t = smoothstep((progress - p0) / (p1 - p0));
    return { target: target0.clone().lerp(target1, t), distance: d0 + (d1 - d0) * t };
  }

  // ---- per frame ----
  const cameraTarget = new THREE.Vector3();
  let cameraDistance = 40;
  let cameraReady = false;
  let lastAmbulance = pickupPoint.clone();
  let speed = 0;

  /**
   * @param frame.progress       0..1 smoothed scroll progress
   * @param frame.delta          seconds since the last frame
   * @param frame.time           seconds since load
   * @param frame.holdCountdown  "14:32" text for the held-bed sign
   * @returns {{ speed: number }} 0..1 for the sound engine
   */
  function render({ progress, delta, time, holdCountdown }) {
    const sinceReveal = revealTime === null ? -1 : time - revealTime;
    const overview = 1 - smoothstep(progress / 0.12);

    // 1. ambulance and routes
    const { position, onFirst, onSecond } = ambulanceAt(progress);
    const moved = position.distanceTo(lastAmbulance);
    lastAmbulance = position;
    speed += (moved / Math.max(delta, 0.001) - speed) * (1 - Math.exp(-delta * 4));

    // 2. camera: the whole city from high up, easing down to follow the story
    const focus = focusAt(progress, position);
    const overviewDistance = width < height ? 52 : 38;
    const wantTarget = focus.target.clone().lerp(cityCentre, overview);
    const wantDistance = focus.distance + (overviewDistance - focus.distance) * overview;
    if (!cameraReady) {
      cameraTarget.copy(wantTarget);
      cameraDistance = wantDistance;
      cameraReady = true;
    }
    const follow = 1 - Math.exp(-delta * (reducedMotion ? 20 : 2.6));
    cameraTarget.lerp(wantTarget, follow);
    cameraDistance += (wantDistance - cameraDistance) * follow;
    const drift = reducedMotion ? 0 : Math.sin(time * 0.05) * 0.12; // a very slow sway, so the map feels alive
    camera.position.set(
      cameraTarget.x + Math.sin(drift) * Math.sin(TILT) * cameraDistance,
      cameraDistance * Math.cos(TILT),
      cameraTarget.z + Math.cos(drift) * Math.sin(TILT) * cameraDistance,
    );
    camera.lookAt(cameraTarget);
    applyFraming(1 - overview * 0.6);

    // markers keep their size on screen
    const k = cameraDistance * 0.011;
    pickup.setScreenScale(k);
    ambulance.update({ position, scale: k * (1 + overview * 0.4), time });

    // 3. routes: the best route races out after the reveal; after the decline, a new one
    const race = reducedMotion ? 1 : smoothstep((sinceReveal - 1.2) / 1.6);
    const declined = progress >= 0.6;
    routes.firstPlan.show(0, declined ? 0 : story ? race : 0, k * 0.5);
    routes.firstDriven.show(0, onFirst, k * 0.75);
    routes.firstAbandoned.show(SPLIT, declined ? 1 : 0, k * 0.45);
    routes.secondPlan.show(0, declined ? smoothstep((progress - 0.6) / 0.04) : 0, k * 0.5);
    routes.secondDriven.show(0, onSecond, k * 0.75);

    // 4. hospitals: bed bars, colours, and signs on the four story hospitals
    const bed = story?.patient.bed ?? 'icu';
    for (const [id, marker] of markers) {
      const hospital = hospitalsById.get(id);
      const index = stopIds.indexOf(id);
      const revealed = story && sinceReveal > 0.6 + 0.08 * index;
      const cannotTake =
        revealed &&
        (index === 0 ||
          index === 1 ||
          (index === 2 && declined) ||
          !hospital.specialties.includes(story.patient.specialty));
      const emphasis = (index === 2 && revealed && !declined) || (index === 3 && declined) ? 1 : 0;
      marker.setScreenScale(k);
      marker.update({ free: hospital.free[bed], bad: cannotTake, emphasis, delta });

      if (story && index >= 0) {
        const visible = [
          window01(progress, 0.1, 0.3),
          window01(progress, 0.3, 0.45),
          Math.max(window01(progress, 0.38, 0.75), overview * smoothstep((sinceReveal - 2.6) / 0.6)),
          window01(progress, 0.55, 1.2),
        ][index];
        marker.showSign(hospital.name, hospitalSign(index, progress, holdCountdown, story), visible);
      }
    }
    if (declined && !markers.get(stopIds[2])?.declinedPinged) {
      markers.get(stopIds[2]).ping();
      markers.get(stopIds[2]).declinedPinged = true;
    }
    if (!declined && markers.get(stopIds[2])) markers.get(stopIds[2]).declinedPinged = false;

    renderer.render(scene, camera);
    return { speed: Math.min(1, speed / 0.6) };
  }

  document.fonts?.ready.then(() => markers.forEach((m) => m.sign && (m.sign.key = '')));
  return { render, setStory };
}
