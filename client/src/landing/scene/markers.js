/**
 * Things placed on the map: a marker per hospital (with a thin bar showing
 * free beds), the patient's pickup point, and the ambulance. Markers keep
 * the same size on screen: call `setScreenScale(k)` each frame with a
 * number that grows with the camera's distance.
 */
import * as THREE from '../vendor/three.js';
import { createSign, drawSign } from './signs.js';

export const COLORS = { brick: 0xef5d3f, ice: 0x9fd0ff, panel: 0x11141a, white: 0xeef2f8, dim: 0x5d6779 };

const flat = (geometry) => geometry.rotateX(-Math.PI / 2);
const basic = (color, opacity = 1) =>
  new THREE.MeshBasicMaterial({ color, transparent: opacity < 1, opacity, depthWrite: false });

/** A hospital: dark disc with a cross, a coloured ring, a bed bar, and an optional sign. */
export function createHospitalMarker(scene, position) {
  const root = new THREE.Group();
  root.position.copy(position);
  const scaled = new THREE.Group(); // everything that keeps its screen size
  root.add(scaled);

  const ringMaterial = basic(COLORS.ice);
  scaled.add(new THREE.Mesh(flat(new THREE.CircleGeometry(1, 32)), basic(COLORS.panel)));
  scaled.add(new THREE.Mesh(flat(new THREE.RingGeometry(1, 1.28, 40)), ringMaterial));
  for (const [w, h] of [
    [1.1, 0.34],
    [0.34, 1.1],
  ]) {
    const bar = new THREE.Mesh(flat(new THREE.PlaneGeometry(w, h)), basic(COLORS.white));
    bar.position.y = 0.01;
    scaled.add(bar);
  }

  // free beds: a thin upright bar, 1.2 marker-heights per bed
  const bedMaterial = basic(COLORS.ice, 0.75);
  const bedBar = new THREE.Mesh(new THREE.BoxGeometry(0.32, 1, 0.32).translate(0, 0.5, 0), bedMaterial);
  bedBar.position.set(1.7, 0, 0);
  scaled.add(bedBar);

  // a soft ring that expands once when beds change (an admit or discharge)
  const ping = new THREE.Mesh(flat(new THREE.RingGeometry(1.3, 1.5, 40)), basic(COLORS.white, 0));
  scaled.add(ping);

  root.renderOrder = 5;
  scene.add(root);

  const marker = {
    root,
    sign: null,
    bedHeight: 1,
    pingAge: Infinity,
    setScreenScale(k) {
      scaled.scale.setScalar(k);
      if (marker.sign) marker.sign.sprite.position.y = 0.2;
    },
    /** state: { free, bad, emphasis (0..1), delta } */
    update({ free, bad, emphasis = 0, delta }) {
      const target = 0.6 + free * 1.2 + emphasis * 3;
      marker.bedHeight += (target - marker.bedHeight) * (1 - Math.exp(-delta * 5));
      bedBar.scale.y = marker.bedHeight;
      const color = bad ? COLORS.brick : COLORS.ice;
      ringMaterial.color.setHex(color);
      bedMaterial.color.setHex(color);
      scaled.scale.multiplyScalar(1 + emphasis * 0.35);
      if (marker.pingAge < 1.2) {
        marker.pingAge += delta;
        ping.scale.setScalar(1 + marker.pingAge * 1.6);
        ping.material.opacity = 0.5 * (1 - marker.pingAge / 1.2);
      } else ping.material.opacity = 0;
    },
    ping() {
      marker.pingAge = 0;
    },
    /** Show a sign above this hospital (story hospitals only). */
    showSign(name, text, opacity) {
      if (!marker.sign) {
        marker.sign = createSign();
        root.add(marker.sign.sprite);
      }
      drawSign(marker.sign, name, text);
      marker.sign.sprite.material.opacity = opacity;
      marker.sign.sprite.visible = opacity > 0.01;
    },
  };
  return marker;
}

/** The ambulance: a red dot with a white core and a slowly breathing halo. */
export function createAmbulanceMarker(scene) {
  const root = new THREE.Group();
  const halo = new THREE.Mesh(flat(new THREE.CircleGeometry(2.4, 40)), basic(COLORS.brick, 0.22));
  const core = new THREE.Mesh(flat(new THREE.CircleGeometry(1, 32)), basic(COLORS.brick));
  const centre = new THREE.Mesh(flat(new THREE.CircleGeometry(0.42, 24)), basic(COLORS.white));
  halo.position.y = 0.02;
  core.position.y = 0.03;
  centre.position.y = 0.04;
  root.add(halo, core, centre);
  root.renderOrder = 6;
  scene.add(root);
  return {
    root,
    update({ position, scale, time }) {
      root.position.copy(position);
      root.scale.setScalar(scale);
      halo.scale.setScalar(1 + 0.15 * Math.sin(time * 2.2));
    },
  };
}

/** The patient's pickup point: a red ring. */
export function createPickupMarker(scene, position) {
  const ring = new THREE.Mesh(flat(new THREE.RingGeometry(1.5, 1.8, 40)), basic(COLORS.brick, 0.8));
  ring.position.copy(position).setY(0.015);
  scene.add(ring);
  return { setScreenScale: (k) => ring.scale.setScalar(k) };
}
