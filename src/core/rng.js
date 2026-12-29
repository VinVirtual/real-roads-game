/** Small seeded random source (mulberry32). Integer maths only, so every browser gives the same numbers. */
export function makeRng(seed) {
  let a = seed >>> 0;
  const next = () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (lo, hi) => lo + (hi - lo) * next(),
    int: (n) => Math.floor(next() * n),
    pick: (list) => list[Math.floor(next() * list.length)],
    chance: (p) => next() < p,
  };
}

/** Any text or number to a 32-bit seed (FNV-1a). */
export function hashSeed(value) {
  let h = 0x811c9dc5;
  for (const c of String(value)) h = Math.imul(h ^ c.codePointAt(0), 0x01000193);
  return h >>> 0;
}
