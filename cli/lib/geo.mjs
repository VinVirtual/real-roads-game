// Small planar geometry helpers. World axes: x = east, z = south, in metres, so "up" is +y.

const EARTH = 6371008.8;
const RAD = Math.PI / 180;

export function projector([lat0, lon0]) {
  const k = Math.cos(lat0 * RAD);
  return ([lat, lon]) => [(lon - lon0) * RAD * EARTH * k, -(lat - lat0) * RAD * EARTH];
}

export const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]);

export function nearestOnSegment(p, a, b) {
  const dx = b[0] - a[0];
  const dz = b[1] - a[1];
  const l2 = dx * dx + dz * dz;
  const t = l2 ? Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dz) / l2)) : 0;
  const q = [a[0] + dx * t, a[1] + dz * t];
  return { t, q, d: dist(p, q) };
}

/** Nearest point on a polyline, optionally only between two segment indices. */
export function nearestOnLine(p, line, from = 0, to = line.length - 1) {
  let best = { d: Infinity, i: 0, t: 0, q: line[0] };
  for (let i = Math.max(0, from); i < Math.min(line.length - 1, to); i++) {
    const n = nearestOnSegment(p, line[i], line[i + 1]);
    if (n.d < best.d) best = { ...n, i };
  }
  return best;
}

/** Cumulative length at each point. */
export function lengths(line) {
  const out = [0];
  for (let i = 1; i < line.length; i++) out.push(out[i - 1] + dist(line[i - 1], line[i]));
  return out;
}

/** Points at equal arc length. The last point is always kept; the step is stretched to fit exactly. */
export function resample(line, step) {
  const cum = lengths(line);
  const total = cum[cum.length - 1];
  const n = Math.max(1, Math.round(total / step));
  const out = [];
  let i = 0;
  for (let k = 0; k <= n; k++) {
    const s = (total * k) / n;
    while (i < line.length - 2 && cum[i + 1] < s) i++;
    const span = cum[i + 1] - cum[i];
    const t = span ? (s - cum[i]) / span : 0;
    out.push([line[i][0] + (line[i + 1][0] - line[i][0]) * t, line[i][1] + (line[i + 1][1] - line[i][1]) * t]);
  }
  return { points: out, step: total / n, length: total };
}

export function polygonArea(p) {
  let a = 0;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) a += p[j][0] * p[i][1] - p[i][0] * p[j][1];
  return a / 2;
}

export function insidePolygon([x, z], p) {
  let inside = false;
  for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
    if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
  }
  return inside;
}

/** Douglas-Peucker on an open line. */
export function simplify(line, tol) {
  if (line.length < 3) return line.slice();
  const keep = new Uint8Array(line.length);
  keep[0] = keep[line.length - 1] = 1;
  const stack = [[0, line.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let worst = tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const { d } = nearestOnSegment(line[i], line[a], line[b]);
      if (d > worst) { worst = d; at = i; }
    }
    if (at > 0) { keep[at] = 1; stack.push([a, at], [at, b]); }
  }
  return line.filter((_, i) => keep[i]);
}

/** The same for a closed ring given without a repeated last point. */
export function simplifyRing(ring, tol) {
  if (ring.length < 5) return ring.slice();
  let far = 0;
  for (let i = 1; i < ring.length; i++) if (dist(ring[0], ring[i]) > dist(ring[0], ring[far])) far = i;
  const a = simplify(ring.slice(0, far + 1), tol);
  const b = simplify([...ring.slice(far), ring[0]], tol);
  return [...a.slice(0, -1), ...b.slice(0, -1)];
}

const cross = (o, a, b) => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);

export function selfIntersects(ring) {
  const n = ring.length;
  for (let i = 0; i < n; i++) {
    for (let j = i + 2; j < n; j++) {
      if (i === 0 && j === n - 1) continue;
      const [a, b, c, d] = [ring[i], ring[(i + 1) % n], ring[j], ring[(j + 1) % n]];
      if (cross(a, b, c) * cross(a, b, d) < 0 && cross(c, d, a) * cross(c, d, b) < 0) return true;
    }
  }
  return false;
}
