// Optional sound: a few short synthesised notes. Nothing plays unless you pass this in AND the player turns sound on.
const NOTES = {
  letter: [[880, 0, 0.07, 'triangle', 0.1]], parcel: [[523, 0, 0.09, 'triangle', 0.14], [784, 0.07, 0.14, 'triangle', 0.14]],
  stamp: [[659, 0, 0.1, 'sine', 0.16], [988, 0.09, 0.2, 'sine', 0.16]], hop: [[300, 0, 0.12, 'sine', 0.14, 520]], tuck: [[340, 0, 0.12, 'sine', 0.12, 180]],
  left: [[210, 0, 0.05, 'sine', 0.07]], right: [[210, 0, 0.05, 'sine', 0.07]], land: [[110, 0, 0.08, 'sine', 0.16, 60]],
  street: [[587, 0, 0.12, 'triangle', 0.13], [740, 0.1, 0.12, 'triangle', 0.13], [880, 0.2, 0.22, 'triangle', 0.13]], bump: [[150, 0, 0.3, 'sawtooth', 0.12, 50]], over: [[392, 0, 0.2, 'triangle', 0.14], [330, 0.2, 0.2, 'triangle', 0.14], [262, 0.4, 0.4, 'triangle', 0.14]],
};

export function makeBlips() {
  let ctx = null;
  let step = 0;
  return (event) => {
    const notes = NOTES[event.type];
    if (!notes) return;
    ctx ??= new AudioContext();
    if (ctx.state === 'suspended') ctx.resume().catch(() => {}); // the browser may refuse until the next tap; silence is fine
    step = event.type === 'letter' ? (step + 1) % 6 : 0;
    for (const [hz, wait, len, type, gain, to] of notes) {
      const [o, g, t] = [ctx.createOscillator(), ctx.createGain(), ctx.currentTime + wait];
      o.type = type;
      o.frequency.setValueAtTime(hz * 2 ** ((step * 2) / 12), t);
      if (to) o.frequency.exponentialRampToValueAtTime(to, t + len);
      g.gain.setValueAtTime(gain, t);
      g.gain.exponentialRampToValueAtTime(0.0001, t + len);
      o.connect(g).connect(ctx.destination);
      o.start(t);
      o.stop(t + len);
    }
  };
}
