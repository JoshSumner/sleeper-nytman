/* Apply before styles render; explicit choices override the OS preference. */
(() => {
  const key = 'scc.theme';
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const specialUsername = 'formrfrogtownr';
  const bearsLogo = 'https://sleepercdn.com/images/team_logos/nfl/chi.png';
  let choice;
  let special = false;
  let bears = false;
  try { choice = localStorage.getItem(key); } catch (_) {}
  if (!['light', 'dark'].includes(choice)) choice = null;
  function apply() {
    const theme = special ? (bears ? 'bears' : 'dark') : (choice || (media.matches ? 'dark' : 'light'));
    root.dataset.theme = theme;
    root.toggleAttribute('data-iceman-account', special);
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'bears' ? '#0b162a' : theme === 'dark' ? '#101319' : '#f5f4f9');
    document.querySelectorAll('[data-theme-choice]').forEach(button => {
      const option = button.dataset.themeChoice;
      button.setAttribute('aria-pressed', String((option === 'light' && special ? 'bears' : option) === theme));
      if (option === 'light') {
        const label = special ? 'Chicago Bears mode' : 'Light mode';
        button.setAttribute('aria-label', label);
        button.title = label;
        const logo = button.querySelector('.bears-theme-icon');
        const image = logo?.querySelector('img');
        if (special && image && !image.hasAttribute('src')) {
          logo.classList.remove('logo-ready');
          image.src = bearsLogo;
        } else if (!special && image) {
          image.removeAttribute('src');
          logo.classList.remove('logo-ready');
        }
      }
    });
  }
  // Only called by the application after its account-load success path.
  window.SCCTheme = Object.freeze({
    setLoadedAccount(username) {
      const next = typeof username === 'string' && username.trim().toLowerCase() === specialUsername;
      if (next === special) return;
      window.SCCIceman?.cancel();
      special = next;
      bears = false;
      apply();
      if (special) window.SCCIceman?.preload();
    }
  });
  apply();
  media.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', () => {
    const logo = document.querySelector('.bears-theme-icon');
    const image = logo?.querySelector('img');
    image?.addEventListener('load', () => logo.classList.toggle('logo-ready', image.naturalWidth > 0));
    image?.addEventListener('error', () => logo.classList.remove('logo-ready'));
    document.querySelectorAll('[data-theme-choice]').forEach(button => {
      button.addEventListener('click', () => {
        if (special) {
          const next = button.dataset.themeChoice === 'light';
          if (bears === next) return;
          bears = next;
          apply();
          if (bears) window.SCCIceman?.play(button);
          return;
        }
        choice = button.dataset.themeChoice;
        try { localStorage.setItem(key, choice); } catch (_) {}
        apply();
      });
    });
    apply();
  });
})();
