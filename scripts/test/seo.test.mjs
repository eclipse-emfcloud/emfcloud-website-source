import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { checkSite, crawl, cssUrls, internalRefs } from '../check.mjs';
import { buildSite, tempDir } from './helpers.mjs';

const { outDir, pages } = await buildSite();
const read = (p) => readFile(join(outDir, p), 'utf8');

test('redirect stub for documentation/gettingstarted points relatively to ../, noindex, no canonical', async () => {
  const html = await read('documentation/gettingstarted/index.html');
  assert.match(html, /<meta http-equiv="refresh" content="0; url=\.\.\/">/);
  assert.doesNotMatch(html, /rel="canonical"/, 'noindex stubs carry no canonical');
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /<a href="\.\.\/">/);
});

test('all old URLs have stubs with the right targets', async () => {
  const expected = {
    'documentation/overview': '../',
    'documentation/approaches': '../',
    'documentation/gettingstarted': '../',
    'documentation/modelhubapproach': '../modelhub/',
    'documentation/emf': '../modelserver/',
    'documentation/langiumapproach': '../hydranium/',
    'documentation/additionals': '../#articles-and-talks',
    contact: '../support/',
    categories: '../',
    tags: '../',
    // camelCase variants, in case a link was written from the source file names
    'documentation/gettingStarted': '../',
    'documentation/modelHubApproach': '../modelhub/',
    'documentation/langiumApproach': '../hydranium/',
  };
  for (const [from, to] of Object.entries(expected)) {
    assert.ok((await read(`${from}/index.html`)).includes(`content="0; url=${to}"`), from);
  }
});

test('sitemap lists indexable pages only, with absolute URLs', async () => {
  const xml = await read('sitemap.xml');
  assert.match(xml, /<loc>https:\/\/eclipse\.dev\/emfcloud\/<\/loc>/);
  assert.match(xml, /<loc>https:\/\/eclipse\.dev\/emfcloud\/support\/<\/loc>/);
  assert.doesNotMatch(xml, /styleguide/);
  assert.doesNotMatch(xml, /gettingstarted|gettingStarted|contact/);
  assert.ok(pages.some((p) => p.outPath.startsWith('documentation/') && !p.noindex));
  assert.match(xml, /documentation\//);
});

test('no robots.txt: crawlers would never read one under /emfcloud/', () => {
  assert.ok(!existsSync(join(outDir, 'robots.txt')));
});

test('home has one SoftwareSourceCode JSON-LD block', async () => {
  const html = await read('index.html');
  const blocks = [...html.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)];
  assert.equal(blocks.length, 1);
  const ld = JSON.parse(blocks[0][1]);
  assert.equal(ld['@type'], 'SoftwareSourceCode');
  assert.equal(ld.name, 'Hydranium');
  assert.equal(ld.codeRepository, 'https://github.com/eclipse-emfcloud/hydranium');
  assert.equal(ld.license, 'https://opensource.org/license/mit', 'Hydranium is MIT, not EPL');
  assert.equal(ld.programmingLanguage, 'TypeScript');
  assert.ok(ld.description);
});

test('check passes on the built site', async () => {
  const problems = await checkSite({ outDir });
  assert.deepEqual(problems, []);
});

const checkDir = await tempDir('emfcloud-check-');
const canonDir = await tempDir('emfcloud-canon-');

test('check flags a broken link, em dash, banned word, missing alt', async () => {
  const srcPages = join(checkDir, 'src');
  await mkdir(srcPages);
  await mkdir(join(checkDir, 'out'));
  await writeFile(join(srcPages, 'a.html'), '<p>Seamless — yes</p>');
  await writeFile(join(checkDir, 'out', 'index.html'),
    '<!doctype html><title>T</title><meta name="description" content="d — e"><link rel="canonical" href="https://x/">' +
    '<h1>Hi</h1><a href="missing/">x</a><img src="a.png">');
  const problems = (await checkSite({ outDir: join(checkDir, 'out'), pagesDir: srcPages })).join('\n');
  assert.match(problems, /missing\//);
  assert.match(problems, /em dash/i);
  assert.match(problems, /seamless/i);
  assert.match(problems, /alt/);
  assert.match(problems, /description/);
});

test('check requires an absolute https canonical URL', async () => {
  const srcPages = join(canonDir, 'src');
  await mkdir(srcPages);
  await mkdir(join(canonDir, 'out'));
  const page = (canonical) =>
    `<!doctype html><title>T</title><meta name="description" content="d">${canonical}<h1>Hi</h1>`;
  await writeFile(join(canonDir, 'out', 'index.html'), page('<link rel="canonical" href="/emfcloud/">'));
  let problems = (await checkSite({ outDir: join(canonDir, 'out'), pagesDir: srcPages })).join('\n');
  assert.match(problems, /canonical link is not an absolute https URL/);
  await writeFile(join(canonDir, 'out', 'index.html'), page('<link rel="canonical" href="https://eclipse.dev/emfcloud/">'));
  problems = (await checkSite({ outDir: join(canonDir, 'out'), pagesDir: srcPages })).join('\n');
  assert.doesNotMatch(problems, /canonical/);
});

// Fixture sites for the reference checks: each page is complete except for the one reference under test.
const refDir = await tempDir('emfcloud-refs-');
let refCount = 0;
async function problemsFor(body, files = {}) {
  const dir = join(refDir, `site-${refCount++}`);
  await mkdir(join(dir, 'out/assets'), { recursive: true });
  await mkdir(join(dir, 'src'));
  for (const [name, text] of Object.entries(files)) await writeFile(join(dir, 'out', name), text);
  await writeFile(join(dir, 'out/index.html'),
    `<!doctype html><title>T</title><meta name="description" content="d"><link rel="canonical" href="https://x/"><h1>Hi</h1>${body}`);
  return (await checkSite({ outDir: join(dir, 'out'), pagesDir: join(dir, 'src') })).join('\n');
}

test('check follows poster, srcset (img and source), and single-quoted attributes', async () => {
  assert.match(await problemsFor('<video poster="missing-poster.webp" src="https://x/v.mp4"></video>'), /missing-poster\.webp/);
  assert.match(await problemsFor('<picture><source srcset="missing-dark.webp" media="(prefers-color-scheme: dark)"><img src="https://x/a.png" alt="a"></picture>'), /missing-dark\.webp/);
  assert.match(await problemsFor('<img src="https://x/a.png" srcset="https://x/a.png 1x, missing-2x.png 2x" alt="a">'), /missing-2x\.png/);
  assert.match(await problemsFor("<a href='missing/'>x</a>"), /missing\//);
  assert.match(await problemsFor("<a href='/rootrel/'>x</a>"), /root-relative/);
  assert.match(await problemsFor("<img src='missing.png' alt='a'>"), /missing\.png/);
  const ok = await problemsFor('<video poster="p.webp"></video><img srcset="p.webp 1x, p.webp 2x" src="p.webp" alt="a">', { 'p.webp': 'x' });
  assert.equal(ok, '');
});

test('check follows url() in built CSS files', async () => {
  const bad = await problemsFor('<p>x</p>', { 'site.css': '@font-face { src: url("fonts/missing.woff2") format("woff2"), url(data:font/woff2;base64,AA==), url(https://x/y.woff2); }' });
  assert.match(bad, /site\.css: broken url\(fonts\/missing\.woff2\)/);
  assert.doesNotMatch(bad, /data:|https:\/\/x\/y/);
  assert.equal(await problemsFor('<p>x</p>', { 'site.css': 'a { background: url(f.png) } b { mask: url(#m) }', 'f.png': 'x' }), '');
});

test('internalRefs and cssUrls extract every kind of reference', () => {
  assert.deepEqual(
    internalRefs(`<img src='a.png' srcset="b.png 1x, c.png 2x"><video poster=p.webp poster="q.webp" src="v.mp4"></video><a href="https://x/">x</a>`).sort(),
    ['a.png', 'b.png', 'c.png', 'q.webp', 'v.mp4']
  );
  assert.deepEqual(cssUrls(`a{background:url( 'x.png' )} b{src:url(y.woff2)} c{fill:url(#g)} d{src:url("data:x")}`), ['x.png', 'y.woff2']);
});

test('crawl serves every page and internal URL under /emfcloud/ and under /', async () => {
  assert.deepEqual(await crawl({ outDir, base: '/emfcloud/' }), []);
  assert.deepEqual(await crawl({ outDir, base: '/' }), []);
});
