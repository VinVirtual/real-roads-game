import test from 'node:test';
import assert from 'node:assert/strict';
import { nearestOnLine, resample, lengths } from '../cli/lib/geo.mjs';
import { curvatures, smoothRoute } from '../cli/lib/smooth.mjs';

const corner = [[0, 0], [100, 0], [100, 100]];
const zigzag = Array.from({ length: 30 }, (_, i) => [i * 10, i % 2 ? 2.5 : -2.5]);
const worst = (points, line) => Math.max(...points.map((p) => nearestOnLine(p, line).d));
const tightest = (points) => 1 / Math.max(...resample(points, 2).points.length ? curvatures(resample(points, 2).points).map(Math.abs) : [0]);

for (const limit of [1, 2.5, 4, 8]) {
  test(`a right-angle corner stays within ${limit} m of the road`, () => {
    const s = smoothRoute(corner, { maxDeviation: limit });
    assert.ok(!s.failed);
    assert.ok(worst(s.points, corner) <= limit, `${worst(s.points, corner)}`);
  });
}

test('more room gives a rounder corner', () => {
  const [tight, wide] = [1, 6].map((d) => tightest(smoothRoute(corner, { maxDeviation: d }).points));
  assert.ok(wide > tight * 2, `${tight} then ${wide}`);
  assert.ok(wide > 12);
});

test('a 4 m limit rounds a right angle to at least 9 m radius', () => {
  assert.ok(tightest(smoothRoute(corner, { maxDeviation: 4 }).points) > 9);
});

test('mapping zigzags are ironed out without leaving the limit', () => {
  const s = smoothRoute(zigzag, { maxDeviation: 3 });
  assert.ok(worst(s.points, zigzag) <= 3);
  assert.ok(tightest(s.points) > 60);
});

test('both ends stay where they were', () => {
  const { points } = smoothRoute(corner, { maxDeviation: 4 });
  assert.ok(Math.hypot(points[0][0], points[0][1]) < 0.05);
  assert.ok(Math.hypot(points.at(-1)[0] - 100, points.at(-1)[1] - 100) < 0.05);
});

test('resampling is even in arc length and keeps the total', () => {
  const r = resample(corner, 2);
  const cum = lengths(r.points);
  assert.equal(r.length, 200);
  for (let i = 1; i < cum.length; i++) assert.ok(cum[i] - cum[i - 1] <= r.step + 1e-9);
  const straight = resample([[0, 0], [33, 0]], 2);
  assert.ok(straight.points.every((p, i) => Math.abs(p[0] - i * straight.step) < 1e-9));
});

test('curvature of a circle is one over its radius, with the sign of the turn', () => {
  const circle = (dir) => Array.from({ length: 40 }, (_, i) => [20 * Math.cos(dir * i * 0.1), 20 * Math.sin(dir * i * 0.1)]);
  for (const dir of [1, -1]) for (const k of curvatures(circle(dir))) assert.ok(Math.abs(k - dir / 20) < 1e-3, `${k}`);
});
