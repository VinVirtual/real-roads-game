// Reads a track file. The file may come from anywhere, so everything is checked before use.
import { cleanName } from './text.js';

export const CREDIT = '© OpenStreetMap contributors';
const MAX = { samples: 20000, buildings: 6000, ring: 260, streets: 200, junctions: 1000, trees: 1000, rails: 200 };

export class TrackError extends Error {}

const fail = (m) => { throw new TrackError(`Track file: ${m}`); };
const num = (v, what, lo = -1e6, hi = 1e6) => (typeof v === 'number' && v >= lo && v <= hi ? v : fail(`${what} is not a sensible number`));
const list = (v, what, max) => (Array.isArray(v) && v.length <= max ? v : fail(`${what} is missing or too long`));

function undelta(values, what) {
  let sum = 0;
  return Float64Array.from(values, (d) => (sum += num(d, what, -1e7, 1e7)) / 100);
}

export function decodeTrack(json) {
  if (!json || json.format !== 'real-roads-track') fail('not a real-roads-track file');
  if (json.version !== 1) fail(`version ${JSON.stringify(json.version)} is not supported`);
  const x = undelta(list(json.x, 'x', MAX.samples), 'x');
  const n = x.length;
  if (n < 10) fail('too short');
  const arrays = {};
  for (const [key, scale] of [['heading', 1e-3], ['curvature', 1e-4], ['width', 0.1]]) {
    if (list(json[key], key, MAX.samples).length !== n) fail(`${key} has the wrong length`);
    arrays[key] = Float64Array.from(json[key], (v) => num(v, key) * scale);
  }
  const z = undelta(list(json.z, 'z', MAX.samples), 'z');
  if (z.length !== n) fail('z has the wrong length');
  const step = num(json.step, 'step', 0.5, 10);
  const length = step * (n - 1);
  const streets = list(json.streets, 'streets', MAX.streets).map((s) => ({ name: cleanName(s?.name) || 'Unnamed road', from: num(s?.from, 'street start', 0), to: num(s?.to, 'street end', 0) }));
  if (!streets.length) fail('no streets');
  streets.forEach((s, i) => { if (s.to <= s.from || (i && Math.abs(s.from - streets[i - 1].to) > 0.2)) fail('street sections do not join up'); });
  return {
    title: cleanName(json.title, 60) || 'A real road',
    credit: CREDIT, // always this text, whatever the file says
    x, z, ...arrays, step, length, streets,
    junctions: list(json.junctions ?? [], 'junctions', MAX.junctions).map((j) => ({
      s: num(j?.s, 'junction'), x: num(j.x, 'junction'), z: num(j.z, 'junction'), heading: num(j.heading, 'junction', -10, 10),
      width: num(j.width, 'junction', 1, 30), side: j.side < 0 ? -1 : 1, name: cleanName(j.name),
    })),
    rails: list(json.rails ?? [], 'rails', MAX.rails).map((r) => [num(r?.[0], 'rail', 0), num(r?.[1], 'rail', 0)]),
    trees: list(json.trees ?? [], 'trees', MAX.trees).map((t) => [num(t?.[0], 'tree'), num(t?.[1], 'tree')]),
    buildings: list(json.buildings ?? [], 'buildings', MAX.buildings).map((b) => {
      const p = list(b?.p, 'building', MAX.ring * 2);
      if (p.length < 6 || p.length % 2) fail('building outline is broken');
      let bx = 0;
      let bz = 0;
      const ring = [];
      for (let i = 0; i < p.length; i += 2) ring.push([(bx += num(p[i], 'building')) / 10, (bz += num(p[i + 1], 'building')) / 10]);
      return { h: num(b.h, 'building height', 1, 400), ring };
    }),
  };
}

/** Position, heading, curvature and width at any distance along the road. */
export function sampleTrack(track, s, out = {}) {
  const f = Math.max(0, Math.min(track.x.length - 1.000001, s / track.step));
  const i = Math.floor(f);
  const t = f - i;
  const mix = (a) => a[i] + (a[i + 1] - a[i]) * t;
  out.heading = mix(track.heading);
  out.curvature = mix(track.curvature);
  out.width = mix(track.width);
  // Cubic between samples, using the headings, so the path has no visible corners.
  const h0 = track.heading[i];
  const h1 = track.heading[i + 1];
  const t2 = t * t;
  const t3 = t2 * t;
  const [a, b, c, d] = [2 * t3 - 3 * t2 + 1, (t3 - 2 * t2 + t) * track.step, 3 * t2 - 2 * t3, (t3 - t2) * track.step];
  out.x = a * track.x[i] + b * Math.sin(h0) + c * track.x[i + 1] + d * Math.sin(h1);
  out.z = a * track.z[i] - b * Math.cos(h0) + c * track.z[i + 1] - d * Math.cos(h1);
  // Beyond either end, carry straight on.
  const over = s < 0 ? s : Math.max(0, s - track.length);
  if (over) { out.x += Math.sin(out.heading) * over; out.z -= Math.cos(out.heading) * over; }
  return out;
}

export function streetIndexAt(track, s) {
  let i = 0;
  while (i < track.streets.length - 1 && s >= track.streets[i].to) i++;
  return i;
}
