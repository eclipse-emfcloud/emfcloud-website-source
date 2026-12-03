import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { relativeHref } from './paths.mjs';

// Old Hugo URLs -> new site-relative output path. Hugo published lowercase URLs (see the old
// sitemap.xml) and eclipse.dev is case-sensitive, so those are the ones that matter.
export const REDIRECTS = {
  'documentation/overview/': 'documentation/index.html',
  'documentation/approaches/': 'documentation/index.html',
  'documentation/gettingstarted/': 'documentation/index.html',
  'documentation/additionals/': 'documentation/index.html#articles-and-talks',
  'documentation/modelhubapproach/': 'documentation/modelhub/index.html',
  'documentation/emf/': 'documentation/modelserver/index.html',
  'documentation/langiumapproach/': 'documentation/hydranium/index.html',
  'categories/': 'index.html',
  'tags/': 'index.html',
  'contact/': 'support/index.html',
  // The source files used camelCase names, so links written from them may carry that casing.
  'documentation/gettingStarted/': 'documentation/index.html',
  'documentation/modelHubApproach/': 'documentation/modelhub/index.html',
  'documentation/langiumApproach/': 'documentation/hydranium/index.html',
};

// No canonical link: a noindex page that names another URL as canonical sends
// search engines two conflicting signals. The instant refresh does the moving.
export function redirectStub({ target }) {
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<title>Page moved | EMF Cloud</title>
<meta http-equiv="refresh" content="0; url=${target}">
<meta name="robots" content="noindex">
</head>
<body>
<p>This page has moved. <a href="${target}">Continue to the new page</a>.</p>
</body>
</html>
`;
}

// Writes one stub per old URL. Returns PageInfo entries (noindex) for them.
export async function writeRedirects(outDir) {
  const pages = [];
  for (const [from, to] of Object.entries(REDIRECTS)) {
    const outPath = from + 'index.html';
    const html = redirectStub({ target: relativeHref(outPath, to) });
    await mkdir(dirname(join(outDir, outPath)), { recursive: true });
    await writeFile(join(outDir, outPath), html);
    pages.push({ outPath, title: 'Page moved', description: '', noindex: true });
  }
  return pages;
}
