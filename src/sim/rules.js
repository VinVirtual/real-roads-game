// Every number that decides how the game plays. Metres, seconds, metres per second.
export const RULES = Object.freeze({
  hz: 60,
  lanes: 3,
  laneGap: 1.9,
  laneSpeed: 9.5,       // one lane in 0.2 s
  gravity: 21,
  hopSpeed: 6.9,        // clears about 1.1 m, 0.66 s in the air
  dropSpeed: 11,        // tuck while in the air: come down fast
  tuckTime: 0.62,
  body: Object.freeze({ halfWidth: 0.36, halfLength: 0.75, tall: 1.55, tucked: 0.88 }),
  startSpeed: 13,
  topSpeed: 25,
  speedHalfway: 2600,   // metres driven when half of the extra speed has been added
  bumpSlowdown: 0.45,
  recover: 0.45,        // share of full speed regained per second
  bumps: 3,
  safeTime: 1.6,        // seconds of protection after a bump
  runIn: 55,            // free road at the start and the end of a round
  runOut: 45,
  letterPoints: 10,
  parcelLetters: 5,
  maxStreak: 5,
  reach: 0.85,          // how close a pickup must be, sideways and up
});

export const DT = 1 / RULES.hz;
export const ACTIONS = Object.freeze(['left', 'right', 'hop', 'tuck']);

export const laneX = (lane) => (lane - (RULES.lanes - 1) / 2) * RULES.laneGap;

/** Speed grows quickly at first, then ever more slowly, and never passes topSpeed. No exp(): browsers may round it differently. */
export const speedAt = (driven) => RULES.startSpeed + (RULES.topSpeed - RULES.startSpeed) * (driven / (driven + RULES.speedHalfway));

export const newBody = (lane = 1) => ({ lane, x: laneX(lane), y: 0, vy: 0, tuck: 0 });

/** One fixed step of the rider. Changes `b`; the game, the solver and the scripted player all use this. */
export function moveBody(b, action) {
  if (action === 'left' && b.lane > 0) b.lane--;
  else if (action === 'right' && b.lane < RULES.lanes - 1) b.lane++;
  else if (action === 'hop' && b.y === 0) { b.vy = RULES.hopSpeed; b.tuck = 0; }
  else if (action === 'tuck') {
    if (b.y > 0) b.vy = Math.min(b.vy, -RULES.dropSpeed);
    b.tuck = RULES.tuckTime;
  }
  const want = laneX(b.lane) - b.x;
  const most = RULES.laneSpeed * DT;
  b.x = Math.abs(want) <= most + 1e-9 ? laneX(b.lane) : b.x + Math.sign(want) * most;
  if (b.vy !== 0 || b.y > 0) {
    b.y += b.vy * DT;
    b.vy -= RULES.gravity * DT;
    if (b.y <= 0) { b.y = 0; b.vy = 0; }
  }
  if (b.tuck > 0 && b.y === 0) b.tuck = Math.max(0, b.tuck - DT);
  return b;
}

/** Does the rider at distance `s` touch obstacle `o`? `pad` grows the rider on every side. */
export function touches(b, s, o, pad = 0) {
  const { halfWidth, halfLength, tall, tucked } = RULES.body;
  if (Math.abs(s - o.s) >= halfLength + o.length / 2 + pad) return false;
  if (Math.abs(b.x - laneX(o.lane)) >= halfWidth + o.width / 2 + pad) return false;
  const top = b.y + (b.tuck > 0 ? tucked : tall) + pad;
  return b.y - pad < o.top && top > o.bottom;
}

export const picks = (b, p) => Math.abs(b.x - laneX(p.lane)) < RULES.reach && Math.abs(b.y - p.y) < RULES.reach;
