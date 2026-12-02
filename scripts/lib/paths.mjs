import { existsSync } from 'node:fs';
import { readdir } from 'node:fs/promises';
import { join, posix } from 'node:path';

// Relative link from one site-relative output path to another.
// A target ending in index.html collapses to its directory (trailing slash).
export function relativeHref(fromOutPath, toOutPath) {
  const hashAt = toOutPath.search(/[#?]/);
  const target = hashAt < 0 ? toOutPath : toOutPath.slice(0, hashAt);
  const suffix = hashAt < 0 ? '' : toOutPath.slice(hashAt);
  const fromDir = posix.dirname(fromOutPath);
  const isDir = target === 'index.html' || target.endsWith('/index.html');
  const dest = isDir ? target.slice(0, -'index.html'.length) : target;
  let rel = posix.relative(fromDir, dest || '.');
  if (isDir && rel !== '') rel += '/';
  if (rel === '') rel = './';
  return rel + suffix;
}

// Relative path from a page to the site root: './', '../', '../../', ...
export function rootPath(outPath) {
  return relativeHref(outPath, 'index.html');
}

// Absolute URL of a site-relative output path; index.html collapses to its directory.
export function canonicalUrl(siteUrl, outPath) {
  const base = siteUrl.endsWith('/') ? siteUrl : siteUrl + '/';
  return base + outPath.replace(/(^|\/)index\.html$/, '$1');
}

// A URL with a scheme (https:, mailto:, data:) or a protocol-relative one.
export const isExternalUrl = (href) => /^([a-z][a-z0-9+.-]*:|\/\/)/i.test(href);

// Sorted POSIX-style paths of all files below dir, relative to dir; a missing dir gives [].
export async function listFiles(dir, filter = () => true, base = '') {
  if (!existsSync(dir)) return [];
  const out = [];
  for (const e of await readdir(dir, { withFileTypes: true })) {
    const rel = posix.join(base, e.name);
    if (e.isDirectory()) out.push(...(await listFiles(join(dir, e.name), filter, rel)));
    else if (filter(rel)) out.push(rel);
  }
  return out.sort();
}
