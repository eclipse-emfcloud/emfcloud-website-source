// Extracts posters and stills from the demo videos in src/assets/video/.
// Run by hand; it is not part of `npm run build`.
//
//   node scripts/capture/video-frames.mjs                 # write the frames below
//   node scripts/capture/video-frames.mjs --contact <dir> # one contact sheet per
//                                                         # video, a frame per second
//
// The timestamps were picked from the contact sheets: frames that show the
// prompt together with its result; the poster is the finished result and is
// not repeated among the stills. Re-pick them if a video is replaced.
import { createServer } from 'node:http';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';

const videoDir = new URL('../../src/assets/video/', import.meta.url).pathname;
const outDir = new URL('../../src/assets/img/shots/', import.meta.url).pathname;

/** video -> { poster: seconds, stills: seconds[] } */
const FRAMES = {
   'mcp-theia': { poster: 90, stills: [31, 41] },
   'mcp-vscode': { poster: 27, stills: [9, 16] },
   'mcp-standalone': { poster: 33, stills: [13, 25] },
   'mcp-browser': { poster: 30, stills: [10, 13] },
   'ocx-autosar': { poster: 60, stills: [12, 79] }
};

const WIDTH = 1600;
const QUALITY = 0.84;

// <video> seeks with range requests, which neither `file://` from a blank page
// nor a naive server answers.
const server = createServer(async (req, res) => {
   try {
      const body = await readFile(join(videoDir, decodeURIComponent(new URL(req.url, 'http://x').pathname.slice(1))));
      const range = /bytes=(\d+)-(\d*)/.exec(req.headers.range ?? '');
      const headers = { 'content-type': 'video/mp4', 'accept-ranges': 'bytes' };
      if (range) {
         const start = Number(range[1]);
         const end = range[2] ? Number(range[2]) : body.length - 1;
         res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${body.length}`, 'content-length': end - start + 1 });
         res.end(body.subarray(start, end + 1));
      } else {
         res.writeHead(200, { ...headers, 'content-length': body.length });
         res.end(body);
      }
   } catch {
      res.writeHead(404).end();
   }
}).listen(0, '127.0.0.1');
await new Promise(resolve => server.once('listening', resolve));
const base = `http://127.0.0.1:${server.address().port}/`;

const browser = await chromium.launch();
const page = await browser.newPage();
await page.goto(base);

/** Seeks `video` to each time and returns a WebP data URL per time, drawn at `width`. */
async function grab(video, times, width, quality) {
   return page.evaluate(
      async ({ src, times, width, quality }) => {
         const v = document.createElement('video');
         v.muted = true;
         v.preload = 'auto';
         v.src = src;
         await new Promise((ok, fail) => {
            v.onloadeddata = ok;
            v.onerror = () => fail(new Error(`${src}: ${v.error?.message}`));
         });
         const canvas = document.createElement('canvas');
         const scale = Math.min(1, width / v.videoWidth);
         canvas.width = Math.round(v.videoWidth * scale);
         canvas.height = Math.round(v.videoHeight * scale);
         const ctx = canvas.getContext('2d');
         ctx.imageSmoothingQuality = 'high';
         const out = [];
         for (const t of times) {
            await new Promise(ok => {
               v.onseeked = ok;
               v.currentTime = Math.min(t, v.duration - 0.05);
            });
            ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
            out.push(canvas.toDataURL('image/webp', quality));
         }
         return { frames: out, duration: v.duration };
      },
      { src: `${base}${video}.mp4`, times, width, quality }
   );
}

const toBuffer = dataUrl => Buffer.from(dataUrl.slice(dataUrl.indexOf(',') + 1), 'base64');

const contactIndex = process.argv.indexOf('--contact');
if (contactIndex !== -1) {
   const dir = process.argv[contactIndex + 1] ?? '/tmp/contact';
   await mkdir(dir, { recursive: true });
   for (const video of Object.keys(FRAMES)) {
      const { duration } = await grab(video, [], 1, 0.5);
      const times = Array.from({ length: Math.floor(duration) + 1 }, (_, i) => i);
      const { frames } = await grab(video, times, 400, 0.7);
      // Sheets of 24 frames (6 x 4) so each stays legible.
      for (let sheet = 0; sheet * 24 < frames.length; sheet++) {
         const slice = frames.slice(sheet * 24, sheet * 24 + 24);
         const sheetUrl = await page.evaluate(async ({ slice, first }) => {
            const imgs = await Promise.all(slice.map(src => { const i = new Image(); i.src = src; return i.decode().then(() => i); }));
            const w = imgs[0].naturalWidth, h = imgs[0].naturalHeight;
            const c = document.createElement('canvas');
            c.width = w * 6; c.height = (h + 4) * Math.ceil(imgs.length / 6);
            const ctx = c.getContext('2d');
            ctx.font = 'bold 28px sans-serif';
            imgs.forEach((img, i) => {
               const x = (i % 6) * w, y = Math.floor(i / 6) * (h + 4);
               ctx.drawImage(img, x, y);
               ctx.fillStyle = '#c00'; ctx.fillRect(x, y, 70, 34);
               ctx.fillStyle = '#fff'; ctx.fillText(`${first + i}s`, x + 6, y + 27);
            });
            return c.toDataURL('image/webp', 0.8);
         }, { slice, first: sheet * 24 });
         await writeFile(join(dir, `${video}-${sheet}.webp`), toBuffer(sheetUrl));
      }
      console.log(`${video}: ${Math.round(duration)}s`);
   }
} else {
   await mkdir(outDir, { recursive: true });
   for (const [video, { poster, stills }] of Object.entries(FRAMES)) {
      const { frames } = await grab(video, [poster, ...stills], WIDTH, QUALITY);
      const names = [`${video}-poster`, ...stills.map((_, i) => `${video}-${i + 1}`)];
      for (const [i, name] of names.entries()) {
         const buf = toBuffer(frames[i]);
         await writeFile(join(outDir, `${name}.webp`), buf);
         console.log(`${name}.webp  ${(buf.length / 1024).toFixed(0)} KB`);
      }
   }
}

await browser.close();
server.close();
