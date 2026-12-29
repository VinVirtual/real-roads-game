import test from 'node:test';
import assert from 'node:assert/strict';
import { readExtract, InputError } from '../cli/lib/osm.mjs';
import { projector, lengths } from '../cli/lib/geo.mjs';
import { buildGraph, Heap } from '../cli/lib/graph.mjs';
import { routeByStreets, routeByWaypoints } from '../cli/lib/route.mjs';
import { at, town } from './helpers.mjs';

const project = projector(at(0, 0));
const graphOf = (points, ways, options) => buildGraph(readExtract(town(points, ways)), project, options);
const names = (r) => r.edges.map((e) => e.name).filter((n, i, a) => n !== a[i - 1]);
const metres = (g, r) => lengths(r.nodes.map((n) => g.pos.get(n))).at(-1);
const x = (g, n) => Math.round(g.pos.get(n)[0]);

test('joins streets that arrive as many shuffled pieces, some drawn backwards', () => {
  const g = graphOf({ a: [0, 0], b: [50, 0], c: [100, 0], d: [100, 80], e: [100, 160] }, [
    { nodes: ['e', 'd'], name: 'North St' }, { nodes: ['c', 'b'], name: 'East St' }, { nodes: ['c', 'd'], name: 'North St' }, { nodes: ['a', 'b'], name: 'East St' },
  ]);
  const r = routeByStreets(g, ['East St', 'North St']);
  assert.deepEqual(names(r), ['East St', 'North St']);
  assert.equal(Math.round(metres(g, r)), 260);
});

test('street names match without accents, case or punctuation', () => {
  const g = graphOf({ a: [0, 0], b: [100, 0] }, [{ nodes: ['a', 'b'], name: 'Rua da Conceição' }]);
  assert.equal(names(routeByStreets(g, ['rua DA conceicao']))[0], 'Rua da Conceição');
});

test('an unknown street is refused with close names', () => {
  const g = graphOf({ a: [0, 0], b: [100, 0] }, [{ nodes: ['a', 'b'], name: 'Harbour Road' }]);
  assert.throws(() => routeByStreets(g, ['Harbor Road']), (e) => e instanceof InputError && /Close names: Harbour Road/.test(e.message));
});

test('a break under the join limit is bridged and marked, a larger one is an error', () => {
  const points = { a: [0, 0], b: [80, 0], c: [81.5, 0.5], d: [160, 0] };
  const ways = [{ nodes: ['a', 'b'], name: 'One' }, { nodes: ['c', 'd'], name: 'Two' }];
  const g = graphOf(points, ways, { joinGap: 2 });
  const r = routeByStreets(g, ['One', 'Two']);
  assert.equal(r.edges.filter((e) => e.gap).length, 1);
  assert.throws(() => routeByStreets(graphOf(points, ways, { joinGap: 1 }), ['One', 'Two']), /do not connect|No connected road/);
});

test('dual carriageway: stays on the side that runs the right way, without crossing over', () => {
  const g = graphOf({ a: [0, 0], b: [100, 0], c: [200, 0], d: [0, 12], e: [100, 12], f: [200, 12], z: [-60, 6], y: [260, 6] }, [
    { nodes: ['z', 'a'], name: 'West' }, { nodes: ['z', 'd'], name: 'West' },
    { nodes: ['a', 'b', 'c'], name: 'Avenue', oneway: 'yes' }, { nodes: ['f', 'e', 'd'], name: 'Avenue', oneway: 'yes' }, { nodes: ['b', 'e'], name: 'Avenue' },
    { nodes: ['c', 'y'], name: 'East' }, { nodes: ['f', 'y'], name: 'East' },
  ]);
  const south = routeByStreets(g, ['West', 'Avenue', 'East'], { start: project(at(-60, 6)), end: project(at(260, 6)) });
  assert.ok(south.nodes.every((n) => Math.round(-g.pos.get(n)[1]) < 12), 'eastbound uses the eastbound side');
  const north = routeByStreets(g, ['East', 'Avenue', 'West'], { start: project(at(260, 6)), end: project(at(-60, 6)) });
  assert.ok(north.nodes.slice(1, -1).every((n) => Math.round(-g.pos.get(n)[1]) === 12 || [-60, 260].includes(x(g, n))), 'westbound uses the other side');
});

test('a repeated name elsewhere in town is ignored', () => {
  const g = graphOf({ a: [0, 0], b: [100, 0], c: [100, 100], p: [5000, 0], q: [5400, 0], j: [2000, 50] }, [
    { nodes: ['a', 'b'], name: 'Church St' }, { nodes: ['p', 'q'], name: 'Church St' }, { nodes: ['b', 'c'], name: 'Mill St' }, { nodes: ['c', 'j', 'p'], name: 'Long Road' },
  ]);
  const r = routeByStreets(g, ['Church St', 'Mill St']);
  assert.equal(Math.round(metres(g, r)), 200);
});

test('the same street can be driven twice in one route', () => {
  const g = graphOf({ a: [0, 0], b: [100, 0], c: [100, 80], d: [0, 80], e: [-100, 0] }, [
    { nodes: ['e', 'a', 'b'], name: 'Main' }, { nodes: ['b', 'c', 'd', 'a'], name: 'Loop' },
  ]);
  const r = routeByStreets(g, ['Main', 'Loop', 'Main'], { start: project(at(-100, 0)), end: project(at(-100, 0)) });
  assert.deepEqual(names(r), ['Main', 'Loop', 'Main']);
});

test('a long unlisted street between two listed ones is reported by name', () => {
  const g = graphOf({ a: [0, 0], b: [100, 0], c: [400, 0], d: [500, 0] }, [{ nodes: ['a', 'b'], name: 'A St' }, { nodes: ['b', 'c'], name: 'Middle Way' }, { nodes: ['c', 'd'], name: 'B St' }]);
  assert.throws(() => routeByStreets(g, ['A St', 'B St']), /Middle Way/);
  assert.equal(routeByStreets(g, ['A St', 'B St'], { maxOffRoute: 400 }).edges.length, 3);
});

test('stairs and footpaths are not roads', () => {
  const g = graphOf({ a: [0, 0], b: [100, 0] }, [{ nodes: ['a', 'b'], name: 'Steep Steps', highway: 'steps' }]);
  assert.throws(() => routeByStreets(g, ['Steep Steps']), /not a drivable street/);
});

test('waypoints snap to the middle of a road and take the shortest way', () => {
  const g = graphOf({ a: [0, 0], b: [100, 0], c: [100, 100], d: [0, 100], e: [-300, 50] }, [{ nodes: ['a', 'b', 'c'], name: 'Short' }, { nodes: ['a', 'e', 'd', 'c'], name: 'Long' }]);
  const r = routeByWaypoints(g, [project(at(30, 5)), project(at(98, 70))]);
  assert.equal(Math.round(metres(g, r)), 140);
  assert.throws(() => routeByWaypoints(g, [project(at(30, 0)), project(at(3000, 3000))]), /more than 60 m/);
});

test('goes round the block rather than into a stub and straight back', () => {
  // "Square" is touched first by a 6 m stub; a proper way round exists.
  const g = graphOf({ a: [-200, 0], b: [0, 0], s: [6, 0], c: [0, 40], d: [40, 40], e: [40, 0] }, [
    { nodes: ['a', 'b'], name: 'In' }, { nodes: ['b', 's'], name: 'Square' }, { nodes: ['s', 'e'], name: 'Square' }, { nodes: ['e', 'd', 'c'], name: 'Square' }, { nodes: ['c', 'b'], name: 'Out' },
  ]);
  const r = routeByStreets(g, ['In', 'Square', 'Out'], { end: project(at(0, 1)) });
  assert.equal(new Set(r.edges).size, r.edges.length, 'no piece is driven twice');
});

test('a last waypoint just inside a side road does not end the route with a hook', () => {
  const g = graphOf({ a: [0, 0], b: [200, 0], c: [200, 60], d: [300, 0] }, [{ nodes: ['a', 'b', 'd'], name: 'Main' }, { nodes: ['b', 'c'], name: 'Lane' }]);
  assert.deepEqual(names(routeByWaypoints(g, [project(at(5, 0)), project(at(200, 5))])), ['Main']);
});

test('the heap gives values back in order', () => {
  const h = new Heap();
  [5, 1, 4, 1, 9, 2, 6].forEach((v) => h.push(v, v));
  assert.deepEqual(Array.from({ length: 7 }, () => h.pop()[0]), [1, 1, 2, 4, 5, 6, 9]);
});
