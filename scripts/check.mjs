// Post-build checks: internal links, per-page SEO basics, alt text, copy rules.
// Usage: node scripts/check.mjs [--dir public] [--serve <base>]
import { spawn } from 'node:child_process';
import { readdir, readFile, stat } from 'node:fs/promises';
import { createServer } from 'node:net';
import { dirname, join, relative, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { isExternalUrl, listFiles } from './lib/paths.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const BANNED = ['seamless', 'robust', 'unlock', 'empower', 'leverage', 'utilize', 'cutting-edge', 'game-changer', 'revolutionary', 'supercharge', 'delve'];
const BANNED_RE = new RegExp(`\\b(${BANNED.join('|')})(?:s|ed|ing|es|d)?\\b`, 'gi');

const walk = async (dir, ext) => (await listFiles(dir, (f) => f.endsWith(ext))).map((f) => join(dir, f));

// Attributes of one tag, double or single quoted.
const attrs = (tag) =>
  Object.fromEntries([...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)')/g)].map((m) => [m[1].toLowerCase(), m[2] ?? m[3]]));
const decode = (s) => s.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");

// Internal references of an HTML document: href, src, poster and every URL of a srcset
// (not scheme URLs, not pure fragments).
export function internalRefs(html) {
  const refs = [];
  for (const m of html.matchAll(/<(a|link|script|img|source|video|audio|iframe)\b[^>]*>/gi)) {
    const a = attrs(m[0]);
    const tag = m[1].toLowerCase();
    refs.push(tag === 'a' || tag === 'link' ? a.href : a.src);
    refs.push(a.poster);
    for (const candidate of (a.srcset ?? '').split(',')) refs.push(candidate.trim().split(/\s+/)[0]);
  }
  return refs.filter((v) => v).map(decode).filter((v) => !isExternalUrl(v));
}

// Internal url(...) references of a stylesheet (not data: URLs, not #fragments).
export function cssUrls(css) {
  const urls = [...css.matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)"'\s]*))\s*\)/gi)].map((m) => m[1] ?? m[2] ?? m[3]);
  return urls.filter((u) => u && !u.startsWith('#') && !isExternalUrl(u));
}

async function exists(p) {
  try { return await stat(p); } catch { return null; }
}

async function resolveRef(outDir, file, ref) {
  const m = ref.match(/^([^#?]*)(?:\?[^#]*)?(?:#(.*))?$/);
  const path = m[1];
  const hash = m[2];
  if (path.startsWith('/')) return { error: 'root-relative path breaks under a base path' };
  let target = path === '' ? file : resolve(dirname(file), decodeURIComponent(path));
  if (target !== outDir && !target.startsWith(outDir + sep)) return { error: 'points outside the site' };
  let s = await exists(target);
  if (s?.isDirectory()) { target = join(target, 'index.html'); s = await exists(target); }
  if (!s) return { error: 'target not found' };
  return { target, hash };
}

export async function checkSite({ outDir, pagesDir } = {}) {
  outDir = resolve(outDir ?? join(ROOT, 'public'));
  pagesDir = pagesDir ?? join(ROOT, 'src', 'pages');
  const problems = [];
  const idCache = new Map();
  const idsOf = async (f) => {
    if (!idCache.has(f)) {
      const h = await readFile(f, 'utf8');
      idCache.set(f, new Set([...h.matchAll(/\b(?:id|name)=(?:"([^"]*)"|'([^']*)')/g)].map((m) => m[1] ?? m[2])));
    }
    return idCache.get(f);
  };

  for (const file of await walk(outDir, '.html')) {
    const rel = relative(outDir, file).split(sep).join('/');
    const html = await readFile(file, 'utf8');
    const add = (msg) => problems.push(`${rel}: ${msg}`);

    for (const ref of internalRefs(html)) {
      const r = await resolveRef(outDir, file, ref);
      if (r.error) add(`broken link "${ref}" (${r.error})`);
      else if (r.hash && r.target.endsWith('.html') && !(await idsOf(r.target)).has(decodeURIComponent(r.hash))) {
        add(`broken fragment "${ref}"`);
      }
    }

    for (const m of html.matchAll(/<img\b[^>]*>/gi)) {
      const a = attrs(m[0]);
      if (a.alt === undefined) add(`image without alt: ${a.src ?? m[0].slice(0, 60)}`);
      else if (a.alt.includes('—')) add(`em dash in alt text: "${a.alt}"`);
    }

    const noindex = /<meta[^>]+name="robots"[^>]*noindex/i.test(html);
    if (noindex) continue;
    const isDocs = rel.startsWith('documentation/') && rel !== 'documentation/index.html';
    const title = html.match(/<title>([\s\S]*?)<\/title>/i)?.[1].trim();
    const desc = html.match(/<meta\b[^>]*name="description"[^>]*>/i);
    const descText = desc ? attrs(desc[0]).content : undefined;
    if (!title) add('missing <title>');
    if (!descText) add('missing meta description');
    const canonical = html.match(/<link\b[^>]*rel="canonical"[^>]*>/i);
    const canonicalHref = canonical ? attrs(canonical[0]).href : undefined;
    if (!canonicalHref) add('missing canonical link');
    else if (!/^https:\/\//.test(canonicalHref)) add(`canonical link is not an absolute https URL: "${canonicalHref}"`);
    const h1 = (html.match(/<h1[\s>]/gi) ?? []).length;
    if (h1 !== 1) add(`expected one h1, found ${h1}`);
    if (!isDocs) {
      if (title?.includes('—')) add('em dash in <title>');
      if (descText?.includes('—')) add('em dash in meta description');
    }
  }

  for (const file of await walk(outDir, '.css')) {
    const rel = relative(outDir, file).split(sep).join('/');
    for (const ref of cssUrls(await readFile(file, 'utf8'))) {
      const r = await resolveRef(outDir, file, ref);
      if (r.error) problems.push(`${rel}: broken url(${ref}) (${r.error})`);
    }
  }

  for (const file of await walk(pagesDir, '.html')) {
    const text = await readFile(file, 'utf8');
    const rel = relative(pagesDir, file);
    text.split('\n').forEach((line, i) => {
      const where = `src/pages/${rel}:${i + 1}`;
      if (line.includes('—')) problems.push(`${where}: em dash`);
      for (const m of line.matchAll(BANNED_RE)) problems.push(`${where}: banned word "${m[0]}"`);
    });
  }
  return problems;
}

function freePort() {
  return new Promise((res, rej) => {
    const s = createServer();
    s.listen(0, () => { const { port } = s.address(); s.close(() => res(port)); });
    s.on('error', rej);
  });
}

// Start scripts/serve.mjs under `base` and GET every page plus every internal URL it references.
export async function crawl({ outDir, base }) {
  outDir = resolve(outDir ?? join(ROOT, 'public'));
  if (!base.startsWith('/')) base = '/' + base;
  if (!base.endsWith('/')) base += '/';
  const port = await freePort();
  const server = spawn(process.execPath, [join(ROOT, 'scripts', 'serve.mjs'), '--base', base, '--port', String(port), '--dir', outDir], { stdio: ['ignore', 'pipe', 'inherit'] });
  const problems = [];
  try {
    await new Promise((res, rej) => {
      server.stdout.once('data', res);
      server.once('exit', () => rej(new Error('server exited early')));
    });
    const origin = `http://localhost:${port}`;
    const seen = new Map();
    const get = async (url, from) => {
      const u = url.split('#')[0];
      if (seen.has(u)) return seen.get(u);
      const p = fetch(u).then(async (r) => {
        if (r.status !== 200) problems.push(`${from}: GET ${u} -> ${r.status}`);
        return r;
      }, (e) => { problems.push(`${from}: GET ${u} failed (${e.message})`); });
      seen.set(u, p);
      return p;
    };
    for (const file of await walk(outDir, '.html')) {
      const pageUrl = origin + base + relative(outDir, file).split(sep).join('/').replace(/index\.html$/, '');
      const html = await readFile(file, 'utf8');
      await get(pageUrl, '(page)');
      for (const ref of internalRefs(html)) {
        const url = new URL(ref, pageUrl);
        if (url.origin === origin) await get(url.href, pageUrl.slice(origin.length));
      }
    }
  } finally {
    server.kill();
  }
  return problems;
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { dir: { type: 'string' }, serve: { type: 'string' } } });
  const outDir = resolve(values.dir ?? join(ROOT, 'public'));
  const problems = values.serve ? await crawl({ outDir, base: values.serve }) : await checkSite({ outDir });
  if (problems.length) {
    console.error(`${problems.length} problem(s):\n` + problems.map((p) => '  ' + p).join('\n'));
    process.exit(1);
  }
  console.log(values.serve ? `Crawl under ${values.serve} OK` : 'Checks OK');
}
