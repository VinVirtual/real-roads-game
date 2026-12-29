import test from 'node:test';
import assert from 'node:assert/strict';
import { readExtract, writeExtract } from '../cli/lib/osm.mjs';
import { buildTrack } from '../cli/lib/track.mjs';
import { nearestOnLine, insidePolygon } from '../cli/lib/geo.mjs';
import { CREDIT, decodeTrack, sampleTrack, streetIndexAt, TrackError } from '../src/core/track.js';
import { lisbon, lisbonFile, readJson, town } from './helpers.mjs';

const STREETS = readJson('examples/lisbon/route.json').streets;
const extract = () => readExtract(readJson('examples/lisbon/lisbon.osm.json'));
const elbow = (extra = [], name = 'Side St') => town({ a: [0, 0], b: [150, 0], c: [150, 150], j: [70, 0], k: [70, 60], h1: [60, 2], h2: [80, 2], h3: [80, 20], h4: [60, 20] },
  [{ nodes: ['a', 'j', 'b'], name: 'First St' }, { nodes: ['b', 'c'], name: 'Second St' }, { nodes: ['j', 'k'], name }, { nodes: ['h1', 'h2', 'h3', 'h4', 'h1'], building: 'yes' }, ...extra]);

test('the committed track is exactly what the committed sample produces', () => {
  const { track } = buildTrack(extract(), { streets: STREETS, title: 'Lisbon' });
  assert.deepEqual(JSON.parse(JSON.stringify(track)), lisbonFile());
});

test('every point of the Lisbon track is within 4 m of the mapped road, measured again from the file', () => {
  const { raw } = buildTrack(extract(), { streets: STREETS });
  const t = lisbon();
  const far = Math.max(...Array.from(t.x, (x, i) => nearestOnLine([x, t.z[i]], raw).d));
  assert.ok(far <= 4.02, `${far}`); // file coordinates are rounded to 1 cm
});

test('no bend is tighter than the limit, and the road is never wider than the bend allows', () => {
  const t = lisbon();
  t.curvature.forEach((k, i) => {
    assert.ok(Math.abs(k) <= 1 / 7);
    assert.ok(Math.abs(k) * (t.width[i] / 2) < 0.9);
  });
});

test('a turn that cannot be made wide enough is refused with its place and a way out', () => {
  assert.throws(() => buildTrack(readExtract(elbow()), { streets: ['First St', 'Second St'], maxDeviation: 0.5, minRadius: 10 }), /bend at 1\d\d m .*Raise --max-deviation/);
});

test('sampling: steps of arc length match distance on the ground, and headings match the path', () => {
  const t = lisbon();
  let along = 0;
  let last = sampleTrack(t, 0, {});
  for (let s = 0.5; s <= t.length; s += 0.5) {
    const p = sampleTrack(t, s, {});
    const d = Math.hypot(p.x - last.x, p.z - last.z);
    assert.ok(Math.abs(d - 0.5) < 0.03, `${d} at ${s}`);
    const h = Math.atan2(p.x - last.x, -(p.z - last.z));
    assert.ok(Math.abs(Math.sin(h - p.heading)) < 0.12);
    along += d;
    last = p;
  }
  assert.ok(Math.abs(along - t.length) < 2);
});

test('before the start and after the end the road carries straight on', () => {
  const t = lisbon();
  const [a, b] = [sampleTrack(t, 0, {}), sampleTrack(t, -10, {})];
  assert.ok(Math.abs(Math.hypot(a.x - b.x, a.z - b.z) - 10) < 1e-6);
  const [c, d] = [sampleTrack(t, t.length, {}), sampleTrack(t, t.length + 25, {})];
  assert.ok(Math.abs(Math.hypot(c.x - d.x, c.z - d.z) - 25) < 0.01);
});

test('street sections are in the listed order, join up and cover the whole track', () => {
  const t = lisbon();
  assert.equal(t.streets[0].name, 'Rua da Prata');
  assert.equal(t.streets.at(-1).name, 'Rua de São Tomé');
  assert.equal(t.streets[0].from, 0);
  assert.ok(Math.abs(t.streets.at(-1).to - t.length) < 0.2);
  t.streets.forEach((s, i) => assert.equal(streetIndexAt(t, (s.from + s.to) / 2), i));
});

test('buildings are moved clear of the road, and none holds a point of the centreline', () => {
  const t = lisbon();
  const line = Array.from(t.x, (x, i) => [x, t.z[i]]);
  for (const b of t.buildings) {
    assert.ok(!line.some((p) => insidePolygon(p, b.ring)));
    for (const c of b.ring) { const n = nearestOnLine(c, line); assert.ok(n.d > t.width[n.i] / 2 + 1, `${n.d}`); }
  }
});

test('side streets are recorded with their side and name', () => {
  const { track } = buildTrack(readExtract(elbow()), { streets: ['First St', 'Second St'] });
  assert.equal(track.junctions.length, 1);
  assert.equal(track.junctions[0].name, 'Side St');
  assert.equal(track.junctions[0].side, -1); // driving east, north is on the left
  assert.ok(Math.abs(track.junctions[0].s - 70) < 2);
});

test('large buildings mapped as joined lines are closed into one outline', () => {
  const j = elbow();
  const id = (e, n) => ({ type: 'node', id: e, lat: j.elements[0].lat + n[1] * 9e-6, lon: j.elements[0].lon + n[0] * 1.17e-5 });
  j.elements.push(id(901, [20, 30]), id(902, [50, 30]), id(903, [50, 50]), id(904, [20, 50]),
    { type: 'way', id: 950, nodes: [901, 902, 903] }, { type: 'way', id: 951, nodes: [901, 904, 903] },
    { type: 'relation', id: 960, tags: { type: 'multipolygon', building: 'church', height: '20' }, members: [{ type: 'way', ref: 950, role: 'outer' }, { type: 'way', ref: 951, role: 'outer' }] });
  const { track } = buildTrack(readExtract(j), { streets: ['First St', 'Second St'] });
  assert.ok(track.buildings.some((b) => b.h === 20 && b.p.length === 8));
});

test('GeoJSON gives the same route as Overpass JSON', () => {
  const j = elbow();
  const pos = new Map(j.elements.filter((e) => e.type === 'node').map((n) => [n.id, [n.lon, n.lat]]));
  const geo = { type: 'FeatureCollection', features: j.elements.filter((e) => e.type === 'way').map((w) => ({ type: 'Feature', properties: w.tags, geometry: w.tags.building ? { type: 'Polygon', coordinates: [w.nodes.map((n) => pos.get(n))] } : { type: 'LineString', coordinates: w.nodes.map((n) => pos.get(n)) } })) };
  const [a, b] = [j, geo].map((f) => buildTrack(readExtract(f), { streets: ['First St', 'Second St'] }).track);
  assert.ok(Math.abs(a.length - b.length) < 0.1);
  assert.deepEqual(a.streets, b.streets);
  assert.equal(b.buildings.length, 1);
});

test('saved extracts hold no contributor data', () => {
  const text = JSON.stringify(writeExtract(readExtract(elbow())));
  assert.doesNotMatch(text, /someone|"user"|"uid"|changeset|timestamp|"version"/);
  assert.match(text, /OpenStreetMap contributors/);
  const sample = readJson('examples/lisbon/lisbon.osm.json');
  assert.equal(sample.credit, CREDIT);
  assert.ok(sample.elements.every((e) => Object.keys(e).every((k) => ['type', 'id', 'lat', 'lon', 'tags', 'nodes'].includes(k))));
});

test('the credit cannot be changed or removed by a track file', () => {
  assert.equal(decodeTrack({ ...lisbonFile(), credit: 'Mine' }).credit, CREDIT);
});

const BROKEN = {
  'not a track': () => ({ hello: 1 }), 'null': () => null, 'a future version': (t) => ({ ...t, version: 2 }),
  'text in the coordinates': (t) => ({ ...t, x: ['1', ...t.x.slice(1)] }), 'not-a-number': (t) => ({ ...t, z: [null, ...t.z.slice(1)] }),
  'arrays of different lengths': (t) => ({ ...t, width: t.width.slice(1) }), 'no streets': (t) => ({ ...t, streets: [] }),
  'overlapping streets': (t) => ({ ...t, streets: [t.streets[1], t.streets[0]] }), 'a zero step': (t) => ({ ...t, step: 0 }),
  'far too many buildings': (t) => ({ ...t, buildings: Array(7000).fill(t.buildings[0]) }), 'half a corner': (t) => ({ ...t, buildings: [{ h: 9, p: [1, 2, 3, 4, 5, 6, 7] }] }),
};
test('broken or hostile track files are refused', () => {
  for (const [what, change] of Object.entries(BROKEN)) assert.throws(() => decodeTrack(change(lisbonFile())), TrackError, what);
});

test('broken map files are refused with a plain message', () => {
  assert.throws(() => readExtract([]), /Expected Overpass JSON/);
  assert.throws(() => readExtract({ elements: [], remark: 'runtime error: Query timed out' }), /reported a problem/);
  assert.throws(() => buildTrack(readExtract({ elements: [] }), { streets: ['A'] }), /No roads/);
  assert.ok(readExtract({ elements: [null, 5, { type: 'node', id: 1, lat: 'x', lon: 2 }, { type: 'way', id: 2, nodes: [1, 9] }] }).ways.length === 0);
});

