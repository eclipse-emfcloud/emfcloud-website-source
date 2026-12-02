import { writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { canonicalUrl } from './paths.mjs';

const escapeXml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

export function sitemapXml(pages, siteUrl) {
  const urls = pages
    .filter((p) => !p.noindex)
    .map((p) => canonicalUrl(siteUrl, p.outPath))
    .sort()
    .map((u) => `  <url><loc>${escapeXml(u)}</loc></url>`);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls.join('\n')}\n</urlset>\n`;
}

export function robotsTxt(siteUrl) {
  return `User-agent: *\nAllow: /\n\nSitemap: ${canonicalUrl(siteUrl, 'sitemap.xml')}\n`;
}

export async function writeSeoFiles(outDir, pages, siteUrl) {
  await writeFile(join(outDir, 'sitemap.xml'), sitemapXml(pages, siteUrl));
  await writeFile(join(outDir, 'robots.txt'), robotsTxt(siteUrl));
}
