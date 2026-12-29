// Builds dist/: the player bundle and the font CSS that `real-roads-game page` puts into a page.
import { build } from 'esbuild';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
await build({ entryPoints: [join(root, 'src/page.js')], outfile: join(root, 'dist/player.js'), bundle: true, minify: true, format: 'iife', target: 'es2022', legalComments: 'inline', logLevel: 'info' });

const LATIN = 'U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+2000-206F,U+20AC,U+2190-2193';
const EXT = 'U+0100-02BA,U+1E00-1E9F,U+1EF2-1EFF,U+2C60-2C7F';
const font = (family, pkg, file, weight, range) => {
  const data = readFileSync(join(root, 'node_modules/@fontsource', pkg, 'files', file)).toString('base64');
  return `@font-face{font-family:"${family}";font-weight:${weight};font-display:swap;src:url(data:font/woff2;base64,${data}) format("woff2");unicode-range:${range}}`;
};
writeFileSync(join(root, 'dist/fonts.css'), [
  '/* Bowlby One and Barlow Semi Condensed, SIL Open Font License 1.1. See ASSETS.md. */',
  font('Bowlby One', 'bowlby-one', 'bowlby-one-latin-400-normal.woff2', 400, LATIN),
  font('Barlow Semi Condensed', 'barlow-semi-condensed', 'barlow-semi-condensed-latin-500-normal.woff2', 500, LATIN),
  font('Barlow Semi Condensed', 'barlow-semi-condensed', 'barlow-semi-condensed-latin-700-normal.woff2', 700, LATIN),
  font('Barlow Semi Condensed', 'barlow-semi-condensed', 'barlow-semi-condensed-latin-ext-500-normal.woff2', 500, EXT),
].join('\n'));
