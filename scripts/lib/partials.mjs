import { readdir, readFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { join } from 'node:path';
import { renderTemplate } from './render.mjs';

const MARKER = /<!--\s*include:\s*([\w-]+)\s*-->/g;

// src/partials/<name>.html -> { name: source }
export async function loadPartials(dir) {
  const partials = {};
  if (!existsSync(dir)) return partials;
  for (const f of await readdir(dir)) {
    if (f.endsWith('.html')) partials[f.slice(0, -5)] = (await readFile(join(dir, f), 'utf8')).trim();
  }
  return partials;
}

// Replace <!-- include: name --> with the partial, rendered with `vars` (e.g. {{root}}).
export function includePartials(html, partials, vars) {
  return html.replace(MARKER, (_, name) => {
    if (!Object.hasOwn(partials, name)) throw new Error(`Unknown partial: ${name}`);
    return renderTemplate(partials[name], vars);
  });
}
