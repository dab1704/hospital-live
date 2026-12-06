/**
 * Hospitals in the 3D city: a white tower with a red band and cross, a low
 * wing, a glowing rooftop cross, a pulsing ring on the ground, a sign that
 * floats above with live bed status, and a pillar of light for free beds.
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
 * Build one hospital site: the building, a rooftop cross, a pulsing ground
 * ring, a floating sign, and a tall "bed pillar" of light whose height shows
 * how many beds are free. Which real hospital it represents is set later
 * (the story decides), so the same sites are reused for every patient.
 *
 * @param position  where the building stands
 * @param facing    a point it turns its front towards (the road)
 */
export function createHospitalSite(scene, { height, position, facing, windows }) {
  const root = new THREE.Group();
  root.position.set(position.x, 0, position.z);
  root.lookAt(facing.x, 0, facing.z);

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

  // the bed pillar: an open glowing tube, 1 unit tall, scaled to its height every frame
  const pillarMaterial = new THREE.MeshBasicMaterial({
    color: COLORS.ice,
    transparent: true,
    opacity: 0.5,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const pillar = new THREE.Mesh(
    new THREE.CylinderGeometry(2.2, 2.2, 1, 24, 1, true).translate(0, 0.5, 0),
    pillarMaterial,
  );
  const cap = new THREE.Mesh(new THREE.CircleGeometry(2.2, 24).rotateX(-Math.PI / 2), pillarMaterial);
  root.add(pillar, cap);

  const sign = createSign(height);
  root.add(sign.sprite);
  scene.add(root);

  return {
    height,
    root,
    roofCross,
    roofMaterial,
    halo,
    ring,
    sign,
    pillar,
    cap,
    pillarMaterial,
    pillarHeight: height,
    flash: 0, // 0..1, set to 1 when this hospital's beds change
    name: '',
    signKey: '',
  };
}

/** Give a site its hospital name (forces its sign to redraw). */
export function nameSite(site, name) {
  site.name = name;
  site.signKey = '';
}

/**
 * Per-frame animation.
 * @param frame.sign          what the floating sign says, or null for no sign
 * @param frame.signOpacity   0..1
 * @param frame.pillarTarget  height the bed pillar should grow or shrink to
 * @param frame.pillarBad     true paints the pillar brick red (can't take the patient)
 * @param frame.pillarGlow    0..1 overall pillar brightness (bright from above, faint in the street)
 */
export function animateSite(site, { time, index, delta, sign, signOpacity, pillarTarget, pillarBad, pillarGlow }) {
  if (sign) {
    const key = sign.status + sign.detail;
    if (key !== site.signKey) {
      site.signKey = key;
      drawSign(site.sign, site.name, sign);
      site.roofMaterial.color.setHex(sign.held ? COLORS.ice : COLORS.brick);
      site.ring.material.color.setHex(sign.bad ? COLORS.brick : COLORS.ice);
    }
  }
  site.sign.sprite.material.opacity = sign ? signOpacity : 0;

  const pulse = 0.5 + 0.5 * Math.sin(time * 4 + index);
  site.halo.material.opacity = 0.15 + 0.3 * pulse;
  site.roofCross.scale.setScalar(1 + 0.08 * pulse);
  const ringPhase = (time * 0.6 + index * 0.3) % 1;
  site.ring.scale.setScalar(6 + ringPhase * 22 + site.flash * 10);
  site.ring.material.opacity = (1 - ringPhase) * 0.7;

  // bed pillar: ease toward its target height, flare when it changes
  site.pillarHeight += (pillarTarget - site.pillarHeight) * (1 - Math.exp(-delta * 4));
  site.flash = Math.max(0, site.flash - delta * 1.2);
  // fatter from the sky so the pillars read as a bar chart over the city
  const thickness = 1 + Math.max(0, (pillarGlow - 0.35) / 0.65) * 1.6;
  site.pillar.scale.set(thickness, site.pillarHeight, thickness);
  site.cap.scale.set(thickness, 1, thickness);
  site.cap.position.y = site.pillarHeight;
  site.pillarMaterial.color.setHex(pillarBad ? COLORS.brick : COLORS.ice);
  site.pillarMaterial.opacity = pillarGlow * (0.34 + 0.14 * pulse + site.flash * 0.6);
}

/** Force every sign to redraw (used once web fonts finish loading). */
export const redrawSigns = (sites) => sites.forEach((site) => (site.signKey = ''));
