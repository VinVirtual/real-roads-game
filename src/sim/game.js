// The whole game as numbers: no drawing, no clock, no randomness beyond the seed.
// Same track + seed + inputs = same run, on every machine.
import { streetIndexAt } from '../core/track.js';
import { buildCourse } from './course.js';
import { ACTIONS, DT, RULES, moveBody, newBody, picks, speedAt, touches } from './rules.js';

export class Game {
  constructor(track, { seed = 1 } = {}) {
    this.track = track;
    this.seed = seed;
    this.restart();
  }

  restart(seed = this.seed) {
    this.seed = seed;
    this.tick = 0;
    this.driven = 0;      // metres since the start, over all rounds
    this.s = 0;           // metres along the road in this round
    this.round = 0;
    this.body = newBody();
    this.pace = 1;
    this.safe = 0;
    this.bumpsLeft = RULES.bumps;
    this.held = 0;        // letters in the bag, lost on a bump
    this.delivered = 0;
    this.streak = 1;
    this.score = 0;
    this.over = false;
    this.queue = [];
    this.log = [];        // every input with its tick: enough to replay the run
    this.events = [];
    this.#enterRound(0);
  }

  #enterRound(round) {
    this.round = round;
    this.course = buildCourse(this.track, this.seed, round);
    this.taken = new Uint8Array(this.course.pickups.length);
    this.nextPickup = 0;
    this.nextObstacle = 0;
    this.street = 0;
  }

  get speed() { return speedAt(this.driven) * this.pace; }

  /** Ask for an action. It happens on the next step, so timing never depends on the frame rate. */
  press(action) {
    if (!ACTIONS.includes(action)) throw new RangeError(`Unknown action: ${String(action)}`);
    if (!this.over && this.queue.length < 3) this.queue.push(action);
  }

  step() {
    this.events = [];
    if (this.over) return this.events;
    const action = this.#nextAction();
    if (action) {
      this.log.push([this.tick, action]);
      this.events.push({ type: action });
    }
    const wasUp = this.body.y > 0;
    moveBody(this.body, action);
    if (wasUp && this.body.y === 0) this.events.push({ type: 'land' });
    this.pace = Math.min(1, this.pace + RULES.recover * DT);
    this.safe = Math.max(0, this.safe - DT);
    const go = this.speed * DT;
    this.s += go;
    this.driven = this.round * this.track.length + this.s;
    this.#collect();
    this.#collide();
    this.#streets();
    this.tick++;
    return this.events;
  }

  /** A hop pressed just before landing waits for the ground. */
  #nextAction() {
    if (!this.queue.length) return null;
    if (this.queue[0] === 'hop' && this.body.y > 0) {
      if (this.body.vy > 0 || this.body.y > 0.5) this.queue.shift();
      return null;
    }
    return this.queue.shift();
  }

  #collect() {
    const { pickups } = this.course;
    while (this.nextPickup < pickups.length && pickups[this.nextPickup].s <= this.s) {
      const i = this.nextPickup++;
      const p = pickups[i];
      if (!picks(this.body, p)) continue;
      this.taken[i] = 1;
      if (p.kind === 'stamp') this.bumpsLeft = Math.min(RULES.bumps, this.bumpsLeft + 1);
      else this.held += p.kind === 'parcel' ? RULES.parcelLetters : 1;
      this.events.push({ type: p.kind, index: i });
    }
  }

  #collide() {
    const { obstacles } = this.course;
    while (this.nextObstacle < obstacles.length && obstacles[this.nextObstacle].s + 6 < this.s) this.nextObstacle++;
    if (this.safe > 0) return;
    for (let i = this.nextObstacle; i < obstacles.length && obstacles[i].s - 6 < this.s; i++) {
      if (!touches(this.body, this.s, obstacles[i])) continue;
      this.bumpsLeft--;
      this.events.push({ type: 'bump', index: i, lost: this.held });
      this.held = 0;
      this.streak = 1;
      this.pace = RULES.bumpSlowdown;
      this.safe = RULES.safeTime;
      this.queue = [];
      if (this.bumpsLeft <= 0) { this.over = true; this.#tally(); this.events.push({ type: 'over' }); }
      return;
    }
  }

  /** Reaching the next street delivers what is in the bag. */
  #deliver(name) {
    const points = this.held * RULES.letterPoints * this.streak;
    this.score += points;
    this.delivered += this.held;
    this.events.push({ type: 'street', name, letters: this.held, points, streak: this.streak });
    if (this.held > 0) this.streak = Math.min(RULES.maxStreak, this.streak + 1);
    this.held = 0;
  }

  #streets() {
    if (this.over) return;
    if (this.s >= this.track.length) {
      this.s -= this.track.length;
      this.#enterRound(this.round + 1);
      this.#deliver(this.track.streets[0].name);
      this.events.push({ type: 'round', round: this.round });
      return;
    }
    const i = streetIndexAt(this.track, this.s);
    if (i !== this.street) { this.street = i; this.#deliver(this.track.streets[i].name); }
  }

  #tally() { this.score += Math.floor(this.driven); }

  get total() { return this.over ? this.score : this.score + Math.floor(this.driven); }

  /** Short fingerprint of the state, for replay checks. */
  fingerprint() {
    const b = this.body;
    return [this.tick, this.round, this.s, b.lane, b.x, b.y, this.bumpsLeft, this.held, this.delivered, this.total].join('|');
  }
}

/** Runs a list of [tick, action] inputs from the start. */
export function replay(track, seed, inputs, ticks) {
  const game = new Game(track, { seed });
  let i = 0;
  for (let t = 0; t < ticks && !game.over; t++) {
    while (i < inputs.length && inputs[i][0] === t) game.press(inputs[i++][1]);
    game.step();
  }
  return game;
}
