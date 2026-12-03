// Docs search on the Pagefind index (public/pagefind/). The index and its WebAssembly
// load on first focus of the search box, so pages without search use cost nothing.
// Result URLs follow the site's base path (/ or /emfcloud/), taken from data-root.
(() => {
  const box = document.querySelector('[data-docs-search]');
  if (!box) return;
  const input = box.querySelector('input');
  const panel = box.querySelector('.docs-search__panel');
  const status = box.querySelector('[aria-live]');
  const root = new URL(document.body.dataset.root || './', location.href);
  box.hidden = false;

  let pagefind;
  const load = () =>
    (pagefind ??= import(new URL('pagefind/pagefind.js', root).href).then(async (pf) => {
      await pf.options({ baseUrl: root.pathname });
      await pf.init();
      return pf;
    }));

  const close = () => {
    panel.hidden = true;
  };
  const show = (nodes, message) => {
    panel.replaceChildren(...nodes);
    panel.hidden = false;
    status.textContent = message;
  };

  let seq = 0;
  async function search() {
    const query = input.value.trim();
    const n = ++seq;
    if (!query) {
      close();
      status.textContent = '';
      return;
    }
    let pf;
    try {
      pf = await load();
    } catch {
      const p = document.createElement('p');
      p.className = 'docs-search__empty';
      p.textContent = 'Search is not available here.';
      show([p], p.textContent);
      return;
    }
    const result = await pf.debouncedSearch(query, {}, 150);
    if (result === null || n !== seq) return;
    const hits = await Promise.all(result.results.slice(0, 8).map((r) => r.data()));
    if (n !== seq) return;
    if (!hits.length) {
      const p = document.createElement('p');
      p.className = 'docs-search__empty';
      p.textContent = `No results for “${query}”.`;
      show([p], p.textContent);
      return;
    }
    const list = document.createElement('ol');
    list.className = 'docs-search__results';
    for (const hit of hits) {
      const li = document.createElement('li');
      const a = document.createElement('a');
      a.href = hit.url;
      a.textContent = hit.meta?.title || hit.url;
      const excerpt = document.createElement('p');
      excerpt.innerHTML = hit.excerpt; // Pagefind escapes page text and adds <mark> only
      li.append(a, excerpt);
      list.append(li);
    }
    const more = result.results.length > hits.length ? `, showing the first ${hits.length}` : '';
    show([list], `${result.results.length} result${result.results.length === 1 ? '' : 's'}${more}`);
  }

  input.addEventListener('focus', () => load().catch(() => {}), { once: true });
  input.addEventListener('input', search);
  // Coming back to the box reopens the last results, except after Escape.
  let dismissed = false;
  input.addEventListener('input', () => (dismissed = false));
  input.addEventListener('focus', () => { if (!dismissed && panel.childElementCount && input.value.trim()) panel.hidden = false; });
  box.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      dismissed = true;
      close();
      input.focus();
    } else if (e.key === 'ArrowDown' && document.activeElement === input) {
      const first = panel.querySelector('a');
      if (first) {
        e.preventDefault();
        first.focus();
      }
    }
  });
  document.addEventListener('click', (e) => { if (!box.contains(e.target)) close(); });
  box.addEventListener('focusout', (e) => { if (!box.contains(e.relatedTarget)) close(); });
})();
