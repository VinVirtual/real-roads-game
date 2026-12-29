// All textures are drawn here with canvas, from nothing. There are no image files.
import * as THREE from 'three';
import { makeRng } from '../core/rng.js';

export function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

const TILE_W = 256;
const TILE_H = 320;

/** One bay of a building front, painted at once as colour, tint mask, height, roughness and glow. */
class Plate {
  constructor(rng) {
    this.rng = rng;
    this.c = Object.fromEntries(['color', 'tint', 'height', 'rough', 'glow'].map((k) => [k, canvas(TILE_W, TILE_H).getContext('2d', { willReadFrequently: true })]));
    const { color, tint, height, rough, glow } = this.c;
    for (const [ctx, fill] of [[color, '#f3efe8'], [tint, '#fff'], [height, '#808080'], [rough, '#e0e0e0'], [glow, '#000']]) { ctx.fillStyle = fill; ctx.fillRect(0, 0, TILE_W, TILE_H); }
    // Weathered plaster: soft blotches and rain streaks.
    for (let i = 0; i < 90; i++) {
      color.fillStyle = `rgba(${rng.chance(0.5) ? '255,255,250' : '120,100,80'},${rng.range(0.015, 0.05)})`;
      const r = rng.range(8, 46);
      const [x, y] = [rng.range(0, TILE_W), rng.range(0, TILE_H)];
      for (const dx of [-TILE_W, 0, TILE_W]) { color.beginPath(); color.ellipse(x + dx, y, r, r * rng.range(0.5, 1.4), 0, 0, 7); color.fill(); }
    }
  }

  rect(x, y, w, h, { color, tint = 0, height, rough, glow, round = 0, arch = 0 } = {}) {
    const paint = (ctx, fill) => {
      ctx.fillStyle = fill;
      ctx.beginPath();
      if (arch) { ctx.moveTo(x, y + h); ctx.lineTo(x, y + arch); ctx.ellipse(x + w / 2, y + arch, w / 2, arch, 0, Math.PI, 0); ctx.lineTo(x + w, y + h); ctx.closePath(); } else ctx.roundRect(x, y, w, h, round);
      ctx.fill();
    };
    const grey = (v) => `rgb(${v},${v},${v})`;
    if (color) { paint(this.c.color, color); paint(this.c.tint, grey(Math.round(tint * 255))); }
    if (height !== undefined) paint(this.c.height, grey(height));
    if (rough !== undefined) paint(this.c.rough, grey(rough));
    paint(this.c.glow, glow ?? '#000');
    return this;
  }

  shadow(x, y, w, h, strength = 0.35) {
    const g = this.c.color.createLinearGradient(0, y, 0, y + h);
    g.addColorStop(0, `rgba(30,25,35,${strength})`);
    g.addColorStop(1, 'rgba(30,25,35,0)');
    this.c.color.fillStyle = g;
    this.c.color.fillRect(x, y, w, h);
  }

  glass(x, y, w, h, { arch = 0, panes = [2, 3], frame = '#f6f3ea' } = {}) {
    this.rect(x, y, w, h, { color: frame, height: 92, rough: 130, arch });
    const [nx, ny] = panes;
    const pw = (w - 6 - (nx - 1) * 5) / nx;
    const ph = (h - 6 - (ny - 1) * 5) / ny;
    for (let i = 0; i < nx; i++) for (let j = 0; j < ny; j++) {
      const [px, py] = [x + 3 + i * (pw + 5), y + 3 + j * (ph + 5)];
      const t = this.rng.range(-8, 14);
      this.rect(px, py, pw, ph, { color: `rgb(${48 + t},${66 + t},${82 + t})`, height: 70, rough: 28, glow: `rgb(255,${200 + Math.round(t)},${120 + Math.round(t * 2)})`, arch: j === 0 && arch ? Math.min(arch, ph - 2) : 0 });
    }
    this.shadow(x, y, w, 26, 0.5);
    // A pale curtain behind some windows.
    if (this.rng.chance(0.6)) { this.c.color.fillStyle = 'rgba(240,232,215,0.28)'; this.c.color.fillRect(x + 3, y + 3, w * 0.24, h - 6); this.c.color.fillRect(x + w * 0.76, y + 3, w * 0.24 - 3, h - 6); }
  }

  stone(x, y, w, h, t = 13, arch = 0) {
    this.shadow(x - t, y + h + t, w + 2 * t, 14, 0.28);
    this.rect(x - t, y - t, w + 2 * t, h + t * 1.6, { color: '#ece4d3', height: 158, rough: 205, arch: arch ? arch + t : 0 });
    this.rect(x - t - 5, y + h + t * 0.2, w + 2 * t + 10, t * 0.75, { color: '#f4eddf', height: 190, rough: 205 });
  }

  tiles(size, ink) {
    const { color, height } = this.c;
    for (let x = 0; x < TILE_W; x += size) for (let y = 0; y < TILE_H; y += size) {
      this.rect(x + 1, y + 1, size - 2, size - 2, { color: '#eef1ee', tint: 0.12, height: 134, rough: 74 });
      color.strokeStyle = ink;
      color.fillStyle = ink;
      color.lineWidth = 2.4;
      color.beginPath(); color.arc(x, y, size * 0.36, 0, Math.PI / 2); color.stroke();
      color.beginPath(); color.arc(x + size, y + size, size * 0.36, Math.PI, Math.PI * 1.5); color.stroke();
      color.beginPath(); color.arc(x + size, y, size * 0.36, Math.PI / 2, Math.PI); color.stroke();
      color.beginPath(); color.arc(x, y + size, size * 0.36, -Math.PI / 2, 0); color.stroke();
      color.beginPath(); color.moveTo(x + size / 2, y + size * 0.3); color.lineTo(x + size * 0.7, y + size / 2); color.lineTo(x + size / 2, y + size * 0.7); color.lineTo(x + size * 0.3, y + size / 2); color.fill();
      height.fillStyle = 'rgba(0,0,0,0.25)'; height.fillRect(x, y, size, 1.5); height.fillRect(x, y, 1.5, size);
    }
  }

  shutters(x, y, w, h, ink) {
    for (const sx of [x - w / 2 - 5, x + w + 5]) {
      this.shadow(sx, y + h, w / 2, 10, 0.3);
      this.rect(sx, y, w / 2, h, { color: ink, height: 176, rough: 150 });
      for (let j = y + 8; j < y + h - 8; j += 9) { this.rect(sx + 6, j, w / 2 - 12, 4, { color: 'rgba(0,0,0,0.28)', height: 138 }); }
    }
  }
}

/** Tile order in the facade texture. */
export const BAYS = Object.freeze({ plain: 0, sash: 1, shutter: 2, french: 3, tiled: 4, tiledFrench: 5, shop: 6, door: 7, arch: 8, closed: 9, cafe: 10, tiledPlain: 11 });

export function facadeTextures() {
  const rng = makeRng(20);
  const plates = [];
  const make = (paint) => { const p = new Plate(rng); paint(p); plates.push(p); };
  const [x, w] = [82, 92];
  make(() => {});
  make((p) => { p.stone(x, 78, w, 150); p.glass(x, 78, w, 150); });
  make((p) => { p.stone(x + 6, 80, w - 12, 150, 9); p.glass(x + 6, 80, w - 12, 150); p.shutters(x + 6, 78, w - 12, 156, '#2f6b52'); });
  make((p) => { p.stone(x - 4, 60, w + 8, 236, 13); p.glass(x - 4, 60, w + 8, 240, { panes: [2, 4], frame: '#355e4c' }); });
  make((p) => { p.tiles(32, '#2b5fa8'); p.stone(x, 78, w, 150); p.glass(x, 78, w, 150); });
  make((p) => { p.tiles(32, '#2b5fa8'); p.stone(x - 4, 60, w + 8, 236); p.glass(x - 4, 60, w + 8, 240, { panes: [2, 4], frame: '#23456e' }); });
  make((p) => { // shop window
    p.rect(0, 250, TILE_W, 70, { color: '#d9cfbc', height: 150, rough: 205 });
    p.stone(28, 74, 200, 226, 15);
    p.rect(28, 74, 200, 40, { color: '#2a3f3a', height: 150, rough: 120 });
    p.glass(28, 118, 200, 140, { panes: [2, 1], frame: '#2a3f3a' });
    p.rect(28, 262, 200, 40, { color: '#2a3f3a', height: 140, rough: 120 });
    for (let i = 0; i < 11; i++) p.rect(38 + i * 17, 226 - rng.range(0, 14), 13, 30, { color: rng.pick(['#e2a33b', '#c8472f', '#e9dcc0', '#5a8f6b', '#d97f5a']), height: 84, rough: 160, glow: '#6b5230', round: 4 });
  });
  make((p) => { // panelled door
    p.rect(0, 262, TILE_W, 58, { color: '#d9cfbc', height: 150, rough: 205 });
    p.stone(74, 62, 108, 258, 16);
    p.rect(74, 62, 108, 258, { color: '#7c3a2c', height: 90, rough: 120 });
    p.glass(80, 68, 96, 40, { panes: [3, 1], frame: '#7c3a2c' });
    for (const px of [82, 132]) for (const [py, ph] of [[120, 76], [206, 96]]) p.rect(px, py, 42, ph, { color: '#8d4736', height: 112, rough: 110, round: 3 });
    p.shadow(74, 62, 108, 40, 0.5);
    p.rect(126, 204, 6, 14, { color: '#d9b35a', height: 170, rough: 60 });
  });
  make((p) => { // arched doorway with a deep, dark inside
    p.rect(0, 262, TILE_W, 58, { color: '#d9cfbc', height: 150, rough: 205 });
    p.stone(56, 66, 144, 254, 17, 66);
    p.rect(56, 66, 144, 254, { color: '#3a4a44', height: 80, rough: 150, arch: 66 });
    p.glass(64, 76, 128, 62, { arch: 58, panes: [3, 1], frame: '#3a4a44' });
    for (let i = 0; i < 6; i++) p.rect(66 + i * 21, 146, 17, 170, { color: i % 2 ? '#456058' : '#4d6a61', height: 106, rough: 140 });
    p.shadow(56, 90, 144, 60, 0.4);
  });
  make((p) => { p.stone(x, 78, w, 150); p.rect(x, 78, w, 150, { color: '#a65b3c', height: 104, rough: 150 }); for (let j = 84; j < 222; j += 9) p.rect(x + 6, j, w - 12, 4, { color: 'rgba(0,0,0,0.3)', height: 80 }); p.rect(x + w / 2 - 2, 78, 4, 150, { color: '#74402b', height: 70 }); });
  make((p) => { // cafe front, warm inside
    p.rect(0, 256, TILE_W, 64, { color: '#d9cfbc', height: 150, rough: 205 });
    p.stone(20, 70, 216, 250, 12);
    p.rect(20, 70, 216, 250, { color: '#a8322a', height: 120, rough: 110 });
    p.glass(32, 116, 84, 128, { panes: [1, 1], frame: '#a8322a' });
    p.glass(136, 84, 84, 226, { panes: [1, 2], frame: '#a8322a' });
    p.rect(32, 84, 84, 22, { color: '#f3e4c2', height: 150, rough: 140, glow: '#8a7040' });
  });
  make((p) => { p.tiles(32, '#2b5fa8'); });
  return packPlates(plates);
}

function packPlates(plates) {
  const size = TILE_W * TILE_H * 4;
  const albedo = new Uint8Array(size * plates.length);
  const detail = new Uint8Array(size * plates.length);
  plates.forEach((p, layer) => {
    const data = Object.fromEntries(Object.entries(p.c).map(([k, ctx]) => [k, ctx.getImageData(0, 0, TILE_W, TILE_H).data]));
    for (let y = 0; y < TILE_H; y++) for (let x = 0; x < TILE_W; x++) {
      const from = (y * TILE_W + x) * 4;
      const to = layer * size + ((TILE_H - 1 - y) * TILE_W + x) * 4; // flipped, so v grows upwards
      const at = (xx, yy) => data.height[(Math.min(TILE_H - 1, Math.max(0, yy)) * TILE_W + ((xx + TILE_W) % TILE_W)) * 4];
      albedo.set([data.color[from], data.color[from + 1], data.color[from + 2], data.tint[from]], to);
      detail[to] = Math.max(0, Math.min(255, 128 - (at(x + 1, y) - at(x - 1, y)) * 1.5));
      detail[to + 1] = Math.max(0, Math.min(255, 128 - (at(x, y - 1) - at(x, y + 1)) * 1.5));
      detail[to + 2] = data.rough[from];
      detail[to + 3] = data.glow[from];
    }
  });
  const pack = (data, space) => {
    const t = new THREE.DataArrayTexture(data, TILE_W, TILE_H, plates.length);
    t.format = THREE.RGBAFormat;
    t.colorSpace = space;
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    return t;
  };
  return { albedo: pack(albedo, THREE.SRGBColorSpace), detail: pack(detail, THREE.NoColorSpace) };
}

function fromCanvas(c, { srgb = true, repeat = true } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function heightToNormal(src, strength) {
  const { width: w, height: h } = src;
  const from = src.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, w, h).data;
  const out = canvas(w, h);
  const ctx = out.getContext('2d');
  const img = ctx.createImageData(w, h);
  const at = (x, y) => from[(((y + h) % h) * w + ((x + w) % w)) * 4];
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    img.data[i] = 128 - (at(x + 1, y) - at(x - 1, y)) * strength;
    img.data[i + 1] = 128 + (at(x, y + 1) - at(x, y - 1)) * strength;
    img.data[i + 2] = 255;
    img.data[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return fromCanvas(out, { srgb: false });
}

/** Squared setts in running bond, seamless. Covers `metres` in each direction. */
export function settTextures({ base = [136, 126, 116], cols = 12, rows = 16, seed = 5, spread = 20 } = {}) {
  const rng = makeRng(seed);
  const n = 512;
  const colour = canvas(n, n);
  const height = canvas(n, n);
  const c = colour.getContext('2d');
  const h = height.getContext('2d', { willReadFrequently: true });
  c.fillStyle = `rgb(${base.map((v) => Math.round(v * 0.52)).join()})`;
  c.fillRect(0, 0, n, n);
  h.fillStyle = '#404040';
  h.fillRect(0, 0, n, n);
  const [w, d] = [n / cols, n / rows];
  for (let r = 0; r < rows; r++) for (let k = 0; k < cols; k++) {
    const x = k * w + (r % 2 ? w / 2 : 0) + 1.5;
    const y = r * d + 1.5;
    const t = rng.range(-spread, spread);
    const warm = rng.range(-5, 5);
    const g = Math.round(rng.range(150, 225));
    for (const dx of [0, -n]) {
      c.fillStyle = `rgb(${Math.round(base[0] + t + warm)},${Math.round(base[1] + t)},${Math.round(base[2] + t - warm)})`;
      c.beginPath(); c.roundRect(x + dx, y, w - 3, d - 3, 5); c.fill();
      c.fillStyle = 'rgba(255,255,255,0.09)';
      c.beginPath(); c.roundRect(x + dx + 2, y + 1, w - 8, d * 0.3, 4); c.fill();
      const dome = h.createRadialGradient(x + dx + w / 2, y + d / 2, 1, x + dx + w / 2, y + d / 2, w * 0.62);
      dome.addColorStop(0, `rgb(${g},${g},${g})`);
      dome.addColorStop(1, '#606060');
      h.fillStyle = dome;
      h.beginPath(); h.roundRect(x + dx, y, w - 3, d - 3, 6); h.fill();
    }
  }
  return { map: fromCanvas(colour), normalMap: heightToNormal(height, 0.55) };
}

/** Pavement of small pale stones with a dark wave, drawn as many little squares. */
export function waveTexture() {
  const rng = makeRng(9);
  const n = 512;
  const c = canvas(n, n);
  const x = c.getContext('2d');
  x.fillStyle = '#8f897d';
  x.fillRect(0, 0, n, n);
  const size = n / 40;
  for (let i = 0; i < 40; i++) for (let j = 0; j < 40; j++) {
    const [u, v] = [(i + 0.5) / 40, (j + 0.5) / 40];
    const wave = 0.5 + 0.2 * Math.sin(v * Math.PI * 2);
    const dark = Math.abs(u - wave) < 0.13;
    const t = rng.range(-12, 12);
    x.fillStyle = dark ? `rgb(${62 + t},${64 + t},${72 + t})` : `rgb(${214 + t},${206 + t},${190 + t})`;
    x.fillRect(i * size + 1, j * size + 1, size - 1.6, size - 1.6);
  }
  return fromCanvas(c);
}

export function roofTexture() {
  const rng = makeRng(3);
  const c = canvas(256, 256);
  const x = c.getContext('2d');
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) {
    const t = rng.range(-22, 18);
    const g = x.createLinearGradient(i * 32, 0, i * 32 + 32, 0);
    g.addColorStop(0, `rgb(${112 + t},${50 + t * 0.5},${34 + t * 0.4})`);
    g.addColorStop(0.45, `rgb(${206 + t},${108 + t * 0.7},${74 + t * 0.5})`);
    g.addColorStop(1, `rgb(${120 + t},${54 + t * 0.5},${36 + t * 0.4})`);
    x.fillStyle = g;
    x.fillRect(i * 32, j * 32, 32, 32);
    x.fillStyle = 'rgba(40,10,5,0.38)';
    x.fillRect(i * 32, j * 32, 32, 4);
  }
  return fromCanvas(c);
}

/** Street plate: painted tiles, blue on cream. Names go in as plain canvas text. */
export function plateTexture(name, { width = 1024, height = 256, small = '' } = {}) {
  const c = canvas(width, height);
  const x = c.getContext('2d');
  x.fillStyle = '#f7f2e4';
  x.fillRect(0, 0, width, height);
  x.strokeStyle = '#1f4f9c';
  x.lineWidth = 14;
  x.strokeRect(18, 18, width - 36, height - 36);
  x.lineWidth = 4;
  x.strokeRect(36, 36, width - 72, height - 72);
  x.fillStyle = '#1f4f9c';
  x.textAlign = 'center';
  x.textBaseline = 'middle';
  let size = height * 0.46;
  const font = () => { x.font = `400 ${size}px "Bowlby One", "Arial Black", sans-serif`; };
  font();
  while (size > 24 && x.measureText(name).width > width - 130) { size -= 4; font(); }
  x.fillText(name, width / 2, height * (small ? 0.45 : 0.53));
  if (small) { x.font = `700 ${height * 0.13}px "Barlow Semi Condensed", Arial, sans-serif`; x.fillText(small, width / 2, height * 0.77); }
  x.strokeStyle = 'rgba(90,100,120,0.25)';
  x.lineWidth = 2;
  for (let i = height / 2; i < width; i += height / 2) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, height); x.stroke(); }
  x.beginPath(); x.moveTo(0, height / 2); x.lineTo(width, height / 2); x.stroke();
  return fromCanvas(c, { repeat: false });
}
