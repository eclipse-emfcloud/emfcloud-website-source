// Mermaid diagrams in the docs. The build renders each Mermaid fence as a source block
// marked data-mermaid. On a page that has one, this loads the vendored Mermaid, draws
// each diagram above its source and folds the source into a <details>. Diagrams are
// drawn again when the site theme changes. Without JavaScript, or when a diagram fails
// to render, the source block stays as it is.
const blocks = [...document.querySelectorAll('.code-block[data-mermaid]')];

if (blocks.length) {
  const { default: mermaid } = await import('../vendor/mermaid/mermaid.esm.min.js');
  const root = document.documentElement;
  const diagrams = blocks.map((block) => ({ block, source: block.querySelector('pre').textContent, figure: null }));
  let run = 0;
  let drawnTheme;

  function show(d, svg) {
    if (!d.figure) {
      d.figure = document.createElement('figure');
      d.figure.className = 'mermaid-diagram';
      const details = document.createElement('details');
      details.className = 'mermaid-source';
      const summary = document.createElement('summary');
      summary.textContent = 'Show source';
      d.block.before(d.figure);
      d.figure.after(details);
      details.append(summary, d.block);
    }
    d.figure.innerHTML = svg;
  }

  async function draw() {
    const theme = root.dataset.theme === 'dark' ? 'dark' : 'default';
    if (theme === drawnTheme) return;
    drawnTheme = theme;
    const id = ++run;
    await document.fonts.ready;
    if (id !== run) return;
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      // Otherwise a failed diagram leaves Mermaid's error graphic at the end of <body>.
      suppressErrorRendering: true,
      theme,
      fontFamily: getComputedStyle(root).getPropertyValue('--font-sans').trim(),
    });
    for (const [i, d] of diagrams.entries()) {
      try {
        const { svg } = await mermaid.render(`mermaid-${i}-${id}`, d.source);
        if (id !== run) return;
        show(d, svg);
      } catch (e) {
        console.warn('Mermaid diagram not rendered, showing its source', e);
      }
    }
  }

  new MutationObserver(draw).observe(root, { attributes: true, attributeFilter: ['data-theme'] });
  draw();
}
