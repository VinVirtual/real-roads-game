// Entry point of the ready-made page: reads the track from the page itself and starts the game.
import { createGame } from './index.js';
import { makeBlips } from './ui/blips.js';

const ask = new URLSearchParams(location.search);
const root = document.getElementById('game');
const track = JSON.parse(document.getElementById('track').textContent);

function open() {
  try {
    const seed = ask.get('seed');
    window.realRoads = createGame(root, {
      track,
      seed: seed && /^\d{1,9}$/.test(seed) ? Number(seed) : seed?.slice(0, 40) || 7,
      quality: ['high', 'low'].includes(ask.get('quality')) ? ask.get('quality') : undefined,
      reducedMotion: ask.has('calm') ? true : undefined,
      buttons: ask.has('buttons') ? true : undefined,
      scripted: ask.has('scripted'),
      manual: ask.has('manual'),
      sounds: makeBlips(),
    });
  } catch (error) {
    console.error(error);
    root.textContent = /webgl/i.test(String(error)) ? 'This game needs WebGL 2, which this browser does not offer.' : `The game could not start: ${error.message}`;
    root.classList.add('is-broken');
  }
}

// Wait for the lettering, because street plates are painted once. Carry on without it after two seconds.
const wait = new Promise((done) => setTimeout(done, 2000));
Promise.race([Promise.all(['400 40px "Bowlby One"', '700 20px "Barlow Semi Condensed"'].map((f) => document.fonts.load(f, 'Aãç'))), wait]).catch(() => {}).then(open);
