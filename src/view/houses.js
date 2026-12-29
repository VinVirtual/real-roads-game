// Turns building outlines into house fronts: bays, shops, balconies, cornices and tiled roofs.
import * as THREE from 'three';
import { makeRng, hashSeed } from '../core/rng.js';
import { BAYS } from './paint.js';
import { nearestS } from './place.js';

const PAINTS = ['#f2cf7a', '#eeb394', '#f3e7cf', '#a9c9d6', '#e79a86', '#f5ddae', '#c9d9b6', '#f0c2b8', '#e8b25c', '#f7f1e6', '#d8c3dd', '#bcd6cf'];
const AWNINGS = ['#d9402f', '#1f7a6d', '#e9a227', '#2c5f9e', '#c2487a'];
const BAY = 2.6;
const STOREY = 3.2;
const DETAIL = 62;     // walls farther than this from the road stay plain
const CORNICE = 0.55;

/** Grows (or shrinks) a ring by moving every corner along its mitre. */
function offsetRing(ring, by) {
  const n = ring.length;
  return ring.map((p, i) => {
    const a = ring[(i + n - 1) % n];
    const b = ring[(i + 1) % n];
    const n0 = edgeNormal(a, p);
    const n1 = edgeNormal(p, b);
    let mx = n0[0] + n1[0];
    let mz = n0[1] + n1[1];
    const len = Math.hypot(mx, mz) || 1;
    mx /= len; mz /= len;
    const k = by / Math.max(0.5, mx * n0[0] + mz * n0[1]);
    return [p[0] + mx * k, p[1] + mz * k];
  });
}

function edgeNormal(a, b) {
  const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
  const l = Math.hypot(dx, dz) || 1;
  return [dz / l, -dx / l];
}

class Quads {
  constructor(layered) { this.pos = []; this.nor = []; this.uv = []; this.tint = []; this.layer = []; this.index = []; this.layered = layered; }
  #corners(points, n, uvs, tint, layer) {
    const first = this.pos.length / 3;
    points.forEach((p, i) => { this.pos.push(...p); this.nor.push(...n); this.uv.push(...uvs[i]); this.tint.push(tint.r, tint.g, tint.b); if (this.layered) this.layer.push(layer); });
    return first;
  }
  tri(a, b, c, n, uvs, tint) {
    const k = this.#corners([a, b, c], n, uvs, tint, 0);
    this.index.push(k, k + 1, k + 2);
  }
  /** Corners anticlockwise as seen from outside, starting bottom left. */
  quad(a, b, c, d, n, tint, layer = 0, uv = [[0, 0], [1, 0], [1, 1], [0, 1]]) {
    const k = this.#corners([a, b, c, d], n, uv, tint, layer);
    this.index.push(k, k + 1, k + 2, k, k + 2, k + 3);
  }
  build() {
    if (!this.index.length) return null;
    const g = new THREE.BufferGeometry();
    for (const [name, data, size] of [['position', this.pos, 3], ['normal', this.nor, 3], ['uv', this.uv, 2], ['color', this.tint, 3]]) g.setAttribute(name, new THREE.Float32BufferAttribute(data, size));
    if (this.layered) g.setAttribute('aLayer', new THREE.Float32BufferAttribute(this.layer, 1));
    g.setIndex(this.index);
    return g;
  }
}

/** Joins near-straight neighbouring edges, so windows run evenly along a gently bent wall. */
function wallRuns(ring) {
  const n = ring.length;
  const turn = (i) => {
    const [a, b, c] = [ring[(i + n - 1) % n], ring[i], ring[(i + 1) % n]];
    const [p, q] = [edgeNormal(a, b), edgeNormal(b, c)];
    return Math.acos(Math.max(-1, Math.min(1, p[0] * q[0] + p[1] * q[1])));
  };
  const corners = ring.map((_, i) => i).filter((i) => turn(i) > 0.3);
  if (!corners.length) corners.push(0);
  return corners.map((from, k) => {
    const to = corners[(k + 1) % corners.length];
    const pts = [ring[from]];
    for (let i = (from + 1) % n; ; i = (i + 1) % n) { pts.push(ring[i]); if (i === to) break; }
    return pts;
  });
}

const alongRun = (pts, cum, s) => {
  let i = 0;
  while (i < pts.length - 2 && cum[i + 1] < s) i++;
  const t = (s - cum[i]) / (cum[i + 1] - cum[i] || 1);
  return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
};

export class Houses {
  constructor() { this.walls = new Quads(true); this.trims = new Quads(false); this.roofs = new Quads(false); }

  add(track, building, index, kit, balcony) {
    const rng = makeRng(hashSeed(`house${index}`));
    const { ring } = building;
    const floors = Math.max(1, Math.round((building.h - CORNICE - 0.4) / STOREY));
    const top = Math.max(3.4, building.h - CORNICE);
    const look = {
      rng, floors, storey: top / floors, top,
      tiled: rng.chance(0.2),
      sash: rng.pick([BAYS.sash, BAYS.shutter, BAYS.sash]),
      frenchFloors: rng.chance(0.75) ? [1, rng.chance(0.4) ? 2 : -1] : [],
      paint: new THREE.Color(rng.pick(PAINTS)),
      awning: rng.pick(AWNINGS),
    };
    if (look.tiled) look.paint = new THREE.Color('#ffffff');
    for (const run of wallRuns(ring)) this.#wall(track, run, look, kit, balcony);
    this.#cap(ring, top, rng);
  }

  #wall(track, pts, look, kit, balcony) {
    const cum = [0];
    for (let i = 1; i < pts.length; i++) cum.push(cum[i - 1] + Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]));
    const total = cum.at(-1);
    if (total < 0.05) return;
    const mid = alongRun(pts, cum, total / 2);
    const near = nearestS(track, mid[0], mid[1]);
    const n = edgeNormal(pts[0], pts.at(-1));
    const faces = (track.x[near.i] - mid[0]) * n[0] + (track.z[near.i] - mid[1]) * n[1] > -0.35 * near.d;
    const detailed = faces && near.d < DETAIL && total > 1.8;
    const { rng, floors, storey } = look;
    const bays = detailed ? Math.max(1, Math.round(total / BAY)) : pts.length - 1;
    const plain = look.tiled ? BAYS.tiledPlain : BAYS.plain;
    const ground = Array.from({ length: bays }, () => rng.pick([BAYS.shop, BAYS.door, BAYS.arch, BAYS.shop, BAYS.cafe, BAYS.arch]));
    for (let b = 0; b < bays; b++) {
      const [s0, s1] = detailed ? [(total * b) / bays, (total * (b + 1)) / bays] : [cum[b], cum[b + 1]];
      const p0 = alongRun(pts, cum, s0);
      const p1 = alongRun(pts, cum, s1);
      const m = edgeNormal(p0, p1);
      const nn = [m[0], 0, m[1]];
      for (let f = 0; f < (detailed ? floors : 1); f++) {
        const y0 = f * storey;
        const y1 = detailed ? y0 + storey : look.top;
        let layer = plain;
        if (detailed) {
          if (f === 0) layer = ground[b];
          else if (look.frenchFloors.includes(f)) layer = look.tiled ? BAYS.tiledFrench : BAYS.french;
          else layer = look.tiled ? BAYS.tiled : rng.chance(0.14) ? BAYS.closed : look.sash;
        }
        // Seen from outside, p1 is on the left.
        this.walls.quad([p1[0], y0, p1[1]], [p0[0], y0, p0[1]], [p0[0], y1, p0[1]], [p1[0], y1, p1[1]], nn, look.paint, layer + (rng.chance(0.55) ? 0.5 : 0)); // the half marks a window that is lit after dark
        if (!detailed || near.d > 20) continue;
        const at = [(p0[0] + p1[0]) / 2, (p0[1] + p1[1]) / 2];
        const yaw = Math.atan2(m[0], m[1]);
        if (layer === BAYS.french || layer === BAYS.tiledFrench) balcony(kit, at, y0 + 0.24 * (storey / STOREY), yaw, rng);
        if ((layer === BAYS.shop && rng.chance(0.6)) || (layer === BAYS.cafe && rng.chance(0.8))) awning(kit, at, storey * 0.8, yaw, m, look.awning);
      }
    }
  }

  #cap(ring, y, rng) {
    const stone = new THREE.Color('#efe6d4');
    const tile = new THREE.Color().setHSL(0.045, 0.1, rng.range(0.78, 1));
    const area = Math.abs(ring.reduce((a, p, i) => { const q = ring[(i + 1) % ring.length]; return a + p[0] * q[1] - q[0] * p[1]; }, 0) / 2);
    const round = ring.reduce((a, p, i) => { const q = ring[(i + 1) % ring.length]; return a + Math.hypot(p[0] - q[0], p[1] - q[1]); }, 0);
    const inset = Math.min(2.4, (area / round) * 0.7);
    const lip = offsetRing(ring, 0.16);
    const eave = offsetRing(ring, 0.42);
    const ridge = offsetRing(ring, -inset);
    const [y1, y2, y3] = [y + 0.4, y + CORNICE, y + CORNICE + 0.35 + inset * 0.5];
    const band = (a, b, ya, yb, out, color, scale) => {
      let run = 0;
      for (let i = 0; i < a.length; i++) {
        const j = (i + 1) % a.length;
        const len = Math.hypot(a[j][0] - a[i][0], a[j][1] - a[i][1]);
        if (len < 0.02) continue;
        const e = edgeNormal(a[i], a[j]);
        const up = Math.hypot(b[i][0] - a[i][0], yb - ya);
        const slope = scale ? 0.88 : Math.abs(yb - ya) < 0.02 ? -1 : 0;
        const flat = Math.sqrt(1 - slope * slope);
        out.quad([a[j][0], ya, a[j][1]], [a[i][0], ya, a[i][1]], [b[i][0], yb, b[i][1]], [b[j][0], yb, b[j][1]], [e[0] * flat, slope, e[1] * flat], color, 0,
          scale ? [[(run + len) / scale, 0], [run / scale, 0], [run / scale, up / scale], [(run + len) / scale, up / scale]] : undefined);
        run += len;
      }
    };
    band(ring, lip, y, y, this.trims, stone);
    band(lip, lip, y, y1, this.trims, stone);
    band(lip, eave, y1, y1, this.trims, stone);
    band(eave, eave, y1, y2, this.trims, stone);
    band(eave, ridge, y2, y3, this.roofs, tile, 2);
    const contour = ridge.map((p) => new THREE.Vector2(p[0], p[1]));
    for (const [a, b, c] of THREE.ShapeUtils.triangulateShape(contour, [])) {
      const at = (i) => [ridge[i][0], y3, ridge[i][1]];
      const uv = (i) => [ridge[i][0] / 2, ridge[i][1] / 2];
      const wind = (ridge[b][0] - ridge[a][0]) * (ridge[c][1] - ridge[a][1]) - (ridge[b][1] - ridge[a][1]) * (ridge[c][0] - ridge[a][0]);
      const [q, r] = wind > 0 ? [c, b] : [b, c];
      this.roofs.tri(at(a), at(q), at(r), [0, 1, 0], [uv(a), uv(q), uv(r)], tile);
    }
  }
}

function awning(kit, at, y, yaw, n, hex) {
  const w = 2.3;
  const t = [Math.cos(yaw), -Math.sin(yaw)]; // along the wall
  const p = (u, out, h) => [at[0] + t[0] * u + n[0] * out, y + h, at[1] + t[1] * u + n[1] * out];
  for (let i = 0; i < 6; i++) {
    const [u0, u1] = [-w / 2 + (w * i) / 6, -w / 2 + (w * (i + 1)) / 6];
    const c = i % 2 ? '#fbf4e4' : hex;
    kit.sheet([p(u0, 0.05, 0.35), p(u1, 0.05, 0.35), p(u1, 1.05, -0.1), p(u0, 1.05, -0.1)], c);
    kit.sheet([p(u0, 1.05, -0.1), p(u1, 1.05, -0.1), p(u1, 1.05, -0.32), p(u0, 1.05, -0.32)], c);
  }
}

/** The facade material: one texture layer per bay, tinted by the house colour only where the wall is paint. */
export function facadeMaterial({ albedo, detail }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.userData.night = { value: 0 };
  m.defines = { USE_UV: '' };
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, { tAlbedo: { value: albedo }, tDetail: { value: detail }, uNight: m.userData.night });
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float aLayer;\nvarying float vLayer;\nvarying float vHigh;\nvarying vec3 vAcross;\nvarying vec3 vUpward;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLayer = aLayer;\nvHigh = position.y;\nvAcross = normalize(normalMatrix * cross(vec3(0.0, 1.0, 0.0), normal));\nvUpward = normalize(normalMatrix * vec3(0.0, 1.0, 0.0));');
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nprecision highp sampler2DArray;\nuniform sampler2DArray tAlbedo;\nuniform sampler2DArray tDetail;\nuniform float uNight;\nvarying float vLayer;\nvarying float vHigh;\nvarying vec3 vAcross;\nvarying vec3 vUpward;\nvec4 facadeDetail;')
      .replace('#include <color_fragment>', `
        vec3 cell = vec3(vUv, floor(vLayer + 0.1));
        vec4 paint = texture(tAlbedo, cell);
        facadeDetail = texture(tDetail, cell);
        diffuseColor.rgb = paint.rgb * mix(vec3(1.0), vColor.rgb, paint.a);
        diffuseColor.rgb *= mix(0.72, 1.0, smoothstep(0.0, 1.6, vHigh));`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = facadeDetail.b;')
      .replace('#include <normal_fragment_maps>', 'vec2 slope = (facadeDetail.rg * 2.0 - 1.0) * 1.5;\nnormal = normalize(normal + vAcross * slope.x + vUpward * slope.y);')
      .replace('#include <emissivemap_fragment>', `
        float lit = step(0.3, fract(vLayer + 0.1));
        totalEmissiveRadiance += vec3(1.0, 0.56, 0.2) * facadeDetail.a * lit * uNight;`);
  };
  return m;
}
