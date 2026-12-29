// The road graph: OSM nodes joined by road pieces, plus short links across tiny mapping gaps.
import { dist, nearestOnSegment } from './geo.mjs';
import { cleanName, nameKey } from '../../src/core/text.js';

const NEVER = new Set(['steps', 'cycleway', 'path', 'footway', 'corridor', 'elevator', 'construction', 'proposed', 'platform', 'bridleway', 'raceway', 'rest_area', 'bus_stop']);

const UNNAMED = 8;

export function buildGraph(extract, project, { joinGap = 2 } = {}) {
  const pos = new Map();
  const adj = new Map();
  const edges = [];
  const link = (a, b, props) => {
    const len = dist(pos.get(a), pos.get(b));
    const e = { id: edges.length, a, b, len, ...props };
    edges.push(e);
    adj.get(a).push(e);
    adj.get(b).push(e);
  };
  const touch = (id) => {
    if (!pos.has(id)) { pos.set(id, project(extract.nodes.get(id))); adj.set(id, []); }
  };
  for (const w of extract.ways) {
    const { highway, name = '', oneway, area } = w.tags;
    if (!highway || NEVER.has(highway) || area === 'yes') continue;
    const lanes = Number.parseFloat(w.tags.lanes);
    const width = Number.parseFloat(w.tags.width);
    const dir = oneway === '-1' ? -1 : ['yes', 'true', '1'].includes(oneway) ? 1 : 0;
    const props = { name: cleanName(name), key: nameKey(name), highway, dir, lanes: lanes > 0 && lanes < 12 ? lanes : 0, width: width > 0 && width < 60 ? width : 0, gap: false };
    for (let i = 1; i < w.nodes.length; i++) {
      const [a, b] = [w.nodes[i - 1], w.nodes[i]];
      if (a === b) continue;
      touch(a); touch(b);
      link(a, b, props);
    }
  }
  if (joinGap > 0) joinLooseEnds({ pos, adj, link }, joinGap);
  return { pos, adj, edges };
}

/** A road end that stops just short of another road (separately mapped pieces) gets a short link. */
function joinLooseEnds({ pos, adj, link }, joinGap) {
  const cell = (v) => Math.floor(v / joinGap);
  const grid = new Map();
  for (const [id, p] of pos) {
    const k = `${cell(p[0])},${cell(p[1])}`;
    if (!grid.has(k)) grid.set(k, []);
    grid.get(k).push(id);
  }
  for (const [id, p] of pos) {
    if (adj.get(id).length !== 1) continue;
    let best = null;
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      for (const other of grid.get(`${cell(p[0]) + dx},${cell(p[1]) + dz}`) ?? []) {
        if (other === id || adj.get(id).some((e) => e.a === other || e.b === other)) continue;
        const d = dist(p, pos.get(other));
        if (d <= joinGap && (!best || d < best.d)) best = { other, d };
      }
    }
    if (best) link(id, best.other, { name: '', key: '', highway: 'gap', dir: 0, lanes: 0, width: 0, gap: true });
  }
}

/** Splits the nearest road at a waypoint and returns the new node's id. */
export function insertWaypoint(graph, p, id, maxSnap = 60) {
  let best = null;
  for (const e of graph.edges) {
    if (e.dead || e.gap) continue;
    const n = nearestOnSegment(p, graph.pos.get(e.a), graph.pos.get(e.b));
    const score = n.d + (e.name ? 0 : UNNAMED); // a point beside a street is rarely meant for the yard behind it
    if (!best || score < best.score) best = { ...n, e, score };
  }
  if (!best || best.d > maxSnap) return null;
  const { e, q, t } = best;
  if (t < 0.001) return e.a;
  if (t > 0.999) return e.b;
  graph.pos.set(id, q);
  graph.adj.set(id, []);
  e.dead = true;
  for (const n of [e.a, e.b]) graph.adj.set(n, graph.adj.get(n).filter((x) => x !== e));
  for (const [a, b] of [[e.a, id], [id, e.b]]) {
    const piece = { ...e, dead: false, id: graph.edges.length, a, b, len: dist(graph.pos.get(a), graph.pos.get(b)) };
    graph.edges.push(piece);
    graph.adj.get(a).push(piece);
    graph.adj.get(b).push(piece);
  }
  return id;
}

export class Heap {
  #h = [];
  get size() { return this.#h.length; }
  push(cost, value) {
    const h = this.#h;
    h.push([cost, value]);
    for (let i = h.length - 1; i > 0;) {
      const p = (i - 1) >> 1;
      if (h[p][0] <= h[i][0]) break;
      [h[p], h[i]] = [h[i], h[p]];
      i = p;
    }
  }
  pop() {
    const h = this.#h;
    const top = h[0];
    const last = h.pop();
    if (h.length) {
      h[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1;
        const r = l + 1;
        let m = i;
        if (l < h.length && h[l][0] < h[m][0]) m = l;
        if (r < h.length && h[r][0] < h[m][0]) m = r;
        if (m === i) break;
        [h[m], h[i]] = [h[i], h[m]];
        i = m;
      }
    }
    return top;
  }
}
