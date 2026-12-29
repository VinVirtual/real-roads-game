// One self-contained HTML file: player, styles, fonts and track. It loads nothing from the network.
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { cleanName, escapeHtml, scriptJson } from '../../src/core/text.js';
import { decodeTrack } from '../../src/core/track.js';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(join(ROOT, p), 'utf8');

export function makePage(track, { title = 'Late Letters' } = {}) {
  decodeTrack(track); // refuse a broken file here, not in the player's browser
  const player = read('dist/player.js').replace(/<\/script/gi, '<\\/script');
  const hash = createHash('sha256').update(player).digest('base64');
  const csp = `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; font-src data:; img-src data: blob:; base-uri 'none'; form-action 'none'`;
  const name = escapeHtml(`${cleanName(title, 40)}: ${cleanName(track.title, 60)}`);
  return `<!doctype html>
<html lang="en">
<meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="${csp}">
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
<meta name="theme-color" content="#f6dcb4">
<title>${name}</title>
<style>${read('dist/fonts.css')}
${read('src/ui/style.css')}
html, body { margin: 0; height: 100%; overscroll-behavior: none; background: #f6dcb4; }
#game { position: fixed; inset: 0; }
#game.is-broken { display: grid; place-items: center; padding: 24px; font: 500 20px/1.4 "Barlow Semi Condensed", Arial, sans-serif; }
</style>
<div id="game"></div>
<noscript>This game needs JavaScript. Map data © OpenStreetMap contributors.</noscript>
<script type="application/json" id="track">${scriptJson(track)}</script>
<script>${player}</script>
</html>
`;
}
