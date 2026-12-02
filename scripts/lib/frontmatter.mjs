const BLOCKS = [
  /^<!---\r?\n([\s\S]*?)\r?\n--->[ \t]*(?:\r?\n|$)/,
  /^---\r?\n([\s\S]*?)\r?\n---[ \t]*(?:\r?\n|$)/,
];

export function parseFrontmatter(text) {
  for (const re of BLOCKS) {
    const m = re.exec(text);
    if (!m) continue;
    const data = {};
    for (const line of m[1].split(/\r?\n/)) {
      const i = line.indexOf(':');
      if (i < 1) continue;
      data[line.slice(0, i).trim()] = line.slice(i + 1).trim().replace(/^(["'])(.*)\1$/, '$2');
    }
    return { data, body: text.slice(m[0].length) };
  }
  return { data: {}, body: text };
}
