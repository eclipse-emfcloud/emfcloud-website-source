// Shared by the test files. Importing it points the build at the fixture Hydranium docs,
// so tests never touch the network, and every directory made here is removed afterwards.
import { after } from 'node:test';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { build } from '../build.mjs';

export const FIXTURE = join(import.meta.dirname, 'fixtures/hydranium-docs');
process.env.HYDRANIUM_DOCS_DIR = FIXTURE;

// Call at the top level of a test file (the cleanup hook belongs to the file).
export async function tempDir(prefix = 'emfcloud-test-') {
  const dir = await mkdtemp(join(tmpdir(), prefix));
  after(() => rm(dir, { recursive: true, force: true }));
  return dir;
}

// One full build into a temp dir. Build once per file and share the result between tests.
export async function buildSite(options = {}) {
  const outDir = await tempDir('site-');
  const result = await build({ outDir, ...options });
  return { outDir, ...result };
}
