export function escapeHtml(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// {{name}} is HTML-escaped, {{{name}}} is inserted raw. Unknown names throw.
export function renderTemplate(layout, vars) {
  return layout.replace(/\{\{\{\s*([\w.-]+)\s*\}\}\}|\{\{\s*([\w.-]+)\s*\}\}/g, (_, raw, esc) => {
    const name = raw ?? esc;
    if (!Object.hasOwn(vars, name)) throw new Error(`Unknown template variable: ${name}`);
    return raw ? String(vars[name]) : escapeHtml(vars[name]);
  });
}
