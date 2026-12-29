#!/usr/bin/env node
import { parseArgs } from 'node:util';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { InputError, readExtract, writeExtract } from './lib/osm.mjs';
import { DEFAULTS, buildTrack, cropExtract } from './lib/track.mjs';
import { fetchExtract, parseBbox } from './lib/overpass.mjs';
import { buildGraph } from './lib/graph.mjs';
import { projector } from './lib/geo.mjs';
import { makePage } from './lib/page.mjs';
import { decodeTrack, TrackError } from '../src/core/track.js';
import { buildCourse } from '../src/sim/course.js';

const HELP = `real-roads-game: real streets to a playable track

  fetch   --bbox S,W,N,E [--out map.json] [--refresh]    one request to the public map server, then cached
  streets <map.json>                                      list the drivable street names in a file
  track   <map.json> --streets "A; B; C" --out track.json build the track (or --waypoints "lat,lon; lat,lon")
  check   <track.json> [--seed 7] [--rounds 5]            measure the track and prove rounds passable
  page    <track.json> --out index.html [--title "..."]   one playable HTML file, no network needed

track options
  --start LAT,LON  --end LAT,LON   where to begin and finish (default: the far ends of the first and last street)
  --max-deviation M  (${DEFAULTS.maxDeviation})   the smoothed line never leaves the mapped road by more than this
  --min-radius M     (${DEFAULTS.minRadius})   refuse a route with a tighter bend
  --join-gap M       (${DEFAULTS.joinGap})   bridge breaks between separately mapped pieces up to this length
  --max-off-route M  (${DEFAULTS.maxOffRoute})  most road you did not list between two streets
  --title TEXT                    shown on the start screen, for example the city
  --crop FILE                     also save a small extract of just this route, without contributor data

Map data © OpenStreetMap contributors, ODbL 1.0. Keep the credit visible in anything you make.`;

const OPTIONS = Object.fromEntries(['bbox', 'out', 'streets', 'waypoints', 'start', 'end', 'max-deviation', 'min-radius', 'join-gap', 'max-off-route', 'title', 'crop', 'seed', 'rounds', 'cache'].map((k) => [k, { type: 'string' }]));
Object.assign(OPTIONS, { refresh: { type: 'boolean' }, help: { type: 'boolean', short: 'h' } });

const MAX_FILE = 80e6;

function readJson(file) {
  if (!file) throw new InputError('Name a file.');
  if (statSync(file).size > MAX_FILE) throw new InputError('That file is too large.');
  try { return JSON.parse(readFileSync(file, 'utf8')); } catch (e) { throw new InputError(e instanceof SyntaxError ? `${file} is not valid JSON.` : e.message); }
}

function save(file, text) {
  if (!file) throw new InputError('Say where to write with --out.');
  mkdirSync(dirname(resolve(file)), { recursive: true });
  writeFileSync(file, text);
  console.log(`Wrote ${file} (${Math.round(Buffer.byteLength(text) / 1024)} KB)`);
}

function number(values, key, lo, hi) {
  if (values[key] === undefined) return undefined;
  const v = Number(values[key]);
  if (!(v >= lo && v <= hi) || values[key].trim() === '') throw new InputError(`--${key} must be a number from ${lo} to ${hi}.`);
  return v;
}

function point(text, what) {
  const v = text.split(',').map((t) => (t.trim() ? Number(t) : NaN));
  if (v.length !== 2 || !v.every(Number.isFinite) || Math.abs(v[0]) > 85 || Math.abs(v[1]) > 180) throw new InputError(`${what} must be latitude,longitude`);
  return v;
}

const split = (t) => t.split(/[;\n]/).map((s) => s.trim()).filter(Boolean);

async function run() {
  let parsed;
  try { parsed = parseArgs({ options: OPTIONS, allowPositionals: true }); } catch (e) { throw new InputError(e.message); }
  const { values: v, positionals: [command, file] } = parsed;
  if (v.help || !command) { console.log(HELP); return; }

  if (command === 'fetch') {
    if (!v.bbox) throw new InputError('fetch needs --bbox south,west,north,east');
    const got = await fetchExtract(parseBbox(v.bbox), { cacheDir: v.cache ?? join(process.cwd(), '.cache'), refresh: v.refresh, log: console.log });
    const extract = readExtract(got.json);
    if (v.out) save(v.out, JSON.stringify(writeExtract(extract)));
    console.log(`${extract.ways.filter((w) => w.tags.highway).length} road pieces, ${extract.ways.filter((w) => w.tags.building).length} buildings. © OpenStreetMap contributors (ODbL)`);
  } else if (command === 'streets') {
    const extract = readExtract(readJson(file));
    const first = extract.nodes.values().next().value ?? [0, 0];
    const sums = new Map();
    for (const e of buildGraph(extract, projector(first)).edges) if (e.name) sums.set(e.name, (sums.get(e.name) ?? 0) + e.len);
    for (const [name, len] of [...sums].sort((a, b) => b[1] - a[1])) console.log(`${String(Math.round(len)).padStart(6)} m  ${name}`);
  } else if (command === 'track') {
    if (!v.streets === !v.waypoints) throw new InputError('Give either --streets or --waypoints.');
    const extract = readExtract(readJson(file));
    const options = {
      streets: v.streets && split(v.streets), waypoints: v.waypoints && split(v.waypoints).map((t, i) => point(t, `Waypoint ${i + 1}`)),
      start: v.start && point(v.start, '--start'), end: v.end && point(v.end, '--end'), title: v.title,
      maxDeviation: number(v, 'max-deviation', 0.5, 15), minRadius: number(v, 'min-radius', 3, 60), joinGap: number(v, 'join-gap', 0, 30), maxOffRoute: number(v, 'max-off-route', 0, 2000),
    };
    for (const k of Object.keys(options)) if (options[k] === undefined) delete options[k];
    const { track, raw } = buildTrack(extract, options);
    decodeTrack(track);
    save(v.out, JSON.stringify(track));
    if (v.crop) save(v.crop, JSON.stringify(writeExtract(cropExtract(extract, track, raw))));
    describe(track);
  } else if (command === 'check') {
    const json = readJson(file);
    const track = decodeTrack(json);
    describe(json);
    const rounds = number(v, 'rounds', 1, 50) ?? 5;
    for (let r = 0; r < rounds; r++) {
      const c = buildCourse(track, Number(v.seed ?? 7) >>> 0, r);
      console.log(`Round ${r + 1}: ${c.rows - c.removedRows} rows, ${c.obstacles.length} obstacles, passable, ${(c.proof.ticks / 60).toFixed(0)} s, ${c.proof.inputs.length} moves${c.removedRows ? `, ${c.removedRows} rows removed by the check` : ''}`);
    }
  } else if (command === 'page') {
    save(v.out, makePage(readJson(file), { title: v.title }));
  } else throw new InputError(`Unknown command "${command}". Try --help.`);
}

function describe(track) {
  const r = track.report ?? {};
  console.log(`${track.length} m, ${track.streets.length} street sections, ${track.junctions.length} side streets, ${track.buildings.length} buildings`);
  console.log(`Largest distance from the mapped road: ${r.maxDeviation} m (limit ${r.deviationLimit} m). Tightest bend: ${r.minRadius} m radius at ${r.minRadiusAt} m.`);
  console.log(`Buildings moved back to clear the road: ${r.buildingsMoved} (most ${r.largestMove} m). Left out: ${r.buildingsDropped}. Gaps joined: ${r.gapsJoined}.`);
  for (const s of track.streets) console.log(`  ${String(Math.round(s.from)).padStart(5)} m  ${s.name || '(unnamed)'}`);
}

run().catch((e) => {
  const known = e instanceof InputError || e instanceof TrackError || ['ENOENT', 'EISDIR', 'EACCES'].includes(e.code) || e.name === 'TimeoutError';
  console.error(known ? `Error: ${e.message}` : e);
  process.exitCode = 1;
});
