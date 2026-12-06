/** Textures drawn on a <canvas> at runtime, so the page needs no image files. */
import * as THREE from '../vendor/three.js';

/** Seeded random numbers: the city looks the same on every visit. */
export function seededRandom(seed = 7) {
  let value = seed;
  return () => (value = (value * 16807) % 2147483647) / 2147483647;
}

export function canvasTexture(width, height, draw) {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  draw(canvas.getContext('2d'), width, height);
  const texture = new THREE.CanvasTexture(canvas);
  texture.encoding = THREE.sRGBEncoding;
  texture.anisotropy = 4;
  return texture;
}

/** A grid of lit (amber or cool) and dark windows, tiled over buildings. */
export function windowTexture(random) {
  const texture = canvasTexture(128, 256, (g, w, h) => {
    g.fillStyle = '#1b1916';
    g.fillRect(0, 0, w, h);
    for (let y = 8; y < h; y += 16) {
      for (let x = 8; x < w; x += 16) {
        const r = random();
        g.fillStyle = r > 0.62 ? '#f2c77d' : r > 0.5 ? '#cfe3ff' : '#2a2723';
        g.fillRect(x, y, 8, 10);
      }
    }
  });
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping;
  return texture;
}

/** Side livery of the ambulance: red stripe, cross, name and number plate. */
export function ambulanceDecal() {
  return canvasTexture(512, 256, (g, w) => {
    g.fillStyle = '#f4f1ec';
    g.fillRect(0, 0, w, 256);
    g.fillStyle = '#c8371e';
    g.fillRect(0, 150, w, 34);
    g.fillStyle = '#f2c77d';
    g.fillRect(0, 184, w, 8);
    g.beginPath();
    g.arc(120, 82, 56, 0, Math.PI * 2);
    g.fillStyle = '#c8371e';
    g.fill();
    g.fillStyle = '#fff';
    g.fillRect(108, 44, 24, 76);
    g.fillRect(82, 70, 76, 24);
    g.fillStyle = '#c8371e';
    g.font = '800 50px "Schibsted Grotesk", system-ui, sans-serif';
    g.fillText('AMBULANCE', 196, 84);
    g.fillStyle = '#121110';
    g.font = '700 30px "Schibsted Grotesk", system-ui, sans-serif';
    g.fillText('HospitalLive', 198, 126);
    g.fillStyle = '#fff';
    g.font = '700 22px system-ui';
    g.fillText('KA-01-G-1080', 300, 175);
  });
}
