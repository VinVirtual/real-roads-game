import test from 'node:test';
import assert from 'node:assert/strict';
import { cleanName, escapeHtml, nameKey, scriptJson } from '../src/core/text.js';
import { readExtract } from '../cli/lib/osm.mjs';
import { buildTrack } from '../cli/lib/track.mjs';
import { makePage } from '../cli/lib/page.mjs';
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT, town } from './helpers.mjs';

const NASTY = '</script><img src=x onerror=alert(1)>"\'&';

test('names lose control and direction-changing characters and get a sensible length', () => {
  assert.equal(cleanName(' Rua\u202e da\n\tPrata\u0000 '), 'Rua da Prata');
  assert.equal(Array.from(cleanName('😀'.repeat(500))).length, 80);
  assert.equal(cleanName({ toString: () => 'x' }), '');
  assert.equal(nameKey('  Rúa--DA (Prata) '), 'rua da prata');
});

test('HTML and script contexts are both escaped', () => {
  assert.equal(escapeHtml('<b a="1">\'&'), '&lt;b a=&quot;1&quot;&gt;&#39;&amp;');
  const json = scriptJson({ n: `${NASTY}\u2028` });
  assert.doesNotMatch(json, /[<>&\u2028]/);
  assert.equal(JSON.parse(json).n, `${NASTY}\u2028`);
});

test('a hostile street name reaches the page only as data', () => {
  const { track } = buildTrack(readExtract(town({ a: [0, 0], b: [200, 0] }, [{ nodes: ['a', 'b'], name: NASTY }])), { streets: [NASTY], title: NASTY });
  const html = makePage(track, { title: NASTY });
  assert.doesNotMatch(html, /<img src=x/);
  assert.equal(html.match(/<\/script>/g).length, 2);
  const data = JSON.parse(html.match(/id="track">([^]*?)<\/script>/)[1]);
  assert.equal(data.streets[0].name, NASTY);
});

test('the page names its one script by hash, allows no network, and carries the credit', () => {
  const { track } = buildTrack(readExtract(town({ a: [0, 0], b: [200, 0] }, [{ nodes: ['a', 'b'], name: 'High St' }])), { streets: ['High St'] });
  const html = makePage(track);
  const csp = html.match(/Content-Security-Policy" content="([^"]+)/)[1];
  assert.match(csp, /default-src 'none'/);
  assert.match(csp, /script-src 'sha256-/);
  assert.doesNotMatch(csp, /connect-src|script-src[^;]*unsafe/);
  assert.match(html, /© OpenStreetMap contributors/);
});

test('the runtime never builds HTML from strings', () => {
  const files = readdirSync(join(ROOT, 'src'), { recursive: true }).filter((f) => f.endsWith('.js'));
  assert.ok(files.length > 15);
  for (const f of files) assert.doesNotMatch(readFileSync(join(ROOT, 'src', f), 'utf8'), /innerHTML|outerHTML|insertAdjacentHTML|document\.write/, f);
});
