// Rounds the corners of a mapped street line while staying inside a stated distance of it.
//
// It bends like a thin steel strip held by springs to the real line: minimise
//   sum |second difference|^2 + w |p - original|^2
// and tighten the springs only where the strip strays past the limit.
import { nearestOnLine, resample } from './geo.mjs';

function solveBanded(w, rhs) {
  // Symmetric positive definite, bandwidth 2: LDL^T.
  const n = w.length;
  const d0 = new Float64Array(n);
  const d1 = new Float64Array(n);
  const d2 = new Float64Array(n);
  for (let i = 0; i < n; i++) d0[i] = w[i];
  for (let i = 1; i < n - 1; i++) {
    d0[i - 1] += 1; d0[i] += 4; d0[i + 1] += 1;
    d1[i - 1] -= 2; d1[i] -= 2;
    d2[i - 1] += 1;
  }
  const D = new Float64Array(n);
  const L1 = new Float64Array(n);
  const L2 = new Float64Array(n);
  for (let i = 0; i < n; i++) {
    const a = i > 1 ? L2[i - 2] : 0;
    const b = i > 0 ? L1[i - 1] : 0;
    D[i] = d0[i] - (i > 1 ? a * a * D[i - 2] : 0) - (i > 0 ? b * b * D[i - 1] : 0);
    if (i < n - 1) L1[i] = (d1[i] - (i > 0 ? L2[i - 1] * L1[i - 1] * D[i - 1] : 0)) / D[i];
    if (i < n - 2) L2[i] = d2[i] / D[i];
  }
  return rhs.map((r) => {
    const x = Float64Array.from(r);
    for (let i = 1; i < n; i++) x[i] -= L1[i - 1] * x[i - 1] + (i > 1 ? L2[i - 2] * x[i - 2] : 0);
    for (let i = 0; i < n; i++) x[i] /= D[i];
    for (let i = n - 2; i >= 0; i--) x[i] -= L1[i] * x[i + 1] + (i < n - 2 ? L2[i] * x[i + 2] : 0);
    return x;
  });
}

const H = 1; // working spacing in metres

export function smoothRoute(line, { maxDeviation = 4, reach = 14 } = {}) {
  const raw = resample(line, H);
  const base = raw.points;
  const n = base.length;
  if (n < 8) return { points: base, maxDeviation: 0 };
  const w = new Float64Array(n).fill((H / reach) ** 4);
  const target = maxDeviation * 0.97;
  let pts = base;
  for (let round = 0; round < 400; round++) {
    w[0] = w[n - 1] = 1e4;
    const [x, z] = solveBanded(w, [base.map((p, i) => p[0] * w[i]), base.map((p, i) => p[1] * w[i])]);
    pts = base.map((_, i) => [x[i], z[i]]);
    let over = false;
    const grow = new Float64Array(n);
    for (let i = 0; i < n; i++) {
      const { d } = nearestOnLine(pts[i], base, i - 40, i + 40);
      if (d > target) {
        over = true;
        for (let k = -6; k <= 6; k++) if (i + k >= 0 && i + k < n) grow[i + k] = Math.max(grow[i + k], (1 - Math.abs(k) / 7) * Math.min(1, d / target - 0.8));
      }
    }
    if (!over) break;
    for (let i = 0; i < n; i++) w[i] *= 1 + grow[i];
  }
  const worst = pts.reduce((m, p, i) => Math.max(m, nearestOnLine(p, base, i - 40, i + 40).d), 0);
  if (worst > maxDeviation) return { points: base, maxDeviation: 0, failed: true };
  return { points: pts, maxDeviation: worst };
}

/** Signed curvature (1/m, positive = turning right when x is east and z is south) from three neighbours, lightly averaged. */
export function curvatures(points) {
  const n = points.length;
  const k = new Float64Array(n);
  for (let i = 1; i < n - 1; i++) {
    const [a, b, c] = [points[i - 1], points[i], points[i + 1]];
    const cross = (b[0] - a[0]) * (c[1] - b[1]) - (b[1] - a[1]) * (c[0] - b[0]);
    const m = Math.hypot(b[0] - a[0], b[1] - a[1]) * Math.hypot(c[0] - b[0], c[1] - b[1]) * Math.hypot(c[0] - a[0], c[1] - a[1]);
    k[i] = m ? (2 * cross) / m : 0;
  }
  if (n > 2) { k[0] = k[1]; k[n - 1] = k[n - 2]; }
  return k;
}
