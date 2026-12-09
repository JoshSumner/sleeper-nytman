/* Apply before styles render; explicit choices override the OS preference. */
(() => {
  const key = 'scc.theme';
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  let choice;
  try { choice = localStorage.getItem(key); } catch (_) {}
  if (!['light', 'dark'].includes(choice)) choice = null;
  function apply() {
    const theme = choice || (media.matches ? 'dark' : 'light');
    root.dataset.theme = theme;
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'dark' ? '#101319' : '#f5f4f9');
    document.querySelectorAll('[data-theme-choice]').forEach(button => {
      button.setAttribute('aria-pressed', String(button.dataset.themeChoice === theme));
    });
  }
  apply();
  media.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', () => {
    document.querySelectorAll('[data-theme-choice]').forEach(button => {
      button.addEventListener('click', () => {
        choice = button.dataset.themeChoice;
        try { localStorage.setItem(key, choice); } catch (_) {}
        apply();
      });
    });
    apply();
  });
})();
