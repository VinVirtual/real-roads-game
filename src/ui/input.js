// Keyboard, swipe and on-screen buttons all end in the same four actions.
const KEYS = { ArrowLeft: 'left', KeyA: 'left', ArrowRight: 'right', KeyD: 'right', ArrowUp: 'hop', KeyW: 'hop', Space: 'hop', ArrowDown: 'tuck', KeyS: 'tuck' };
const SWIPE = 26; // pixels

/** Which action a finger movement means, or null while it is still too short. */
export function swipeAction(dx, dy, min = SWIPE) {
  if (Math.hypot(dx, dy) < min) return null;
  if (Math.abs(dx) > Math.abs(dy)) return dx < 0 ? 'left' : 'right';
  return dy < 0 ? 'hop' : 'tuck';
}

export const keyAction = (code) => (Object.hasOwn(KEYS, code) ? KEYS[code] : null);

export function listen(root, { action, pause, restart, isRiding }) {
  const stop = new AbortController();
  const on = (target, type, fn, o = {}) => target.addEventListener(type, fn, { signal: stop.signal, ...o });
  on(window, 'keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.target instanceof HTMLElement && e.target.closest('input, textarea, select, [contenteditable]')) return;
    if (e.code === 'KeyP' || e.code === 'Escape') { if (!e.repeat) pause(); e.preventDefault(); return; }
    if (e.code === 'KeyR' && !e.repeat) { restart(); return; }
    const a = keyAction(e.code);
    if (!a || !isRiding()) return; // outside a ride, keys keep their normal job (Space presses a focused button)
    e.preventDefault();
    if (!e.repeat) action(a);
  });
  let from = null;
  on(root, 'pointerdown', (e) => {
    if (e.target.closest('button, a, .rrg-panel')) return;
    from = { x: e.clientX, y: e.clientY, id: e.pointerId };
  });
  on(window, 'pointermove', (e) => {
    if (!from || e.pointerId !== from.id || !isRiding()) return;
    const a = swipeAction(e.clientX - from.x, e.clientY - from.y);
    if (!a) return;
    action(a);
    from = { x: e.clientX, y: e.clientY, id: e.pointerId, done: true }; // one long drag can chain moves
  });
  const end = (e) => { if (from && e.pointerId === from.id) from = null; };
  on(window, 'pointerup', end);
  on(window, 'pointercancel', end);
  return () => stop.abort();
}
