// Tiny modelling kit: coloured primitives that merge into one geometry, so a whole prop is one draw call.
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';

const colour = new THREE.Color();
const helper = new THREE.Object3D();
const cache = new Map();

function shared(key, make) {
  if (!cache.has(key)) {
    cache.set(key, tidy(make()));
  }
  return cache.get(key);
}

/** Shared corners are stored once: about a third of the vertex work for the graphics chip. */
export function tidy(g) {
  g.deleteAttribute('uv');
  return g.index ? g : mergeVertices(g, 1e-4);
}

export class Kit {
  constructor() { this.parts = []; }

  add(geometry, hex, { at = [0, 0, 0], turn = [0, 0, 0], scale = [1, 1, 1], shade = 0 } = {}) {
    const g = geometry.clone();
    helper.position.set(...at);
    helper.rotation.set(...turn);
    helper.scale.set(...(typeof scale === 'number' ? [scale, scale, scale] : scale));
    helper.updateMatrix();
    const n = g.attributes.position.count;
    const c = new Float32Array(n * 3);
    colour.set(hex);
    const y = g.attributes.position;
    let lo = Infinity;
    let hi = -Infinity;
    if (shade) for (let i = 0; i < n; i++) { lo = Math.min(lo, y.getY(i)); hi = Math.max(hi, y.getY(i)); }
    for (let i = 0; i < n; i++) {
      const k = shade ? 1 - shade * (1 - (y.getY(i) - lo) / (hi - lo || 1)) : 1; // darker towards the bottom
      c[i * 3] = colour.r * k; c[i * 3 + 1] = colour.g * k; c[i * 3 + 2] = colour.b * k;
    }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    g.applyMatrix4(helper.matrix);
    this.parts.push(g);
    return this;
  }

  box(w, h, d, hex, o) { return this.add(shared('box', () => new THREE.BoxGeometry(1, 1, 1)), hex, { ...o, scale: [w, h, d] }); }
  soft(w, h, d, r, hex, o) { return this.add(shared(`soft${w},${h},${d},${r}`, () => new RoundedBoxGeometry(w, h, d, 3, r)), hex, o); }
  ball(r, hex, o = {}) { const s = o.scale ?? [1, 1, 1]; return this.add(r < 0.15 ? shared('small', () => new THREE.SphereGeometry(1, 12, 8)) : shared('ball', () => new THREE.SphereGeometry(1, 22, 15)), hex, { ...o, scale: s.map((v) => v * r) }); }
  bead(r, hex, o = {}) { return this.add(r < 0.16 ? shared('pea', () => new THREE.OctahedronGeometry(1, 1)) : shared('bead', () => new THREE.IcosahedronGeometry(1, 1)), hex, { ...o, scale: [r, r, r] }); }
  tube(r0, r1, h, hex, o, sides = 14) { return this.add(shared(`tube${r0},${r1},${h},${sides}`, () => new THREE.CylinderGeometry(r0, r1, h, sides)), hex, o); }
  ring(r, t, hex, o, arc = Math.PI * 2) { return this.add(shared(`ring${r},${t},${arc}`, () => new THREE.TorusGeometry(r, t, 8, 24, arc)), hex, o); }

  /** A flat triangle or quad seen from both sides, given its corners. */
  sheet(points, hex) {
    const g = new THREE.BufferGeometry();
    const n = points.length;
    const [a, b, c] = points.map((p) => new THREE.Vector3(...p));
    const up = b.sub(a).cross(c.sub(a)).normalize();
    const front = n === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3];
    g.setAttribute('position', new THREE.Float32BufferAttribute([...points, ...points].flat(), 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute([...points.flatMap(() => [up.x, up.y, up.z]), ...points.flatMap(() => [-up.x, -up.y, -up.z])], 3));
    g.setIndex([...front, ...front.toReversed().map((i) => i + n)]);
    return this.add(g, hex);
  }

  /** A round rod between two points. */
  rod(a, b, r, hex, sides = 6) {
    const from = new THREE.Vector3(...a);
    const to = new THREE.Vector3(...b);
    const g = tidy(new THREE.CylinderGeometry(r, r, from.distanceTo(to), sides));
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()));
    g.translate((a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2);
    return this.add(g, hex);
  }

  /** Copies another finished geometry in, placed by a matrix. */
  place(geometry, matrix) {
    this.parts.push(geometry.clone().applyMatrix4(matrix));
    return this;
  }

  build() {
    if (!this.parts.length) return null;
    const g = mergeGeometries(this.parts);
    this.parts = [];
    return g;
  }
}
