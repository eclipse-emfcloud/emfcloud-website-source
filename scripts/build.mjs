import { cp, mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, isAbsolute, join, relative, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { copyFonts } from './lib/fonts.mjs';
import { copyMermaid } from './lib/vendor.mjs';
import { parseFrontmatter } from './lib/frontmatter.mjs';
import { canonicalUrl, listFiles, rootPath } from './lib/paths.mjs';
import { renderTemplate } from './lib/render.mjs';
import { includePartials, loadPartials } from './lib/partials.mjs';
import { buildDocs } from './lib/docs.mjs';
import { fetchHydraniumDocs } from './lib/hydranium.mjs';
import { writeRedirects } from './lib/redirects.mjs';
import { writeSitemap } from './lib/seo.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const SRC = join(ROOT, 'src');

export const DEFAULT_SITE_URL = 'https://eclipse.dev/emfcloud/';

// src/pages/foo.html -> foo/index.html; index.html stays; foo/index.html stays.
// 404.html stays flat, because web servers look for exactly that file.
export function pageOutPath(pageRel) {
  if (pageRel === '404.html' || pageRel === 'index.html' || pageRel.endsWith('/index.html')) return pageRel;
  return pageRel.replace(/\.html$/, '') + '/index.html';
}

// Keys of the header entries: the layout reads `current.<key>` once per nav item.
export const navKeys = (layout) => [...new Set([...layout.matchAll(/\bcurrent\.([\w-]+)/g)].map((m) => m[1]))];

const PAGE_KEYS = ['title', 'description', 'nav', 'noindex', 'dev'];

// Front matter of a page in src/pages; throws with the file name on a mistake.
export function validatePageData(data, pageRel, keys) {
  const fail = (msg) => { throw new Error(`src/pages/${pageRel}: ${msg}`); };
  for (const key of Object.keys(data)) {
    if (!PAGE_KEYS.includes(key)) fail(`unknown front matter key "${key}" (known: ${PAGE_KEYS.join(', ')})`);
  }
  if (data.nav !== undefined && data.nav !== 'home' && !keys.includes(data.nav)) {
    fail(`nav "${data.nav}" is not a header entry (known: home, ${keys.join(', ')})`);
  }
  if (data.noindex !== 'true') {
    for (const key of ['title', 'description']) {
      if (!data[key]) fail(`front matter needs "${key}" (or noindex: true). Is the --- or <!--- block closed?`);
    }
  }
}

export function pageTitle(title) {
  return title && title !== 'EMF Cloud' ? `${title} | EMF Cloud` : 'EMF Cloud';
}

// The 404 page is served for any depth, so its links to the site must be absolute.
const rootFor = (outPath, site) => (outPath === '404.html' ? site : rootPath(outPath));

// Template variables for one page. `current.<key>` is ` aria-current="page"` on the active nav entry.
export function pageVars({ data, body, outPath, siteUrl, layout }) {
  const site = siteUrl.endsWith('/') ? siteUrl : siteUrl + '/';
  const vars = {
    title: pageTitle(data.title),
    description: data.description ?? '',
    canonical: canonicalUrl(site, outPath),
    ogImage: site + 'assets/img/og.png',
    robots: data.noindex === 'true' ? '<meta name="robots" content="noindex">' : '',
    root: rootFor(outPath, site),
    // Docs pages skip past the sidebar to the article.
    skipTarget: data.skipTarget ?? 'main',
    content: body,
  };
  for (const key of navKeys(layout)) vars[`current.${key}`] = data.nav === key ? ' aria-current="page"' : '';
  return vars;
}

export async function renderPage({ pageRel, layout, siteUrl, partials = {} }) {
  const source = await readFile(join(SRC, 'pages', pageRel), 'utf8');
  const { data, body: raw } = parseFrontmatter(source);
  validatePageData(data, pageRel, navKeys(layout));
  const outPath = pageOutPath(pageRel);
  const site = siteUrl.endsWith('/') ? siteUrl : siteUrl + '/';
  const body = includePartials(raw, partials, { root: rootFor(outPath, site) });
  const info = {
    outPath,
    title: data.title ?? '',
    description: data.description ?? '',
    noindex: data.noindex === 'true',
    devOnly: data.dev === 'true',
  };
  const html = renderTemplate(layout, pageVars({ data, body, outPath, siteUrl, layout }));
  return { info, html };
}

async function buildPages({ outDir, siteUrl, layout, partials, dev }) {
  const pages = [];
  for (const pageRel of (await listFiles(join(SRC, 'pages'), (f) => f.endsWith('.html')))) {
    const { info, html } = await renderPage({ pageRel, layout, siteUrl, partials });
    if (info.devOnly && !dev) continue;
    const target = join(outDir, info.outPath);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, html);
    pages.push(info);
  }
  return pages;
}

async function copyAssets(outDir) {
  const assets = join(SRC, 'assets');
  if (existsSync(assets)) await cp(assets, join(outDir, 'assets'), { recursive: true });
  await copyFonts(join(outDir, 'assets', 'fonts'));
  await copyMermaid(join(outDir, 'assets', 'vendor', 'mermaid'));
  // Browsers probe /favicon.ico; the rest of the icons are linked from assets/img/.
  await cp(join(assets, 'img', 'favicon.ico'), join(outDir, 'favicon.ico'));
  await cp(join(SRC, 'site.webmanifest'), join(outDir, 'site.webmanifest'));
}

export async function readHydraniumRef() {
  return (await readFile(join(ROOT, 'hydranium.ref'), 'utf8')).trim();
}

// Pagefind index over the docs, written to <outDir>/pagefind/.
export async function indexSearch(outDir) {
  const pagefind = await import('pagefind');
  try {
    const { index, errors } = await pagefind.createIndex({});
    if (errors.length) throw new Error(`Pagefind: ${errors.join('; ')}`);
    const added = await index.addDirectory({ path: outDir, glob: 'documentation/**/*.html' });
    if (added.errors.length) throw new Error(`Pagefind: ${added.errors.join('; ')}`);
    const written = await index.writeFiles({ outputPath: join(outDir, 'pagefind') });
    if (written.errors.length) throw new Error(`Pagefind: ${written.errors.join('; ')}`);
    // docs-search.js talks to pagefind.js directly; the ready-made UI bundles are never loaded.
    for (const f of ['pagefind-ui', 'pagefind-component-ui', 'pagefind-modular-ui', 'pagefind-highlight']) {
      for (const ext of ['js', 'css']) await rm(join(outDir, 'pagefind', `${f}.${ext}`), { force: true });
    }
    return added.page_count;
  } finally {
    await pagefind.close();
  }
}

/**
 * Build the site into outDir. Returns { pages: PageInfo[] } (all HTML pages, docs included).
 * hydraniumDocsDir: a local Hydranium docs/ directory (tests, offline); otherwise the docs
 * are fetched at hydraniumRef (default: hydranium.ref). search: also write the Pagefind index.
 * dev: also build pages marked `dev: true` (the style guide); defaults to SITE_DEV=1.
 */
export async function build({
  outDir = join(ROOT, 'public'), siteUrl = DEFAULT_SITE_URL, hydraniumDocsDir, hydraniumRef, search = false,
  dev = process.env.SITE_DEV === '1',
} = {}) {
  outDir = resolve(ROOT, outDir);
  const up = relative(outDir, ROOT);
  if (!up.startsWith('..') && !isAbsolute(up)) {
    throw new Error(`Refusing to build into ${outDir}: the output directory is deleted first and must not be the repository or a parent of it.`);
  }
  const ref = hydraniumRef ?? (await readHydraniumRef());
  const docsDir = hydraniumDocsDir ?? (await fetchHydraniumDocs(ref, join(ROOT, '.cache', 'hydranium')));
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  await copyAssets(outDir);
  const layout = await readFile(join(SRC, 'layouts', 'base.html'), 'utf8');
  const partials = await loadPartials(join(SRC, 'partials'));
  const pages = await buildPages({ outDir, siteUrl, layout, partials, dev });
  const renderShell = ({ data, body, outPath }) => renderTemplate(layout, pageVars({ data, body, outPath, siteUrl, layout }));
  pages.push(...(await buildDocs({ srcDir: SRC, outDir, hydraniumDocsDir: docsDir, ref, partials, renderShell })));
  pages.push(...(await writeRedirects(outDir)));
  await writeSitemap(outDir, pages, siteUrl);
  const searchPages = search ? await indexSearch(outDir) : 0;
  return { pages, searchPages };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  try {
    const { pages, searchPages } = await build({ search: true });
    console.log(`Built ${pages.length} page(s) into public/, ${searchPages} file(s) passed to the search indexer`);
  } catch (e) {
    console.error(`Build failed: ${e.message}`);
    process.exit(1);
  }
}
