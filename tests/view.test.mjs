// The parts of the 3D view that need no browser: shapes must agree with the numbers the game plays by.
import test from 'node:test';
import assert from 'node:assert/strict';
import { propGeometries, VARIANTS } from '../src/view/props.js';
import { Houses } from '../src/view/houses.js';
import { Kit } from '../src/view/kit.js';
import { ribbon } from '../src/view/street.js';
import { PROPS } from '../src/sim/course.js';
import { RULES } from '../src/sim/rules.js';
import { lisbon } from './helpers.mjs';

const track = lisbon();
const finite = (g) => Object.values(g.attributes).every((a) => a.array.every(Number.isFinite));

test('what you see is what you hit: every obstacle fills its hitbox and stays in its lane', () => {
  const shapes = propGeometries();
  for (const [kind, p] of Object.entries(PROPS)) for (let v = 0; v < VARIANTS; v++) {
    const g = shapes[`${kind}${v}`];
    g.computeBoundingBox();
    const { min, max } = g.boundingBox;
    const width = max.x - min.x;
    assert.ok(width <= RULES.laneGap + 0.2 && width >= p.width - 0.25, `${kind} width ${width}`);
    assert.ok(max.z - min.z <= p.length + 0.35, `${kind} length ${max.z - min.z}`);
    assert.ok(max.y >= p.top - 0.2, `${kind} looks lower than it is: ${max.y}`);
    if (p.way === 'tuck') assert.ok(min.y >= p.bottom - 0.05, `${kind} hangs lower than it is: ${min.y}`);
    if (p.way === 'hop') assert.ok(max.y <= p.top + 0.15, `${kind} looks taller than it is: ${max.y}`);
    assert.ok(g.index.count / 3 < 2600, `${kind} triangles`);
  }
});

test('all 532 Lisbon buildings become clean geometry', () => {
  const houses = new Houses();
  const kit = new Kit();
  let balconies = 0;
  track.buildings.forEach((b, i) => houses.add(track, b, i, kit, () => { balconies++; }));
  assert.equal(track.buildings.length, 532);
  for (const part of [houses.walls, houses.trims, houses.roofs]) assert.ok(finite(part.build()));
  assert.ok(balconies > 100);
});

test('the road surface faces up everywhere, bends included', () => {
  const g = ribbon(track, 0, track.length, { edges: (p) => [-p.width / 2, p.width / 2 + 16] });
  assert.ok(finite(g));
  const n = g.attributes.normal;
  for (let i = 0; i < n.count; i++) assert.ok(n.getY(i) > 0.9, `flipped at vertex ${i}`);
});
