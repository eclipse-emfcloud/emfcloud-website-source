// Markdown docs: rendering (markdown-it + Shiki) and the documentation section of the site.
import { copyFile, mkdir, readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { dirname, join, posix } from 'node:path';
import MarkdownIt from 'markdown-it';
import { bundledLanguages, bundledLanguagesInfo, createHighlighter } from 'shiki';
import { parseFrontmatter } from './frontmatter.mjs';
import { isExternalUrl, listFiles, relativeHref, rootPath } from './paths.mjs';
import { escapeHtml, renderTemplate } from './render.mjs';
import { includePartials } from './partials.mjs';
import {
  ASSET_DIRS, HYDRANIUM_REPO, buildNav, docOutPath, isPublishedPage, rewriteDocLink,
} from './hydranium.mjs';

// The *-default GitHub themes: every token color passes 4.5:1 on the code surface
// (#FFFFFF light, #16202F dark). The older github-light/github-dark do not.
export const CODE_THEMES = { light: 'github-light-default', dark: 'github-dark-default' };
// Labels for fences that are not highlighted. A Mermaid block is also marked with
// data-mermaid: assets/js/diagrams.js draws it in the browser and keeps the source as fallback.
const SOURCE_ONLY = { mermaid: 'Mermaid diagram source' };
// Title bar label per fence language (id or alias), e.g. ts -> TypeScript. The bar
// also holds the copy button, so it never covers the first line of code.
const LANGUAGE_NAMES = Object.fromEntries([
  ...bundledLanguagesInfo.flatMap((l) => [l.id, ...(l.aliases ?? [])].map((k) => [k, l.name])),
  ['langium', 'Langium'],
]);

let highlighterPromise;
function highlighter() {
  highlighterPromise ??= createHighlighter({ themes: Object.values(CODE_THEMES), langs: [] });
  return highlighterPromise;
}

// GitHub-style heading slug, so anchors written against GitHub keep working.
export function slugify(text) {
  return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, '').replace(/\s/g, '-');
}

const inlineText = (token) =>
  (token.children ?? []).filter((t) => t.type === 'text' || t.type === 'code_inline').map((t) => t.content).join('');

function codeBlock(hl, code, info) {
  let lang = (info || '').trim().split(/\s+/)[0].toLowerCase();
  const label = SOURCE_ONLY[lang] ?? (lang && lang !== 'text' ? LANGUAGE_NAMES[lang] ?? lang : '');
  const marker = lang === 'mermaid' ? ' data-mermaid' : '';
  if (!lang || SOURCE_ONLY[lang] || !hl.getLoadedLanguages().includes(lang)) lang = 'text';
  const pre = hl.codeToHtml(code.replace(/\n$/, ''), { lang, themes: CODE_THEMES, defaultColor: false });
  const title = label ? `<p class="code-block__title">${escapeHtml(label)}</p>` : '';
  return `<div class="code-block"${marker}>${title}${pre}</div>\n`;
}

/**
 * Render Markdown to HTML.
 * options.rewriteLink(href) -> href; options.rewriteImage(src) -> { src, width?, height? }.
 * Returns { html, toc: [{ id, text, level }] (h2, h3), title (first h1) }.
 */
export async function renderMarkdown(source, { rewriteLink = (h) => h, rewriteImage = (s) => ({ src: s }) } = {}) {
  const hl = await highlighter();
  const md = new MarkdownIt({ html: true });
  const tokens = md.parse(source, {});

  for (const t of tokens) {
    const lang = t.type === 'fence' && t.info.trim().split(/\s+/)[0].toLowerCase();
    if (lang && Object.hasOwn(bundledLanguages, lang) && !hl.getLoadedLanguages().includes(lang)) await hl.loadLanguage(lang);
  }

  const toc = [];
  const used = new Map();
  let title = '';
  let lastHeading = '';
  tokens.forEach((t, i) => {
    if (t.type === 'heading_open') {
      const text = inlineText(tokens[i + 1]).trim();
      const base = slugify(text);
      const n = used.get(base) ?? 0;
      used.set(base, n + 1);
      const id = n ? `${base}-${n}` : base;
      t.attrSet('id', id);
      const level = Number(t.tag.slice(1));
      if (level === 1 && !title) title = text;
      if (level === 2 || level === 3) toc.push({ id, text, level });
      lastHeading = text;
    } else if (t.type === 'table_open') {
      t.meta = { label: lastHeading || title || 'Table' };
    }
  });

  const rules = md.renderer.rules;
  rules.fence = (toks, idx) => codeBlock(hl, toks[idx].content, toks[idx].info);
  rules.code_block = (toks, idx) => codeBlock(hl, toks[idx].content, '');
  const linkOpen = rules.link_open ?? ((toks, idx, opts, env, self) => self.renderToken(toks, idx, opts));
  rules.link_open = (toks, idx, opts, env, self) => {
    toks[idx].attrSet('href', rewriteLink(toks[idx].attrGet('href')));
    return linkOpen(toks, idx, opts, env, self);
  };
  rules.image = (toks, idx, opts, env, self) => {
    const t = toks[idx];
    const img = rewriteImage(t.attrGet('src'));
    const alt = self.renderInlineAsText(t.children, opts, env);
    const size = img.width && img.height ? ` width="${img.width}" height="${img.height}"` : '';
    const titleAttr = t.attrGet('title') ? ` title="${escapeHtml(t.attrGet('title'))}"` : '';
    return `<img src="${escapeHtml(img.src)}" alt="${escapeHtml(alt)}"${size}${titleAttr} loading="lazy" decoding="async">`;
  };
  rules.table_open = (toks, idx) =>
    `<div class="table-scroll" tabindex="0" role="region" aria-label="${escapeHtml(toks[idx].meta.label)}">\n<table>\n`;
  rules.table_close = () => '</table>\n</div>\n';

  return { html: md.renderer.render(tokens, md.options, {}), toc, title };
}

// Intrinsic size of a PNG, GIF or SVG (for width/height attributes), or null.
export async function imageSize(file) {
  if (!existsSync(file)) return null;
  const buf = await readFile(file);
  if (buf.subarray(1, 4).toString() === 'PNG') return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
  if (buf.subarray(0, 3).toString() === 'GIF') return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
  if (file.endsWith('.svg')) {
    const head = buf.subarray(0, 4096).toString();
    const svg = head.match(/<svg\b[^>]*>/)?.[0] ?? '';
    const w = svg.match(/\swidth="([\d.]+)(px)?"/)?.[1];
    const h = svg.match(/\sheight="([\d.]+)(px)?"/)?.[1];
    if (w && h) return { width: Math.round(w), height: Math.round(h) };
    const vb = svg.match(/viewBox="[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)"/);
    if (vb) return { width: Math.round(vb[1]), height: Math.round(vb[2]) };
  }
  return null;
}

// Sizes of the relative images a Markdown source references: Map(src -> {width, height}).
async function imageSizes(source, resolveFile) {
  const sizes = new Map();
  for (const [, src] of source.matchAll(/!\[[^\]]*\]\(([^)\s]+)/g)) {
    if (!isExternal(src)) sizes.set(src, await imageSize(resolveFile(src)));
  }
  return sizes;
}

// First paragraph as plain text, for the meta description.
export function describe(html, max = 160) {
  const p = html.match(/<p>([\s\S]*?)<\/p>/)?.[1] ?? '';
  const text = p.replace(/<[^>]+>/g, '').replace(/&quot;/g, '"').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/\s+/g, ' ').trim();
  if (text.length <= max) return text;
  return text.slice(0, text.lastIndexOf(' ', max - 1)).replace(/[,;:.]$/, '') + '…';
}

const isExternal = (href) => !href || href.startsWith('#') || isExternalUrl(href);

// Own docs (src/docs): relative links are written against the source tree, root links against the site.
//   other.md, ../modelserver/index.md#x -> page URL; ../../assets/img/docs/a.png -> asset;
//   /support/ -> relative link to that site page.
export function rewriteOwnLink(href, fromFile, outPath) {
  if (isExternal(href)) return href;
  const cut = href.search(/[#?]/);
  const path = cut < 0 ? href : href.slice(0, cut);
  const suffix = cut < 0 ? '' : href.slice(cut);
  if (!path) return href;
  let target;
  if (path.startsWith('/')) {
    target = path.slice(1);
    if (target === '' || target.endsWith('/')) target += 'index.html';
  } else {
    const src = posix.normalize(posix.join('docs', posix.dirname(fromFile), path));
    if (src.startsWith('docs/') && src.endsWith('.md')) target = ownOutPath(src.slice(5));
    else if (src.startsWith('assets/')) target = src;
    else throw new Error(`${fromFile}: link outside src/docs and src/assets: ${href}`);
  }
  return relativeHref(outPath, target + suffix);
}

// src/docs/<file>.md -> output path
export function ownOutPath(file) {
  const base = 'documentation/' + file.replace(/\.md$/, '');
  return (base.endsWith('/index') || base === 'documentation/index' ? base.slice(0, -'index'.length) : base + '/') + 'index.html';
}

const OWN_EDIT = 'https://github.com/eclipse-emfcloud/emfcloud-website-source/edit/master/src/docs/';
const HY_BASE = 'documentation/hydranium/';

function navLink(href, text, current) {
  return `<a href="${escapeHtml(href)}"${current ? ' aria-current="page"' : ''}>${escapeHtml(text)}</a>`;
}

// Sidebar: the doc sets; the current set expands to its pages.
function renderNav({ sets, currentSet, outPath }) {
  const rel = (to) => relativeHref(outPath, to);
  const items = [`<li>${navLink(rel('documentation/index.html'), 'Overview', outPath === 'documentation/index.html')}</li>`];
  for (const set of sets) {
    let sub = '';
    if (set.key === currentSet) {
      sub = set.groups.map((g, n) => {
        const lis = g.items.map((i) => `<li>${navLink(rel(i.outPath), i.title, i.outPath === outPath)}</li>`).join('');
        if (!g.title) return `<ul>${lis}</ul>`;
        const id = `docs-nav-group-${n}`;
        return `<p class="docs-nav__group" id="${id}">${escapeHtml(g.title)}</p><ul aria-labelledby="${id}">${lis}</ul>`;
      }).join('');
      sub = `<div class="docs-nav__pages">${sub}</div>`;
    }
    const cls = set.key === currentSet ? ' class="is-current-set"' : '';
    items.push(`<li${cls}>${navLink(rel(set.outPath), set.title, set.outPath === outPath)}${sub}</li>`);
  }
  return `<nav class="docs-nav" id="docs-nav" aria-label="Documentation"><ul class="docs-nav__sets">${items.join('')}</ul></nav>`;
}

const tocItems = (toc) =>
  toc.map((t) => `<li class="docs-toc__l${t.level}"><a href="#${escapeHtml(t.id)}">${escapeHtml(t.text)}</a></li>`).join('');

function renderToc(toc) {
  if (toc.length < 2) return '';
  return `<nav class="docs-toc" aria-labelledby="docs-toc-title"><p class="docs-toc__title" id="docs-toc-title">On this page</p><ul>${tocItems(toc)}</ul></nav>`;
}

// The same list under the title, folded, for screens without the TOC column.
function renderInlineToc(toc) {
  if (toc.length < 2) return '';
  return `<details class="docs-toc-inline" data-pagefind-ignore><summary>On this page</summary><nav aria-label="On this page"><ul>${tocItems(toc)}</ul></nav></details>\n`;
}

// Insert a snippet after the page's h1, or first when it has none.
function afterTitle(html, snippet) {
  return html.includes('</h1>') ? html.replace('</h1>', '</h1>\n' + snippet) : snippet + html;
}

function statusNote(outPath) {
  const href = relativeHref(outPath, HY_BASE + 'adopting/status/index.html');
  return `<p class="callout callout--warning docs-status" data-pagefind-ignore><span class="callout__title">Alpha.</span> The Hydranium API still changes between releases, so pin exact versions. <a href="${href}">Status and limitations</a></p>\n`;
}

// Hydranium status note after the h1, or first when a page has no h1.
export function withStatusNote(html, outPath) {
  return afterTitle(html, statusNote(outPath));
}

const listMarkdown = (dir, base = '') => listFiles(dir, (f) => f.endsWith('.md'), base);

/**
 * Render documentation/: the docs index and Model Hub / Model Server docs from src/docs,
 * and the Hydranium docs from `hydraniumDocsDir` (a checkout of the repo's docs/ at `ref`).
 * `renderShell({ data, body, outPath })` wraps a body in the site layout. Returns PageInfo[].
 */
export async function buildDocs({ srcDir, outDir, hydraniumDocsDir, ref, partials, renderShell }) {
  const layout = await readFile(join(srcDir, 'layouts', 'docs.html'), 'utf8');
  const ownNav = JSON.parse(await readFile(join(srcDir, 'docs', 'nav.json'), 'utf8'));
  const adopting = await readFile(join(hydraniumDocsDir, 'ADOPTING.md'), 'utf8');

  // Hydranium: every published page, in ADOPTING.md order; pages it does not link go last.
  const hyNav = buildNav(adopting);
  const linked = new Set(hyNav.flatMap((g) => g.items.map((i) => i.file)));
  for (const g of hyNav) {
    for (const file of await listMarkdown(join(hydraniumDocsDir, g.dir), g.dir)) {
      if (!linked.has(file)) g.items.push({ title: null, file });
    }
  }
  const hyFiles = ['ADOPTING.md', ...hyNav.flatMap((g) => g.items.map((i) => i.file))].filter(isPublishedPage);

  // Every own docs page must be in nav.json, and every nav.json entry must exist.
  const ownFiles = await listMarkdown(join(srcDir, 'docs'));
  const listed = Object.values(ownNav).flatMap((s) => s.pages.map((p) => p.file));
  for (const file of ownFiles.filter((f) => f.includes('/') && !listed.includes(f))) {
    throw new Error(`src/docs/${file} is not listed in src/docs/nav.json, so it would have no sidebar entry. Add it there.`);
  }
  for (const file of listed.filter((f) => !ownFiles.includes(f))) {
    throw new Error(`src/docs/nav.json lists ${file}, but src/docs/${file} does not exist.`);
  }

  const docs = [];
  for (const file of hyFiles) {
    const source = await readFile(join(hydraniumDocsDir, file), 'utf8');
    const sizes = await imageSizes(source, (src) => join(hydraniumDocsDir, posix.dirname(file), src));
    const render = await renderMarkdown(source, {
      rewriteLink: (h) => rewriteDocLink(h, file, ref),
      rewriteImage: (s) => ({ src: rewriteDocLink(s, file, ref), ...sizes.get(s) }),
    });
    docs.push({
      kind: 'hydranium',
      file,
      outPath: HY_BASE + docOutPath(file),
      render,
      set: 'hydranium',
      pageTitle: /hydranium/i.test(render.title) ? render.title : `${render.title} | Hydranium`,
      editUrl: `${HYDRANIUM_REPO}/edit/main/docs/${file}`,
    });
  }
  const titleOf = (file) => docs.find((d) => d.file === file)?.render.title ?? file;

  // Own docs (src/docs)
  for (const file of ownFiles) {
    const { data, body } = parseFrontmatter(await readFile(join(srcDir, 'docs', file), 'utf8'));
    const outPath = ownOutPath(file);
    const sizes = await imageSizes(body, (src) => join(srcDir, 'docs', posix.dirname(file), src));
    const render = await renderMarkdown(body, {
      rewriteLink: (h) => rewriteOwnLink(h, file, outPath),
      rewriteImage: (s) => ({ src: rewriteOwnLink(s, file, outPath), ...sizes.get(s) }),
    });
    const setKey = file.includes('/') ? file.split('/')[0] : null;
    const set = setKey && ownNav[setKey];
    const pageTitle = data.title ?? (set && !render.title.includes(set.title) ? `${render.title} | ${set.title}` : render.title);
    docs.push({ kind: 'own', file, outPath, render, data, set: setKey, pageTitle, editUrl: OWN_EDIT + file });
  }

  const sets = [
    {
      key: 'hydranium', title: 'Hydranium', outPath: HY_BASE + 'index.html',
      groups: hyNav.map((g) => ({
        title: g.title,
        items: g.items.map((i) => ({ title: i.title ?? titleOf(i.file), outPath: HY_BASE + docOutPath(i.file) })),
      })),
    },
    ...Object.entries(ownNav).map(([key, s]) => ({
      key, title: s.title, outPath: ownOutPath(s.pages[0].file),
      groups: [{ title: '', items: s.pages.map((p) => ({ title: p.title, outPath: ownOutPath(p.file) })) }],
    })),
  ];

  const pages = [];
  for (const d of docs) {
    const root = rootPath(d.outPath);
    let content = afterTitle(includePartials(d.render.html, partials, { root }), renderInlineToc(d.render.toc));
    if (d.kind === 'hydranium') content = withStatusNote(content, d.outPath);
    const body = renderTemplate(layout, {
      root,
      nav: renderNav({ sets, currentSet: d.set, outPath: d.outPath }),
      toc: renderToc(d.render.toc),
      content,
      editUrl: d.editUrl,
    });
    const data = {
      title: d.pageTitle,
      // A page without a paragraph (a bumped Hydranium doc, say) still gets a description.
      description: d.data?.description ?? (describe(d.render.html) || `${d.pageTitle}: Hydranium documentation.`),
      nav: 'documentation',
      skipTarget: 'content',
    };
    const target = join(outDir, d.outPath);
    await mkdir(dirname(target), { recursive: true });
    await writeFile(target, renderShell({ data, body, outPath: d.outPath }));
    pages.push({ outPath: d.outPath, title: data.title, description: data.description, noindex: false });
  }

  // Only the assets a page references; Hydranium keeps unused originals in img/ and assets/.
  const allHtml = docs.map((d) => d.render.html).join('\n');
  for (const dir of ASSET_DIRS) {
    for (const file of await listFiles(join(hydraniumDocsDir, dir), () => true, dir)) {
      if (!allHtml.includes(file)) continue;
      await mkdir(dirname(join(outDir, HY_BASE + file)), { recursive: true });
      await copyFile(join(hydraniumDocsDir, file), join(outDir, HY_BASE + file));
    }
  }
  return pages;
}
