// Re-encodes the raster images embedded in an SVG (data:image/png) as WebP.
// Usage: node scripts/capture/slim-svg.mjs <file.svg> [maxWidth px, default 300] [quality 0-1, default 0.85]
// The drawing shows each image at about 110 px wide, so 300 px is 2.5x.
// Vector parts stay untouched. Used for src/assets/img/docs/overviewModelAPI.svg,
// a Google Drawings export that embedded three PNGs (1.5 MB).
import { readFile, writeFile } from 'node:fs/promises';
import { chromium } from 'playwright';
import { encodeWebp } from './encode.mjs';

const [file, w, q] = process.argv.slice(2);
if (!file) throw new Error('Usage: node scripts/capture/slim-svg.mjs <file.svg> [quality]');
const width = w ? Number(w) : 300;
const quality = q ? Number(q) : 0.85;
let svg = await readFile(file, 'utf8');
const before = Buffer.byteLength(svg);
const browser = await chromium.launch();
try {
  for (const m of [...svg.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g)]) {
    const webp = await encodeWebp(browser, Buffer.from(m[1], 'base64'), { width, quality });
    svg = svg.replace(m[0], `data:image/webp;base64,${webp.toString('base64')}`);
  }
} finally {
  await browser.close();
}
await writeFile(file, svg);
console.log(`${file}: ${before} -> ${Buffer.byteLength(svg)} bytes`);
