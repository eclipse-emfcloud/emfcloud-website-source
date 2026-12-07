import test from 'node:test';
import assert from 'node:assert/strict';
import { cp, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { buildNav, rewriteDocLink } from '../lib/hydranium.mjs';
import { CODE_THEMES, renderMarkdown, withStatusNote } from '../lib/docs.mjs';
import { includePartials } from '../lib/partials.mjs';
import { buildDocs } from '../lib/docs.mjs';
import { buildSite, FIXTURE, tempDir } from './helpers.mjs';

// Test-wide setup stays above the first test(): the runner starts tests while the file is still loading.
// One build with the fixture docs, shared by the tests below.
const fixtureBuild = await buildSite({ hydraniumRef: 'abc' });
const buildWithFixture = async () => fixtureBuild;

// A minimal src tree with one doc set, for the nav.json consistency checks.
const navSrc = await tempDir('emfcloud-nav-');
const navOut = await tempDir('emfcloud-nav-out-');


test('rewriteDocLink: outside published dirs goes to GitHub at the ref', () => {
  assert.equal(
    rewriteDocLink('../../packages/core/README.md', 'guides/a.md', 'abc'),
    'https://github.com/eclipse-emfcloud/hydranium/blob/abc/packages/core/README.md'
  );
  assert.equal(
    rewriteDocLink('../contributing/testing.md', 'adopting/getting-started.md', 'abc'),
    'https://github.com/eclipse-emfcloud/hydranium/blob/abc/docs/contributing/testing.md'
  );
  assert.equal(
    rewriteDocLink('../examples/bookstore/README.md', 'ADOPTING.md', 'abc'),
    'https://github.com/eclipse-emfcloud/hydranium/blob/abc/examples/bookstore/README.md'
  );
});

test('rewriteDocLink: published Markdown becomes a relative page URL', () => {
  assert.equal(rewriteDocLink('../concepts/how-it-works.md#x', 'guides/a.md', 'abc'), '../../concepts/how-it-works/#x');
  assert.equal(rewriteDocLink('status.md', 'adopting/getting-started.md', 'abc'), '../status/');
  assert.equal(rewriteDocLink('adopting/getting-started.md', 'ADOPTING.md', 'abc'), 'adopting/getting-started/');
  assert.equal(rewriteDocLink('../ADOPTING.md', 'guides/a.md', 'abc'), '../../');
  assert.equal(rewriteDocLink('../img/architecture.svg', 'concepts/how-it-works.md', 'abc'), '../../img/architecture.svg');
});

test('rewriteDocLink: external links and fragments unchanged', () => {
  assert.equal(rewriteDocLink('https://example.com/a.md', 'guides/a.md', 'abc'), 'https://example.com/a.md');
  assert.equal(rewriteDocLink('#steps', 'guides/a.md', 'abc'), '#steps');
  assert.equal(rewriteDocLink('mailto:x@y', 'guides/a.md', 'abc'), 'mailto:x@y');
});

test('buildNav keeps ADOPTING.md link order, groups by directory, drops duplicates and outside links', async () => {
  const nav = buildNav(await readFile(join(FIXTURE, 'ADOPTING.md'), 'utf8'));
  assert.deepEqual(nav.map((g) => g.title), ['Adopting', 'Concepts', 'Guides']);
  assert.deepEqual(nav[0].items.map((i) => i.file), ['adopting/getting-started.md', 'adopting/status.md']);
  assert.deepEqual(nav[0].items.map((i) => i.title), ['Getting started', 'Status and limitations']);
  assert.deepEqual(nav[1].items.map((i) => i.file), ['concepts/how-it-works.md']);
  assert.deepEqual(nav[2].items.map((i) => i.file), ['guides/add-validation-check.md', 'guides/coding-agent-skills.md']);
});

test('renderMarkdown: title, toc with h2/h3 ids, dual-theme code, wrapped tables', async () => {
  const md = '# Title\n\nText.\n\n## First part\n\n### A sub: part\n\n## First part\n\n```ts\nconst a = 1;\n```\n\n| a | b |\n|---|---|\n| 1 | 2 |\n';
  const { html, toc, title } = await renderMarkdown(md);
  assert.equal(title, 'Title');
  assert.deepEqual(toc, [
    { id: 'first-part', text: 'First part', level: 2 },
    { id: 'a-sub-part', text: 'A sub: part', level: 3 },
    { id: 'first-part-1', text: 'First part', level: 2 },
  ]);
  assert.ok(html.includes('<h2 id="first-part">'));
  assert.ok(html.includes('<h3 id="a-sub-part">'));
  assert.ok(html.includes('--shiki-light:') && html.includes('--shiki-dark:'), 'dual theme variables');
  assert.ok(html.includes('<div class="code-block">'));
  assert.ok(/<div class="table-scroll"[^>]*>\s*<table>/.test(html));
});

test('renderMarkdown: a Mermaid fence is a source block marked for diagrams.js', async () => {
  const { html } = await renderMarkdown('```mermaid\nsequenceDiagram\n    A->>B: x < y\n```\n');
  assert.ok(html.includes('<div class="code-block" data-mermaid>'));
  assert.ok(html.includes('Mermaid diagram source'));
  assert.ok(/A-(>|&gt;)(>|&gt;)B: x (&lt;|&#x3C;) y/.test(html), 'source kept, < escaped');
  const { html: ts } = await renderMarkdown('```ts\nconst a = 1;\n```\n');
  assert.ok(!ts.includes('data-mermaid'));
});

test('renderMarkdown: rewrites links and images through the given functions', async () => {
  const { html } = await renderMarkdown('[a](x.md) ![b](y.png)', {
    rewriteLink: (h) => 'L:' + h,
    rewriteImage: (s) => ({ src: 'I:' + s, width: 10, height: 5 }),
  });
  assert.ok(html.includes('href="L:x.md"'));
  assert.ok(html.includes('src="I:y.png"') && html.includes('width="10"') && html.includes('height="5"'));
  assert.ok(html.includes('alt="b"'));
});

// WCAG relative luminance contrast.
function contrast(a, b) {
  const lum = (hex) => {
    const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test('code token colors pass AA on the code surface in both themes', async () => {
  const samples = [
    '```ts\n// comment\nimport { a } from "b";\n@injectable()\nexport class X<T> extends Y { private readonly n = 1; async f(): Promise<void> { return this.g(`t${1}`, /re/g, true); } }\n```',
    '```bash\n# comment\nnpx @hydranium/cli init --name "x" && npm run build -w a $HOME\n```',
    '```json\n{ "a": 1, "b": [true, null, "s"] }\n```',
    '```jsonc\n// c\n{ "a": 1 }\n```',
    '```\nplain\n```',
  ].join('\n\n');
  const { html } = await renderMarkdown(samples);
  const light = new Set([...html.matchAll(/--shiki-light:(#[0-9a-fA-F]{6})/g)].map((m) => m[1].toLowerCase()));
  const dark = new Set([...html.matchAll(/--shiki-dark:(#[0-9a-fA-F]{6})/g)].map((m) => m[1].toLowerCase()));
  assert.ok(light.size > 4 && dark.size > 4);
  for (const c of light) assert.ok(contrast(c, '#ffffff') >= 4.5, `${CODE_THEMES.light} ${c} on #FFFFFF: ${contrast(c, '#ffffff').toFixed(2)}`);
  for (const c of dark) assert.ok(contrast(c, '#16202f') >= 4.5, `${CODE_THEMES.dark} ${c} on #16202F: ${contrast(c, '#16202f').toFixed(2)}`);
});

test('includePartials resolves markers, renders {{root}}, rejects unknown names', () => {
  const partials = { 'path-decision': '<a href="{{root}}x/">x</a>' };
  assert.equal(includePartials('<p>a</p>\n<!-- include: path-decision -->\n', partials, { root: '../' }), '<p>a</p>\n<a href="../x/">x</a>\n');
  assert.equal(includePartials('<p>none</p>', partials, { root: './' }), '<p>none</p>');
  assert.throws(() => includePartials('<!-- include: nope -->', partials, { root: './' }), /nope/);
});

test('docs build: pages emitted, contributing docs never emitted, pages listed', async () => {
  const { outDir, pages } = await buildWithFixture();
  for (const p of [
    'documentation/index.html',
    'documentation/hydranium/index.html',
    'documentation/hydranium/adopting/getting-started/index.html',
    'documentation/hydranium/concepts/how-it-works/index.html',
    'documentation/hydranium/guides/add-validation-check/index.html',
    'documentation/hydranium/img/arch.svg',
    'documentation/modelhub/index.html',
    'documentation/modelserver/index.html',
  ]) assert.ok(existsSync(join(outDir, p)), p);
  assert.ok(!existsSync(join(outDir, 'documentation/hydranium/contributing')));
  const out = pages.map((p) => p.outPath);
  assert.ok(out.includes('documentation/hydranium/concepts/how-it-works/index.html'));
  assert.ok(out.includes('documentation/modelhub/index.html'));
  assert.ok(!out.some((p) => p.includes('contributing')));
  const page = pages.find((p) => p.outPath === 'documentation/hydranium/concepts/how-it-works/index.html');
  assert.ok(page.title.includes('How it works'));
});

test('docs pages load diagrams.js, and the build ships Mermaid with every chunk its entry imports', async () => {
  const { outDir } = await buildWithFixture();
  const how = await readFile(join(outDir, 'documentation/hydranium/concepts/how-it-works/index.html'), 'utf8');
  assert.ok(how.includes('<div class="code-block" data-mermaid>'), 'fixture diagram marked');
  assert.ok(how.includes('<script type="module" src="../../../../assets/js/diagrams.js"></script>'));
  // Every relative import in every shipped file resolves, and all of them are .js
  // (servers do not all send a JavaScript MIME type for .mjs).
  const vendor = join(outDir, 'assets/vendor/mermaid');
  const files = ['mermaid.esm.min.js', ...(await readdir(join(vendor, 'chunks/mermaid.esm.min'))).map((f) => `chunks/mermaid.esm.min/${f}`)];
  let imports = 0;
  for (const f of files) {
    assert.ok(f.endsWith('.js'), f);
    const code = await readFile(join(vendor, f), 'utf8');
    for (const [, spec] of code.matchAll(/(?:\bfrom|\bimport)\s*\(?"(\.\/[\w./-]+)"/g)) {
      imports++;
      assert.ok(spec.endsWith('.js') && existsSync(join(vendor, dirname(f), spec)), `${f} imports ${spec}`);
    }
  }
  assert.ok(imports > 0);
  assert.ok(existsSync(join(vendor, 'LICENSE')));
  const diagramsJs = await readFile(join(outDir, 'assets/js/diagrams.js'), 'utf8');
  const entry = diagramsJs.match(/import\('([^']+)'\)/)[1];
  assert.ok(existsSync(join(outDir, 'assets/js', entry)), `diagrams.js imports ${entry}, which the build ships`);
});

test('docs page: layout, status note, edit link, toc, search, rewritten links', async () => {
  const { outDir } = await buildWithFixture();
  const html = await readFile(join(outDir, 'documentation/hydranium/adopting/getting-started/index.html'), 'utf8');
  assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
  assert.ok(html.includes('<title>Getting started | Hydranium | EMF Cloud</title>'));
  assert.ok(html.includes('aria-current="page"'), 'current docs nav entry');
  assert.ok(/class="[^"]*docs-status/.test(html), 'Hydranium status note');
  assert.ok(/alpha/i.test(html) && /pin exact versions/i.test(html));
  assert.ok(html.includes('href="https://github.com/eclipse-emfcloud/hydranium/edit/main/docs/adopting/getting-started.md"'));
  assert.ok(html.includes('href="../../concepts/how-it-works/#heads"'));
  assert.ok(html.includes('href="https://github.com/eclipse-emfcloud/hydranium/blob/abc/docs/contributing/testing.md"'));
  assert.ok(html.includes('data-pagefind-body'));
  assert.ok(html.includes('<a class="skip-link" href="#content">') && /<article class="docs-main" id="content"/.test(html), 'skip link passes the sidebar');
  assert.ok(html.includes('assets/js/docs-search.js'));
  assert.ok(html.includes('href="../../../../assets/css/site.css"'));
  const how = await readFile(join(outDir, 'documentation/hydranium/concepts/how-it-works/index.html'), 'utf8');
  assert.ok(/<img [^>]*src="\.\.\/\.\.\/img\/arch\.svg"[^>]*width="200"[^>]*height="100"/.test(how), 'image rewritten and sized');
  assert.ok(how.includes('class="docs-toc"') && how.includes('href="#data-head"'));
  assert.ok(/<\/h1>\n<p class="callout[^]*?<\/p>\n+<details class="docs-toc-inline"/.test(how), 'inline TOC after the status note');
});

test('own docs: no Hydranium status note, edit link to this repo, no Hugo shortcodes', async () => {
  const { outDir, pages } = await buildWithFixture();
  for (const p of pages.filter((x) => /^documentation\/(modelhub|modelserver)\//.test(x.outPath))) {
    const html = await readFile(join(outDir, p.outPath), 'utf8');
    assert.ok(!/class="[^"]*docs-status/.test(html), p.outPath);
    assert.ok(html.includes('https://github.com/eclipse-emfcloud/emfcloud-website-source/edit/master/src/docs/'), p.outPath);
    assert.ok(!html.includes('{{<') && !html.includes('relref'), p.outPath);
    assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1, p.outPath);
    for (const img of html.match(/<img\b[^>]*>/g) ?? []) assert.ok(/\salt="[^"]+"/.test(img) || img.includes('role="presentation"'), img);
  }
});

test('path decision partial: same table on home, architecture and docs index', async () => {
  const { outDir } = await buildWithFixture();
  const partial = (await readFile(join(import.meta.dirname, '../../src/partials/path-decision.html'), 'utf8')).trim();
  for (const [f, root] of [['index.html', './'], ['architecture/index.html', '../'], ['documentation/index.html', '../']]) {
    const html = await readFile(join(outDir, f), 'utf8');
    assert.ok(html.includes(includePartials('<!-- include: path-decision -->', { 'path-decision': partial }, { root })), f);
    assert.ok(!html.includes('<!-- include:'), f);
    for (const d of ['hydranium', 'modelhub', 'modelserver']) assert.ok(html.includes(`<a href="${root}documentation/${d}/">`), `${f}: ${d} link`);
  }
});

test('Get started links point to the Hydranium getting-started page', async () => {
  const { outDir } = await buildWithFixture();
  const home = await readFile(join(outDir, 'index.html'), 'utf8');
  const btn = home.match(/<a [^>]*>Get started<\/a>/)?.[0] ?? '';
  assert.ok(btn.includes('href="documentation/hydranium/adopting/getting-started/"'), btn);
});

test('status note follows the h1, or leads when there is none', () => {
  const after = withStatusNote('<h1 id="a">A</h1>\n<p>x</p>', 'documentation/hydranium/guides/a/index.html');
  assert.ok(/^<h1 id="a">A<\/h1>\n<p class="callout callout--warning docs-status"/.test(after));
  assert.ok(after.includes('href="../../adopting/status/"'));
  assert.ok(withStatusNote('<p>x</p>', 'documentation/hydranium/guides/a/index.html').startsWith('<p class="callout'));
  assert.match(after, /alpha/i);
  assert.match(after, /still changes between releases/);
  assert.match(after, /pin exact versions/);
});

test('search box: no aria-expanded without combobox role, results announced in a live region', async () => {
  const layout = await readFile(join(import.meta.dirname, '../../src/layouts/docs.html'), 'utf8');
  const js = await readFile(join(import.meta.dirname, '../../src/assets/js/docs-search.js'), 'utf8');
  assert.ok(!/aria-expanded/.test(layout + js) || /role="combobox"/.test(layout));
  assert.ok(/id="docs-search-status"[^>]*aria-live="polite"/.test(layout));
});

test('own docs: a page missing from nav.json, or a nav entry without a file, fails the build', async () => {
  await mkdir(join(navSrc, 'layouts'));
  await mkdir(join(navSrc, 'docs/set'), { recursive: true });
  await cp(join(import.meta.dirname, '../../src/layouts/docs.html'), join(navSrc, 'layouts/docs.html'));
  const nav = (...files) => writeFile(join(navSrc, 'docs/nav.json'), JSON.stringify({ set: { title: 'Set', pages: files.map((file) => ({ file, title: file })) } }));
  const run = () => buildDocs({ srcDir: navSrc, outDir: navOut, hydraniumDocsDir: FIXTURE, ref: 'abc', partials: {}, renderShell: ({ body }) => body });
  await writeFile(join(navSrc, 'docs/set/index.md'), '# A\n\ntext\n');
  await writeFile(join(navSrc, 'docs/set/extra.md'), '# B\n\ntext\n');
  await nav('set/index.md');
  await assert.rejects(run, /set\/extra\.md is not listed in src\/docs\/nav\.json/);
  await nav('set/index.md', 'set/extra.md', 'set/gone.md');
  await assert.rejects(run, /lists set\/gone\.md, but .* does not exist/);
  await nav('set/index.md', 'set/extra.md');
  assert.ok((await run()).length > 0);
});
