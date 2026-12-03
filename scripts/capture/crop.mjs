// Crops the demo screenshots (from demo.mjs) to the part a figure caption talks
// about, so the site can show them at a readable scale (at most about 1.5x down).
// Run by hand after demo.mjs; it is not part of `npm run build`.
// Coordinates are for the current captures; check them after a recapture.
//
//   node scripts/capture/crop.mjs
//
// Each crop is one or more rectangles from one source image, in source pixels
// (the sources are 2x captures). Where a crop leaves rows out (the demo's own code
// comments or log lines), the line numbers show where. Areas that no source
// rectangle covers are filled with a color sampled from the source, so the result
// reads as one editor. Pages link each crop to its
// full source image.
import { readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const dir = new URL('../../src/assets/img/shots/', import.meta.url).pathname;

/**
 * @typedef {[number, number, number, number, number, number]} Part  sx, sy, w, h, dx, dy
 * @typedef {[number, number, number, number, number, number]} Fill  sampleX, sampleY, dx, dy, w, h
 * @type {{ out: string, src: string, size: [number, number], fills?: Fill[], parts: Part[] }[]}
 */
const CROPS = [
   {
      // Home, "Text": the process text with the unresolved reference and its hover,
      // as one plain rectangle (titles, lines 9 to 22, the edge of the layout pane).
      out: 'demo-validation-crop',
      src: 'demo-validation',
      size: [940, 408],
      parts: [[795, 520, 940, 408, 0, 0]],
   },
   {
      // Home, "Diagrams": the diagram after the rename, process lines 15 to 25 and
      // layout lines 23 to 28 (the layout's comment lines are left out).
      out: 'demo-rename-diagram-crop',
      src: 'demo-rename-diagram',
      size: [1317, 955],
      fills: [
         [1300, 630, 1030, 505, 142, 64], // title bar between the layout name and its label
         [1530, 1100, 640, 784, 677, 171], // layout editor below line 28
         [803, 1000, 640, 784, 10, 171], // pane divider, continued
      ],
      parts: [
         [0, 0, 935, 60, 0, 0], // diagram title
         [1218, 0, 382, 60, 935, 0], // its label, right-aligned
         [0, 60, 1317, 445, 0, 60], // diagram
         [0, 598, 640, 64, 0, 505], // process title
         [798, 598, 390, 64, 640, 505], // layout title
         [1455, 598, 145, 64, 1172, 505], // its label
         [0, 787, 640, 386, 0, 569], // process lines 15 to 25
         [798, 938, 677, 212, 640, 569], // layout lines 23 to 28
      ],
   },
   {
      // Home, "Forms": the properties form and the changed first line of the text.
      // Comment lines 1 to 4 and 7 to 10 are left out.
      out: 'demo-rename-form-crop',
      src: 'demo-rename-form',
      size: [1300, 380],
      fills: [
         [1300, 1000, 600, 0, 700, 380], // text editor below line 16
         [605, 1000, 600, 0, 10, 380], // pane divider
      ],
      parts: [
         [0, 583, 600, 380, 0, 0], // properties form
         [600, 0, 700, 66, 600, 0], // text editor title
         [600, 215, 700, 77, 600, 66], // lines 5 and 6
         [600, 443, 700, 227, 600, 143], // lines 11 to 16
      ],
   },
   {
      // Architecture: the read-only banner over the diagram, the editor titles and
      // process lines 17 to 22 with the syntax error (layout lines beside them).
      out: 'demo-syntax-error-crop',
      src: 'demo-syntax-error',
      size: [1270, 784],
      parts: [
         [0, 0, 1270, 505, 0, 0], // title, banner and diagram
         [0, 598, 1270, 64, 0, 505], // editor titles
         [0, 935, 1270, 215, 0, 569], // lines 17 to 22
      ],
   },
];

const browser = await chromium.launch();
const page = await browser.newPage();
for (const crop of CROPS) {
   const src = `data:image/webp;base64,${(await readFile(join(dir, `${crop.src}.webp`))).toString('base64')}`;
   const dataUrl = await page.evaluate(async ({ src, size, fills = [], parts }) => {
      const img = new Image();
      img.src = src;
      await img.decode();
      const probe = document.createElement('canvas');
      probe.width = img.naturalWidth;
      probe.height = img.naturalHeight;
      const pctx = probe.getContext('2d');
      pctx.drawImage(img, 0, 0);
      const canvas = document.createElement('canvas');
      [canvas.width, canvas.height] = size;
      const ctx = canvas.getContext('2d');
      for (const [x, y, dx, dy, w, h] of fills) {
         const [r, g, b] = pctx.getImageData(x, y, 1, 1).data;
         ctx.fillStyle = `rgb(${r} ${g} ${b})`;
         ctx.fillRect(dx, dy, w, h);
      }
      for (const [sx, sy, w, h, dx, dy] of parts) ctx.drawImage(img, sx, sy, w, h, dx, dy, w, h);
      return canvas.toDataURL('image/webp', 0.9);
   }, { src, size: crop.size, fills: crop.fills, parts: crop.parts });
   const webp = Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');
   await writeFile(join(dir, `${crop.out}.webp`), webp);
   console.log(`${crop.out}.webp  ${crop.size.join('x')}  ${(webp.length / 1024).toFixed(0)} KB`);
}
await browser.close();
