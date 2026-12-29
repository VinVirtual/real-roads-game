// createGame(): puts the simulation, the 3D view and the controls together in one element.
import { decodeTrack } from './core/track.js';
import { hashSeed } from './core/rng.js';
import { cleanName } from './core/text.js';
import { DT } from './sim/rules.js';
import { Game } from './sim/game.js';
import { Autopilot } from './sim/autopilot.js';
import { Stage } from './view/stage.js';
import { Hud } from './ui/hud.js';
import { listen } from './ui/input.js';

export { decodeTrack, Game, Autopilot };

const MAX_FRAME = 0.1;     // after a long pause the game slows down instead of jumping ahead
const SLOW_FRAME = 1 / 45; // seconds; slower than this for a while and the picture is drawn with fewer pixels

const pickQuality = () => (matchMedia('(pointer: coarse)').matches || Math.min(innerWidth, innerHeight) < 600 ? 'low' : 'high');

/**
 * @param {HTMLElement} root  an element with a size
 * @param {object} options    track (required), seed, title, quality, reducedMotion, buttons, sounds, onEvent, manual, scripted
 */
export function createGame(root, { track: file, seed = 1, title = 'Late Letters', quality = pickQuality(), reducedMotion, buttons, sounds, onEvent, manual = false, scripted = false, maxPixelRatio } = {}) {
  const track = decodeTrack(file);
  const calm = reducedMotion ?? matchMedia('(prefers-reduced-motion: reduce)').matches;
  root.classList.add('rrg');
  root.classList.toggle('is-calm', calm);
  const canvas = document.createElement('canvas');
  canvas.className = 'rrg-view';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'The road ahead');
  root.prepend(canvas);

  const game = new Game(track, { seed: typeof seed === 'number' ? seed >>> 0 : hashSeed(seed) });
  const stage = new Stage(track, { quality, calm, canvas, maxPixelRatio });
  const pilot = scripted ? new Autopilot() : null;
  let mode = 'title';
  let soundOn = false; // always off until the player asks
  let before = { ...game.body, s: game.s };
  let left = 0;
  let last = 0;
  let frame = 0;
  let slow = 0;

  const setMode = (next) => { mode = next; hud.mode(next, game); };
  const hud = new Hud(root, track, {
    start: () => { setMode('ride'); hud.showStreet(track.streets[0].name); },
    pause: () => { if (mode === 'ride') setMode('paused'); else if (mode === 'paused') setMode('ride'); },
    restart: () => begin(game.seed),
    reseed: () => begin(hashSeed(`${game.seed}+`)),
    sound: () => { soundOn = !soundOn; hud.setSound(soundOn); },
    action: (a) => { if (mode === 'ride' && !pilot) game.press(a); },
  }, { title: cleanName(title, 40), buttons, hasSound: typeof sounds === 'function' });

  function begin(nextSeed) {
    if (mode === 'title') return;
    game.restart(nextSeed);
    stage.reset();
    stage.setLook(0);
    before = { ...game.body, s: game.s };
    left = 0;
    setMode('ride');
    hud.showStreet(track.streets[0].name);
  }

  function step() {
    before = { ...game.body, s: game.s };
    pilot?.drive(game);
    const events = game.step();
    if (game.s < before.s) before.s = game.s; // a new round starts back at the first street
    if (!events.length) return;
    stage.react(events, game);
    hud.react(events);
    for (const e of events) {
      if (soundOn) sounds(e);
      onEvent?.(e, game);
    }
    if (game.over) setMode('over');
  }

  /** Moves everything on by `dt` seconds and draws. Called by the loop, or by you when `manual` is set. */
  function advance(dt) {
    if (mode === 'ride') {
      left += Math.min(MAX_FRAME, dt);
      while (left >= DT && mode === 'ride') { step(); left -= DT; }
    }
    const t = mode === 'ride' ? Math.min(1, left / DT) : 1;
    const b = game.body;
    const mix = (k, now = b[k]) => before[k] + (now - before[k]) * t;
    stage.draw(game, { ...b, s: mix('s', game.s), x: mix('x'), y: mix('y') }, mode === 'paused' ? 0 : Math.min(MAX_FRAME, dt), mode === 'title' ? 'title' : 'ride');
    hud.update(game);
  }

  function loop(now) {
    frame = requestAnimationFrame(loop);
    const dt = last ? (now - last) / 1000 : 0;
    last = now;
    advance(dt);
    // Keep the frame rate up on slow graphics by drawing fewer pixels, never by changing the game.
    slow = dt > SLOW_FRAME && dt < 0.5 ? slow + 1 : Math.max(0, slow - 2);
    if (slow > 50 && stage.renderer.getPixelRatio() > 0.7) { stage.renderer.setPixelRatio(stage.renderer.getPixelRatio() * 0.8); resize(); slow = 0; }
  }

  const resize = () => { const { clientWidth: w, clientHeight: h } = root; if (w && h) stage.resize(w, h); };
  const watch = new ResizeObserver(resize);
  watch.observe(root);
  resize();
  const unlisten = listen(root, {
    action: (a) => { if (!pilot) game.press(a); },
    pause: () => { if (mode === 'ride' || mode === 'paused') setMode(mode === 'ride' ? 'paused' : 'ride'); },
    restart: () => begin(game.seed),
    isRiding: () => mode === 'ride',
  });
  const onHide = () => { if (document.hidden && mode === 'ride') setMode('paused'); };
  document.addEventListener('visibilitychange', onHide);
  setMode('title');
  if (!manual) frame = requestAnimationFrame(loop);

  return {
    game, track, stage, advance,
    get mode() { return mode; },
    start: () => { if (mode === 'title') { setMode('ride'); hud.showStreet(track.streets[0].name); } },
    pause: () => { if (mode === 'ride') setMode('paused'); },
    resume: () => { if (mode === 'paused') setMode('ride'); },
    restart: (s = game.seed) => begin(s),
    dispose() {
      cancelAnimationFrame(frame);
      watch.disconnect();
      unlisten();
      document.removeEventListener('visibilitychange', onHide);
      hud.dispose();
      stage.dispose();
      canvas.remove();
      root.classList.remove('rrg', 'is-calm');
      delete root.dataset.mode;
    },
  };
}
