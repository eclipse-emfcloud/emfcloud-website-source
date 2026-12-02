// Hydranium docs: fetch the published part of the repo's docs/ at a pinned ref,
// rewrite their links for the site, and derive the sidebar from ADOPTING.md.
import { execFile } from 'node:child_process';
import { existsSync } from 'node:fs';
import { mkdir, readFile, rm, writeFile } from 'node:fs/promises';
import { join, posix, resolve } from 'node:path';
import { promisify } from 'node:util';
import { isExternalUrl, relativeHref } from './paths.mjs';

const run = promisify(execFile);

export const HYDRANIUM_REPO = 'https://github.com/eclipse-emfcloud/hydranium';
// Directories under docs/ that become pages or assets. docs/contributing is never published.
export const PAGE_DIRS = ['adopting', 'concepts', 'guides'];
export const ASSET_DIRS = ['img', 'assets'];
export const NAV_GROUPS = { adopting: 'Adopting', concepts: 'Concepts', guides: 'Guides' };
const SPARSE_PATHS = [...PAGE_DIRS, ...ASSET_DIRS].map((d) => `docs/${d}/`).concat('docs/ADOPTING.md');

// Sparse, shallow checkout of docs/ at `ref`. Returns the docs directory.
// HYDRANIUM_DOCS_DIR points at a local docs/ directory instead (offline work).
export async function fetchHydraniumDocs(ref, cacheDir = '.cache/hydranium') {
  if (process.env.HYDRANIUM_DOCS_DIR) return resolve(process.env.HYDRANIUM_DOCS_DIR);
  cacheDir = resolve(cacheDir);
  const marker = join(cacheDir, '.hydranium-ref');
  const docs = join(cacheDir, 'docs');
  const git = (...args) => run('git', args, { cwd: cacheDir });
  // The cache is reused when its marker names this ref and the checkout is untouched.
  if (existsSync(marker) && (await readFile(marker, 'utf8')).trim() === ref && existsSync(docs)) {
    const dirty = await git('status', '--porcelain', '--untracked-files=no').then((r) => r.stdout.trim() !== '', () => true);
    if (!dirty) return docs;
  }
  await rm(cacheDir, { recursive: true, force: true });
  await mkdir(cacheDir, { recursive: true });
  try {
    await git('init', '-q');
    await git('remote', 'add', 'origin', HYDRANIUM_REPO);
    await git('sparse-checkout', 'set', '--no-cone', ...SPARSE_PATHS);
    await git('fetch', '-q', '--depth', '1', '--filter=blob:none', 'origin', ref);
    await git('checkout', '-q', 'FETCH_HEAD');
  } catch (e) {
    await rm(cacheDir, { recursive: true, force: true });
    throw new Error(
      `Could not fetch the Hydranium docs at ${ref}. Offline? Set HYDRANIUM_DOCS_DIR=/path/to/hydranium/docs to build from a local checkout.\n${e.stderr ?? e.message}`
    );
  }
  await writeFile(marker, ref + '\n');
  return docs;
}

// docs-relative Markdown file -> output path below documentation/hydranium/.
export function docOutPath(file) {
  if (file === 'ADOPTING.md') return 'index.html';
  return file.replace(/\.md$/, '') + '/index.html';
}

export function isPublishedPage(file) {
  return file === 'ADOPTING.md' || (file.endsWith('.md') && PAGE_DIRS.includes(file.split('/')[0]) && !file.startsWith('../'));
}

// Rewrite a link found in docs/<fromFile> for the site.
export function rewriteDocLink(href, fromFile, ref) {
  if (!href || href.startsWith('#') || isExternalUrl(href)) return href;
  const cut = href.search(/[#?]/);
  const path = cut < 0 ? href : href.slice(0, cut);
  const suffix = cut < 0 ? '' : href.slice(cut);
  const target = posix.normalize(posix.join(posix.dirname(fromFile), path));
  const fromOut = docOutPath(fromFile);
  if (isPublishedPage(target)) return relativeHref(fromOut, docOutPath(target) + suffix);
  if (ASSET_DIRS.includes(target.split('/')[0])) return relativeHref(fromOut, target + suffix);
  const repoPath = posix.normalize(posix.join('docs', target));
  return `${HYDRANIUM_REPO}/blob/${ref}/${repoPath}${suffix}`;
}

// Sidebar from ADOPTING.md: published pages in link order, grouped by directory.
export function buildNav(adoptingMd) {
  const seen = new Set();
  const groups = Object.fromEntries(PAGE_DIRS.map((d) => [d, []]));
  for (const m of adoptingMd.matchAll(/\[((?:[^\]\\]|\\.)+)\]\(([^)\s#]+)(?:#[^)]*)?\)/g)) {
    const file = posix.normalize(m[2]);
    if (seen.has(file) || !isPublishedPage(file) || file === 'ADOPTING.md') continue;
    seen.add(file);
    groups[file.split('/')[0]].push({ title: m[1].replace(/[*_`]/g, '').trim(), file });
  }
  return PAGE_DIRS.map((d) => ({ title: NAV_GROUPS[d], dir: d, items: groups[d] }));
}
