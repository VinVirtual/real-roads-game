// The ground: road, kerbs, pavement, tram rails, side streets, and everything standing along the way.
import * as THREE from 'three';
import { makeRng, hashSeed } from '../core/rng.js';
import { RULES } from '../sim/rules.js';
import { placeOn } from './place.js';
import { settTextures, waveTexture, plateTexture } from './paint.js';

export const KERB = 0.13;
const PAPER = ['#e8483a', '#f4b92f', '#2f9e8f', '#f7f1e2', '#3a6fc4', '#ee7fa0'];

/** A flat strip that follows the road. `edge(p, s)` gives its left and right offsets. */
export function ribbon(track, from, to, { edges, y = 0, uv = 'road', across = 1, step = 2 }) {
  const pos = [];
  const uvs = [];
  const idx = [];
  const n = Math.max(1, Math.ceil((to - from) / step));
  for (let i = 0; i <= n; i++) {
    const s = from + ((to - from) * i) / n;
    const mid = placeOn(track, s);
    for (let [side, off] of edges(mid).entries()) {
      // Do not let the inside of a bend fold over itself.
      const limit = Math.abs(mid.curvature) > 1e-3 ? 0.88 / Math.abs(mid.curvature) : 1e6;
      if (off * mid.curvature > 0) off = Math.sign(off) * Math.min(Math.abs(off), limit);
      const p = placeOn(track, s, off, Array.isArray(y) ? y[side] : y);
      pos.push(p.x, p.y, p.z);
      if (uv === 'world') uvs.push(p.x / 3, -p.z / 3);
      else if (uv === 'strip') uvs.push(side, s / across);
      else uvs.push(off / 3, s / 3);
    }
    if (i) { const k = i * 2; idx.push(k - 2, k - 1, k, k - 1, k + 1, k); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function streetMaterials() {
  const road = settTextures();
  const walk = settTextures({ base: [206, 197, 180], cols: 22, rows: 22, seed: 8, spread: 14 });
  const std = (o) => new THREE.MeshStandardMaterial({ roughness: 0.9, ...o });
  return {
    road: std({ ...road, roughness: 0.62, normalScale: new THREE.Vector2(0.9, 0.9) }),
    walk: std({ ...walk, roughness: 0.85, normalScale: new THREE.Vector2(0.4, 0.4) }),
    wave: std({ map: waveTexture(), roughness: 0.75 }),
    kerb: std({ color: '#d8d0c0' }),
    line: std({ color: '#d9d0be', roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    rail: std({ color: '#8b8f96', metalness: 0.85, roughness: 0.28, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }),
    groove: std({ color: '#2a2624', polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
  };
}

export function buildGround(track, mats, from, to) {
  const group = new THREE.Group();
  const half = (p) => p.width / 2;
  const add = (g, m, cast = false) => { const mesh = new THREE.Mesh(g, m); mesh.receiveShadow = true; mesh.castShadow = cast; group.add(mesh); };
  add(ribbon(track, from, to, { edges: (p) => [-half(p), half(p)] }), mats.road);
  for (const d of [-1, 1]) {
    const pair = (a, b) => (p) => (d < 0 ? [-half(p) - b, -half(p) - a] : [half(p) + a, half(p) + b]);
    const lift = (a, b) => (d < 0 ? [b, a] : [a, b]);
    add(ribbon(track, from, to, { edges: pair(0, 0.02), y: lift(0, KERB) }), mats.kerb);
    add(ribbon(track, from, to, { edges: pair(0.02, 0.24), y: KERB }), mats.kerb);
    add(ribbon(track, from, to, { edges: pair(0.24, 1.44), y: KERB, uv: 'strip', across: 2.4 }), mats.wave);
    add(ribbon(track, from, to, { edges: pair(1.44, 16), y: KERB - 0.004, uv: 'world' }), mats.walk);
    const lane = d * RULES.laneGap / 2;
    add(ribbon(track, from, to, { edges: () => [lane - 0.04, lane + 0.04], y: 0.006 }), mats.line);
  }
  for (const [a, b] of track.rails) {
    const [s0, s1] = [Math.max(a, from), Math.min(b, to)];
    if (s1 - s0 < 1) continue;
    for (const x of [-0.45, 0.45]) { // 900 mm gauge
      add(ribbon(track, s0, s1, { edges: () => [x - 0.07, x + 0.07], y: 0.008 }), mats.groove);
      add(ribbon(track, s0, s1, { edges: () => [x - 0.03, x + 0.03], y: 0.013 }), mats.rail);
    }
  }
  return group;
}

/** Mouths of the real side streets, so junctions read as junctions. */
export function sideStreets(track, material) {
  const pos = [];
  const uv = [];
  for (const j of track.junctions) {
    const f = [Math.sin(j.heading), -Math.cos(j.heading)];
    const r = [-f[1], f[0]];
    const w = Math.min(j.width, 7) / 2;
    const near = placeOn(track, j.s);
    const start = near.width / 2 + 0.05;
    const corner = (along, side) => [j.x + f[0] * along + r[0] * side * w, KERB + 0.012, j.z + f[1] * along + r[1] * side * w];
    const [a, b, c, d] = [corner(start, -1), corner(start, 1), corner(38, 1), corner(38, -1)];
    for (const p of [a, b, c, a, c, d]) { pos.push(...p); uv.push(p[0] / 3, p[2] / 3); }
  }
  if (!pos.length) return null;
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, material);
  mesh.receiveShadow = true;
  return mesh;
}

export function balcony(kit, at, y, yaw, rng) {
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  const p = (u, out, h) => [at[0] + cos * u + sin * out, y + h, at[1] - sin * u + cos * out];
  const o = (u, out, h) => ({ at: p(u, out, h), turn: [0, yaw, 0] });
  const iron = '#23312f';
  kit.box(1.75, 0.12, 0.62, '#e6dcc8', o(0, 0.31, -0.06));
  kit.box(1.7, 0.05, 0.05, iron, o(0, 0.58, 0.95));
  for (const e of [-0.83, 0.83]) { kit.box(0.05, 0.05, 0.56, iron, o(e, 0.3, 0.95)); kit.box(0.04, 0.95, 0.04, iron, o(e, 0.58, 0.47)); }
  for (let i = -3; i <= 3; i++) kit.box(0.022, 0.92, 0.022, iron, o(i * 0.21, 0.58, 0.47));
  if (rng.chance(0.4)) {
    const bloom = rng.pick(['#e23b4e', '#f06fa0', '#ffb02e', '#ffffff']);
    for (const u of [-0.45, 0.4]) {
      kit.box(0.5, 0.17, 0.2, '#b9603c', o(u, 0.66, 0.7));
      for (let i = 0; i < 5; i++) kit.bead(rng.range(0.07, 0.12), i % 2 ? '#4f8a45' : bloom, { at: p(u + rng.range(-0.22, 0.22), 0.68 + rng.range(-0.06, 0.08), 0.85 + rng.range(-0.05, 0.12)) });
    }
  }
}

/** Lamps in pairs, and paper bunting strung between most of them. */
export function furnish(track, kit, bulbs, from, to, seed) {
  const rng = makeRng(hashSeed(`street${seed}`));
  const GAP = 26;
  for (let k = Math.ceil(from / GAP); k * GAP < to; k++) {
    const s = k * GAP;
    if (s < 4 || s > track.length - 4) continue;
    const mid = placeOn(track, s);
    const off = mid.width / 2 + 0.62;
    const ends = [-1, 1].map((d) => placeOn(track, s, d * off, KERB));
    ends.forEach((p) => lamp(kit, bulbs, p));
    if (rng.chance(0.72)) bunting(kit, bulbs, ends, rng);
    for (const d of [-1, 1]) for (let i = 1; i < 6; i++) {
      const p = placeOn(track, s + (GAP * i) / 6, d * (placeOn(track, s + (GAP * i) / 6).width / 2 + 0.3), KERB);
      kit.tube(0.07, 0.09, 0.62, '#4a4f55', { at: [p.x, p.y + 0.31, p.z] }, 8);
      kit.ball(0.085, '#d9d2c2', { at: [p.x, p.y + 0.66, p.z] });
    }
  }
}

function lamp(kit, bulbs, p) {
  const iron = '#1f3a36';
  const o = (y, turn = [0, -p.heading, 0]) => ({ at: [p.x, p.y + y, p.z], turn });
  kit.tube(0.16, 0.22, 0.5, iron, o(0.25), 10);
  kit.tube(0.055, 0.09, 4.2, iron, o(2.5), 8);
  kit.tube(0.1, 0.1, 0.08, iron, o(4.55), 8);
  bulbs.tube(0.24, 0.13, 0.5, '#ffe2a8', o(4.86), 6);
  kit.tube(0.05, 0.3, 0.22, iron, o(5.22), 6);
  kit.ball(0.06, iron, o(5.38));
}

function bunting(kit, bulbs, [a, b], rng) {
  const y = 5;
  const sag = 0.9;
  const n = 16;
  const at = (t) => [a.x + (b.x - a.x) * t, y - sag * 4 * t * (1 - t), a.z + (b.z - a.z) * t];
  const shift = rng.int(6);
  const lights = rng.chance(0.45);
  for (let i = 0; i < n; i++) {
    const [p, q] = [at(i / n), at((i + 1) / n)];
    kit.rod(p, q, 0.012, '#5d5548', 3);
    const c = PAPER[(i + shift) % PAPER.length];
    const m = at((i + 0.5) / n);
    if (lights) bulbs.bead(0.1, i % 2 ? '#ffd98a' : c, { at: [m[0], m[1] - 0.12, m[2]] });
    else kit.sheet([p, q, [m[0], m[1] - 0.52, m[2]]], c);
  }
}

/** A wide painted plate over the road where each street begins, and a letter box beside it. */
export function streetGate(track, street, index, kit) {
  const s = Math.max(9, street.from);
  const mid = placeOn(track, s);
  const off = mid.width / 2 + 0.45;
  const iron = '#1f3a36';
  for (const d of [-1, 1]) {
    const p = placeOn(track, s, d * off, KERB);
    kit.tube(0.07, 0.1, 5.1, iron, { at: [p.x, p.y + 2.55, p.z] }, 8);
    kit.ball(0.13, '#e9a227', { at: [p.x, p.y + 5.15, p.z] });
  }
  const [l, r] = [-1, 1].map((d) => placeOn(track, s, d * off, 5));
  kit.rod([l.x, 5, l.z], [r.x, 5, r.z], 0.045, iron);
  const w = 4.4;
  kit.box(w + 0.16, 1.24, 0.07, '#2a4f86', { at: [mid.x, 4.32, mid.z], turn: [0, -mid.heading, 0] });
  const plate = new THREE.Mesh(new THREE.PlaneGeometry(w, 1.1), plateMaterial(street.name));
  plate.position.set(mid.x - Math.sin(mid.heading) * 0.05, 4.32, mid.z + Math.cos(mid.heading) * 0.05);
  plate.rotation.y = -mid.heading;
  plate.name = `plate-${index}`;
  const box = placeOn(track, s + 5, off + 0.35, KERB);
  letterBox(kit, box);
  return { plate, box: new THREE.Vector3(box.x, 1.35, box.z) };
}

function plateMaterial(name) {
  const map = plateTexture(name);
  return new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.28, roughness: 0.35 });
}

function letterBox(kit, p) {
  const o = (y) => ({ at: [p.x, p.y + y, p.z], turn: [0, -p.heading, 0] });
  const back = (y, d) => ({ at: [p.x - Math.sin(p.heading) * d, p.y + y, p.z + Math.cos(p.heading) * d], turn: [0, -p.heading, 0] });
  kit.tube(0.34, 0.36, 0.16, '#28343c', o(0.08), 20);
  kit.tube(0.31, 0.31, 1.25, '#d8362c', o(0.78), 20);
  kit.tube(0.37, 0.37, 0.08, '#b92a22', o(1.42), 20);
  kit.ball(0.35, '#d8362c', { ...o(1.44), scale: [1, 0.45, 1] });
  kit.box(0.36, 0.05, 0.05, '#1c1c1c', back(1.2, 0.31));
  kit.box(0.3, 0.2, 0.03, '#f7f2e4', back(0.92, 0.31));
}

export function tree(kit, [x, z], rng) {
  const h = rng.range(3.4, 4.6);
  kit.tube(0.1, 0.18, h, '#6b4a35', { at: [x, h / 2, z] }, 8);
  const greens = ['#5d8f3f', '#6fa34a', '#4f7f3a', '#82b257'];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const d = i ? rng.range(0.6, 1.3) : 0;
    kit.bead(rng.range(0.75, 1.25), greens[i % 4], { at: [x + Math.cos(a) * d, h + rng.range(-0.1, 1.3), z + Math.sin(a) * d], turn: [a, a, 0] });
  }
}
