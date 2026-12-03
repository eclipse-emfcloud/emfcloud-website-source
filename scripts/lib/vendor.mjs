// Third-party browser code served from our own assets.
import { copyFile, mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);

// Relative import specifiers in Mermaid's build, e.g. "./chunks/mermaid.esm.min/chunk-X.mjs".
const MJS_SPECIFIER = /"(\.\/[\w./-]+)\.mjs"/g;

// Mermaid's minified ES module build: the entry and all its chunks, without source maps.
// assets/js/diagrams.js imports the entry only on pages with a diagram, and the browser
// then fetches only the chunks that diagram type needs. Files are renamed to .js, with
// their imports rewritten, because a browser loads a module only when the server sends
// a JavaScript MIME type, and not every server maps .mjs to one.
export async function copyMermaid(targetDir) {
  const pkg = dirname(require.resolve('mermaid/package.json'));
  const dist = join(pkg, 'dist');
  const chunks = join('chunks', 'mermaid.esm.min');
  const files = ['mermaid.esm.min.mjs', ...(await readdir(join(dist, chunks))).filter((f) => f.endsWith('.mjs')).map((f) => join(chunks, f))];
  await mkdir(join(targetDir, chunks), { recursive: true });
  for (const f of files) {
    const code = (await readFile(join(dist, f), 'utf8')).replace(MJS_SPECIFIER, '"$1.js"');
    await writeFile(join(targetDir, f.replace(/\.mjs$/, '.js')), code);
  }
  await copyFile(join(pkg, 'LICENSE'), join(targetDir, 'LICENSE'));
}
