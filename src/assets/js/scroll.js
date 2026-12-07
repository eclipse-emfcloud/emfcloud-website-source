// Scroll regions (wide tables, figures, code) are focusable so keyboard users can
// scroll them. The markup ships tabindex="0" for the no-JS case; here a region keeps
// its tab stop only while its content is wider than the region.
(() => {
  const regions = document.querySelectorAll('.table-scroll, .arch-figure__scroll, .code-block pre, .sync__code');
  if (!regions.length || !('ResizeObserver' in window)) return;
  const update = (el) => {
    if (el.scrollWidth > el.clientWidth + 1) el.setAttribute('tabindex', '0');
    else if (el !== document.activeElement) el.removeAttribute('tabindex');
  };
  const observer = new ResizeObserver((entries) => entries.forEach((e) => update(e.target)));
  for (const el of regions) observer.observe(el);
})();
