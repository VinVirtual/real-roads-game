// Everything drawn over the 3D view. Built with DOM calls and textContent only: map names never become HTML.
import { Minimap } from './minimap.js';
import { RULES } from '../sim/rules.js';
import { CREDIT } from '../core/track.js';

const SVG = 'http://www.w3.org/2000/svg';
const ICONS = {
  left: 'M15 5 8 12l7 7', right: 'm9 5 7 7-7 7', hop: 'M4 19h16M12 15V4m-5 5 5-5 5 5', tuck: 'M4 5h16M12 9v11m-5-5 5 5 5-5',
  pause: 'M9 5v14M15 5v14', play: 'M8 5v14l11-7z', soundOn: 'M4 10v4h4l5 4V6L8 10zM16 9a4 4 0 0 1 0 6M18.5 6.5a8 8 0 0 1 0 11', soundOff: 'M4 10v4h4l5 4V6L8 10zM16.5 9.5l5 5M21.5 9.5l-5 5',
  letter: 'M3 6h18v12H3zM3 6l9 7 9-7',
};

function el(tag, { cls, text, attrs = {}, on } = {}, ...kids) {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text !== undefined) e.textContent = text;
  for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
  if (on) e.addEventListener('click', on);
  e.append(...kids.filter(Boolean));
  return e;
}

function icon(name) {
  const s = document.createElementNS(SVG, 'svg');
  s.setAttribute('viewBox', '0 0 24 24');
  s.setAttribute('aria-hidden', 'true');
  const p = document.createElementNS(SVG, 'path');
  p.setAttribute('d', ICONS[name]);
  s.append(p);
  return s;
}

const n = (v) => Math.round(v).toLocaleString('en');

export class Hud {
  constructor(root, track, handlers, { title, buttons, hasSound }) {
    this.root = root;
    this.track = track;
    this.h = handlers;
    this.title = title;
    this.last = {};
    this.score = el('b', { text: '0' });
    this.bag = el('b', { text: '0' });
    this.streak = el('span', { cls: 'rrg-streak', text: '×1' });
    this.seals = el('div', { cls: 'rrg-seals', attrs: { role: 'img' } }, ...Array.from({ length: RULES.bumps }, () => el('i')));
    this.street = el('div', { cls: 'rrg-street', attrs: { 'aria-live': 'polite' } });
    this.note = el('div', { cls: 'rrg-note' });
    this.map = el('canvas', { attrs: { role: 'img', 'aria-label': 'Map of the real route, north up' } });
    this.pauseButton = el('button', { cls: 'rrg-round', attrs: { type: 'button', 'aria-label': 'Pause' }, on: handlers.pause }, icon('pause'));
    this.soundButton = hasSound ? el('button', { cls: 'rrg-round', attrs: { type: 'button', 'aria-label': 'Sound', 'aria-pressed': 'false' }, on: handlers.sound }, icon('soundOff')) : null;
    this.veil = el('div', { cls: 'rrg-veil', attrs: { 'aria-hidden': 'true' } }, el('span'));
    this.pad = el('div', { cls: `rrg-pad${buttons === true ? ' is-shown' : buttons === false ? ' is-hidden' : ''}` },
      ...[['left', 'Left lane'], ['tuck', 'Tuck'], ['hop', 'Hop'], ['right', 'Right lane']].map(([a, label]) => {
        const b = el('button', { cls: `rrg-key rrg-key-${a}`, attrs: { type: 'button', 'aria-label': label } }, icon(a));
        b.addEventListener('pointerdown', (e) => { e.preventDefault(); handlers.action(a); });
        b.addEventListener('click', (e) => { if (e.detail === 0) handlers.action(a); }); // keyboard and switch users
        return b;
      }));
    this.panel = el('div', { cls: 'rrg-panel' });
    this.ride = el('div', { cls: 'rrg-ride' },
      el('div', { cls: 'rrg-stamp' }, el('small', { text: 'Score' }), this.score, this.seals),
      el('div', { cls: 'rrg-bag' }, icon('letter'), this.bag, this.streak),
      el('div', { cls: 'rrg-map' }, this.map),
      el('div', { cls: 'rrg-tools' }, this.pauseButton, this.soundButton),
      this.street, this.note, this.pad);
    this.credit = el('a', { cls: 'rrg-credit', text: CREDIT, attrs: { href: 'https://www.openstreetmap.org/copyright', target: '_blank', rel: 'noopener noreferrer' } });
    root.append(this.veil, this.ride, this.panel, this.credit);
    this.minimap = new Minimap(this.map, track);
  }

  #set(key, value, apply) { if (this.last[key] !== value) { this.last[key] = value; apply(value); } }

  update(game) {
    this.#set('score', game.total, (v) => { this.score.textContent = n(v); });
    this.#set('bag', game.held, (v) => { this.bag.textContent = String(v); });
    this.#set('streak', game.streak, (v) => { this.streak.textContent = `×${v}`; });
    this.#set('seals', game.bumpsLeft, (v) => {
      [...this.seals.children].forEach((c, i) => c.classList.toggle('is-broken', i >= v));
      this.seals.setAttribute('aria-label', `${v} of ${RULES.bumps} bumps left`);
    });
    this.minimap.draw(game.s);
    const { length } = this.track;
    const ease = (t) => { const k = Math.max(0, Math.min(1, t)); return k * k * (3 - 2 * k); };
    const veil = Math.max(ease((game.s - (length - 17)) / 14), game.round ? 1 - ease((game.s - 3) / 13) : 0);
    this.#set('veil', Math.round(veil * 50) / 50, (v) => { this.veil.style.opacity = v; });
    this.#set('veilText', `Round ${game.s > length / 2 ? game.round + 2 : game.round + 1}`, (v) => { this.veil.firstChild.textContent = v; });
  }

  react(events) {
    for (const e of events) {
      if (e.type === 'street') {
        this.showStreet(e.name);
        if (e.letters) this.say(`${e.letters} ${e.letters === 1 ? 'letter' : 'letters'} delivered  +${n(e.points)}`);
      } else if (e.type === 'bump') this.say(e.lost ? `Bump! ${e.lost} letters lost` : 'Bump!', true);
      else if (e.type === 'stamp') this.say('Seal mended');
    }
  }

  #pop(node) { node.classList.remove('is-in'); void node.offsetWidth; node.classList.add('is-in'); }
  showStreet(name) { this.street.textContent = name; this.#pop(this.street); }
  say(text, bad = false) { this.note.textContent = text; this.note.classList.toggle('is-bad', bad); this.#pop(this.note); }
  setSound(on) { this.soundButton?.replaceChildren(icon(on ? 'soundOn' : 'soundOff')); this.soundButton?.setAttribute('aria-pressed', String(on)); }

  mode(mode, game) {
    this.root.dataset.mode = mode;
    this.pauseButton.replaceChildren(icon(mode === 'paused' ? 'play' : 'pause'));
    this.pauseButton.setAttribute('aria-label', mode === 'paused' ? 'Resume' : 'Pause');
    this.ride.inert = mode === 'title' || mode === 'over';
    this.panel.hidden = mode === 'ride';
    if (mode === 'title') this.panel.replaceChildren(...this.#titleCard());
    else if (mode === 'paused') this.panel.replaceChildren(el('div', { cls: 'rrg-card' }, el('h2', { text: 'Paused' }), this.#button('Keep riding', this.h.pause, true), this.#button('Start again', this.h.restart)));
    else if (mode === 'over') this.panel.replaceChildren(this.#overCard(game));
    else this.panel.replaceChildren();
    this.panel.querySelector('button')?.focus({ preventScroll: true, focusVisible: false });
  }

  #button(text, on, main = false) { return el('button', { cls: main ? 'rrg-go' : 'rrg-quiet', text, attrs: { type: 'button' }, on }); }

  #titleCard() {
    const { streets, length } = this.track;
    const logo = el('h1', { attrs: { 'aria-label': this.title } }, ...this.title.split(' ').map((w) => el('span', { text: w })));
    const help = el('dl', { cls: 'rrg-help' });
    for (const [k, v] of [['← →', 'change lane'], ['↑', 'hop'], ['↓', 'tuck']]) help.append(el('div', {}, el('dt', { text: k }), el('dd', { text: v })));
    return [el('div', { cls: 'rrg-title' }, logo,
      el('p', { cls: 'rrg-lead', text: `${streets[0].name} to ${streets.at(-1).name}` }),
      el('p', { cls: 'rrg-facts', text: `${(length / 1000).toFixed(1)} km of real streets in ${this.track.title}. Carry the letters. Reach the next street to deliver them.` }),
      this.#button('Start the round', this.h.start, true), help)];
  }

  #overCard(game) {
    const facts = el('dl', { cls: 'rrg-facts-list' });
    const streets = game.round * this.track.streets.length + game.street;
    for (const [k, v] of [['Letters delivered', n(game.delivered)], ['Streets reached', n(streets)], ['Distance', `${(game.driven / 1000).toFixed(2)} km`]]) facts.append(el('div', {}, el('dt', { text: k }), el('dd', { text: v })));
    return el('div', { cls: 'rrg-card' }, el('h2', { text: 'Round over' }), el('p', { cls: 'rrg-big', text: n(game.total) }), facts,
      this.#button('Ride again', this.h.restart, true), this.#button('New obstacles', this.h.reseed));
  }

  dispose() { this.veil.remove(); this.ride.remove(); this.panel.remove(); this.credit.remove(); }
}
