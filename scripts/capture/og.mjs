// Renders the Open Graph card, src/assets/img/og.png (1200x630).
// Run by hand; it is not part of `npm run build`:  node scripts/capture/og.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { chromium } from 'playwright';

const require = createRequire(import.meta.url);
const out = new URL('../../src/assets/img/og.png', import.meta.url).pathname;

async function font(pkg, file) {
   const dir = join(dirname(require.resolve(`${pkg}/package.json`)), 'files');
   return `data:font/woff2;base64,${(await readFile(join(dir, file))).toString('base64')}`;
}
const sans500 = await font('@fontsource/ibm-plex-sans', 'ibm-plex-sans-latin-500-normal.woff2');
const sans600 = await font('@fontsource/ibm-plex-sans', 'ibm-plex-sans-latin-600-normal.woff2');
const mono400 = await font('@fontsource/ibm-plex-mono', 'ibm-plex-mono-latin-400-normal.woff2');

// Site tokens (src/assets/css/site.css).
const INK = '#152033', PAPER = '#F5F7FA', LINE = '#D5DCE6', MODEL = '#1F7FB8', SYNC = '#C98A00', MUTED = '#4F5B6E';

const html = `<!doctype html><html><head><style>
@font-face { font-family: Plex; font-weight: 500; src: url(${sans500}); }
@font-face { font-family: Plex; font-weight: 600; src: url(${sans600}); }
@font-face { font-family: PlexMono; font-weight: 400; src: url(${mono400}); }
* { box-sizing: border-box; margin: 0; }
body { width: 1200px; height: 630px; background: ${PAPER}; color: ${INK}; font-family: Plex; position: relative; overflow: hidden; }
.mark { position: absolute; left: 72px; top: 64px; display: flex; align-items: center; gap: 12px; font-weight: 600; font-size: 26px; letter-spacing: -0.01em; }
.mark i { width: 14px; height: 14px; border: 3px solid ${MODEL}; border-radius: 3px; display: block; }
h1 { position: absolute; left: 72px; top: 196px; width: 640px; font-weight: 600; font-size: 54px; line-height: 1.1; letter-spacing: -0.02em; }
.foot { position: absolute; left: 72px; bottom: 60px; font-family: PlexMono; font-size: 20px; color: ${MUTED}; }
svg { position: absolute; right: 56px; top: 88px; }
</style></head><body>
<div class="mark"><i></i>EMF Cloud</div>
<h1>Modeling tools with<br>text, diagrams and forms<br>on one live model</h1>
<div class="foot">Langium · LSP · GLSP · typed data API</div>
<svg width="420" height="454" viewBox="0 0 420 454" fill="none" font-family="PlexMono" font-size="13">
  <!-- three views -->
  <g stroke="${LINE}" stroke-width="2" fill="#fff">
    <rect x="1" y="1" width="186" height="132" rx="6"/>
    <rect x="232" y="1" width="186" height="132" rx="6"/>
    <rect x="116" y="320" width="186" height="132" rx="6"/>
  </g>
  <!-- text -->
  <g fill="${MUTED}">
    <text x="18" y="32">process Fulfillment</text>
    <text x="34" y="56">task Pay</text>
    <text x="34" y="80">task Pick</text>
    <text x="34" y="104">transition …</text>
  </g>
  <!-- diagram -->
  <g stroke="${INK}" stroke-width="1.5" fill="${PAPER}">
    <rect x="252" y="28" width="56" height="28" rx="3"/>
    <rect x="342" y="28" width="56" height="28" rx="3"/>
    <rect x="297" y="86" width="56" height="28" rx="3"/>
    <path d="M308 42 H342 M370 56 L340 86 M280 56 L310 86" fill="none"/>
  </g>
  <!-- form -->
  <g fill="${MUTED}"><text x="134" y="348">name</text><text x="134" y="400">subject</text></g>
  <g stroke="${LINE}" stroke-width="1.5" fill="${PAPER}">
    <rect x="134" y="356" width="150" height="24" rx="3"/>
    <rect x="134" y="408" width="150" height="24" rx="3"/>
  </g>
  <!-- the one model -->
  <g stroke="${MODEL}" stroke-width="2" stroke-dasharray="4 5">
    <path d="M94 134 L190 214"/><path d="M325 134 L228 214"/><path d="M209 262 L209 320"/>
  </g>
  <circle cx="209" cy="238" r="30" fill="${MODEL}"/>
  <text x="209" y="243" fill="#fff" font-size="14" text-anchor="middle">model</text>
  <circle cx="236" cy="214" r="7" fill="${SYNC}" stroke="${PAPER}" stroke-width="3"/>
</svg>
</body></html>`;

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1200, height: 630 } });
await page.setContent(html);
await page.evaluate(() => document.fonts.ready);
await writeFile(out, await page.screenshot());
await browser.close();
console.log(out);
