// Tavi, a red panda who delivers late letters by scooter. Built from simple shapes; all motion is procedural.
import * as THREE from 'three';
import { Kit, tidy } from './kit.js';

const RUST = '#c9552b';
const CREAM = '#fff3dc';
const DARK = '#3b2320';
const COAT = '#f4b62f';
const PAINT = '#1f8f86';
const TAIL = 9;

function scooter() {
  const k = new Kit();
  k.soft(0.44, 0.4, 0.82, 0.15, PAINT, { at: [0, 0.52, 0.36], shade: 0.25 });
  k.soft(0.36, 0.1, 0.72, 0.045, '#4a2d22', { at: [0, 0.76, 0.3] });                  // seat
  k.soft(0.4, 0.09, 0.62, 0.04, PAINT, { at: [0, 0.3, -0.18] });                       // floor
  k.box(0.3, 0.02, 0.5, '#3b3b3f', { at: [0, 0.355, -0.18] });
  k.soft(0.5, 0.72, 0.09, 0.04, PAINT, { at: [0, 0.62, -0.46], turn: [0.24, 0, 0], shade: 0.2 }); // shield
  k.box(0.07, 0.66, 0.1, CREAM, { at: [0, 0.63, -0.5], turn: [0.24, 0, 0] });
  k.tube(0.045, 0.05, 0.36, '#d9d6cc', { at: [0, 1.02, -0.4], turn: [0.24, 0, 0] });
  k.soft(0.3, 0.2, 0.22, 0.08, PAINT, { at: [0, 1.12, -0.42] });
  k.tube(0.09, 0.075, 0.08, '#fff1c4', { at: [0, 1.13, -0.55], turn: [Math.PI / 2, 0, 0] }, 18);
  k.rod([-0.36, 1.18, -0.34], [0.36, 1.18, -0.34], 0.022, '#d9d6cc');
  for (const d of [-1, 1]) {
    k.tube(0.035, 0.035, 0.13, '#3b2320', { at: [d * 0.36, 1.18, -0.34], turn: [0, 0, Math.PI / 2] });
    k.rod([d * 0.27, 1.18, -0.36], [d * 0.36, 1.42, -0.42], 0.01, '#d9d6cc').tube(0.07, 0.07, 0.02, '#d9d6cc', { at: [d * 0.36, 1.46, -0.43], turn: [Math.PI / 2, 0, 0] }, 16);
    // letter bags on both sides
    k.soft(0.17, 0.36, 0.52, 0.05, '#8c4a2f', { at: [d * 0.31, 0.56, 0.42], shade: 0.25 });
    k.soft(0.19, 0.15, 0.54, 0.05, '#a65b3a', { at: [d * 0.315, 0.69, 0.42] });
    k.box(0.03, 0.09, 0.05, '#f2cf7a', { at: [d * 0.41, 0.6, 0.42] });
    k.box(0.02, 0.2, 0.3, '#fffaf0', { at: [d * 0.27, 0.84, 0.4], turn: [0.2, 0, d * 0.1] }).box(0.02, 0.18, 0.28, '#eadfc8', { at: [d * 0.31, 0.82, 0.48], turn: [-0.14, 0, -d * 0.12] });
  }
  k.soft(0.2, 0.09, 0.05, 0.02, '#ff4a35', { at: [0, 0.6, 0.78] });
  k.box(0.24, 0.13, 0.02, '#f7f2e4', { at: [0, 0.43, 0.785] });
  k.soft(0.17, 0.09, 0.42, 0.04, PAINT, { at: [0, 0.53, -0.66], turn: [-0.12, 0, 0] });  // front mudguard
  for (const d of [-1, 1]) k.rod([d * 0.075, 0.25, -0.66], [d * 0.06, 0.95, -0.45], 0.022, '#d9d6cc');
  k.tube(0.04, 0.05, 0.4, '#b9b6ac', { at: [0.17, 0.22, 0.6], turn: [Math.PI / 2, 0, 0] });
  return k.build();
}

function wheel() {
  const k = new Kit();
  const across = [0, 0, Math.PI / 2];
  k.ring(0.19, 0.06, '#26262a', { turn: [0, Math.PI / 2, 0] }).tube(0.15, 0.15, 0.06, CREAM, { turn: across }, 20).tube(0.05, 0.05, 0.12, '#8b8f96', { turn: across });
  for (let i = 0; i < 5; i++) { const a = (i * Math.PI * 2) / 5; k.tube(0.026, 0.026, 0.066, '#b9b6ac', { at: [0, Math.cos(a) * 0.095, Math.sin(a) * 0.095], turn: across }, 8); }
  return k.build();
}

function torso() {
  const k = new Kit();
  k.ball(0.26, COAT, { at: [0, 0.27, 0], scale: [1, 1.18, 0.86], shade: 0.22 });
  k.ball(0.275, '#e2a01f', { at: [0, 0.06, 0], scale: [1, 0.4, 0.9] });
  k.ring(0.15, 0.065, '#d8362c', { at: [0, 0.53, 0], turn: [Math.PI / 2, 0, 0] });             // scarf
  k.soft(0.12, 0.4, 0.05, 0.02, '#d8362c', { at: [0.1, 0.42, 0.24], turn: [0.35, 0, 0.18] });
  k.rod([-0.2, 0.48, 0.12], [0.24, 0.04, 0.2], 0.022, '#6b3a27');                               // strap
  for (const d of [-1, 1]) {
    k.rod([d * 0.2, 0.42, -0.04], [d * 0.31, 0.24, -0.26], 0.075, COAT, 10).ball(0.078, COAT, { at: [d * 0.31, 0.24, -0.26] });
    k.rod([d * 0.31, 0.24, -0.26], [d * 0.33, 0.33, -0.47], 0.065, COAT, 10).ball(0.082, DARK, { at: [d * 0.33, 0.34, -0.49] });
    k.rod([d * 0.14, 0.02, -0.02], [d * 0.18, -0.06, -0.34], 0.09, DARK, 10).ball(0.09, DARK, { at: [d * 0.18, -0.06, -0.34] });
    k.rod([d * 0.18, -0.06, -0.34], [d * 0.16, -0.38, -0.28], 0.075, DARK, 10).soft(0.13, 0.09, 0.24, 0.04, DARK, { at: [d * 0.16, -0.42, -0.33] });
  }
  return k.build();
}

function head() {
  const k = new Kit();
  k.ball(0.27, RUST, { scale: [1.12, 0.96, 0.98] });
  // face, towards -z
  k.ball(0.13, CREAM, { at: [0, -0.07, -0.21], scale: [1.15, 0.8, 0.8] }).ball(0.036, '#221412', { at: [0, -0.03, -0.32], scale: [1.3, 0.9, 0.8] });
  for (const d of [-1, 1]) {
    k.ball(0.085, CREAM, { at: [d * 0.2, -0.05, -0.14], scale: [0.9, 1, 0.7] });
    k.ball(0.05, CREAM, { at: [d * 0.11, 0.105, -0.225], scale: [1.2, 0.7, 0.5] });
    k.ball(0.04, '#221412', { at: [d * 0.105, 0.02, -0.245] }).ball(0.013, '#ffffff', { at: [d * 0.095, 0.035, -0.283] });
    k.ball(0.055, DARK, { at: [d * 0.115, -0.05, -0.222], scale: [0.6, 1.1, 0.4] });
    // ears stick out through the helmet
    k.ball(0.115, RUST, { at: [d * 0.25, 0.2, 0.01], scale: [0.9, 1.1, 0.5], turn: [0, 0, -d * 0.5] });
    k.ball(0.085, CREAM, { at: [d * 0.262, 0.205, -0.035], scale: [0.85, 1.05, 0.4], turn: [0, 0, -d * 0.5] }).ball(0.07, CREAM, { at: [d * 0.285, 0.265, 0.01], scale: [0.8, 0.9, 0.55] });
  }
  // open helmet with goggles pushed back
  const shell = tidy(new THREE.SphereGeometry(0.3, 28, 12, 0, Math.PI * 2, 0, Math.PI * 0.47));
  k.add(shell, '#fff6e2', { at: [0, 0.03, 0.03], scale: [1.08, 1, 1.02], turn: [0.32, 0, 0] });
  k.ring(0.302, 0.026, PAINT, { at: [0, 0.035, 0.03], turn: [Math.PI / 2 + 0.32, 0, 0], scale: [1.08, 1.02, 1] });
  k.box(0.085, 0.014, 0.5, '#d8362c', { at: [0, 0.325, 0.05], turn: [0.32, 0, 0] });
  k.rod([-0.31, 0.12, 0.03], [0.31, 0.12, 0.03], 0.001, DARK);
  return k.build();
}

export class Rider {
  constructor(material) {
    this.group = new THREE.Group();
    this.tilt = new THREE.Group();
    this.group.add(this.tilt);
    const mesh = (g, parent, x = 0, y = 0, z = 0) => { const m = new THREE.Mesh(g, material); m.castShadow = true; m.receiveShadow = true; m.position.set(x, y, z); parent.add(m); return m; };
    mesh(scooter(), this.tilt);
    const w = wheel();
    this.wheels = [mesh(w, this.tilt, 0, 0.25, -0.68), mesh(w, this.tilt, 0, 0.25, 0.5)];
    this.panda = new THREE.Group();
    this.panda.position.set(0, 0.8, 0.2);
    this.tilt.add(this.panda);
    this.torso = mesh(torso(), this.panda);
    this.head = mesh(head(), this.panda, 0, 0.78, -0.05);
    this.tail = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 16, 12), new THREE.MeshStandardMaterial({ roughness: 0.9 }), TAIL);
    this.tail.castShadow = true;
    this.tail.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < TAIL; i++) this.tail.setColorAt(i, c.set(i === TAIL - 1 ? DARK : i % 2 ? '#f0b27a' : '#b5441f'));
    this.tilt.add(this.tail);
    this.bits = new THREE.Object3D();
    this.roll = 0; this.rollSpeed = 0; this.sway = 0; this.crouch = 0; this.squash = 0; this.lastX = 0; this.spin = 0;
    this.pose({ x: 0, y: 0, vy: 0, tuck: 0 }, 0, 0, 1 / 60, false);
  }

  land() { this.squash = 1; }

  /** On the start screen the courier looks over the shoulder at you. */
  lookBack(on, dt, calm) {
    this.glance = (this.glance ?? (on ? 1 : 0)) + ((on ? 1 : 0) - (this.glance ?? 0)) * Math.min(1, dt * 6);
    this.head.rotation.y += this.glance * (2.25 + (calm ? 0 : Math.sin(this.lastTime * 0.9) * 0.12));
  }

  pose(body, speed, time, dt, calm) {
    const side = dt > 0 ? (body.x - this.lastX) / dt : 0;
    this.lastX = body.x;
    this.lastTime = time;
    // Lean into the lane change on a light spring.
    const want = calm ? 0 : Math.max(-1, Math.min(1, side / 9.5)) * 0.42;
    this.rollSpeed += ((want - this.roll) * 160 - this.rollSpeed * 17) * dt;
    this.roll += this.rollSpeed * dt;
    this.sway += (this.roll - this.sway) * Math.min(1, dt * 5);
    this.crouch += ((body.tuck > 0 ? 1 : 0) - this.crouch) * Math.min(1, dt * 18);
    this.squash *= Math.max(0, 1 - dt * 7);
    const air = body.y > 0.02 ? 1 : 0;
    this.tilt.rotation.set(air ? Math.max(-0.2, Math.min(0.3, body.vy * 0.035)) : 0, -this.roll * 0.45, -this.roll);
    this.tilt.scale.set(1 + this.squash * 0.08, 1 - this.squash * 0.14, 1);
    this.tilt.position.y = calm || air ? 0 : Math.abs(Math.sin(time * 23)) * 0.012;
    this.spin += (speed * dt) / 0.25;
    for (const w of this.wheels) w.rotation.x = -this.spin;
    const c = this.crouch;
    this.torso.rotation.x = -0.12 - c * 1.05;
    this.torso.scale.y = 1 - c * 0.18;
    this.head.position.set(0, 0.78 - c * 0.52, -0.08 - c * 0.4);
    this.head.rotation.set(c * 0.25, -this.roll * 0.5, this.roll * 0.6);
    this.#wag(time, calm, c, air);
  }

  #wag(time, calm, c, air) {
    const b = this.bits;
    let [x, y, z] = [0, 0.93, 0.4];
    for (let i = 0; i < TAIL; i++) {
      const t = i / (TAIL - 1);
      const wave = calm ? 0 : Math.sin(time * 6.5 - i * 0.55) * 0.05 * t;
      const lift = 0.85 - c * 0.75 + air * 0.25;
      x += this.sway * 0.2 * t * 1.6 + wave;
      const angle = lift * (0.35 + t * 1.15);
      y += Math.sin(angle) * 0.125;
      z += Math.cos(angle) * 0.125;
      b.position.set(x, y, z);
      const r = 0.085 + Math.sin(Math.min(1, t * 1.15 + 0.12) * Math.PI) * 0.085;
      b.scale.set(r, r * 1.02, r);
      b.updateMatrix();
      this.tail.setMatrixAt(i, b.matrix);
    }
    this.tail.instanceMatrix.needsUpdate = true;
  }
}
