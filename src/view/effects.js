// Small moving things: paper drifting past, dust, letters flying into the letter box, a bumped obstacle tumbling away.
import * as THREE from 'three';
import { makeRng } from '../core/rng.js';

const PAPER = ['#f7f1e2', '#e8483a', '#f4b92f', '#2f9e8f', '#7fb4e0'];
const dummy = new THREE.Object3D();
const colour = new THREE.Color();
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

class Pool {
  constructor(scene, geometry, material, size) {
    this.mesh = new THREE.InstancedMesh(geometry, material, size);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.items = Array.from({ length: size }, () => ({ life: 0 }));
    for (let i = 0; i < size; i++) { this.mesh.setMatrixAt(i, GONE); this.mesh.setColorAt(i, colour.set('#ffffff')); }
    scene.add(this.mesh);
    this.next = 0;
  }
  spawn(item, hex) {
    const i = this.next;
    this.next = (i + 1) % this.items.length;
    this.items[i] = { spin: 4, ...item, age: 0 };
    this.mesh.setColorAt(i, colour.set(hex));
    this.mesh.instanceColor.needsUpdate = true;
  }
  update(dt, move, near) {
    this.items.forEach((p, i) => {
      if (p.life <= 0) return;
      p.life -= dt; p.age += dt;
      if (p.life <= 0) { this.mesh.setMatrixAt(i, GONE); return; }
      move(p, dt);
      dummy.position.copy(p.at);
      dummy.rotation.set(p.age * p.spin, p.age * p.spin * 0.7, 0);
      const close = near ? Math.min(1, Math.max(0, p.at.distanceTo(near) - 2.5) / 3) : 1; // nothing flaps across the lens
      dummy.scale.setScalar((p.size ?? 1) * Math.min(1, p.life * 4) * close);
      dummy.updateMatrix();
      this.mesh.setMatrixAt(i, dummy.matrix);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
  clear() { this.items.forEach((p, i) => { p.life = 0; this.mesh.setMatrixAt(i, GONE); }); this.mesh.instanceMatrix.needsUpdate = true; }
}

export class Effects {
  constructor(scene, letterGeometry, material, calm) {
    this.scene = scene;
    this.calm = calm;
    this.rng = makeRng(77); // looks only: never touches the game's own random numbers
    const flat = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.8 });
    this.paper = new Pool(scene, new THREE.PlaneGeometry(0.13, 0.09), flat, 90);
    this.dust = new Pool(scene, new THREE.IcosahedronGeometry(0.09, 0), new THREE.MeshStandardMaterial({ transparent: true, opacity: 0.55, roughness: 1 }), 40);
    this.post = new Pool(scene, letterGeometry, material, 30);
    this.streaks = new THREE.InstancedMesh(new THREE.BoxGeometry(0.018, 0.018, 1), new THREE.MeshBasicMaterial({ color: '#fff8e8', transparent: true, opacity: 0.4, depthWrite: false }), 26);
    this.streaks.frustumCulled = false;
    this.streakAt = Array.from({ length: 26 }, () => ({ x: 0, y: 0, d: -99 }));
    scene.add(this.streaks);
    this.tumble = [];
    this.wait = 0;
  }

  clear() {
    for (const p of [this.paper, this.dust, this.post]) p.clear();
    this.tumble.forEach((t) => this.scene.remove(t.mesh));
    this.tumble = [];
  }

  puff(at, n = 6, hex = '#e8dcc4') {
    if (this.calm) return;
    const r = this.rng;
    for (let i = 0; i < n; i++) this.dust.spawn({ at: at.clone().add(new THREE.Vector3(r.range(-0.3, 0.3), 0.1, r.range(-0.3, 0.3))), v: new THREE.Vector3(r.range(-1.6, 1.6), r.range(0.5, 1.8), r.range(-1.6, 1.6)), life: r.range(0.3, 0.6), size: r.range(0.7, 1.7) }, hex);
  }

  burst(at, n) {
    const r = this.rng;
    for (let i = 0; i < n; i++) this.paper.spawn({ at: at.clone(), v: new THREE.Vector3(r.range(-3.5, 3.5), r.range(2, 6), r.range(-3.5, 3.5)), life: r.range(0.7, 1.3), size: 1.6, spin: r.range(5, 12), fall: 9 }, r.pick(PAPER));
  }

  /** Letters leave the bag one after another and dive into the box. */
  deliver(from, to, n) {
    for (let i = 0; i < Math.min(n, 14); i++) this.post.spawn({ at: from.clone(), from: from.clone(), to, life: 0.55 + i * 0.045, wait: i * 0.045, size: 0.75, spin: 7 }, '#ffffff');
  }

  scatter(at, n) {
    const r = this.rng;
    for (let i = 0; i < Math.min(n, 16); i++) this.post.spawn({ at: at.clone(), v: new THREE.Vector3(r.range(-4, 4), r.range(3, 6.5), r.range(-4, 4)), life: r.range(0.9, 1.5), size: 0.8, spin: r.range(6, 12) }, '#ffffff');
  }

  knock(geometry, material, matrix, away) {
    const mesh = new THREE.Mesh(geometry, material);
    matrix.decompose(mesh.position, mesh.quaternion, mesh.scale);
    mesh.castShadow = true;
    this.scene.add(mesh);
    this.tumble.push({ mesh, v: away, age: 0 });
  }

  update(dt, { eye, speed, forward, right, heading }) {
    const r = this.rng;
    this.wait -= dt;
    if (!this.calm && this.wait <= 0 && speed > 1) {
      this.wait = 0.05;
      const at = eye.clone().addScaledVector(forward, r.range(22, 34)).addScaledVector(right, r.range(-5, 5));
      at.y = r.range(0.8, 5.5);
      this.paper.spawn({ at, v: new THREE.Vector3(r.range(-0.8, 0.8), r.range(-0.7, 0.1), r.range(-0.8, 0.8)), life: 3, spin: r.range(2, 6), fall: 0 }, r.pick(PAPER));
    }
    this.paper.update(dt, (p, t) => { p.v.y -= p.fall * t; p.at.addScaledVector(p.v, t); }, eye);
    this.dust.update(dt, (p, t) => { p.at.addScaledVector(p.v, t); p.v.multiplyScalar(1 - 3 * t); });
    this.post.update(dt, (p, t) => {
      if (!p.to) { p.v.y -= 11 * t; p.at.addScaledVector(p.v, t); return; }
      const k = Math.max(0, Math.min(1, (p.age - p.wait) / 0.5));
      p.at.lerpVectors(p.from, p.to, k * k * (3 - 2 * k));
      p.at.y += Math.sin(k * Math.PI) * 1.5;
    });
    this.tumble = this.tumble.filter((t) => {
      t.age += dt;
      t.v.y -= 16 * dt;
      t.mesh.position.addScaledVector(t.v, dt);
      if (!this.calm) { t.mesh.rotation.x -= 3 * dt; t.mesh.rotation.z += 2.4 * dt; }
      if (t.age < 1.3) return true;
      this.scene.remove(t.mesh);
      return false;
    });
    // Streaks show only near top speed, at the edges of the view.
    const fast = this.calm ? 0 : Math.max(0, (speed - 14.5) / 8);
    this.streaks.visible = fast > 0;
    if (!fast) return;
    this.streakAt.forEach((p, i) => {
      p.d -= speed * 1.7 * dt;
      if (p.d < -1) { const a = r.range(0, Math.PI); const q = r.range(2.6, 4.6); p.x = Math.cos(a) * q * 1.25; p.y = 0.5 + Math.sin(a) * q; p.d = r.range(14, 34); }
      dummy.position.copy(eye).addScaledVector(forward, p.d).addScaledVector(right, p.x);
      dummy.position.y = p.y;
      dummy.rotation.set(0, -heading, 0);
      dummy.scale.set(1, 1, 1 + fast * 2.6);
      dummy.updateMatrix();
      this.streaks.setMatrixAt(i, dummy.matrix);
    });
    this.streaks.material.opacity = Math.min(0.5, fast * 0.55);
    this.streaks.instanceMatrix.needsUpdate = true;
  }
}
