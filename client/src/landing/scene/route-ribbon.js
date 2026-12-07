/**
 * A driving route drawn as a flat ribbon on the ground. Plain WebGL lines
 * are always 1 pixel wide, so the ribbon is rebuilt each frame at a width
 * that looks the same on screen however far the camera is.
 *
 *   const ribbon = new RouteRibbon(scene, 0xef5d3f);
 *   ribbon.setPath(points);                 // THREE.Vector3[] along the road
 *   ribbon.show(from, to, width);           // part of the route, 0..1
 *   ribbon.pointAt(fraction)                // where the ambulance is
 */
import * as THREE from '../vendor/three.js';

export class RouteRibbon {
  constructor(scene, color, opacity = 1) {
    this.points = [];
    this.lengths = [0]; // distance along the route at each point
    this.geometry = new THREE.BufferGeometry();
    this.mesh = new THREE.Mesh(
      this.geometry,
      new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.position.y = 0.01;
    scene.add(this.mesh);
  }

  setPath(points) {
    this.points = points;
    this.lengths = [0];
    for (let i = 1; i < points.length; i++)
      this.lengths.push(this.lengths[i - 1] + points[i].distanceTo(points[i - 1]));
  }

  get length() {
    return this.lengths[this.lengths.length - 1] ?? 0;
  }

  /** The point `fraction` of the way along the route, and the direction there. */
  pointAt(fraction) {
    const target = Math.min(1, Math.max(0, fraction)) * this.length;
    let i = 1;
    while (i < this.lengths.length - 1 && this.lengths[i] < target) i++;
    const a = this.points[i - 1] ?? new THREE.Vector3();
    const b = this.points[i] ?? a;
    const span = this.lengths[i] - this.lengths[i - 1] || 1;
    const t = (target - this.lengths[i - 1]) / span;
    return { position: a.clone().lerp(b, t), direction: b.clone().sub(a).normalize() };
  }

  show(from, to, width) {
    this.mesh.visible = to > from && this.points.length > 1;
    if (!this.mesh.visible) return;
    const start = from * this.length;
    const end = to * this.length;
    const path = [this.pointAt(from).position];
    for (let i = 0; i < this.points.length; i++) {
      if (this.lengths[i] > start && this.lengths[i] < end) path.push(this.points[i]);
    }
    path.push(this.pointAt(to).position);

    const positions = [];
    const half = width / 2;
    for (let i = 0; i < path.length; i++) {
      const before = path[Math.max(0, i - 1)];
      const after = path[Math.min(path.length - 1, i + 1)];
      const dx = after.x - before.x;
      const dz = after.z - before.z;
      const length = Math.hypot(dx, dz) || 1;
      const [nx, nz] = [(-dz / length) * half, (dx / length) * half];
      positions.push(path[i].x + nx, 0, path[i].z + nz, path[i].x - nx, 0, path[i].z - nz);
    }
    const indices = [];
    for (let i = 0; i < path.length - 1; i++) {
      const k = i * 2;
      indices.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
    }
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
    this.geometry.setIndex(indices);
  }
}
