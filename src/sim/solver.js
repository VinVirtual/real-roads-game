// Finds a way through a round by trying every action at every decision point, with the game's own movement rules.
// It proves a round is passable, and it doubles as the scripted player: the best line also collects the most letters.
import { ACTIONS, DT, RULES, moveBody, newBody, picks, speedAt, touches } from './rules.js';

const CHOICES = [null, ...ACTIONS];

/**
 * options.every  ticks between decisions (12 = one decision each 0.2 s)
 * options.pad    metres added around the rider, so a proven line has room to spare
 * options.from   starting distance and lane; options.slow  share of normal speed
 */
export function solve(course, { every = 12, pad = 0.12, from = { s: 0, lane: 1 }, slow = 1, until = course.length } = {}) {
  const { obstacles, pickups } = course;
  const longest = obstacles.reduce((m, o) => Math.max(m, o.length), 0);
  let s = from.s;
  let tick = 0;
  let oFrom = 0;
  let pFrom = pickups.findIndex((p) => p.s > s);
  if (pFrom < 0) pFrom = pickups.length;
  let front = new Map([['start', { b: newBody(from.lane), value: 0, prev: null, action: null }]]);
  const worth = { letter: 1, parcel: RULES.parcelLetters, stamp: 3 };

  while (s < until) {
    // The distance covered does not depend on the choices, so every state shares it.
    const steps = [];
    for (let i = 0; i < every; i++) {
      const before = s;
      s += speedAt(course.base + s) * slow * DT;
      while (oFrom < obstacles.length && obstacles[oFrom].s + longest + 3 < s) oFrom++;
      const near = [];
      for (let k = oFrom; k < obstacles.length && obstacles[k].s - longest - 3 < s; k++) near.push(obstacles[k]);
      const got = [];
      while (pFrom < pickups.length && pickups[pFrom].s <= s) got.push(pickups[pFrom++]);
      steps.push({ s, before, near, got });
    }
    const next = new Map();
    for (const state of front.values()) {
      for (const action of CHOICES) {
        if (action === 'hop' && state.b.y > 0) continue;
        if (action === 'left' && state.b.lane === 0) continue;
        if (action === 'right' && state.b.lane === RULES.lanes - 1) continue;
        const b = { ...state.b };
        let value = state.value - (action ? 0.15 : 0);
        let hit = false;
        for (let i = 0; i < steps.length && !hit; i++) {
          moveBody(b, i === 0 ? action : null);
          hit = steps[i].near.some((o) => touches(b, steps[i].s, o, pad));
          for (const p of steps[i].got) if (picks(b, p)) value += worth[p.kind];
        }
        if (hit) continue;
        const key = `${b.lane}|${Math.round(b.x * 50)}|${Math.round(b.y * 50)}|${Math.round(b.vy * 10)}|${Math.round(b.tuck * 60)}`;
        const seen = next.get(key);
        if (!seen || value > seen.value) next.set(key, { b, value, prev: state, action });
      }
    }
    if (!next.size) return { ok: false, reached: steps[0].before, inputs: [] };
    front = next;
    tick += every;
  }

  let best = null;
  for (const state of front.values()) if (!best || state.value > best.value) best = state;
  const inputs = [];
  for (let at = tick - every, state = best; state.prev; state = state.prev, at -= every) if (state.action) inputs.push([at, state.action]);
  return { ok: true, reached: s, value: best.value, ticks: tick, inputs: inputs.reverse() };
}
