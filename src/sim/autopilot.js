// The scripted player: asks the solver for the best line through each round and presses the buttons at the right ticks.
import { solve } from './solver.js';

export class Autopilot {
  constructor(options = {}) { this.options = options; this.course = null; }

  /** Call before every game.step(). */
  drive(game) {
    if (game.over) return;
    if (this.course !== game.course || game.bumpsLeft < this.bumps) {
      this.course = game.course;
      const plan = solve(game.course, { pad: 0.1, ...this.options, from: { s: game.s, lane: game.body.lane } });
      this.start = game.tick;
      this.inputs = plan.inputs;
      this.at = 0;
    }
    this.bumps = game.bumpsLeft;
    while (this.at < this.inputs.length && this.inputs[this.at][0] <= game.tick - this.start) game.press(this.inputs[this.at++][1]);
  }
}
