// Films the scripted player, frame by frame, in the real page.
//   node scripts/film.mjs <page.html> <out.mp4> [--size 1280x720] [--fps 30] [--seed 7] [--cuts "title:2,0:9,..."]
// A cut is start:length in seconds of play. "title" is the start screen. Needs ffmpeg (or FF=/path/to/ffmpeg).
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { parseArgs } from 'node:util';
import { openBrowser, skipTo } from '../cli/lib/browser.mjs';

const { values: v, positionals: [file, out] } = parseArgs({ allowPositionals: true, options: { size: { type: 'string', default: '1280x720' }, fps: { type: 'string', default: '30' }, seed: { type: 'string', default: '7' }, cuts: { type: 'string', default: 'title:2,0:9' }, stills: { type: 'boolean' } } });
if (!file || !out) { console.error('Usage: node scripts/film.mjs <page.html> <out.mp4>'); process.exit(1); }
const [width, height] = v.size.split('x').map(Number);
const fps = Number(v.fps);
const cuts = v.cuts.split(',').map((c) => c.split(':')).map(([from, length]) => ({ from: from === 'title' ? -1 : Number(from), length: Number(length) }));

const browser = await openBrowser();
const page = await browser.newPage({ viewport: { width, height } });
page.setDefaultTimeout(0); // software rendering can take seconds a frame
await page.goto(`${pathToFileURL(file).href}?manual&scripted&quality=high&seed=${encodeURIComponent(v.seed)}`);
await page.waitForFunction(() => window.realRoads);
await page.evaluate(() => {
  // CSS animations follow the film's clock instead of the wall clock.
  const began = new WeakMap();
  window.filmFrame = (now, dt) => {
    window.realRoads.advance(dt);
    for (const a of document.getAnimations()) {
      if (!began.has(a)) { began.set(a, now); a.pause(); }
      const t = (now - began.get(a)) * 1000;
      if (t >= a.effect.getComputedTiming().endTime) a.finish(); else a.currentTime = t;
    }
  };
});

const ff = v.stills ? null : spawn(process.env.FF ?? 'ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-', '-c:v', 'libx264', '-preset', 'slow', '-crf', '30', '-vf', 'scale=in_range=pc:out_range=tv,format=yuv420p', '-color_range', 'tv', '-movflags', '+faststart', '-metadata', 'comment=Map data © OpenStreetMap contributors (ODbL)', out], { stdio: ['pipe', 'inherit', 'inherit'] });
let at = 0;
let clock = 0;
let n = 0;
for (const cut of cuts) {
  if (cut.from >= 0) {
    await page.evaluate(() => window.realRoads.start());
    if (cut.from > at) { await skipTo(page, cut.from - at); at = cut.from; }
  }
  for (let i = 0; i < Math.round(cut.length * fps); i++) {
    clock += 1 / fps;
    await page.evaluate(([c, dt]) => window.filmFrame(c, dt), [clock, 1 / fps]);
    if (cut.from >= 0) at += 1 / fps;
    n++;
    if (v.stills) { if (i === Math.round(cut.length * fps) - 1) await page.screenshot({ path: out.replace(/(\.\w+)$/, `-${cut.from < 0 ? 'title' : cut.from}$1`) }); continue; }
    const shot = await page.screenshot({ type: 'jpeg', quality: 94, timeout: 0 });
    if (!ff.stdin.write(shot)) await once(ff.stdin, 'drain');
    if (n % 60 === 0) console.log(`${n} frames`);
  }
}
await browser.close();
if (ff) { ff.stdin.end(); const [code] = await once(ff, 'close'); if (code) process.exit(code); }
console.log(`Wrote ${out}: ${n} frames`);
