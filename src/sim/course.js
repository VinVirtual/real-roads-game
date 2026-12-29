// Lays out obstacles and pickups for one round, then proves the round can be driven without a bump.
import { makeRng, hashSeed } from '../core/rng.js';
import { sampleTrack } from '../core/track.js';
import { RULES, laneX, speedAt } from './rules.js';
import { solve } from './solver.js';

/** What stands in the road. "way" is how to get past: go round it, hop over it, or tuck under it. */
export const PROPS = Object.freeze({
  van: { way: 'round', length: 3.4, width: 1.5, bottom: 0, top: 2 },
  stall: { way: 'round', length: 2.2, width: 1.6, bottom: 0, top: 2.2 },
  dig: { way: 'round', length: 2.4, width: 1.5, bottom: 0, top: 1.7 },
  crates: { way: 'hop', length: 0.7, width: 1.5, bottom: 0, top: 0.55 },
  planks: { way: 'hop', length: 0.35, width: 1.7, bottom: 0, top: 0.6 },
  washing: { way: 'tuck', length: 0.4, width: 1.9, bottom: 1.12, top: 2.6 },
});
const ROUND = ['van', 'stall', 'dig'];
const HOP = ['crates', 'planks'];
const BLIND_BEND = 0.05; // no obstacle where the bend is tighter than 20 m: you would not see it in time

/** Row shapes: R = go round, H = hop, W = washing line, . = open lane. Weight rises with `hard` (0 to 1). */
const ROWS = [
  { cells: 'R..', w: (h) => 3 - 2 * h }, { cells: '.R.', w: (h) => 3 - 2 * h }, { cells: '..R', w: (h) => 3 - 2 * h },
  { cells: 'RR.', w: (h) => 0.8 + h }, { cells: '.RR', w: (h) => 0.8 + h }, { cells: 'R.R', w: (h) => 0.8 + h },
  { cells: 'HHH', w: () => 1.6 }, { cells: 'WWW', w: () => 1.8 },
  { cells: 'RHR', w: (h) => 1.4 * h }, { cells: 'HRR', w: (h) => h }, { cells: 'RRH', w: (h) => h },
  { cells: 'H.R', w: (h) => 0.6 + h }, { cells: 'R.H', w: (h) => 0.6 + h }, { cells: 'HH.', w: () => 0.8 }, { cells: '.HH', w: () => 0.8 },
];

function pickRow(rng, hard, last) {
  const options = ROWS.filter((r) => r.cells !== last);
  let t = rng.next() * options.reduce((sum, r) => sum + r.w(hard), 0);
  return (options.find((r) => (t -= r.w(hard)) <= 0) ?? options[0]).cells;
}

function layout(track, seed, round) {
  const rng = makeRng(hashSeed(`${seed}/${round}`));
  const obstacles = [];
  const pickups = [];
  const base = round * track.length;
  const end = track.length - RULES.runOut;
  let s = RULES.runIn;
  let guide = 1;
  let last = '';
  let rowId = 0;
  let sinceStamp = 0;
  while (s < end) {
    if (Math.abs(sampleTrack(track, s).curvature) > BLIND_BEND) { s += 4; continue; }
    const v = speedAt(base + s);
    const hard = Math.min(1, (base + s) / 4500);
    const cells = pickRow(rng, hard, last);
    last = cells;
    const open = [0, 1, 2].filter((l) => cells[l] !== 'R');
    const plain = open.filter((l) => cells[l] === '.');
    const target = rng.pick(plain.length && rng.chance(0.7) ? plain : open);
    const way = cells[target];
    const block = rng.pick(ROUND);
    const low = rng.pick(HOP);
    for (let lane = 0; lane < 3; lane++) {
      if (cells[lane] === '.') continue;
      const kind = cells[lane] === 'R' ? (cells.indexOf('R') === lane ? block : rng.pick(ROUND)) : cells[lane] === 'H' ? low : 'washing';
      const { way: how, ...size } = PROPS[kind];
      obstacles.push({ row: rowId, s, lane, kind, ...size });
    }
    addPickups(pickups, rng, { s, v, guide, target, way });
    if (++sinceStamp > 13 && plain.length > 1) {
      pickups.push({ kind: 'stamp', s: s + v * 0.55, lane: plain.find((l) => l !== target) ?? target, y: 0 });
      sinceStamp = 0;
    }
    guide = target;
    rowId++;
    // Time between rows shrinks from about 1.9 s to about 1.4 s, and is never under 1.15 s. A hop takes 0.66 s and a double lane change 0.4 s.
    s += v * (rng.range(1.65, 2.1) - 0.5 * hard);
  }
  return { obstacles, pickups: pickups.sort((a, b) => a.s - b.s), rows: rowId };
}

/** A trail of letters that shows a good way through, plus an awkwardly placed parcel now and then. */
function addPickups(pickups, rng, { s, v, guide, target, way }) {
  const gap = 0.085 * v;
  if (way === 'H') {
    const flight = (2 * RULES.hopSpeed) / RULES.gravity;
    for (let i = 0; i < 5; i++) {
      const t = (0.12 + 0.19 * i) * flight;
      pickups.push({ kind: 'letter', s: s + (t - flight / 2) * v, lane: target, y: RULES.hopSpeed * t - (RULES.gravity * t * t) / 2 });
    }
  } else if (rng.chance(0.8)) {
    const n = 4 + rng.int(3);
    for (let i = 0; i < n; i++) pickups.push({ kind: 'letter', s: s + (i - (n - 1) / 2) * gap, lane: target, y: 0 });
  }
  if (rng.chance(0.16)) {
    const lane = [0, 1, 2].filter((l) => l !== target && l !== guide);
    pickups.push({ kind: 'parcel', s: s - v * 0.8, lane: rng.pick(lane), y: 0 });
  }
}

/**
 * One round. The solver drives it with a larger rider and slow reactions. If it ever finds no way through,
 * the row that stopped it is removed and the round is checked again, so a round is never handed out unproven.
 */
export function buildCourse(track, seed, round = 0) {
  const course = { ...layout(track, seed, round), round, length: track.length, base: round * track.length, removedRows: 0 };
  for (;;) {
    const proof = solve(course);
    if (proof.ok) return { ...course, proof };
    const stuck = course.obstacles.find((o) => o.s + o.length / 2 + 1 > proof.reached);
    if (!stuck) throw new Error('Round could not be proved passable.');
    course.obstacles = course.obstacles.filter((o) => o.row !== stuck.row);
    course.removedRows++;
  }
}

export { laneX };
