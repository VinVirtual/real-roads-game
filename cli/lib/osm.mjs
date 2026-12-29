// Reads Overpass JSON or GeoJSON into one plain shape, and strips everything the game does not need.
import { cleanName } from '../../src/core/text.js';

const KEEP_TAGS = ['highway', 'name', 'oneway', 'lanes', 'width', 'railway', 'building', 'building:levels', 'height', 'natural', 'area'];
const LIMITS = { elements: 400000, wayNodes: 5000 };

export class InputError extends Error {}

const validPoint = (lat, lon) => Number.isFinite(lat) && Number.isFinite(lon) && Math.abs(lat) <= 85 && Math.abs(lon) <= 180;

function pickTags(tags) {
  const out = {};
  if (!tags || typeof tags !== 'object') return out;
  for (const k of KEEP_TAGS) {
    const v = tags[k];
    if (typeof v !== 'string' && typeof v !== 'number') continue;
    const text = cleanName(String(v), 120);
    if (text) out[k] = text;
  }
  return out;
}

function fromOverpass(json) {
  const nodes = new Map();
  const ways = new Map();
  const trees = [];
  for (const e of json.elements) {
    if (!e || typeof e !== 'object') continue;
    if (e.type === 'node' && Number.isFinite(e.id) && validPoint(e.lat, e.lon)) {
      nodes.set(e.id, [e.lat, e.lon]);
      if (e.tags?.natural === 'tree') trees.push([e.lat, e.lon]);
    }
  }
  for (const e of json.elements) {
    if (!e || e.type !== 'way' || !Number.isFinite(e.id)) continue;
    let ids = Array.isArray(e.nodes) ? e.nodes.slice(0, LIMITS.wayNodes) : [];
    if (Array.isArray(e.geometry)) {
      // "out geom" answers carry the coordinates on the way itself.
      ids = e.geometry.slice(0, LIMITS.wayNodes).map((g, i) => {
        if (!g || !validPoint(g.lat, g.lon)) return null;
        const id = ids[i] ?? `${g.lat.toFixed(7)},${g.lon.toFixed(7)}`;
        nodes.set(id, [g.lat, g.lon]);
        return id;
      });
    }
    ids = ids.filter((id) => id !== null && nodes.has(id));
    if (ids.length > 1) ways.set(e.id, { id: e.id, nodes: ids, tags: pickTags(e.tags) });
  }
  const outlines = json.elements.filter((e) => e?.type === 'relation' && e.tags?.building && Array.isArray(e.members)).flatMap((r) => outerRings(r, ways));
  return { nodes, ways: [...ways.values(), ...outlines], trees };
}

/** Large buildings are often mapped as several joined lines. Joins the outer ones into closed outlines; courtyards are ignored. */
function outerRings(relation, ways) {
  const pieces = relation.members.filter((m) => m?.type === 'way' && m.role === 'outer' && ways.has(m.ref)).map((m) => ways.get(m.ref)).filter((w) => !w.tags.building).map((w) => w.nodes.slice());
  const rings = [];
  while (pieces.length) {
    let ring = pieces.pop();
    while (ring[0] !== ring.at(-1)) {
      const end = ring.at(-1);
      const k = pieces.findIndex((p) => p[0] === end || p.at(-1) === end);
      if (k < 0) break;
      const [next] = pieces.splice(k, 1);
      ring = [...ring, ...(next[0] === end ? next : next.reverse()).slice(1)];
    }
    if (ring[0] === ring.at(-1) && ring.length > 3) rings.push({ id: relation.id, nodes: ring, tags: pickTags(relation.tags) });
  }
  return rings;
}

function fromGeoJson(json) {
  const nodes = new Map();
  const ways = [];
  const trees = [];
  let next = 1;
  const addLine = (coords, tags) => {
    if (!Array.isArray(coords)) return;
    const ids = [];
    for (const c of coords.slice(0, LIMITS.wayNodes)) {
      if (!Array.isArray(c) || !validPoint(c[1], c[0])) continue;
      const id = `${c[1].toFixed(7)},${c[0].toFixed(7)}`;
      nodes.set(id, [c[1], c[0]]);
      if (ids[ids.length - 1] !== id) ids.push(id);
    }
    if (ids.length > 1) ways.push({ id: next++, nodes: ids, tags });
  };
  const features = json.type === 'FeatureCollection' ? json.features : [json];
  if (!Array.isArray(features)) throw new InputError('GeoJSON has no feature list.');
  if (features.length > LIMITS.elements) throw new InputError('File is too large.');
  for (const f of features) {
    const g = f?.geometry;
    const tags = pickTags(f?.properties);
    if (!g) continue;
    if (g.type === 'LineString') addLine(g.coordinates, tags);
    else if (g.type === 'MultiLineString') (g.coordinates ?? []).forEach((c) => addLine(c, tags));
    else if (g.type === 'Polygon') addLine(g.coordinates?.[0], tags);
    else if (g.type === 'MultiPolygon') (g.coordinates ?? []).forEach((c) => addLine(c?.[0], tags));
    else if (g.type === 'Point' && tags.natural === 'tree' && validPoint(g.coordinates?.[1], g.coordinates?.[0])) trees.push([g.coordinates[1], g.coordinates[0]]);
  }
  return { nodes, ways, trees };
}

/** Any supported file content -> { nodes: Map(id -> [lat, lon]), ways, trees }. */
export function readExtract(json) {
  if (!json || typeof json !== 'object') throw new InputError('The file is not a JSON object.');
  if (Array.isArray(json.elements)) {
    if (json.elements.length > LIMITS.elements) throw new InputError('File is too large.');
    if (typeof json.remark === 'string' && /error|timed? ?out/i.test(json.remark)) throw new InputError(`The map server reported a problem: ${cleanName(json.remark, 200)}`);
    return fromOverpass(json);
  }
  if (json.type === 'FeatureCollection' || json.type === 'Feature') return fromGeoJson(json);
  throw new InputError('Expected Overpass JSON ("elements") or GeoJSON ("FeatureCollection").');
}

/** A minimal Overpass-style file: coordinates, a few tags, new ids. No users, uids, versions, changesets or times. */
export function writeExtract({ nodes, ways, trees = [] }, note = '') {
  const ids = new Map();
  const elements = [];
  for (const w of ways) {
    for (const id of w.nodes) {
      if (ids.has(id)) continue;
      ids.set(id, ids.size + 1);
      const [lat, lon] = nodes.get(id);
      elements.push({ type: 'node', id: ids.size, lat: +lat.toFixed(7), lon: +lon.toFixed(7) });
    }
  }
  trees.forEach(([lat, lon], i) => elements.push({ type: 'node', id: ids.size + 1 + i, lat, lon, tags: { natural: 'tree' } }));
  ways.forEach((w, i) => elements.push({ type: 'way', id: i + 1, nodes: w.nodes.map((n) => ids.get(n)), tags: pickTags(w.tags) }));
  return { credit: '© OpenStreetMap contributors', licence: 'Open Database License (ODbL) 1.0, https://www.openstreetmap.org/copyright', ...(note && { note }), elements };
}
