import test from 'node:test';
import assert from 'node:assert/strict';
import { makeRng, hashSeed } from '../src/core/rng.js';
import { ACTIONS, DT, RULES, laneX, moveBody, newBody, speedAt, touches } from '../src/sim/rules.js';
import { PROPS, buildCourse } from '../src/sim/course.js';
import { solve } from '../src/sim/solver.js';
import { Game, replay } from '../src/sim/game.js';
import { Autopilot } from '../src/sim/autopilot.js';
import { lisbon } from './helpers.mjs';

const track = lisbon();
const drive = (game, ticks, pilot = null, each = () => {}) => { for (let i = 0; i < ticks && !game.over; i++) { pilot?.drive(game); each(game.step(), game); } return game; };

test('the seeded generator is fixed for all time', () => {
  const r = makeRng(1);
  assert.deepEqual([r.next(), r.next()].map((v) => Math.round(v * 1e9)), [627073941, 2735721]);
  assert.equal(hashSeed('7/0'), hashSeed('7/0'));
  assert.notEqual(hashSeed('7/0'), hashSeed('7/1'));
});

test('speed only rises, starts and ends where the rules say', () => {
  assert.equal(speedAt(0), RULES.startSpeed);
  let last = 0;
  for (let d = 0; d < 1e6; d += 997) { const v = speedAt(d); assert.ok(v > last && v < RULES.topSpeed); last = v; }
});

test('a hop clears low obstacles and nothing taller; a tuck fits under the washing', () => {
  const b = newBody();
  let peak = 0;
  moveBody(b, 'hop');
  for (let i = 0; i < 60; i++) { moveBody(b, null); peak = Math.max(peak, b.y); }
  assert.equal(b.y, 0);
  for (const p of Object.values(PROPS)) if (p.way === 'hop') assert.ok(p.top < peak - 0.3);
  for (const p of Object.values(PROPS)) if (p.way === 'round') assert.ok(p.top > peak + 0.3);
  assert.ok(RULES.body.tucked < PROPS.washing.bottom && RULES.body.tall > PROPS.washing.bottom);
});

test('lanes: one change takes 0.2 s and the outer lanes hold', () => {
  const b = newBody(1);
  moveBody(b, 'left');
  for (let i = 1; i < 12; i++) moveBody(b, null);
  assert.equal(b.x, laneX(0));
  moveBody(b, 'left');
  assert.equal(b.lane, 0);
});

test('collision: exact on every side of a box', () => {
  const o = { s: 100, lane: 1, length: 2, width: 1.5, bottom: 0, top: 0.6 };
  const reach = 1 + RULES.body.halfLength;
  assert.ok(touches(newBody(1), 100 - reach + 0.01, o));
  assert.ok(!touches(newBody(1), 100 - reach - 0.01, o));
  assert.ok(!touches(newBody(0), 100, o), 'the next lane is clear');
  assert.ok(!touches({ ...newBody(1), y: 0.61 }, 100, o));
  assert.ok(touches({ ...newBody(1), y: 0.59 }, 100, o));
  const line = { ...o, bottom: 1.12, top: 2.6 };
  assert.ok(touches(newBody(1), 100, line));
  assert.ok(!touches({ ...newBody(1), tuck: 0.3 }, 100, line));
});

test('at top speed nothing can be jumped through between two steps', () => {
  const thinnest = Math.min(...Object.values(PROPS).map((p) => p.length));
  assert.ok(RULES.topSpeed * DT < thinnest + 2 * RULES.body.halfLength);
});

test('120 rounds (30 seeds, rounds 1 to 4) are passable, and replaying the found line in the real game never bumps', () => {
  for (let seed = 0; seed < 30; seed++) {
    const game = new Game(track, { seed });
    const pilot = new Autopilot();
    while (game.round < 4) {
      pilot.drive(game);
      for (const e of game.step()) assert.notEqual(e.type, 'bump', `seed ${seed}, round ${game.round}, ${Math.round(game.s)} m`);
    }
    assert.equal(game.bumpsLeft, RULES.bumps);
  }
});

test('a way through exists from every lane and at reduced speed, not only from the ideal line', () => {
  for (let seed = 100; seed < 108; seed++) for (const round of [0, 5]) {
    const course = buildCourse(track, seed, round);
    const rows = [...new Map(course.obstacles.map((o) => [o.row, o])).values()];
    for (let i = 2; i < rows.length - 3; i += 4) {
      const s = rows[i].s + rows[i].length / 2 + RULES.body.halfLength + 0.3;
      for (const lane of [0, 1, 2]) for (const slow of [1, 0.6]) {
        // Start just behind a row, in any lane that is free there, and reach the next two rows.
        if (course.obstacles.some((o) => o.lane === lane && Math.abs(o.s - s) < o.length / 2 + 1)) continue;
        assert.ok(solve(course, { from: { s, lane }, slow, until: rows[i + 2].s + 4 }).ok, `seed ${seed} round ${round} row ${i} lane ${lane} speed ${slow}`);
      }
    }
  }
});

test('the solver is honest: it rejects a wall, and the round builder removes what blocks it', () => {
  const wall = [0, 1, 2].map((lane) => ({ row: 0, s: 200, lane, ...PROPS.van }));
  const course = { obstacles: wall, pickups: [], base: 0, length: 400 };
  const r = solve(course);
  assert.equal(r.ok, false);
  assert.ok(r.reached > 185 && r.reached < 200);
  assert.equal(solve({ ...course, obstacles: wall.slice(1) }).ok, true);
});

test('every row leaves a lane that is not blocked, and none stands in a tight bend or near the ends', () => {
  for (let seed = 0; seed < 20; seed++) {
    const { obstacles } = buildCourse(track, seed, 2);
    const rows = Map.groupBy(obstacles, (o) => o.row);
    for (const row of rows.values()) {
      assert.ok(row.filter((o) => PROPS[o.kind].way === 'round').length < 3);
      assert.ok(row[0].s >= RULES.runIn && row[0].s <= track.length - RULES.runOut);
      assert.ok(Math.abs(track.curvature[Math.round(row[0].s / track.step)]) < 0.06);
    }
  }
});

test('same seed and inputs: same run. Another seed: another run', () => {
  const random = makeRng(5);
  const inputs = [];
  for (let t = 0; t < 4000; t += 7) if (random.chance(0.4)) inputs.push([t, random.pick(ACTIONS)]);
  const [a, b, c] = [11, 11, 12].map((seed) => replay(track, seed, inputs, 4000));
  assert.equal(a.fingerprint(), b.fingerprint());
  assert.notEqual(a.fingerprint(), c.fingerprint());
});

test('a recorded run replays to the same state from its log', () => {
  const game = drive(new Game(track, { seed: 3 }), 3000, new Autopilot());
  const again = replay(track, 3, game.log, 3000);
  assert.equal(again.fingerprint(), game.fingerprint());
});

test('letters are delivered at the next street, a bump loses them and resets the streak', () => {
  const game = new Game(track, { seed: 7 });
  let street = null;
  drive(game, 3000, new Autopilot(), (events) => { street ??= events.find((e) => e.type === 'street'); });
  assert.equal(street.name, 'Rua da Conceição');
  assert.equal(street.points, street.letters * RULES.letterPoints);
  assert.ok(game.streak > 1 && game.delivered >= street.letters);
  let bump = null;
  drive(game, 6000, null, (events) => { bump ??= events.find((e) => e.type === 'bump'); });
  assert.ok(bump.lost >= 0);
  assert.equal(game.held === 0 || game.over, true);
  assert.equal(game.streak, 1);
});

test('three bumps end the round, bumps are spaced by the safe time, and restart is clean', () => {
  const game = new Game(track, { seed: 9 });
  const bumps = [];
  drive(game, 20000, null, (events) => events.forEach((e) => e.type === 'bump' && bumps.push(game.tick)));
  assert.equal(game.over, true);
  assert.equal(bumps.length, 3);
  assert.ok(bumps[1] - bumps[0] >= RULES.safeTime * RULES.hz - 1);
  const end = game.fingerprint();
  game.press('left');
  game.step();
  assert.equal(game.fingerprint(), end, 'nothing moves after the end');
  game.restart();
  assert.equal(game.fingerprint(), new Game(track, { seed: 9 }).fingerprint());
});

test('only known actions are accepted', () => {
  const game = new Game(track);
  for (const bad of ['jump', '', null, '__proto__']) assert.throws(() => game.press(bad), RangeError);
});
