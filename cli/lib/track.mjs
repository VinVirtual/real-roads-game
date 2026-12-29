// Route + extract -> the compact track file the game reads.
import { projector, dist, lengths, resample, nearestOnLine, simplifyRing, insidePolygon, polygonArea, selfIntersects } from './geo.mjs';
import { buildGraph } from './graph.mjs';
import { routeByStreets, routeByWaypoints } from './route.mjs';
import { smoothRoute, curvatures } from './smooth.mjs';
import { InputError } from './osm.mjs';
import { cleanName } from '../../src/core/text.js';

export const FORMAT = 'real-roads-track';
const WIDTH_BY_CLASS = { motorway: 11, trunk: 11, primary: 9.5, secondary: 8.5, tertiary: 7.5, residential: 6.8, pedestrian: 7, living_street: 6.4, service: 6, unclassified: 6.8 };
const PAVEMENT = 1.7;      // metres kept free beside the road
const SCENERY = 60;        // buildings farther than this from the road are left out
const MIN_SECTION = 14;    // shorter street sections are folded into their neighbour

export const DEFAULTS = { maxDeviation: 4, minRadius: 7, step: 2, minWidth: 6, maxWidth: 9, joinGap: 2, maxOffRoute: 80 };

export function buildTrack(extract, options) {
  const o = { ...DEFAULTS, ...options };
  const drivable = extract.ways.filter((w) => w.tags.highway);
  if (!drivable.length) throw new InputError('No roads in this extract.');
  const origin = centre(extract, drivable);
  const project = projector(origin);
  const graph = buildGraph(extract, project, { joinGap: o.joinGap });
  const route = o.waypoints
    ? routeByWaypoints(graph, o.waypoints.map(project))
    : routeByStreets(graph, o.streets ?? [], { start: o.start && project(o.start), end: o.end && project(o.end), maxOffRoute: o.maxOffRoute });

  const raw = route.nodes.map((n) => graph.pos.get(n));
  const cum = lengths(raw);
  if (cum.at(-1) < 60) throw new InputError(`The route is only ${Math.round(cum.at(-1))} m long. The game needs at least 60 m.`);
  const smooth = smoothRoute(raw, { maxDeviation: o.maxDeviation });
  if (smooth.failed) throw new InputError(`Could not smooth the route within ${o.maxDeviation} m. Try a larger --max-deviation.`);
  const { points, step, length } = resample(smooth.points, o.step);
  const deviation = Math.max(...points.map((p) => nearestOnLine(p, raw).d));
  const curv = curvatures(points);
  const tight = curv.reduce((m, k, i) => (Math.abs(k) > Math.abs(curv[m]) ? i : m), 0);
  const radius = 1 / Math.max(1e-6, Math.abs(curv[tight]));
  const edgeAt = matchEdges(points, raw, route.edges);
  if (radius < o.minRadius) {
    throw new InputError(`The bend at ${Math.round(tight * step)} m (${edgeAt[tight].name || 'unnamed road'}) has a radius of ${radius.toFixed(1)} m, under the ${o.minRadius} m limit. Raise --max-deviation (now ${o.maxDeviation}), or choose another turn.`);
  }

  const width = roadWidths(edgeAt, curv, step, o);
  const streets = sections(edgeAt, step, length);
  const frame = { points, step, width };
  const scenery = buildings(extract, project, frame);
  const track = {
    format: FORMAT,
    version: 1,
    title: cleanName(o.title || streets.map((s) => s.name).filter(Boolean).slice(0, 2).join(' to ') || 'A real road', 60),
    credit: '© OpenStreetMap contributors',
    licence: 'ODbL-1.0',
    origin: origin.map((v) => +v.toFixed(6)),
    step: +step.toFixed(6),
    length: +length.toFixed(2),
    x: delta(points.map((p) => p[0])),
    z: delta(points.map((p) => p[1])),
    heading: headings(points).map((v) => Math.round(v * 1000)),
    curvature: Array.from(curv, (v) => Math.round(v * 1e4)),
    width: width.map((v) => Math.round(v * 10)),
    streets,
    junctions: junctions(graph, route, frame),
    rails: rails(extract, project, frame),
    trees: trees(extract, project, frame),
    buildings: scenery.list,
    report: {
      maxDeviation: +deviation.toFixed(2),
      deviationLimit: o.maxDeviation,
      minRadius: +radius.toFixed(1),
      minRadiusAt: Math.round(tight * step),
      roadPieces: route.edges.length,
      gapsJoined: route.edges.filter((e) => e.gap).length,
      buildingsMoved: scenery.moved,
      largestMove: +scenery.largestMove.toFixed(1),
      buildingsDropped: scenery.dropped,
    },
  };
  return { track, raw };
}

function centre(extract, ways) {
  let [s, w, n, e] = [90, 180, -90, -180];
  for (const way of ways) for (const id of way.nodes) {
    const [lat, lon] = extract.nodes.get(id);
    s = Math.min(s, lat); n = Math.max(n, lat); w = Math.min(w, lon); e = Math.max(e, lon);
  }
  return [(s + n) / 2, (w + e) / 2];
}

const delta = (values) => {
  let last = 0;
  return values.map((v) => { const c = Math.round(v * 100); const d = c - last; last = c; return d; });
};

function headings(points) {
  let prev = 0;
  return points.map((_, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    let h = Math.atan2(b[0] - a[0], -(b[1] - a[1])); // 0 = north, clockwise
    if (i) while (h - prev > Math.PI) h -= 2 * Math.PI;
    if (i) while (h - prev < -Math.PI) h += 2 * Math.PI;
    prev = h;
    return h;
  });
}

/** The mapped road piece behind every sample. Walks forward only, so a street visited twice keeps both visits. */
function matchEdges(points, raw, edges) {
  let at = 0;
  return points.map((p, i) => {
    if (i === points.length - 1) return edges.at(-1);
    let to = Math.min(at + 2, raw.length - 1); // always the next piece, plus 25 m of road beyond it
    for (let run = 0; to < raw.length - 1 && run < 25; to++) run += dist(raw[to], raw[to + 1]);
    at = nearestOnLine(p, raw, at, to).i;
    return edges[at];
  });
}

function roadWidths(edgeAt, curv, step, { minWidth, maxWidth }) {
  const wish = edgeAt.map((e) => e.width || (e.lanes ? e.lanes * 3.1 + 1 : 0) || WIDTH_BY_CLASS[e.highway] || 6.5).map((v) => Math.min(maxWidth, Math.max(minWidth, v)));
  const r = Math.max(1, Math.round(16 / step));
  return wish.map((_, i) => {
    let sum = 0;
    let n = 0;
    for (let k = -r; k <= r; k++) if (wish[i + k] !== undefined) { sum += wish[i + k]; n++; }
    return sum / n;
  });
}

function sections(edgeAt, step, length) {
  const list = [];
  let name = edgeAt.find((e) => e.name)?.name ?? '';
  edgeAt.forEach((e, i) => {
    if (e.name) name = e.name;
    const prev = list.at(-1);
    if (prev?.name === name) prev.to = i * step;
    else list.push({ name, from: i * step, to: i * step });
  });
  const out = [];
  list.forEach((s, i) => {
    s.to = list[i + 1]?.from ?? length;
    const prev = out.at(-1);
    if (prev && (s.to - s.from < MIN_SECTION || prev.name === s.name)) prev.to = s.to;
    else out.push(s);
  });
  return out.map((s) => ({ name: s.name, from: +s.from.toFixed(1), to: +s.to.toFixed(1) }));
}

function junctions(graph, route, { points, step, width }) {
  const out = [];
  for (let i = 1; i < route.nodes.length - 1; i++) {
    const n = route.nodes[i];
    const used = new Set([route.edges[i - 1], route.edges[i]]);
    const arms = graph.adj.get(n).filter((e) => !used.has(e) && !e.gap);
    if (!arms.length) continue;
    const p = graph.pos.get(n);
    const near = nearestOnLine(p, points);
    const s = +((near.i + near.t) * step).toFixed(1);
    for (const e of arms.slice(0, 4)) {
      const q = graph.pos.get(e.a === n ? e.b : e.a);
      out.push({
        s,
        x: +p[0].toFixed(1),
        z: +p[1].toFixed(1),
        heading: +Math.atan2(q[0] - p[0], -(q[1] - p[1])).toFixed(2),
        width: +Math.min(9, e.width || WIDTH_BY_CLASS[e.highway] || 6).toFixed(1),
        side: Math.sign((q[0] - p[0]) * -(points[near.i + 1][1] - points[near.i][1]) + (q[1] - p[1]) * (points[near.i + 1][0] - points[near.i][0])) || 1,
        name: e.name,
      });
    }
  }
  return out.sort((a, b) => a.s - b.s);
}

/** Where a tram line runs along the road. */
function rails(extract, project, { points, step }) {
  const lines = extract.ways.filter((w) => w.tags.railway === 'tram').map((w) => w.nodes.map((n) => project(extract.nodes.get(n))));
  if (!lines.length) return [];
  const on = points.map((p) => lines.some((l) => nearestOnLine(p, l).d < 3.5));
  const out = [];
  on.forEach((v, i) => {
    if (!v) return;
    const prev = out.at(-1);
    if (prev && i * step - prev[1] <= 12) prev[1] = i * step;
    else out.push([i * step, i * step]);
  });
  return out.filter(([a, b]) => b - a > 30).map((r) => r.map((v) => +v.toFixed(1)));
}

function trees(extract, project, { points, width }) {
  const out = [];
  for (const t of extract.trees) {
    const p = project(t);
    const n = nearestOnLine(p, points);
    if (n.d > width[n.i] / 2 + 1 && n.d < 45) out.push(p.map((v) => +v.toFixed(1)));
  }
  return out.slice(0, 300);
}

function heightOf(tags, id) {
  const metres = Number.parseFloat(tags.height);
  if (metres > 0) return Math.min(60, Math.max(3.5, metres));
  const levels = Number.parseFloat(tags['building:levels']);
  if (levels > 0) return Math.min(60, 1.2 + levels * 3.2);
  return 1.2 + (3 + (Math.abs(id * 7919) % 3)) * 3.2; // not mapped: 3 to 5 floors, the same every time
}

function buildings(extract, project, { points, width }) {
  const stats = { list: [], moved: 0, largestMove: 0, dropped: 0 };
  for (const w of extract.ways) {
    if (!w.tags.building || w.tags.building === 'no') continue;
    let ring = w.nodes.map((n) => project(extract.nodes.get(n)));
    if (dist(ring[0], ring.at(-1)) < 0.01) ring = ring.slice(0, -1);
    ring = simplifyRing(ring, 0.35);
    if (ring.length < 3 || ring.length > 200) continue;
    if (Math.min(...ring.map((p) => nearestOnLine(p, points).d)) > SCENERY) continue;
    const area = Math.abs(polygonArea(ring));
    if (area < 12) continue;
    // The game road can be a little wider than the real one: move walls back to clear it.
    const kept = clearRoad(ring, points, width);
    if (!kept || Math.abs(polygonArea(kept.ring)) < area * 0.35 || selfIntersects(kept.ring) || points.some((p) => insidePolygon(p, kept.ring))) { stats.dropped++; continue; }
    if (kept.move > 0.05) { stats.moved++; stats.largestMove = Math.max(stats.largestMove, kept.move); }
    const out = simplifyRing(kept.ring, 0.2);
    if (polygonArea(out) < 0) out.reverse();
    stats.list.push({ h: +heightOf(w.tags, w.id).toFixed(1), p: delta2(out) });
  }
  return stats;
}

function clearRoad(ring, points, width) {
  const dense = [];
  ring.forEach((a, i) => {
    const b = ring[(i + 1) % ring.length];
    const n = Math.max(1, Math.ceil(dist(a, b) / 3));
    for (let k = 0; k < n; k++) dense.push([a[0] + ((b[0] - a[0]) * k) / n, a[1] + ((b[1] - a[1]) * k) / n]);
  });
  let move = 0;
  const moved = dense.map((p) => {
    const n = nearestOnLine(p, points);
    const need = width[n.i] / 2 + PAVEMENT;
    if (n.d >= need) return p;
    if (n.d < 0.2) return null;
    move = Math.max(move, need - n.d);
    return [n.q[0] + ((p[0] - n.q[0]) / n.d) * need, n.q[1] + ((p[1] - n.q[1]) / n.d) * need];
  });
  return moved.includes(null) ? null : { ring: moved, move };
}

/** Ring as flat decimetre offsets: x0, z0, dx1, dz1, ... */
function delta2(ring) {
  let last = [0, 0];
  return ring.flatMap((p) => {
    const q = p.map((v) => Math.round(v * 10));
    const d = [q[0] - last[0], q[1] - last[1]];
    last = q;
    return d;
  });
}

/** Keeps only the part of an extract that a track needs, for committing a small sample. */
export function cropExtract(extract, track, raw, margin = 70) {
  const project = projector(track.origin);
  const near = (id) => nearestOnLine(project(extract.nodes.get(id)), raw).d;
  const ways = extract.ways.filter((w) => (w.tags.building ? Math.min(...w.nodes.map(near)) < margin - 8 : w.nodes.some((n) => near(n) < margin)))
    .flatMap((w) => (w.tags.building ? [w] : clipWay(w, (n) => near(n) < margin * 2)));
  return { nodes: extract.nodes, ways, trees: extract.trees.filter((t) => nearestOnLine(project(t), raw).d < margin) };
}

function clipWay(way, keep) {
  const parts = [];
  let run = [];
  for (const n of way.nodes) {
    if (keep(n)) { run.push(n); continue; }
    if (run.length) { parts.push([...run, n]); run = []; }
  }
  if (run.length > 1) parts.push(run);
  return parts.filter((p) => p.length > 1).map((nodes) => ({ ...way, nodes }));
}
