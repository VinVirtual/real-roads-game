// One polite request to a public Overpass server, then the answer lives on disk.
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync, renameSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { InputError, readExtract } from './osm.mjs';

export const ENDPOINT = 'https://overpass-api.de/api/interpreter';
export const USER_AGENT = 'real-roads-game/1.0';
const MAX_AREA_KM2 = 6;
const MAX_BYTES = 60e6;

export function parseBbox(text) {
  const v = String(text).split(',').map((t) => (t.trim() === '' ? NaN : Number(t)));
  if (v.length !== 4 || !v.every(Number.isFinite)) throw new InputError('--bbox needs four numbers: south,west,north,east');
  const [s, w, n, e] = v;
  if (s >= n || w >= e || Math.abs(s) > 85 || Math.abs(n) > 85 || Math.abs(w) > 180 || Math.abs(e) > 180) throw new InputError('--bbox must be south,west,north,east with south < north and west < east');
  const area = (n - s) * 111.2 * (e - w) * 111.2 * Math.cos((((s + n) / 2) * Math.PI) / 180);
  if (area > MAX_AREA_KM2) throw new InputError(`That box is ${area.toFixed(1)} km². Keep it under ${MAX_AREA_KM2} km²: a route needs only its own neighbourhood.`);
  return v;
}

/** Only numbers go into the query, so nothing the user types can change it. */
export function buildQuery(bbox) {
  const b = `(${bbox.map((v) => v.toFixed(6)).join(',')})`;
  return `[out:json][timeout:60];(way["highway"]${b};way["building"]${b};relation["building"]["type"="multipolygon"]${b};way["railway"="tram"]${b};node["natural"="tree"]${b};);out body;>;out skel qt;`;
}

export async function fetchExtract(bbox, { cacheDir, refresh = false, fetchImpl = fetch, log = () => {} }) {
  const query = buildQuery(bbox);
  const file = join(cacheDir, `osm-${createHash('sha256').update(query).digest('hex').slice(0, 16)}.json`);
  if (!refresh && existsSync(file)) {
    log(`Using the saved copy: ${file}`);
    return { file, json: JSON.parse(readFileSync(file, 'utf8')), cached: true };
  }
  log('Asking the public Overpass server once...');
  const res = await fetchImpl(ENDPOINT, {
    method: 'POST',
    headers: { 'User-Agent': USER_AGENT, 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ data: query }),
    redirect: 'error',
    signal: AbortSignal.timeout(90000),
  });
  if (res.status === 429 || res.status === 504) throw new InputError(`The map server is busy (${res.status}). Wait a few minutes and run the same command again. This tool does not retry by itself.`);
  if (!res.ok) throw new InputError(`The map server answered ${res.status}.`);
  const text = await res.text();
  if (text.length > MAX_BYTES) throw new InputError('The answer is too large. Use a smaller --bbox.');
  let json;
  try { json = JSON.parse(text); } catch { throw new InputError('The map server did not answer with JSON.'); }
  readExtract(json); // throws on a server-side error note, so a bad answer is never cached
  mkdirSync(cacheDir, { recursive: true });
  writeFileSync(`${file}.part`, text);
  renameSync(`${file}.part`, file);
  return { file, json, cached: false };
}
