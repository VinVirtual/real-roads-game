// Turns an ordered list of street names (or waypoints) into one continuous walk through the road graph.
import { Heap, insertWaypoint } from './graph.mjs';
import { cleanName, nameKey } from '../../src/core/text.js';
import { InputError } from './osm.mjs';

const OFF_ROUTE = 4;    // a metre on a street you did not ask for costs this much
const WRONG_WAY = 1.3;  // picks the right side of a dual carriageway without banning one-way streets
const MAX_STREETS = 40;

/** Metres added for a sharp turn, so the route does not nip into a stub and straight back out of it. */
const TURNS = [[150, 400], [115, 80]];

const other = (e, n) => (e.a === n ? e.b : e.a);
const wrongWay = (e, from) => (e.dir === 1 && from !== e.a) || (e.dir === -1 && from !== e.b);

function editDistance(a, b) {
  let row = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const next = [i];
    for (let j = 1; j <= b.length; j++) next[j] = Math.min(next[j - 1] + 1, row[j] + 1, row[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    row = next;
  }
  return row[b.length];
}

export function suggest(graph, name, n = 3) {
  const key = nameKey(name);
  const names = new Map(graph.edges.filter((e) => e.key).map((e) => [e.key, e.name]));
  return [...names].map(([k, full]) => ({ full, score: k.includes(key) || key.includes(k) ? 0.2 : editDistance(k, key) / Math.max(k.length, key.length) }))
    .filter((x) => x.score < 0.5).sort((a, b) => a.score - b.score).slice(0, n).map((x) => x.full);
}

/** Dijkstra from many nodes. `cost(edge, from)` may return Infinity to forbid an edge. */
function spread(graph, sources, cost) {
  const best = new Map(sources.map((n) => [n, 0]));
  const heap = new Heap();
  sources.forEach((n) => heap.push(0, n));
  while (heap.size) {
    const [c, n] = heap.pop();
    if (c > best.get(n)) continue;
    for (const e of graph.adj.get(n)) {
      const m = other(e, n);
      const nc = c + cost(e, n);
      if (nc < (best.get(m) ?? Infinity)) { best.set(m, nc); heap.push(nc, m); }
    }
  }
  return best;
}

const nodesOf = (graph, key) => [...new Set(graph.edges.filter((e) => !e.dead && e.key === key).flatMap((e) => [e.a, e.b]))];

/** The end of a street that is farthest from where the next street meets it. Handles repeated names: the piece nearest the next street wins. */
function farEnd(graph, key, nextKey) {
  const own = nodesOf(graph, key);
  if (!nextKey || nextKey === key) {
    const first = spread(graph, [own[0]], (e) => (e.key === key ? e.len : Infinity));
    return [...first].filter(([, c]) => c < Infinity).sort((a, b) => b[1] - a[1])[0][0];
  }
  const toNext = spread(graph, nodesOf(graph, nextKey), (e) => (e.key === key || e.key === nextKey ? e.len : e.len * OFF_ROUTE));
  const reach = own.map((n) => toNext.get(n) ?? Infinity);
  const min = Math.min(...reach);
  if (min === Infinity) return null;
  const contact = own.filter((_, i) => reach[i] <= min + 1);
  const along = spread(graph, contact, (e, from) => (e.key === key || e.gap ? e.len * (wrongWay(e, from) ? 1 : 1.0001) : Infinity));
  return [...along].filter(([, c]) => c < Infinity).sort((a, b) => b[1] - a[1])[0][0];
}

export function routeByStreets(graph, streets, { start = null, end = null, maxOffRoute = 80 } = {}) {
  const names = streets.map((s) => cleanName(s)).filter(Boolean);
  if (!names.length) throw new InputError('Give at least one street name.');
  if (names.length > MAX_STREETS) throw new InputError(`At most ${MAX_STREETS} streets.`);
  const keys = names.map(nameKey);
  keys.forEach((k, i) => {
    if (graph.edges.some((e) => e.key === k)) return;
    const s = suggest(graph, names[i]);
    throw new InputError(`"${names[i]}" is not a drivable street in this extract.${s.length ? ` Close names: ${s.join('; ')}.` : ''}`);
  });
  const last = keys.length - 1;
  const from = start ? insertWaypoint(graph, start, 'start') : farEnd(graph, keys[0], keys[1]);
  const to = end ? insertWaypoint(graph, end, 'end') : keys.length > 1 ? farEnd(graph, keys[last], keys[last - 1]) : farthestAlong(graph, from, keys[0]);
  if (start && from === null) throw new InputError('--start is not near any road.');
  if (end && to === null) throw new InputError('--end is not near any road.');
  if (from === null || to === null) throw new InputError(`"${names[0]}" and "${names[1]}" do not connect in this extract.`);

  const path = search(graph, { from, to, keys });
  if (!path) throw new InputError(`No connected road visits these streets in order: ${names.join(' > ')}. The map extract may be too small, or a street may be stairs or footpath.`);
  checkOffRoute(path, new Set(keys), maxOffRoute);
  return path;
}

/**
 * Shortest path that remembers how it arrived at each corner, which street of the list it is on,
 * and whether it has driven any of that street yet. Without `keys` every road counts the same.
 */
function search(graph, { from, to, keys = [null], arrive = null }) {
  const last = keys.length - 1;
  const best = new Map();
  const back = new Map();
  const heap = new Heap();
  const relax = (state, cost, prev, edge) => {
    const key = `${state.n}|${state.via?.id ?? '-'}|${state.k}|${state.t}`;
    if (cost >= (best.get(key) ?? Infinity)) return;
    best.set(key, cost);
    back.set(key, { prev, edge });
    heap.push(cost, { ...state, key });
  };
  relax({ n: from, via: arrive, k: 0, t: 0 }, 0, null, null);
  while (heap.size) {
    const [c, s] = heap.pop();
    if (c > best.get(s.key)) continue;
    if (s.n === to && s.k === last && s.t) return unwind(back, s.key, from);
    if (s.t && s.k < last) relax({ ...s, k: s.k + 1, t: 0 }, c, s.key, null);
    for (const e of graph.adj.get(s.n)) {
      const on = keys[s.k] === null || e.key === keys[s.k];
      const cost = c + e.len * (on ? 1 : OFF_ROUTE) * (wrongWay(e, s.n) ? WRONG_WAY : 1) + turnCost(graph, s.via, s.n, e);
      relax({ n: other(e, s.n), via: e, k: s.k, t: on || s.t ? 1 : 0 }, cost, s.key, e);
    }
  }
  return null;
}

/** How sharply the road bends between two pieces, in degrees. */
function turnOf(graph, via, n, e) {
  const [a, b, c] = [other(via, n), n, other(e, n)].map((id) => graph.pos.get(id));
  const [ux, uz, vx, vz] = [b[0] - a[0], b[1] - a[1], c[0] - b[0], c[1] - b[1]];
  return Math.abs(Math.atan2(ux * vz - uz * vx, ux * vx + uz * vz)) * (180 / Math.PI);
}

function turnCost(graph, via, n, e) {
  if (!via) return 0;
  const turn = turnOf(graph, via, n, e);
  return TURNS.find(([degrees]) => turn > degrees)?.[1] ?? 0;
}

function farthestAlong(graph, from, key) {
  const along = spread(graph, [from], (e) => (e.key === key || e.gap ? e.len : Infinity));
  return [...along].filter(([, c]) => c < Infinity).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
}

function unwind(back, goal, from) {
  const edges = [];
  for (let k = goal; k;) {
    const { prev, edge } = back.get(k);
    if (edge) edges.push(edge);
    k = prev;
  }
  edges.reverse();
  const nodes = [from];
  for (const e of edges) nodes.push(other(e, nodes[nodes.length - 1]));
  return { nodes, edges };
}

function checkOffRoute({ edges }, keys, max) {
  let run = 0;
  let before = '';
  for (const e of edges) {
    if (keys.has(e.key)) { run = 0; before = e.name; continue; }
    run += e.len;
    if (run > max) throw new InputError(`After "${before}" the route needs more than ${max} m on streets you did not list (through "${e.name || 'an unnamed road'}"). Add that street to the list, or raise --max-off-route.`);
  }
}

export function routeByWaypoints(graph, points) {
  if (points.length < 2) throw new InputError('Give at least two waypoints.');
  if (points.length > MAX_STREETS) throw new InputError(`At most ${MAX_STREETS} waypoints.`);
  const ids = points.map((p, i) => {
    const n = insertWaypoint(graph, p, `wp${i}`);
    if (n === null) throw new InputError(`Waypoint ${i + 1} is more than 60 m from any road.`);
    return n;
  });
  const all = { nodes: [ids[0]], edges: [] };
  for (let i = 1; i < ids.length; i++) {
    if (ids[i] === ids[i - 1]) continue;
    const leg = search(graph, { from: ids[i - 1], to: ids[i], arrive: all.edges.at(-1) });
    if (!leg) throw new InputError(`No road joins waypoint ${i} to waypoint ${i + 1}.`);
    all.nodes.push(...leg.nodes.slice(1));
    all.edges.push(...leg.edges);
  }
  if (!all.edges.length) throw new InputError('The waypoints are all at the same place.');
  return trimEnds(graph, all);
}

const STUB = 12;

/** A waypoint placed a little way into a side road would end the route with a sharp hook. Drop such a last (or first) piece. */
function trimEnds(graph, route) {
  const cut = ({ nodes, edges }) => {
    let run = 0;
    for (let i = edges.length - 1; i > 0; i--) {
      run += edges[i].len;
      if (run > STUB) break;
      if (turnOf(graph, edges[i - 1], nodes[i], edges[i]) > 50) return { nodes: nodes.slice(0, i + 1), edges: edges.slice(0, i) };
    }
    return { nodes, edges };
  };
  const flip = ({ nodes, edges }) => ({ nodes: nodes.toReversed(), edges: edges.toReversed() });
  return flip(cut(flip(cut(route))));
}
