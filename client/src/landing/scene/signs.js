/**
 * Floating name signs above the story hospitals. Each is a sprite with a
 * canvas texture, redrawn only when its text changes. The sprite keeps the
 * same size on screen however far away the camera is.
 */
import * as THREE from '../vendor/three.js';

const SIGN_HEIGHT = 0.075; // fraction of the view, roughly

export function createSign() {
  const canvas = document.createElement('canvas');
  canvas.width = 640;
  canvas.height = 240;
  const texture = new THREE.CanvasTexture(canvas);
  texture.encoding = THREE.sRGBEncoding;
  const sprite = new THREE.Sprite(
    new THREE.SpriteMaterial({
      map: texture,
      transparent: true,
      depthWrite: false,
      depthTest: false,
      sizeAttenuation: false,
    }),
  );
  sprite.center.set(0.5, 0); // the pointer at the bottom sits on the hospital
  sprite.scale.set(SIGN_HEIGHT * (640 / 240), SIGN_HEIGHT, 1);
  sprite.renderOrder = 10;
  return { sprite, canvas, texture, key: '' };
}

export function drawSign(sign, name, { status, detail, bad }) {
  const key = `${name}|${status}|${detail}|${bad}`;
  if (key === sign.key) return;
  sign.key = key;

  const { canvas, texture } = sign;
  const g = canvas.getContext('2d');
  const { width: w, height: h } = canvas;
  const edge = bad ? '#ef5d3f' : '#4a5468';
  g.clearRect(0, 0, w, h);
  g.fillStyle = 'rgba(12,14,18,.94)';
  g.strokeStyle = edge;
  g.lineWidth = 4;
  g.beginPath();
  if (g.roundRect) g.roundRect(4, 4, w - 8, h - 40, 14);
  else g.rect(4, 4, w - 8, h - 40);
  g.fill();
  g.stroke();
  g.beginPath(); // the little pointer under the sign
  g.moveTo(w / 2 - 16, h - 37);
  g.lineTo(w / 2, h - 8);
  g.lineTo(w / 2 + 16, h - 37);
  g.fillStyle = edge;
  g.fill();

  const font = (weight, size) => `${weight} ${size}px "Schibsted Grotesk", system-ui, sans-serif`;
  g.fillStyle = '#eef2f8';
  g.font = font(700, 40);
  g.fillText(name, 30, 62, w - 60);
  g.fillStyle = bad ? '#ef5d3f' : '#9fd0ff';
  g.font = font(700, 36);
  g.fillText(status, 30, 116, w - 60);
  g.fillStyle = '#8c95a5';
  g.font = font(500, 29);
  g.fillText(detail, 30, 162, w - 60);
  texture.needsUpdate = true;
}
