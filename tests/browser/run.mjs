// Plays the built page in a real Chrome: `npm run test:browser`. Not part of `npm test`, because it needs a browser.
import test, { after, before } from 'node:test';
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { openBrowser, skipTo } from '../../cli/lib/browser.mjs';
import { replay } from '../../src/sim/game.js';
import { ROOT, lisbon } from '../helpers.mjs';

const PAGE = pathToFileURL(join(ROOT, 'examples/lisbon/index.html')).href;
const DESKTOP = { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 };
const PHONE = { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, isMobile: true };
// Budgets per frame, shadow pass included. "ms" is main-thread CPU time on this machine, the
// median of 5 frames at each place; the single worst frame is printed but has no limit. The phone figure is low
// so that a phone four times slower still fits a 60 Hz frame. Graphics chip time cannot be measured with software WebGL.
const BUDGET = { desktop: { calls: 350, triangles: 1.1e6, ms: 8 }, phone: { calls: 260, triangles: 0.65e6, ms: 4 } };
let browser;
before(async () => { browser = await openBrowser(); });
after(() => browser?.close());

async function open(t, device, query) {
  const context = await browser.newContext(device);
  t.after(() => context.close());
  const page = await context.newPage();
  page.setDefaultTimeout(180000);
  const problems = [];
  page.on('pageerror', (e) => problems.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') problems.push(m.text()); });
  page.on('request', (r) => { if (!/^(file|data|blob):/.test(r.url())) problems.push(`network: ${r.url()}`); });
  await page.goto(`${PAGE}?${query}`);
  await page.waitForFunction(() => window.realRoads);
  return { page, problems };
}

const state = (page) => page.evaluate(() => ({ mode: window.realRoads.mode, lane: window.realRoads.game.body.lane, y: window.realRoads.game.body.y, tuck: window.realRoads.game.body.tuck }));
const creditShown = (page) => page.evaluate(() => {
  const c = document.querySelector('.rrg-credit');
  const b = c.getBoundingClientRect();
  return c.textContent === '© OpenStreetMap contributors' && c.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2)) && b.right <= innerWidth && b.bottom <= innerHeight;
});

test('desktop: start, steer, hop, tuck, pause and restart by keyboard, with the credit always on top', async (t) => {
  const { page, problems } = await open(t, DESKTOP, 'manual');
  await skipTo(page, 0.1);
  assert.equal(await creditShown(page), true, 'title');
  await page.keyboard.press('Enter'); // the start button has the focus
  assert.equal((await state(page)).mode, 'ride');
  await page.keyboard.press('ArrowLeft');
  await skipTo(page, 0.4);
  assert.equal((await state(page)).lane, 0);
  await page.keyboard.press('Space');
  await skipTo(page, 0.2);
  assert.ok((await state(page)).y > 0.5);
  await page.keyboard.press('KeyS');
  await skipTo(page, 0.2);
  assert.ok((await state(page)).tuck > 0);
  await page.keyboard.press('KeyP');
  const [a, b] = [await page.evaluate(() => window.realRoads.game.s), (await skipTo(page, 0.5), await page.evaluate(() => window.realRoads.game.s))];
  assert.equal(a, b, 'paused means stopped');
  assert.equal(await creditShown(page), true, 'paused');
  await page.keyboard.press('KeyR');
  assert.equal(await page.evaluate(() => window.realRoads.game.tick), 0);
  await skipTo(page, 40);
  assert.equal((await state(page)).mode, 'over');
  assert.equal(await creditShown(page), true, 'over');
  assert.deepEqual(problems, []);
});

test('phone: buttons and swipes work, nothing overflows', async (t) => {
  const { page, problems } = await open(t, PHONE, 'manual');
  await skipTo(page, 0.1);
  await page.locator('.rrg-go').tap();
  await page.getByRole('button', { name: 'Right lane' }).tap();
  await skipTo(page, 0.4);
  assert.equal((await state(page)).lane, 2);
  await page.mouse.move(200, 500);
  await page.mouse.down();
  await page.mouse.move(110, 505, { steps: 3 });
  await page.mouse.up();
  await skipTo(page, 0.4);
  assert.equal((await state(page)).lane < 2, true);
  assert.equal(await creditShown(page), true);
  await skipTo(page, 40);
  const over = await page.evaluate(() => [...document.querySelectorAll('.rrg-card, .rrg-card *')].filter((e) => { const b = e.getBoundingClientRect(); return b.right > innerWidth + 1 || b.left < -1; }).length);
  assert.equal(over, 0);
  assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), true);
  assert.deepEqual(problems, []);
});

test('the browser and Node reach the same state from the same seed and inputs', async (t) => {
  const { page } = await open(t, DESKTOP, 'manual&scripted&seed=21');
  await page.evaluate(() => { const r = window.realRoads; r.start(); r.stage.renderer.render = () => {}; while (r.game.tick < 9000) r.advance(1 / 30); });
  const got = await page.evaluate(() => ({ print: window.realRoads.game.fingerprint(), log: window.realRoads.game.log, ticks: window.realRoads.game.tick }));
  assert.ok(got.ticks >= 9000);
  assert.equal(replay(lisbon(), 21, got.log, got.ticks).fingerprint(), got.print);
});

test('reduced motion: no camera shake, tilt, widening view, streaks or drifting paper', async (t) => {
  const { page } = await open(t, { ...DESKTOP, reducedMotion: 'reduce' }, 'manual&scripted');
  await page.evaluate(() => window.realRoads.start());
  await skipTo(page, 20);
  const r = await page.evaluate(() => { const s = window.realRoads.stage; return { calm: s.calm, fov: s.camera.fov, streaks: s.effects.streaks.visible, paper: s.effects.paper.items.filter((p) => p.life > 0 && p.fall === 0).length, roll: s.rider.roll }; });
  assert.deepEqual({ ...r, fov: Math.round(r.fov), roll: Math.abs(Math.round(r.roll * 100)) }, { calm: true, fov: 60, streaks: false, paper: 0, roll: 0 });
});

for (const [name, device] of [['desktop', DESKTOP], ['phone', PHONE]]) {
  test(`${name} budget along a whole round`, async (t) => {
    const { page } = await open(t, device, 'manual&scripted');
    const cdp = await page.context().newCDPSession(page);
    await page.evaluate(() => window.realRoads.start());
    await skipTo(page, 2);
    await cdp.send('Performance.enable');
    // CPU time of the main thread, not time on the clock, so other work on the machine does not count.
    const cpu = async () => (await cdp.send('Performance.getMetrics')).metrics.find((m) => m.name === 'ThreadTime').value * 1000;
    const seen = [];
    for (let i = 0; i < 6; i++) {
      await skipTo(page, 13.5);
      const ms = [];
      for (let k = 0; k < 5; k++) { const t0 = await cpu(); await page.evaluate(() => window.realRoads.advance(1 / 60)); ms.push(await cpu() - t0); }
      ms.sort((x, y) => x - y);
      seen.push({ ...await page.evaluate(() => window.realRoads.stage.stats()), ms: ms[2], worst: ms[4] });
    }
    const top = (k) => Math.max(...seen.map((s) => s[k]));
    t.diagnostic(`${name}: most draw calls ${top('calls')}, most triangles ${Math.round(top('triangles') / 1000)}k, main-thread CPU ${top('ms').toFixed(1)} ms (highest median of 5 frames), ${top('worst').toFixed(1)} ms (single worst frame), textures ${top('textures')}, programs ${top('programs')}`);
    for (const k of ['calls', 'triangles', 'ms']) assert.ok(top(k) <= BUDGET[name][k], `${k}: ${top(k)} over ${BUDGET[name][k]}`);
  });
}
