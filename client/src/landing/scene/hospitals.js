/**
 * The four story hospitals: a white tower with a red band and cross, a low
 * wing, a glowing rooftop cross, a pulsing ring on the ground, and a sign
 * that floats above showing live bed status. They rise out of the ground
 * as the ambulance approaches.
 */
import * as THREE from '../vendor/three.js';

const COLORS = { brick: 0xef5d3f, ice: 0xcfe3ff };

function plusSign(material, size = 6, thickness = 2, depth = 0.8) {
  const group = new THREE.Group();
  for (const [w, h] of [
    [size, thickness],
    [thickness, size],
  ])
    group.add(new THREE.Mesh(new THREE.BoxGeometry(w, h, depth), material));
  return group;
}

function buildBuilding(height, windows) {
  const body = new THREE.Group();
  const towerWindows = windows.clone();
  towerWindows.needsUpdate = true;
  towerWindows.repeat.set(2, height / 16);
  const lit = (map, color) =>
    new THREE.MeshStandardMaterial({
      color,
      map,
      emissive: 0xffffff,
      emissiveMap: map,
      emissiveIntensity: 0.5,
      roughness: 0.7,
    });

  const tower = new THREE.Mesh(new THREE.BoxGeometry(18, height, 12), lit(towerWindows, 0xe8e2d8));
  tower.position.y = height / 2;
  const band = new THREE.Mesh(
    new THREE.BoxGeometry(4, height + 0.4, 12.3),
    new THREE.MeshStandardMaterial({ color: 0xc8371e, roughness: 0.5, emissive: 0x3a0c06 }),
  );
  band.position.set(-5, height / 2, 0);

  const wingWindows = windows.clone();
  wingWindows.needsUpdate = true;
  wingWindows.repeat.set(3, 1);
  const wing = new THREE.Mesh(new THREE.BoxGeometry(34, 9, 14), lit(wingWindows, 0xd9d2c6));
  wing.position.set(0, 4.5, 2);

  // facade cross on a white plate, entrance canopy and a lit door
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.MeshBasicMaterial({ color: 0xf4f1ec }));
  plate.position.set(4, height - 6, 6.05);
  const facadeCross = plusSign(new THREE.MeshBasicMaterial({ color: 0xc8371e }), 6, 2, 0.05);
  facadeCross.position.set(4, height - 6, 6.1);
  const canopy = new THREE.Mesh(new THREE.BoxGeometry(12, 0.6, 5), new THREE.MeshStandardMaterial({ color: 0x2b2825 }));
  canopy.position.set(0, 5, 9.5);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(8, 4.5), new THREE.MeshBasicMaterial({ color: COLORS.ice }));
  door.position.set(0, 2.25, 9.02);
  const helipad = new THREE.Mesh(new THREE.CircleGeometry(4.2, 28), new THREE.MeshBasicMaterial({ color: 0x3a3632 }));
  helipad.rotation.x = -Math.PI / 2;
  helipad.position.set(0, height + 0.05, 0);

  body.add(tower, band, wing, plate, facadeCross, canopy, door, helipad);
  return body;
}

/** The floating sign is a sprite with a canvas texture we redraw when the text changes. */
function createSign(height) {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 240;
  const texture = new THREE.CanvasTexture(canvas);
  texture.encoding = THREE.sRGBEncoding;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: texture, transparent: true, depthWrite: false, fog: false }),
  );
  sprite.scale.set(22, 8.25, 1);
  sprite.position.set(0, height + 7, 0);
  return { sprite, canvas, texture };
}

export function drawSign({ canvas, texture }, name, sign) {
  const g = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const edge = sign.bad ? '#ef5d3f' : '#5a544d';
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(18,17,16,.92)';
  g.strokeStyle = edge;
  g.lineWidth = 4;
  g.beginPath();
  if (g.roundRect) g.roundRect(4, 4, w - 8, h - 40, 22);
  else g.rect(4, 4, w - 8, h - 40);
  g.fill();
  g.stroke();
  g.beginPath(); // the little pointer under the sign
  g.moveTo(w / 2 - 18, h - 37);
  g.lineTo(w / 2, h - 6);
  g.lineTo(w / 2 + 18, h - 37);
  g.fillStyle = edge;
  g.fill();

  const font = (weight, size) => `${weight} ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
  g.fillStyle = '#f1ede7';
  g.font = font(700, 40);
  g.fillText(name, 30, 62);
  g.fillStyle = sign.bad ? '#ef5d3f' : '#cfe3ff';
  g.font = font(700, 38);
  g.fillText(sign.status, 30, 118);
  g.fillStyle = '#aaa39a';
  g.font = font(500, 30);
  g.fillText(sign.detail, 30, 166);
  texture.needsUpdate = true;
}

/**
 * Place one hospital beside the road, facing it.
 * @param position  a point on the road
 * @param sideways  unit vector pointing away from the road
 */
export function createHospital(scene, { name, height }, position, sideways, windows) {
  const root = new THREE.Group();
  root.position.set(position.x + sideways.x * 30, 0, position.z + sideways.z * 30);
  root.lookAt(position.x, 0, position.z);

  const body = buildBuilding(height, windows);
  root.add(body);

  const roofMaterial = new THREE.MeshBasicMaterial({ color: COLORS.brick });
  const roofCross = plusSign(roofMaterial);
  roofCross.position.set(5, height + 3.5, 0);
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(6, 28),
    new THREE.MeshBasicMaterial({ color: COLORS.brick, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  halo.position.z = -0.5;
  roofCross.add(halo);
  body.add(roofCross);

  const ring = new THREE.Mesh(
    new THREE.RingGeometry(0.9, 1, 48),
    new THREE.MeshBasicMaterial({
      color: COLORS.ice,
      transparent: true,
      opacity: 0.7,
      side: THREE.DoubleSide,
      depthWrite: false,
    }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.1;
  root.add(ring);

  const sign = createSign(height);
  root.add(sign.sprite);
  scene.add(root);

  return { name, height, root, body, roofCross, roofMaterial, halo, ring, sign, rise: 0, signKey: '' };
}

const easeOutBack = (t) => (t <= 0 ? 0 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2);

/**
 * Per-frame animation. `approach` is 0..1: how close the ambulance is.
 */
export function animateHospital(hospital, { approach, time, index, delta, sign }) {
  hospital.rise += (approach - hospital.rise) * (1 - Math.exp(-delta * 5));
  const r = hospital.rise;
  hospital.body.scale.set(1, Math.max(0.001, easeOutBack(r)), 1);
  hospital.sign.sprite.material.opacity = Math.max(0, (r - 0.6) / 0.4);

  const key = sign.status + sign.detail;
  if (key !== hospital.signKey) {
    hospital.signKey = key;
    drawSign(hospital.sign, hospital.name, sign);
    hospital.roofMaterial.color.setHex(sign.held ? COLORS.ice : COLORS.brick);
    hospital.ring.material.color.setHex(sign.bad ? COLORS.brick : COLORS.ice);
  }

  const pulse = 0.5 + 0.5 * Math.sin(time * 4 + index);
  hospital.halo.material.opacity = 0.15 + 0.3 * pulse * r;
  hospital.roofCross.scale.setScalar(1 + 0.08 * pulse);
  const ringPhase = (time * 0.6 + index * 0.3) % 1;
  hospital.ring.scale.setScalar(6 + ringPhase * 22);
  hospital.ring.material.opacity = (1 - ringPhase) * 0.7 * r;
}

/** Force every sign to redraw (used once web fonts finish loading). */
export const redrawSigns = (hospitals) => hospitals.forEach((h) => (h.signKey = ''));
