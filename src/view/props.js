// Obstacles and pickups. Every prop faces the rider along +z and stands on y = 0.
import * as THREE from 'three';
import { Kit, tidy } from './kit.js';
import { PROPS } from '../sim/course.js';

export const VARIANTS = 3;
const VAN = ['#2f9e8f', '#e9a227', '#d8574a'];
const CLOTH = [['#fdf8ec', '#e8483a', '#3a6fc4'], ['#f4b92f', '#fdf8ec', '#2f9e8f'], ['#ee7fa0', '#7fb4e0', '#fdf8ec']];
const WOOD = '#b98450';

function wheel(kit, x, z, r = 0.25, w = 0.14) {
  kit.tube(r, r, w, '#26262a', { at: [x, r, z], turn: [0, 0, Math.PI / 2] }, 18);
  kit.tube(r * 0.55, r * 0.55, w + 0.02, '#d9d6cc', { at: [x, r, z], turn: [0, 0, Math.PI / 2] }, 12);
}

function van(kit, v) {
  const body = VAN[v];
  wheel(kit, -0.58, 1.05); wheel(kit, 0.58, 1.05); wheel(kit, 0, -1.35, 0.23);
  kit.soft(1.46, 1.42, 2.1, 0.09, '#f7f1e2', { at: [0, 1.12, 0.62], shade: 0.18 });
  kit.box(1.48, 0.34, 2.12, body, { at: [0, 0.62, 0.62] });
  kit.soft(1.2, 1.18, 1.25, 0.2, body, { at: [0, 0.98, -1.02], shade: 0.15 });
  kit.box(1.02, 0.42, 1.0, '#33434f', { at: [0, 1.26, -1.12] });
  // rear doors, handles, plate, lights
  kit.box(0.64, 1.0, 0.03, '#fffaf0', { at: [-0.34, 1.22, 1.68] }).box(0.64, 1.0, 0.03, '#fffaf0', { at: [0.34, 1.22, 1.68] });
  kit.box(0.04, 1.02, 0.045, '#8c877b', { at: [0, 1.22, 1.68] });
  kit.box(0.12, 0.05, 0.06, '#3b3b3f', { at: [-0.1, 1.12, 1.71] }).box(0.12, 0.05, 0.06, '#3b3b3f', { at: [0.1, 1.12, 1.71] });
  for (const x of [-0.6, 0.6]) kit.box(0.14, 0.2, 0.05, '#e0322b', { at: [x, 0.62, 1.69] });
  kit.box(0.42, 0.13, 0.04, '#f4f0e4', { at: [0, 0.55, 1.7] });
  kit.box(1.4, 0.1, 0.12, '#3b3b3f', { at: [0, 0.38, 1.7] });
  // roof rack with parcels
  kit.box(1.1, 0.24, 0.6, '#c89256', { at: [-0.05, 1.95, 0.9], turn: [0, 0.08, 0] }).box(0.5, 0.2, 0.5, '#a9713d', { at: [0.2, 1.93, 0.2], turn: [0, -0.2, 0] });
}

function stall(kit, v) {
  const c = ['#d9402f', '#1f7a6d', '#e9a227'][v];
  wheel(kit, -0.72, -0.5, 0.33, 0.08); wheel(kit, 0.72, -0.5, 0.33, 0.08);
  kit.box(1.5, 0.5, 1.9, WOOD, { at: [0, 0.6, 0], shade: 0.35 });
  for (let i = 0; i < 4; i++) kit.box(1.52, 0.03, 1.92, '#8d5f36', { at: [0, 0.42 + i * 0.13, 0] });
  for (const x of [-0.68, 0.68]) for (const z of [-0.85, 0.85]) kit.box(0.06, 1.35, 0.06, '#f4ead4', { at: [x, 1.45, z] });
  const fruit = [['#f2872b', '#f29a3a'], ['#d8362c', '#e2504a'], ['#f4c531', '#e8b323'], ['#7dab3f', '#93bf52']];
  for (let ix = 0; ix < 2; ix++) for (let iz = 0; iz < 2; iz++) {
    const [a, b] = fruit[(ix * 2 + iz + v) % 4];
    const [cx, cz] = [ix * 0.7 - 0.35, iz * 0.86 - 0.43];
    kit.box(0.64, 0.12, 0.8, '#e0b57a', { at: [cx, 0.9, cz] });
    for (let i = 0; i < 12; i++) kit.bead(0.1, i % 2 ? a : b, { at: [cx - 0.22 + (i % 3) * 0.22, 0.99 + (i % 2) * 0.03 + iz * 0.02, cz - 0.3 + Math.floor(i / 3) * 0.2] });
  }
  for (let i = 0; i < 8; i++) {
    const x0 = -0.84 + i * 0.21;
    const s = i % 2 ? '#fbf4e4' : c;
    kit.sheet([[x0, 2.0, 1.12], [x0 + 0.21, 2.0, 1.12], [x0 + 0.21, 2.26, 0], [x0, 2.26, 0]], s);
    kit.sheet([[x0, 2.26, 0], [x0 + 0.21, 2.26, 0], [x0 + 0.21, 2.0, -1.12], [x0, 2.0, -1.12]], s);
    kit.sheet([[x0, 2.0, 1.12], [x0 + 0.21, 2.0, 1.12], [x0 + 0.105, 1.8, 1.13]], s);
  }
}

function stripes(kit, w, h, y, z, turn = 0) {
  kit.box(w, h, 0.05, '#fbf6ea', { at: [0, y, z], turn: [turn, 0, 0] });
  const n = Math.round(w / 0.3);
  for (let i = 0; i < n; i += 2) kit.box(w / n, h * 1.01, 0.056, '#e23c2e', { at: [-w / 2 + (w * (i + 0.5)) / n, y, z], turn: [turn, 0, 0] });
}

function cone(kit, x, z) {
  kit.box(0.34, 0.04, 0.34, '#e2582a', { at: [x, 0.02, z] });
  kit.tube(0.03, 0.14, 0.52, '#f0652f', { at: [x, 0.3, z] }, 14);
  kit.tube(0.075, 0.1, 0.13, '#fdf8ec', { at: [x, 0.34, z] }, 14);
}

function dig(kit) {
  for (const x of [-0.66, 0.66]) for (const z of [1.1, -1.1]) kit.box(0.07, 1.2, 0.07, '#e9a227', { at: [x, 0.6, z] });
  stripes(kit, 1.5, 0.24, 1.02, 1.12); stripes(kit, 1.5, 0.2, 0.6, 1.12); stripes(kit, 1.5, 0.24, 1.02, -1.12);
  for (let i = 0; i < 22; i++) {
    const a = i * 2.39;
    const r = 0.62 * Math.sqrt(i / 22);
    kit.bead(0.24 - r * 0.12, ['#c9a56b', '#b98f57', '#a89a88'][i % 3], { at: [Math.cos(a) * r, 0.42 - r * 0.45, Math.sin(a) * r * 1.4], turn: [a, a * 2, 0] });
  }
  kit.rod([0.25, 0.3, 0.1], [-0.15, 1.62, -0.35], 0.025, '#8d5f36').box(0.24, 0.3, 0.04, '#5a6068', { at: [0.27, 0.3, 0.12], turn: [0.3, 0, 0.2] });
  for (const x of [-0.6, 0.6]) kit.ball(0.1, '#ffb52e', { at: [x, 1.3, 1.12] });
  kit.tube(0.02, 0.02, 0.5, '#5a6068', { at: [0, 1.36, 1.12] }).add(tidy(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 3)), '#f4b92f', { at: [0, 1.46, 1.14], turn: [Math.PI / 2, Math.PI, 0] });
}

function crates(kit, v) {
  for (const [x, turn] of [[-0.38, 0.05], [0.38, -0.08]]) {
    for (let i = 0; i < 3; i++) for (const z of [-0.27, 0.27]) kit.box(0.7, 0.1, 0.03, i % 2 ? '#c08a54' : '#d4a06a', { at: [x, 0.08 + i * 0.13, z], turn: [0, turn, 0] });
    for (const e of [-0.33, 0.33]) kit.box(0.04, 0.4, 0.56, '#a9743f', { at: [x + e, 0.2, 0], turn: [0, turn, 0] });
    kit.box(0.66, 0.24, 0.5, '#7a5230', { at: [x, 0.16, 0] });
    for (let i = 0; i < 12; i++) kit.bead(0.095, [['#f2872b', '#f7a13d'], ['#f4d23c', '#efc22a'], ['#d8362c', '#e8574a']][v][i % 2], { at: [x - 0.24 + (i % 4) * 0.16, 0.39 + (i % 3) * 0.03, -0.17 + Math.floor(i / 4) * 0.17] });
  }
}

function planks(kit) {
  stripes(kit, 1.72, 0.22, 0.48, 0.06);
  stripes(kit, 1.72, 0.14, 0.2, 0.06);
  for (const x of [-0.66, 0.66]) kit.rod([x, 0, 0.17], [x, 0.58, 0.03], 0.035, '#5a6068').rod([x, 0, -0.17], [x, 0.58, 0], 0.035, '#5a6068').ball(0.075, '#ffb52e', { at: [x, 0.64, 0.03] });
}

function washing(kit, v) {
  const [a, b, c] = CLOTH[v];
  const L = 2.52;
  kit.rod([-0.98, L, 0], [0.98, L, 0], 0.018, '#efe6d2');
  const cloth = (x, w, h, hex) => {
    kit.box(w, h, 0.03, hex, { at: [x, L - h / 2, 0], turn: [0.05, 0, 0] });
    for (const e of [-w * 0.4, w * 0.4]) kit.box(0.035, 0.12, 0.06, '#c08a54', { at: [x + e, L + 0.02, 0] });
  };
  // a shirt, a towel and a pair of shorts
  cloth(-0.55, 0.5, 1.0, a);
  for (const d of [-1, 1]) kit.box(0.17, 0.42, 0.03, a, { at: [-0.55 + d * 0.32, L - 0.21, 0], turn: [0, 0, d * 0.35] });
  for (let i = 0; i < 4; i++) kit.box(0.03, 0.03, 0.04, '#5d5548', { at: [-0.55, L - 0.2 - i * 0.2, 0.02] });
  cloth(0.08, 0.46, 1.36, b);
  for (let i = 0; i < 3; i++) kit.box(0.47, 0.09, 0.034, c, { at: [0.08, L - 0.75 - i * 0.2, -0.002 + i * -0.004] });
  cloth(0.66, 0.46, 0.34, c);
  for (const d of [-0.125, 0.125]) kit.box(0.2, 0.5, 0.03, c, { at: [0.66 + d, L - 0.56, 0], turn: [0, 0, d * 0.4] });
}

function washingPole(kit) {
  kit.tube(0.05, 0.06, 2.62, '#f7f1e2', { at: [0, 1.31, 0] }, 8).ball(0.09, '#2f9e8f', { at: [0, 2.65, 0] }).tube(0.2, 0.24, 0.1, '#2f9e8f', { at: [0, 0.05, 0] });
}

function letter(kit) {
  kit.box(0.8, 0.52, 0.05, '#ffc928');
  for (let i = 0; i < 6; i++) { // airmail edge
    const c = i % 2 ? '#2c62c4' : '#e23c2e';
    for (const y of [-0.215, 0.215]) kit.box(0.11, 0.06, 0.056, c, { at: [-0.335 + i * 0.134, y * 1.08, 0] });
  }
  for (const z of [0.028, -0.028]) kit.sheet([[-0.37, 0.2, z], [0.37, 0.2, z], [0, -0.06, z * 1.4]], '#ffe58a').tube(0.085, 0.085, 0.03, '#d8362c', { at: [0, -0.04, z * 1.4], turn: [Math.PI / 2, 0, 0] });
}

function parcel(kit) {
  kit.soft(0.72, 0.56, 0.56, 0.04, '#cf9450', { shade: 0.2 });
  kit.box(0.1, 0.575, 0.575, '#e23c2e').box(0.735, 0.575, 0.1, '#e23c2e');
  for (const d of [-1, 1]) kit.ring(0.11, 0.03, '#e23c2e', { at: [d * 0.11, 0.38, 0], turn: [0, 0.4 * d, 0] });
}

function stamp(kit) {
  kit.box(0.62, 0.74, 0.05, '#fffaf0');
  for (let i = 0; i < 7; i++) for (const d of [-1, 1]) { kit.tube(0.035, 0.035, 0.05, '#fffaf0', { at: [-0.27 + i * 0.09, d * 0.37, 0], turn: [Math.PI / 2, 0, 0] }, 8); kit.tube(0.035, 0.035, 0.05, '#fffaf0', { at: [d * 0.31, -0.3 + i * 0.1, 0], turn: [Math.PI / 2, 0, 0] }, 8); }
  kit.box(0.5, 0.62, 0.06, '#2f9e8f');
  // a heart, because it mends a bump
  for (const z of [0.035, -0.035]) for (const d of [-1, 1]) kit.ball(0.11, '#ffd25a', { at: [d * 0.08, 0.05, z], scale: [1, 1, 0.3] }).box(0.2, 0.2, 0.04, '#ffd25a', { at: [0, -0.02, z], turn: [0, 0, Math.PI / 4] });
}

const MAKERS = { van, stall, dig, crates, planks, washing };

export function propGeometries() {
  const out = {};
  for (const kind of Object.keys(PROPS)) for (let v = 0; v < VARIANTS; v++) { const kit = new Kit(); MAKERS[kind](kit, v); out[`${kind}${v}`] = kit.build(); }
  for (const [name, make] of Object.entries({ washingPole, letter, parcel, stamp })) { const kit = new Kit(); make(kit); out[name] = kit.build(); }
  return out;
}
