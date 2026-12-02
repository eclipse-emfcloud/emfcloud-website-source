// Theme toggle with three states: system (follow the OS), light and dark.
// The inline script in <head> sets data-theme before paint; only "light" and "dark"
// are ever stored, and "system" removes the stored value.
// <source data-theme-variant="dark"> in <picture> elements follows the active theme,
// not only the OS preference its media query describes.
(() => {
  const root = document.documentElement;
  const media = matchMedia('(prefers-color-scheme: dark)');
  const sources = document.querySelectorAll('source[data-theme-variant]');
  const button = document.querySelector('.theme-toggle');
  const NAMES = { system: 'System', light: 'Light', dark: 'Dark' };

  let pref = 'system';
  try {
    const stored = localStorage.getItem('theme');
    if (stored === 'light' || stored === 'dark') pref = stored;
  } catch {}

  const os = () => (media.matches ? 'dark' : 'light');
  // Each click changes something visible first: system -> the other scheme ->
  // the OS scheme pinned -> system.
  const next = () => (pref === 'system' ? (os() === 'dark' ? 'light' : 'dark') : pref !== os() ? os() : 'system');

  function apply() {
    root.dataset.theme = pref === 'system' ? os() : pref;
    for (const s of sources) s.media = s.dataset.themeVariant === root.dataset.theme ? 'all' : 'not all';
    if (!button) return;
    button.dataset.state = pref;
    button.querySelector('[data-theme-label]').textContent = NAMES[pref];
    button.title = `Theme: ${NAMES[pref]}. Switch to ${NAMES[next()].toLowerCase()}.`;
  }

  media.addEventListener('change', () => pref === 'system' && apply());
  if (button) {
    button.hidden = false;
    button.addEventListener('click', () => {
      pref = next();
      try {
        if (pref === 'system') localStorage.removeItem('theme');
        else localStorage.setItem('theme', pref);
      } catch {}
      apply();
    });
  }
  apply();
})();
