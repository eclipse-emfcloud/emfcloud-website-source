// Captures the screenshots of the Hydranium order-flow demo used on the site.
// Run by hand; it is not part of `npm run build`.
//
//   node scripts/capture/demo.mjs                        # the live demo
//   node scripts/capture/demo.mjs http://127.0.0.1:8090/ # a local build
//
// Default URL: https://eclipse-emfcloud.github.io/hydranium/
//
// A local build is the same static site the Pages workflow publishes
// (hydranium/.github/workflows/deploy-pages.yml):
//   npm ci --no-fund --no-audit        (add --ignore-scripts without X11 dev libs)
//   npm --prefix examples/order-flow/browser run build:all
//   mkdir site && cp examples/order-flow/browser/index.html site/ \
//     && cp -r examples/order-flow/browser/out site/out
//   python3 -m http.server 8090 --directory site
//
// Every scene starts in a fresh browser context, so the demo's IndexedDB
// workspace starts from its committed fixtures each time.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { encodeWebp } from './encode.mjs';

const url = process.argv[2] ?? 'https://eclipse-emfcloud.github.io/hydranium/';
const outDir = new URL('../../src/assets/img/shots/', import.meta.url).pathname;
const VIEWPORT = { width: 1440, height: 900 };
const SCALE = 2;

/** More room for the diagram column than the default split gives it. */
const WIDE_DIAGRAM = { '--selected-width': '0.3fr', '--dock-height': '180px' };

const browser = await chromium.launch();
await mkdir(outDir, { recursive: true });

async function openDemo({ scheme = 'light', layout } = {}) {
   const context = await browser.newContext({ viewport: VIEWPORT, deviceScaleFactor: SCALE, colorScheme: scheme });
   const page = await context.newPage();
   await page.goto(url);
   await page.locator('#order-flow-process-diagram_Pick').first().waitFor();
   await page.locator('#problem-list .problem-row').first().waitFor();
   await page.waitForTimeout(1500);
   // The palette covers a third of the canvas at this size.
   await page.click('.minimize-palette-button i');
   if (layout) {
      await page.evaluate(vars => {
         for (const [name, value] of Object.entries(vars)) document.documentElement.style.setProperty(name, value);
         window.dispatchEvent(new Event('resize'));
      }, layout);
   }
   await page.waitForTimeout(800);
   return { context, page };
}

/** The smallest rectangle covering every selector, in CSS pixels. */
async function union(page, selectors) {
   const boxes = await Promise.all(selectors.map(s => page.locator(s).first().boundingBox()));
   const x = Math.min(...boxes.map(b => b.x));
   const y = Math.min(...boxes.map(b => b.y));
   const right = Math.max(...boxes.map(b => b.x + b.width));
   const bottom = Math.max(...boxes.map(b => b.y + b.height));
   return { x, y, width: right - x, height: bottom - y };
}

async function shoot(page, name, { clip, width = 1600, quality = 0.86, keepPointer = false } = {}) {
   if (!keepPointer) {
      await page.mouse.move(VIEWPORT.width - 4, VIEWPORT.height - 4);
      await page.waitForTimeout(400);
   }
   const png = await page.screenshot({ clip });
   const webp = await encodeWebp(browser, png, { width, quality });
   await writeFile(join(outDir, `${name}.webp`), webp);
   console.log(`${name}.webp  ${(webp.length / 1024).toFixed(0)} KB`);
}

async function editLine(page, editor, containing, keys) {
   await page.locator(`${editor} .view-line`, { hasText: containing }).first().click();
   await page.keyboard.press('End');
   for (const k of keys) {
      if (k.length > 1 && /^[A-Z]/.test(k)) await page.keyboard.press(k);
      else await page.keyboard.type(k);
   }
}

const DIAGRAM_COLUMN = ['#diagram-pane', '#process-pane', '#layout-pane'];
const FORM_AND_TEXT = ['#properties-panel', '#selected-pane'];

// Whole workbench, both themes.
for (const scheme of ['light', 'dark']) {
   const { context, page } = await openDemo({ scheme });
   await shoot(page, `demo-workbench-${scheme}`, { width: 2000 });
   await context.close();
}

// Diagram above its two texts: semantics (.process) and coordinates (.layout).
for (const scheme of ['light', 'dark']) {
   const { context, page } = await openDemo({ scheme, layout: WIDE_DIAGRAM });
   await shoot(page, `demo-text-diagram-${scheme}`, { clip: await union(page, DIAGRAM_COLUMN) });
   await context.close();
}

// Properties form beside the text of the same document, then a rename from the form.
{
   const { context, page } = await openDemo();
   await page.click('.document-row:has-text("orders/returns.process")');
   await page.locator('#selected-editor .view-line', { hasText: 'process Returns' }).click();
   await page.waitForFunction(() => document.querySelector('#properties-body')?.textContent.includes('returns.process'));
   await page.waitForTimeout(500);
   const clip = await union(page, FORM_AND_TEXT);
   await shoot(page, 'demo-form', { clip });
   await page.fill('#field-name', 'CustomerReturns');
   await page.press('#field-name', 'Enter');
   await page.locator('#selected-editor .view-line', { hasText: 'process CustomerReturns' }).waitFor();
   await page.waitForTimeout(800);
   await shoot(page, 'demo-rename-form', { clip });
   await context.close();
}

// A rename typed into the diagram label: the .process text and the .layout follow.
{
   const { context, page } = await openDemo({ layout: WIDE_DIAGRAM });
   await page.dblclick('#order-flow-process-diagram_Pick_name');
   await page.waitForTimeout(500);
   await page.keyboard.press('Control+A');
   await page.keyboard.type('PickItems');
   await page.keyboard.press('Enter');
   await page.locator('#layout-editor .view-line', { hasText: 'node PickItems' }).waitFor();
   await page.waitForTimeout(800);
   await page.click('#diagram-pane .pane-title');
   await shoot(page, 'demo-rename-diagram', { clip: await union(page, DIAGRAM_COLUMN) });
   await context.close();
}

// An unresolved reference typed into the text: squiggle, form note, problems list,
// and the diagram showing the same broken effect.
{
   const { context, page } = await openDemo({ layout: WIDE_DIAGRAM });
   await editLine(page, '#process-editor', 'Pick reads', ['s']);
   await page.locator('#problem-list .problem-row', { hasText: 'ids' }).waitFor();
   await page.waitForTimeout(1500);
   // Hover the squiggle so the editor shows the server's message.
   const box = await page.evaluate(() => {
      const line = [...document.querySelectorAll('#process-editor .view-line')].find(l => l.textContent.replace(/\s+/g, ' ').includes('Pick reads'));
      const span = [...line.querySelectorAll('span')].reverse().find(s => s.children.length === 0 && s.textContent.includes('ids'));
      const r = span.getBoundingClientRect();
      return { x: r.right - 8, y: r.top + r.height / 2 };
   });
   await page.mouse.move(box.x, box.y);
   await page.locator('.monaco-hover', { hasText: 'ids' }).first().waitFor();
   await page.waitForTimeout(600);
   await shoot(page, 'demo-validation', { width: 2000, keepPointer: true });
   await context.close();
}

// A syntax error: the diagram turns read-only and says why.
{
   const { context, page } = await openDemo({ layout: WIDE_DIAGRAM });
   await editLine(page, '#process-editor', 'transition Pick', [' ->']);
   await page.getByText('has a syntax error').first().waitFor();
   await page.waitForTimeout(1500);
   await shoot(page, 'demo-syntax-error', { clip: await union(page, DIAGRAM_COLUMN) });
   await context.close();
}

await browser.close();
