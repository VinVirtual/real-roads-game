// The real route, north up, with the part already driven filled in.
export function minimapPath(track, size, pad = 12) {
  let [x0, z0, x1, z1] = [Infinity, Infinity, -Infinity, -Infinity];
  for (let i = 0; i < track.x.length; i++) { x0 = Math.min(x0, track.x[i]); x1 = Math.max(x1, track.x[i]); z0 = Math.min(z0, track.z[i]); z1 = Math.max(z1, track.z[i]); }
  const k = (size - 2 * pad) / Math.max(x1 - x0, z1 - z0, 1);
  const [ox, oz] = [(size - (x1 - x0) * k) / 2, (size - (z1 - z0) * k) / 2];
  return Array.from(track.x, (x, i) => [ox + (x - x0) * k, oz + (track.z[i] - z0) * k]);
}

export class Minimap {
  constructor(canvas, track, size = 132) {
    const ratio = Math.min(3, globalThis.devicePixelRatio || 1);
    canvas.width = canvas.height = size * ratio;
    this.ctx = canvas.getContext('2d');
    this.ctx.scale(ratio, ratio);
    this.track = track;
    this.size = size;
    this.path = minimapPath(track, size);
    this.last = -1;
  }

  draw(s) {
    const at = Math.max(0, Math.min(this.path.length - 1, Math.round(s / this.track.step)));
    if (at === this.last) return;
    this.last = at;
    const { ctx, path } = this;
    ctx.clearRect(0, 0, this.size, this.size);
    ctx.lineCap = ctx.lineJoin = 'round';
    const line = (from, to, width, color) => {
      ctx.beginPath();
      for (let i = from; i <= to; i++) ctx.lineTo(...path[i]);
      ctx.lineWidth = width;
      ctx.strokeStyle = color;
      ctx.stroke();
    };
    line(0, path.length - 1, 7, '#1f3a5a');
    line(0, path.length - 1, 3.6, '#fdf8ec');
    if (at) line(0, at, 3.6, '#e23c2e');
    for (const st of this.track.streets.slice(1)) {
      const p = path[Math.min(path.length - 1, Math.round(st.from / this.track.step))];
      ctx.beginPath(); ctx.arc(p[0], p[1], 2, 0, 7); ctx.fillStyle = '#1f3a5a'; ctx.fill();
    }
    const [x, z] = path[at];
    ctx.beginPath(); ctx.arc(x, z, 6, 0, 7); ctx.fillStyle = '#f4b62f'; ctx.fill(); ctx.lineWidth = 2.4; ctx.strokeStyle = '#1f3a5a'; ctx.stroke();
  }
}
