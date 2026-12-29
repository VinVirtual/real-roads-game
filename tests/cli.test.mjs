import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { USER_AGENT, buildQuery, fetchExtract, parseBbox } from '../cli/lib/overpass.mjs';
import { swipeAction, keyAction } from '../src/ui/input.js';
import { minimapPath } from '../src/ui/minimap.js';
import { ROOT, lisbon, readJson, town } from './helpers.mjs';

const cli = (...args) => spawnSync(process.execPath, [join(ROOT, 'cli/main.mjs'), ...args], { encoding: 'utf8' });
const temp = (t) => { const d = mkdtempSync(join(tmpdir(), 'rrg-')); t.after(() => rmSync(d, { recursive: true, force: true })); return d; };
const answer = (body, status = 200) => ({ ok: status === 200, status, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });

test('from the sample to a playable page with three commands', (t) => {
  const dir = temp(t);
  const { streets } = readJson('examples/lisbon/route.json');
  const made = cli('track', join(ROOT, 'examples/lisbon/lisbon.osm.json'), '--streets', streets.join('; '), '--title', 'Lisbon', '--out', join(dir, 'a/track.json'));
  assert.equal(made.status, 0, made.stderr);
  assert.match(made.stdout, /limit 4 m/);
  const checked = cli('check', join(dir, 'a/track.json'), '--rounds', '2');
  assert.equal(checked.status, 0, checked.stderr);
  assert.equal(checked.stdout.match(/passable/g).length, 2);
  assert.equal(cli('page', join(dir, 'a/track.json'), '--out', join(dir, 'index.html')).status, 0);
  assert.match(readFileSync(join(dir, 'index.html'), 'utf8'), /Late Letters: Lisbon/);
});

test('bad input gives one clear line and exit code 1', (t) => {
  const dir = temp(t);
  writeFileSync(join(dir, 'bad.json'), '{oops');
  for (const [args, want] of [
    [['track', join(dir, 'bad.json'), '--streets', 'A', '--out', join(dir, 'x')], /not valid JSON/], [['track', join(dir, 'none.json'), '--streets', 'A'], /ENOENT/],
    [['track', join(ROOT, 'examples/lisbon/lisbon.osm.json')], /either --streets or --waypoints/], [['fetch', '--bbox', '1,2,3'], /four numbers/],
    [['track', join(ROOT, 'examples/lisbon/lisbon.osm.json'), '--streets', 'Rua da Prata', '--max-deviation', 'lots', '--out', 'x'], /must be a number/], [['fly'], /Unknown command/], [['track', '--wat'], /wat/],
  ]) {
    const r = cli(...args);
    assert.equal(r.status, 1);
    assert.match(r.stderr, want);
    assert.doesNotMatch(r.stderr, /\n\s+at /);
  }
});

test('the area limit protects the public server', () => {
  assert.throws(() => parseBbox('38,-10,39,-9'), /Keep it under/);
  for (const bad of ['1,2,1,3', 'a,b,c,d', '1,2,,4', '91,0,92,1']) assert.throws(() => parseBbox(bad));
  assert.match(buildQuery(parseBbox('38.7080,-9.1412,38.7162,-9.1262')), /\(38\.708000,-9\.141200,38\.716200,-9\.126200\)/);
});

test('fetch asks once, says who it is, then uses the saved file', async (t) => {
  const cacheDir = temp(t);
  const calls = [];
  const fetchImpl = async (url, o) => { calls.push(o); return answer(town({ a: [0, 0], b: [50, 0] }, [{ nodes: ['a', 'b'], name: 'X' }])); };
  const bbox = parseBbox('40,0,40.01,0.01');
  assert.equal((await fetchExtract(bbox, { cacheDir, fetchImpl })).cached, false);
  assert.equal((await fetchExtract(bbox, { cacheDir, fetchImpl })).cached, true);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].headers['User-Agent'], USER_AGENT);
});

test('a busy server, an error note or a web page is never cached and never retried', async (t) => {
  const cacheDir = temp(t);
  const bbox = parseBbox('40,0,40.01,0.01');
  let calls = 0;
  for (const [body, status, want] of [['', 429, /busy/], ['<html>', 200, /did not answer with JSON/], [{ elements: [], remark: 'runtime error' }, 200, /reported a problem/]]) {
    await assert.rejects(fetchExtract(bbox, { cacheDir, fetchImpl: async () => { calls++; return answer(body, status); } }), want);
  }
  assert.equal(calls, 3);
  assert.ok(!existsSync(cacheDir) || readdirSync(cacheDir).length === 0);
});

test('swipes and keys mean the same four actions', () => {
  assert.equal(swipeAction(-60, 10), 'left');
  assert.equal(swipeAction(60, -10), 'right');
  assert.equal(swipeAction(5, -60), 'hop');
  assert.equal(swipeAction(5, 60), 'tuck');
  assert.equal(swipeAction(4, 4), null);
  assert.equal(keyAction('ArrowUp'), 'hop');
  assert.equal(keyAction('constructor'), null);
});

test('the minimap fits its square, keeps north up and does not stretch', () => {
  const t = lisbon();
  const p = minimapPath(t, 132);
  for (const [x, y] of p) assert.ok(x >= 11.9 && x <= 120.1 && y >= 11.9 && y <= 120.1);
  const k = Math.hypot(p[50][0] - p[0][0], p[50][1] - p[0][1]) / Math.hypot(t.x[50] - t.x[0], t.z[50] - t.z[0]);
  assert.ok(Math.abs((p[50][1] - p[0][1]) / (t.z[50] - t.z[0]) - k) < 1e-9);
});
