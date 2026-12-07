import { copyFile, mkdir } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';

const require = createRequire(import.meta.url);

// Only the latin subsets the stylesheet's @font-face rules reference.
export const FONT_FILES = {
  '@fontsource/ibm-plex-sans': [
    'ibm-plex-sans-latin-400-normal.woff2',
    'ibm-plex-sans-latin-400-italic.woff2',
    'ibm-plex-sans-latin-500-normal.woff2',
    'ibm-plex-sans-latin-600-normal.woff2',
  ],
  '@fontsource/ibm-plex-mono': [
    'ibm-plex-mono-latin-400-normal.woff2',
    'ibm-plex-mono-latin-500-normal.woff2',
  ],
};

export async function copyFonts(targetDir) {
  await mkdir(targetDir, { recursive: true });
  for (const [pkg, files] of Object.entries(FONT_FILES)) {
    const dir = join(dirname(require.resolve(`${pkg}/package.json`)), 'files');
    for (const f of files) await copyFile(join(dir, f), join(targetDir, f));
  }
}
