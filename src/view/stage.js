// Draws a game. It reads the simulation and never changes it.
import * as THREE from 'three';
import { makeRng } from '../core/rng.js';
import { sampleTrack } from '../core/track.js';
import { RULES, laneX } from '../sim/rules.js';
import { PROPS } from '../sim/course.js';
import { Kit } from './kit.js';
import { facadeTextures, roofTexture } from './paint.js';
import { Houses, facadeMaterial } from './houses.js';
import { KERB, balcony, buildGround, furnish, sideStreets, streetGate, streetMaterials, tree } from './street.js';
import { nearestS, placeOn } from './place.js';
import { propGeometries, VARIANTS } from './props.js';
import { Rider } from './rider.js';
import { Effects } from './effects.js';
import { LOOKS, makeSky } from './sky.js';

export const QUALITY = Object.freeze({
  high: { pixelRatio: 2, shadow: 2048, far: 260, antialias: true },
  low: { pixelRatio: 1.5, shadow: 1024, far: 180, antialias: true },
});
const CHUNK = 84;
const SEE = 150;      // obstacles and pickups are drawn this far ahead
const PICKUP_LIFT = { letter: 0.78, parcel: 0.62, stamp: 0.85 };
const dummy = new THREE.Object3D();
const mixTo = (from, to, t) => from + (to - from) * t;

export class Stage {
  constructor(track, { quality = 'high', calm = false, canvas = undefined, maxPixelRatio = Infinity } = {}) {
    this.track = track;
    this.q = QUALITY[quality] ?? QUALITY.high;
    this.calm = calm;
    const renderer = new THREE.WebGLRenderer({ canvas, antialias: this.q.antialias, powerPreference: 'high-performance' });
    renderer.setPixelRatio(Math.min(globalThis.devicePixelRatio || 1, this.q.pixelRatio, maxPixelRatio));
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer = renderer;
    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog('#ffffff', 60, this.q.far);
    this.camera = new THREE.PerspectiveCamera(62, 1, 0.2, this.q.far + 5);
    this.#lights();
    this.#city();
    this.#props();
    this.rider = new Rider(this.shiny);
    this.scene.add(this.rider.group);
    this.effects = new Effects(this.scene, this.geo.letter, this.solid, calm);
    this.look = { ...LOOKS[0] };
    this.#applyLook(LOOKS[0]);
    this.time = 0;
    this.shake = 0;
    this.kick = 0;
    this.view = { fov: 62 };
    this.eye = new THREE.Vector3();
    this.course = null;
    renderer.compile(this.scene, this.camera); // hidden things too, so the first van does not cost a hitch
  }

  #lights() {
    this.sun = new THREE.DirectionalLight('#fff', 4);
    this.sun.castShadow = true;
    const s = this.sun.shadow;
    s.mapSize.set(this.q.shadow, this.q.shadow);
    Object.assign(s.camera, { left: -34, right: 34, top: 34, bottom: -34, near: 1, far: 170 });
    s.bias = -0.0006;
    s.normalBias = 0.045;
    s.radius = 2.2;
    this.fill = new THREE.HemisphereLight('#fff', '#fff', 1);
    this.sky = makeSky();
    this.scene.add(this.sun, this.sun.target, this.fill, this.sky.dome);
    // Reflections come from the same sky.
    this.reflect = new THREE.PMREMGenerator(this.renderer);
  }

  #city() {
    const { track, scene } = this;
    const matt = { vertexColors: true, metalness: 0 };
    this.solid = new THREE.MeshStandardMaterial({ ...matt, roughness: 0.82 });
    this.shiny = new THREE.MeshStandardMaterial({ ...matt, roughness: 0.48 });
    this.glow = new THREE.MeshStandardMaterial({ ...matt, roughness: 0.4, emissive: '#ffb85c', emissiveIntensity: 0.15 });
    this.facade = facadeMaterial(facadeTextures());
    const roof = new THREE.MeshStandardMaterial({ map: roofTexture(), vertexColors: true, roughness: 0.85 });
    const mats = streetMaterials();
    const from = -46;
    const to = track.length + 30;
    const count = Math.ceil(track.length / CHUNK);
    const chunks = Array.from({ length: count }, () => ({ houses: new Houses(), kit: new Kit(), bulbs: new Kit() }));
    const chunkOf = (s) => chunks[Math.max(0, Math.min(count - 1, Math.floor(s / CHUNK)))];
    track.buildings.forEach((b, i) => {
      const cx = b.ring.reduce((a, p) => a + p[0], 0) / b.ring.length;
      const cz = b.ring.reduce((a, p) => a + p[1], 0) / b.ring.length;
      const c = chunkOf(nearestS(track, cx, cz).s);
      c.houses.add(track, b, i, c.kit, balcony);
    });
    const rng = makeRng(31);
    track.trees.forEach((t) => tree(chunkOf(nearestS(track, t[0], t[1]).s).kit, t, rng));
    this.gates = track.streets.map((st, i) => { const g = streetGate(track, st, i, chunkOf(st.from).kit); scene.add(g.plate); return g; });
    const mesh = (g, m, cast = true) => { if (!g) return; const o = new THREE.Mesh(g, m); o.castShadow = cast; o.receiveShadow = true; scene.add(o); };
    chunks.forEach((c, i) => {
      const [a, b] = [i ? i * CHUNK : from, i === count - 1 ? to : (i + 1) * CHUNK];
      furnish(track, c.kit, c.bulbs, a, b, i);
      scene.add(buildGround(track, mats, a, b));
      mesh(c.houses.walls.build(), this.facade);
      mesh(c.houses.trims.build(), this.solid);
      mesh(c.houses.roofs.build(), roof);
      mesh(c.kit.build(), this.solid);
      mesh(c.bulbs.build(), this.glow, false);
    });
    const sides = sideStreets(track, mats.road);
    if (sides) scene.add(sides);
    const ground = new THREE.Mesh(new THREE.PlaneGeometry(1600, 1600), mats.walk.clone());
    ground.geometry.attributes.uv.array.forEach((v, i, a) => { a[i] = v * 400; });
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.05;
    ground.receiveShadow = true;
    scene.add(ground);
  }

  #props() {
    this.geo = propGeometries();
    this.pools = {};
    const pool = (name, size, material = this.solid) => {
      const m = new THREE.InstancedMesh(this.geo[name], material, size);
      m.castShadow = true; m.receiveShadow = true; m.frustumCulled = false; m.count = 0;
      this.scene.add(m);
      this.pools[name] = m;
    };
    for (const kind of Object.keys(PROPS)) for (let v = 0; v < VARIANTS; v++) pool(`${kind}${v}`, 24);
    pool('washingPole', 24);
    const bright = this.solid.clone();
    bright.emissive = new THREE.Color('#ffb020');
    bright.emissiveIntensity = 0.22;
    for (const n of ['letter', 'parcel', 'stamp']) pool(n, 90, bright);
  }

  #applyLook(to, t = 1) {
    const l = this.look;
    for (const k of ['top', 'low', 'glow', 'far', 'sun', 'sky', 'ground']) l[k] = l[k].clone().lerp(to[k], t);
    for (const k of ['sunPower', 'fill', 'height', 'side', 'night', 'exposure']) l[k] = mixTo(l[k], to[k], t);
    const [up, around] = [THREE.MathUtils.degToRad(l.height), this.track.heading[Math.min(20, this.track.heading.length - 1)] + THREE.MathUtils.degToRad(l.side)];
    this.sunDir = new THREE.Vector3(Math.sin(around) * Math.cos(up), Math.sin(up), -Math.cos(around) * Math.cos(up));
    const u = this.sky.uniforms;
    for (const k of ['top', 'low', 'glow', 'far']) u[k].value.copy(l[k]);
    u.sunDir.value.copy(this.sunDir);
    u.night.value = Math.min(1, l.night / 2);
    this.sun.color.copy(l.sun);
    this.sun.intensity = l.sunPower;
    this.fill.color.copy(l.sky);
    this.fill.groundColor.copy(l.ground);
    this.fill.intensity = l.fill;
    this.scene.fog.color.copy(l.low).lerp(l.far, 0.35);
    this.renderer.toneMappingExposure = l.exposure;
    this.facade.userData.night.value = l.night * 0.42;
    this.glow.emissiveIntensity = 0.12 + l.night * 1.5;
    const only = new THREE.Scene();
    only.add(this.sky.dome);
    const old = this.scene.environment;
    this.envTarget?.dispose();
    this.envTarget = this.reflect.fromScene(only, 0.02, 0.1, 10);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.45;
    old?.dispose?.();
    this.scene.add(this.sky.dome);
  }

  setLook(round) { this.look = { ...LOOKS[round % LOOKS.length] }; this.#applyLook(this.look); }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  reset() { this.effects.clear(); this.course = null; this.shake = 0; }

  /** Turns simulation events into things to look at. */
  react(events, game) {
    const at = this.rider.group.position.clone();
    const up = at.clone().setY(at.y + 0.9);
    for (const e of events) {
      if (e.type === 'land') { this.rider.land(); this.effects.puff(at); }
      else if (e.type === 'letter' || e.type === 'parcel' || e.type === 'stamp') this.effects.burst(up, e.type === 'letter' ? 2 : 14);
      else if (e.type === 'street' && e.letters > 0 && e.name !== undefined) {
        const gate = this.gates[game.street];
        if (gate) this.effects.deliver(up, gate.box, e.letters);
      } else if (e.type === 'round') { this.effects.clear(); this.setLook(e.round); }
      else if (e.type === 'bump') {
        this.shake = 1;
        this.effects.scatter(up, e.lost);
        this.effects.puff(up, 12);
        this.#knock(game, e.index);
      }
    }
  }

  #knock(game, index) {
    const o = game.course.obstacles[index];
    this.hidden.add(index);
    const p = placeOn(this.track, o.s, laneX(o.lane));
    dummy.position.set(p.x, 0, p.z);
    dummy.rotation.set(0, -p.heading, 0);
    dummy.scale.setScalar(1);
    dummy.updateMatrix();
    const side = o.lane === 0 ? -1 : 1;
    const v = new THREE.Vector3(Math.sin(p.heading) * 13 + Math.cos(p.heading) * side * 4, 6.5, -Math.cos(p.heading) * 13 + Math.sin(p.heading) * side * 4);
    this.effects.knock(this.geo[this.#variant(o)], this.solid, dummy.matrix.clone(), v);
  }

  #variant(o) { return `${o.kind}${(o.kind === 'washing' ? o.lane + o.row : o.row * 2 + o.lane) % VARIANTS}`; }

  #placeProps(game) {
    if (this.course !== game.course) { this.course = game.course; this.hidden = new Set(); }
    const counts = Object.fromEntries(Object.keys(this.pools).map((k) => [k, 0]));
    const put = (name, s, x, y, turn = 0, tilt = 0, scale = 1) => {
      const m = this.pools[name];
      if (counts[name] >= m.instanceMatrix.count) return;
      const p = placeOn(this.track, s, x, y);
      dummy.position.set(p.x, p.y, p.z);
      dummy.rotation.set(tilt, -p.heading + turn, 0, 'YXZ');
      dummy.scale.setScalar(scale);
      dummy.updateMatrix();
      m.setMatrixAt(counts[name]++, dummy.matrix);
    };
    const [near, far] = [game.s - 9, game.s + SEE];
    const pickupsTo = game.s + 95;
    game.course.obstacles.forEach((o, i) => {
      if (o.s < near || o.s > far || this.hidden.has(i)) return;
      const sway = o.kind === 'washing' && !this.calm ? Math.sin(this.time * 2.4 + o.s) * 0.05 : 0;
      // Once you are under it, the washing blows up and out of the way of the camera.
      const lift = o.kind === 'washing' ? Math.max(0, Math.min(1, (game.s - o.s - 0.4) / 2.6)) * 2.6 : 0;
      put(this.#variant(o), o.s, laneX(o.lane), lift, 0, sway);
      if (o.kind === 'washing' && o.lane !== 1) { const d = o.lane - 1; put('washingPole', o.s, d * (sampleTrack(this.track, o.s).width / 2 - 0.08), 0); }
    });
    game.course.pickups.forEach((p, i) => {
      if (p.s < near || p.s > pickupsTo || game.taken[i]) return;
      const bob = this.calm ? 0 : Math.sin(this.time * 3.4 + p.s * 0.6) * 0.07;
      put(p.kind, p.s, laneX(p.lane), p.y + PICKUP_LIFT[p.kind] + bob, this.calm ? 0 : Math.sin(this.time * 2.2 + p.s * 0.25) * 0.75, -0.12);
    });
    for (const [name, m] of Object.entries(this.pools)) { m.count = counts[name]; m.instanceMatrix.needsUpdate = true; }
  }

  /**
   * Draw one frame. `pose` is the rider between two fixed steps; `mode` is 'title' or 'ride'.
   */
  draw(game, pose, dt, mode = 'ride') {
    this.time += dt;
    const { track } = this;
    const p = placeOn(track, pose.s, pose.x, pose.y);
    const speed = mode === 'ride' && !game.over ? game.speed : 0;
    this.rider.group.position.set(p.x, p.y, p.z);
    this.rider.group.rotation.y = -p.heading;
    this.rider.pose(pose, speed, this.time, dt, this.calm);
    this.rider.lookBack(mode === 'title', dt, this.calm);
    const flash = game.safe > 0 && !game.over && !this.calm && Math.floor(game.safe * 9) % 2 === 1;
    this.rider.group.visible = !flash;
    this.#placeProps(game);
    this.#aim(pose, speed, dt, mode);
    const forward = new THREE.Vector3(Math.sin(p.heading), 0, -Math.cos(p.heading));
    const right = new THREE.Vector3(Math.cos(p.heading), 0, Math.sin(p.heading));
    this.effects.update(dt, { eye: this.camera.position, speed, forward, right, heading: p.heading });
    // The shadow box travels with the rider, a little ahead, and moves in whole texels so edges stay still.
    const c = placeOn(track, pose.s + 19);
    const texel = 68 / this.q.shadow;
    const target = this.sun.target.position.set(Math.round(c.x / texel) * texel, 0, Math.round(c.z / texel) * texel);
    this.sun.position.copy(target).addScaledVector(this.sunDir, 85);
    this.sky.uniforms.drift.value = this.calm ? 0 : this.time * 0.006;
    this.renderer.render(this.scene, this.camera);
  }

  #aim(pose, speed, dt, mode) {
    const cam = this.camera;
    const tall = cam.aspect < 1;
    if (mode === 'title') {
      // From behind and to the left, down the street, with the rider in the right half of the picture.
      const h = placeOn(this.track, pose.s).heading + 0.42 + (this.calm ? 0 : Math.sin(this.time * 0.3) * 0.07);
      const r = tall ? 5.6 : 4.4;
      const p = this.rider.group.position;
      cam.position.set(p.x - Math.sin(h) * r, tall ? 1.75 : 1.3, p.z + Math.cos(h) * r);
      const side = tall ? 0 : -1.35;
      cam.lookAt(p.x + Math.cos(h) * side, tall ? 1.7 : 1.35, p.z + Math.sin(h) * side);
      this.view.fov = tall ? 56 : 48;
      this.blend = 0;
    } else {
      const back = tall ? 6.3 : 5.3;
      const from = placeOn(this.track, pose.s - back, pose.x * 0.72, (tall ? 3.5 : 2.75) + pose.y * 0.3);
      const look = placeOn(this.track, pose.s + 9, pose.x * 0.5, tall ? 0.7 : 1.15);
      if (!this.calm) {
        this.shake = Math.max(0, this.shake - dt * 2.6);
        const j = this.shake * this.shake * 0.22;
        from.x += Math.sin(this.time * 61) * j;
        from.y += Math.sin(this.time * 73) * j;
      }
      this.blend = Math.min(1, (this.blend ?? 1) + dt * (this.calm ? 60 : 1.5));
      const k = 1 - (1 - this.blend) ** 3;
      cam.position.lerp(new THREE.Vector3(from.x, from.y, from.z), k);
      cam.lookAt(look.x, look.y, look.z);
      if (!this.calm) cam.rotateZ(-this.rider.roll * 0.1);
      const want = (tall ? 70 : 60) + (this.calm ? 0 : Math.max(0, speed - RULES.startSpeed) * 1.8 + pose.y * 1.5);
      this.view.fov += (want - this.view.fov) * Math.min(1, dt * 4);
    }
    cam.fov = this.view.fov;
    cam.updateProjectionMatrix();
    this.sky.dome.position.copy(cam.position);
  }

  /** Numbers for the budget check. */
  stats() {
    const { render, memory, programs } = this.renderer.info;
    return { calls: render.calls, triangles: render.triangles, geometries: memory.geometries, textures: memory.textures, programs: programs.length };
  }

  dispose() {
    this.scene.traverse((o) => {
      o.geometry?.dispose();
      for (const m of [o.material].flat()) { if (!m) continue; for (const v of Object.values(m)) if (v?.isTexture) v.dispose(); m.dispose(); }
    });
    this.envTarget?.dispose();
    this.reflect.dispose();
    this.renderer.dispose();
  }
}

export { KERB };
