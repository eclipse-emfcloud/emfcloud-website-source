import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { buildSite } from './helpers.mjs';
import { parseFrontmatter } from '../lib/frontmatter.mjs';
import { relativeHref } from '../lib/paths.mjs';
import { renderTemplate } from '../lib/render.mjs';
import { existsSync } from 'node:fs';
import { build, navKeys, pageOutPath, pageVars, validatePageData } from '../build.mjs';

// One build (fixture Hydranium docs, see helpers.mjs) shared by the tests below.
const { outDir, pages } = await buildSite();
const LAYOUT = await readFile(join(import.meta.dirname, '../../src/layouts/base.html'), 'utf8');

test('parseFrontmatter reads HTML comment block', () => {
  const { data, body } = parseFrontmatter('<!---\ntitle: A\ndescription: B\n--->\n<p>x</p>');
  assert.equal(data.title, 'A');
  assert.equal(data.description, 'B');
  assert.equal(body, '<p>x</p>');
});

test('parseFrontmatter reads Markdown --- block', () => {
  const { data, body } = parseFrontmatter('---\ntitle: A: b\n---\n# Hi\n');
  assert.equal(data.title, 'A: b');
  assert.equal(body, '# Hi\n');
});

test('parseFrontmatter without block returns whole text', () => {
  assert.deepEqual(parseFrontmatter('<p>x</p>'), { data: {}, body: '<p>x</p>' });
});

test('parseFrontmatter strips quotes around a value', () => {
  assert.equal(parseFrontmatter('---\ntitle: "Foo"\ndescription: \'Bar\'\n---\n').data.title, 'Foo');
  assert.equal(parseFrontmatter('---\ndescription: \'Bar\'\n---\n').data.description, 'Bar');
});

test('relativeHref', () => {
  assert.equal(relativeHref('index.html', 'support/index.html'), 'support/');
  assert.equal(
    relativeHref('documentation/hydranium/guides/x/index.html', 'support/index.html'),
    '../../../../support/'
  );
  assert.ok(relativeHref('a/index.html', 'a/index.html#t').endsWith('#t'));
  assert.equal(relativeHref('index.html', 'index.html'), './');
  assert.equal(relativeHref('a/index.html', 'index.html'), '../');
  assert.equal(relativeHref('a/index.html', 'assets/css/site.css'), '../assets/css/site.css');
});

test('renderTemplate escapes, supports raw, throws on unknown', () => {
  assert.equal(renderTemplate('<t>{{title}}</t>', { title: '<a>' }), '<t>&lt;a&gt;</t>');
  assert.equal(renderTemplate('{{{x}}}', { x: '<b>' }), '<b>');
  assert.throws(() => renderTemplate('{{missing}}', {}), /missing/);
});

test('build produces index.html with title and canonical', async () => {
  const html = await readFile(join(outDir, 'index.html'), 'utf8');
  assert.ok(html.includes(`<title>${pages.find((p) => p.outPath === 'index.html').title}`));
  assert.ok(html.includes('<link rel="canonical" href="https://eclipse.dev/emfcloud/">'));
});

test('layout: skip link, lang, theme bootstrap before stylesheet, chrome', async () => {
  const html = await readFile(join(outDir, 'index.html'), 'utf8');
  assert.ok(html.includes('class="skip-link"'));
  assert.ok(html.includes('<html lang="en"'));
  const boot = html.indexOf('data-theme');
  const css = html.indexOf('assets/css/site.css');
  assert.ok(boot > 0 && css > 0 && boot < css, 'theme bootstrap must precede stylesheet');
  assert.ok(html.includes("if (t !== 'light' && t !== 'dark')"), 'bootstrap accepts only light or dark from storage');
  assert.ok(html.includes('<main id="main"'));
  assert.ok(html.includes('static.cloudflareinsights.com/beacon.min.js'));
  assert.ok(!html.includes('name="robots"'));
});

test('layout marks current nav entry with aria-current', async () => {
  const layout = await readFile(join(import.meta.dirname, '../../src/layouts/base.html'), 'utf8');
  const html = renderTemplate(
    layout,
    pageVars({ data: { title: 'AI', nav: 'ai' }, body: '', outPath: 'ai/index.html', siteUrl: 'https://x/', layout })
  );
  const current = html.match(/<a [^>]*aria-current="page"[^>]*>/g) ?? [];
  assert.ok(current.length >= 1);
  assert.ok(current.every((a) => a.includes('href="../ai/"')), current.join());
  assert.ok(html.includes('<title>AI | EMF Cloud</title>'));
  assert.ok(html.includes('href="../architecture/"'));
});

test('styleguide is built only in dev builds, and noindex there', async () => {
  assert.ok(!existsSync(join(outDir, 'styleguide')), 'no styleguide in production output');
  assert.ok(!pages.some((p) => p.outPath.startsWith('styleguide/')));
  const { outDir: devDir } = await buildSite({ dev: true });
  const html = await readFile(join(devDir, 'styleguide/index.html'), 'utf8');
  assert.ok(html.includes('<meta name="robots" content="noindex">'));
});

test('fonts and favicons are emitted', async () => {
  assert.ok(existsSync(join(outDir, 'assets/fonts/ibm-plex-sans-latin-400-normal.woff2')));
  assert.ok(existsSync(join(outDir, 'assets/fonts/ibm-plex-mono-latin-500-normal.woff2')));
  assert.ok(existsSync(join(outDir, 'favicon.ico')));
});

// Visible text: drop scripts, styles and tags, keep attribute-free text.
function visibleText(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/g, '')
    .replace(/<style[\s\S]*?<\/style>/g, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<[^>]+>/g, ' ');
}

test('home: one h1, demo link, init command, no em dash, alt on every img', async () => {
  const html = await readFile(join(outDir, 'index.html'), 'utf8');
  assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.ok(html.includes('eclipse-emfcloud.github.io/hydranium'));
  assert.ok(html.includes('npx @hydranium/cli init'));
  const actions = html.slice(html.indexOf('hero__actions'), html.indexOf('<figure class="sync"'));
  assert.ok(!/alpha/i.test(visibleText(actions)), 'no alpha note in the hero');
  assert.ok(/<a class="btn[^"]*" href="support\/">Get Support<\/a>/.test(actions), 'Get Support button in the hero');
  assert.ok(!/Talk to EclipseSource/.test(html), 'no Talk to EclipseSource');
  const hero = visibleText(actions);
  for (const fact of ['MIT', 'EPL-2.0', 'Eclipse Foundation', 'EclipseSource', 'CrossBreeze']) assert.ok(hero.includes(fact), `hero names ${fact}`);
  assert.ok(html.includes('href="https://github.com/eclipse-emfcloud"'));
  assert.ok(!visibleText(html).includes('—'), 'no em dash in visible text');
  const imgs = html.match(/<img\b[^>]*>/g) ?? [];
  assert.ok(imgs.length > 3, 'home shows images');
  for (const img of imgs) {
    const alt = img.match(/\salt="([^"]*)"/);
    assert.ok(alt, `img without alt: ${img}`);
    if (alt[1].trim() === '') assert.ok(img.includes('role="presentation"'), `empty alt needs role=presentation: ${img}`);
  }
});

test('home: hero figure has text, diagram and form of the same element', async () => {
  const html = await readFile(join(outDir, 'index.html'), 'utf8');
  const fig = html.match(/<figure class="sync"[\s\S]*?<\/figure>/)?.[0] ?? '';
  assert.ok(/<figure class="sync"[^>]*aria-label="[^"]+"/.test(fig), 'figure with aria-label');
  assert.ok(fig.includes('<svg'), 'diagram pane');
  const diagram = fig.slice(fig.indexOf('sync__pane--diagram'), fig.indexOf('sync__pane--form'));
  assert.ok(/<input[^>]*id="sync-name"[^>]*value="PickItems"/.test(diagram), 'rename happens in the diagram label editor');
  assert.ok(/<label[^>]*for="sync-name"/.test(fig), 'label editor is labelled');
  assert.ok(/<input[^>]*id="sync-name"[^>]*readonly/.test(diagram), 'label is read-only until hero.js wires it');
  assert.ok(!/<input/.test(fig.slice(fig.indexOf('sync__pane--form'))), 'form only reflects the name');
  assert.ok((fig.match(/data-sync="name"/g) ?? []).length >= 3, 'name appears in text and diagram');
  assert.ok(/data-names="Pick PickItems\b/.test(fig), 'the loop renames Pick to PickItems first, like the screenshot below');
  assert.ok((fig.match(/data-edge\b/g) ?? []).length >= 2 && fig.includes('data-edge-target'), 'the transition the loop removes is marked in text, diagram and form');
  assert.ok(/<a class="btn sync__open"[^>]*aria-hidden="true"/.test(fig), 'hover button to the live demo, hidden from AT');
  assert.ok(/<button class="sync__play" type="button" hidden>/.test(fig), 'pause control, shown by hero.js');
  assert.ok(html.includes('assets/js/hero.js'));
  assert.ok(existsSync(join(outDir, 'assets/js/hero.js')));
});

const BANNED = /\b(seamless(ly)?|robust|unlock|empower|leverag(e|es|ing)|utiliz(e|es|ing)|cutting-edge|game-changer|revolutionary|supercharge|delve)\b/i;
const SUB_PAGES = ['architecture', 'ai', 'migration', 'components'];

test('subpages: unique title and description, one h1, clean copy, images sized', async () => {
  const titles = new Set();
  const descriptions = new Set();
  for (const page of ['index', ...SUB_PAGES]) {
    const file = page === 'index' ? 'index.html' : `${page}/index.html`;
    const html = await readFile(join(outDir, file), 'utf8');
    const title = html.match(/<title>([^<]*)<\/title>/)?.[1];
    const description = html.match(/<meta name="description" content="([^"]*)"/)?.[1] ?? '';
    assert.ok(title && !titles.has(title), `${page}: unique title (${title})`);
    titles.add(title);
    assert.ok(!descriptions.has(description), `${page}: unique description`);
    descriptions.add(description);
    assert.ok(description.length >= 50 && description.length <= 160, `${page}: description length ${description.length}`);
    if (page === 'index') continue;
    assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1, `${page}: one h1`);
    const main = html.slice(html.indexOf('<main'), html.indexOf('</main>'));
    const text = visibleText(main);
    assert.ok(!text.includes('—'), `${page}: no em dash`);
    assert.ok(!text.includes('→'), `${page}: no arrow glyphs`);
    assert.ok(!BANNED.test(text), `${page}: banned word ${text.match(BANNED)?.[0]}`);
    for (const img of main.match(/<img\b[^>]*>/g) ?? []) {
      assert.ok(/\salt="[^"]+"/.test(img), `${page}: img needs alt: ${img}`);
      assert.ok(/\swidth="\d+"/.test(img) && /\sheight="\d+"/.test(img), `${page}: img needs size: ${img}`);
    }
    for (const video of main.match(/<video\b[^>]*>/g) ?? []) {
      assert.ok(/preload="none"/.test(video) && /poster="/.test(video) && /width="\d+"/.test(video), `${page}: video attrs: ${video}`);
    }
    for (const href of main.match(/href="([^"]*)"/g) ?? []) {
      assert.ok(!/href="\/(?!\/)/.test(href), `${page}: internal links are relative: ${href}`);
    }
  }
});

test('architecture: deployment figures, status, path table, docs links', async () => {
  const html = await readFile(join(outDir, 'architecture/index.html'), 'utf8');
  for (const svg of ['deploy-node.svg', 'deploy-browser.svg', 'architecture.svg']) {
    assert.ok(html.includes(`../assets/img/${svg}`), svg);
    assert.ok(existsSync(join(outDir, 'assets/img', svg)), `${svg} emitted`);
  }
  assert.ok(html.includes('ConflictError'));
  assert.ok(/alpha/.test(html) && /pin exact versions/.test(html), 'status line');
  for (const name of ['Hydranium', 'Model Hub', 'EMF Model Server']) assert.ok(new RegExp(`<th scope="row"><a [^>]*>${name}</a></th>`).test(html), name);
  assert.ok(html.includes('../documentation/hydranium/'));
  assert.ok(!/unified undo/i.test(visibleText(html)));
});

test('ai: CLI commands, GLSP MCP videos and docs, OCX demo', async () => {
  const html = await readFile(join(outDir, 'ai/index.html'), 'utf8');
  assert.ok(html.includes('npx hydranium-cli validate ./workspace'));
  assert.ok(html.includes('--skills hydranium-profiling,langium --agents codex,claude-code'));
  assert.ok(html.includes('npx hydranium-cli check-skills --from server'));
  for (const v of ['mcp-theia', 'mcp-vscode', 'mcp-standalone', 'mcp-browser', 'ocx-autosar']) {
    assert.ok(html.includes(`../assets/video/${v}.mp4`), v);
  }
  assert.ok(html.includes('https://eclipse.dev/glsp/documentation/mcp/'));
  assert.ok(html.includes('https://github.com/eclipse-glsp/glsp-server-node/tree/main/packages/server-mcp'));
  assert.ok(html.includes('id="mcp-arch-title"'), 'GLSP MCP architecture drawn inline');
});

test('migration: mapping table, bridge option, posts', async () => {
  const html = await readFile(join(outDir, 'migration/index.html'), 'utf8');
  for (const row of ['EMF metamodel', 'Xtext', 'Sirius', 'Property', 'RCP workbench', 'Headless']) assert.ok(html.includes(row), row);
  assert.ok(html.includes('EMF Model Server'));
  assert.ok(html.includes('../documentation/modelserver/'));
  assert.ok(html.includes('migrating-eclipse-rcp-applications-and-tools-in-2026'));
  assert.ok(html.includes('../assets/video/ocx-autosar.mp4'));
  assert.ok(!/two toolchains/.test(html), 'no triad on the bridge cost');
});

test('components: one block per component, status line, docs links', async () => {
  const html = await readFile(join(outDir, 'components/index.html'), 'utf8');
  for (const name of ['Hydranium', 'Langium', 'GLSP', 'Theia', 'VS Code', 'JSON Forms', 'Model Hub', 'Model Server']) {
    assert.ok(new RegExp(`<h[23][^>]*>[^<]*${name}`).test(html), `${name} heading`);
  }
  assert.ok(/alpha/.test(html) && /pin exact versions/.test(html), 'status line');
  for (const d of ['hydranium', 'modelhub', 'modelserver']) assert.ok(html.includes(`../documentation/${d}/`), d);
  for (const docs of ['https://langium.org/docs/', 'https://eclipse.dev/glsp/documentation/', 'https://theia-ide.org/docs/', 'https://code.visualstudio.com/api', 'https://jsonforms.io/docs/']) {
    assert.ok(html.includes(`href="${docs}"`), `docs link ${docs}`);
  }
});

test('support: EclipseSource contact, both logos, community links, no em dash', async () => {
  const html = await readFile(join(outDir, 'support/index.html'), 'utf8');
  assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.ok(html.includes('eclipsesource.com/about/contact-us'));
  assert.ok(html.includes('eclipsesource-black.png') && html.includes('eclipsesource-white.png'));
  assert.ok(existsSync(join(outDir, 'assets/img/eclipsesource-black.png')));
  assert.ok(existsSync(join(outDir, 'assets/img/eclipsesource-white.png')));
  assert.match(html, /<source[^>]*eclipsesource-white\.png[^>]*data-theme-variant="dark"/);
  assert.match(html, /<img[^>]*eclipsesource-black\.png[^>]*width="\d+"[^>]*height="\d+"/);
  for (const u of ['emfcloud/discussions', 'emfcloud/issues', 'mailing-list/emfcloud-dev']) assert.ok(html.includes(u), u);
  assert.ok(!visibleText(html).includes('—'));
});

test('nav keys come from the layout, so adding a nav item needs no script change', () => {
  assert.deepEqual(navKeys(LAYOUT).sort(), ['ai', 'architecture', 'components', 'documentation', 'migration', 'support']);
  assert.deepEqual(navKeys('<a{{{current.x-y}}}>{{{current.x-y}}}'), ['x-y']);
});

test('front matter: title and description are required, keys and nav are checked', () => {
  const keys = navKeys(LAYOUT);
  const ok = { title: 'T', description: 'D', nav: 'ai' };
  assert.doesNotThrow(() => validatePageData(ok, 'x.html', keys));
  assert.doesNotThrow(() => validatePageData({ ...ok, nav: 'home' }, 'x.html', keys));
  assert.doesNotThrow(() => validatePageData({ noindex: 'true' }, 'x.html', keys), 'noindex pages need no title');
  assert.throws(() => validatePageData({ description: 'D' }, 'x.html', keys), /x\.html: .*"title"/);
  assert.throws(() => validatePageData({ title: 'T' }, 'x.html', keys), /"description"/);
  assert.throws(() => validatePageData({ ...ok, desciption: 'typo' }, 'x.html', keys), /unknown front matter key "desciption"/);
  assert.throws(() => validatePageData({ ...ok, nav: 'suport' }, 'x.html', keys), /nav "suport"/);
});

test('404.html is flat, noindex, and links to the site with absolute URLs', async () => {
  assert.equal(pageOutPath('404.html'), '404.html');
  assert.equal(pageOutPath('support.html'), 'support/index.html');
  const html = await readFile(join(outDir, '404.html'), 'utf8');
  assert.match(html, /<meta name="robots" content="noindex">/);
  assert.match(html, /href="https:\/\/eclipse\.dev\/emfcloud\/assets\/css\/site\.css"/);
  assert.ok(!(await readFile(join(outDir, 'sitemap.xml'), 'utf8')).includes('404'));
});

test('web manifest names the site and is linked from the layout', async () => {
  const manifest = JSON.parse(await readFile(join(outDir, 'site.webmanifest'), 'utf8'));
  assert.equal(manifest.name, 'EMF Cloud');
  for (const icon of manifest.icons) assert.ok(existsSync(join(outDir, icon.src)), icon.src);
  assert.ok((await readFile(join(outDir, 'index.html'), 'utf8')).includes('rel="manifest" href="./site.webmanifest"'));
});

test('Pagefind UI bundles and unused Hydranium assets are not published', async () => {
  const { outDir: searchDir } = await buildSite({ search: true });
  assert.ok(existsSync(join(searchDir, 'pagefind/pagefind.js')));
  assert.ok(!existsSync(join(searchDir, 'pagefind/pagefind-ui.js')));
});

test('build refuses an output directory that holds the repository', async () => {
  await assert.rejects(build({ outDir: '.' }), /Refusing to build into/);
  await assert.rejects(build({ outDir: join(import.meta.dirname, '../../..') }), /Refusing to build into/);
});
