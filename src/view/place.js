import { sampleTrack } from '../core/track.js';

const tmp = {};

/** World position of a point `side` metres right of the centreline at distance `s`. */
export function placeOn(track, s, side = 0, y = 0) {
  const p = sampleTrack(track, s, tmp);
  return { x: p.x + Math.cos(p.heading) * side, y, z: p.z + Math.sin(p.heading) * side, heading: p.heading, curvature: p.curvature, width: p.width };
}

/** Nearest sample of the road to a world point. */
export function nearestS(track, x, z) {
  let best = Infinity;
  let at = 0;
  for (let i = 0; i < track.x.length; i++) {
    const d = (track.x[i] - x) ** 2 + (track.z[i] - z) ** 2;
    if (d < best) { best = d; at = i; }
  }
  return { s: at * track.step, d: Math.sqrt(best), i: at };
}
