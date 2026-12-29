import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { decodeTrack } from '../src/core/track.js';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const readJson = (p) => JSON.parse(readFileSync(join(ROOT, p), 'utf8'));
export const lisbonFile = () => readJson('examples/lisbon/track.json');
export const lisbon = () => decodeTrack(lisbonFile());

const LAT = 40;
const LON = 0;
const M_LAT = 1 / 111194.93;
const M_LON = M_LAT / Math.cos((LAT * Math.PI) / 180);
/** Metres east and north of a fixed point -> [lat, lon]. */
export const at = (east, north) => [LAT + north * M_LAT, LON + east * M_LON];

/** Builds an Overpass-style answer from { id: [east, north] } and a list of ways. */
export function town(points, ways) {
  const ids = Object.fromEntries(Object.keys(points).map((k, i) => [k, i + 1]));
  return {
    elements: [
      ...Object.entries(points).map(([k, p]) => { const [lat, lon] = at(...p); return { type: 'node', id: ids[k], lat, lon, user: 'someone', uid: 5, changeset: 9, version: 3, timestamp: '2020-01-01T00:00:00Z' }; }),
      ...ways.map(({ nodes, ...tags }, i) => ({ type: 'way', id: 100 + i, nodes: nodes.map((n) => ids[n]), user: 'someone', uid: 5, tags: { ...(tags.building ? {} : { highway: 'residential' }), ...tags } })),
    ],
  };
}

export const undelta = (v) => { let s = 0; return v.map((d) => (s += d) / 100); };
