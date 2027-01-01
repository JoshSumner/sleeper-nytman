/* Apply before styles render; explicit choices override the OS preference. */
(() => {
  const key = 'scc.theme';
  const root = document.documentElement;
  const media = window.matchMedia('(prefers-color-scheme: dark)');
  const teams = {
    bears: { label: 'Chicago Bears mode', code: 'CHI', color: '#0b162a', engine: 'SCCIceman' },
    vikings: { label: 'Minnesota Vikings mode', code: 'MIN', color: '#181224', engine: 'SCCGriddy' }
  };
  const accounts = new Map([['formrfrogtownr','bears'], ...['nytman','weezul93','codeinedreamer','wheresbaldo69','skol33'].map(name => [name,'vikings'])]);
  // Accounts that want another player on the Players tab than their team's.
  const ownPlayers = new Map([['codeinedreamer','bijan']]);
  let choice, team = null, selected = false;
  try { choice = localStorage.getItem(key); } catch (_) {}
  if (!['light', 'dark'].includes(choice)) choice = null;
  function apply() {
    const config = teams[team];
    const theme = team ? (selected ? team : 'dark') : (choice || (media.matches ? 'dark' : 'light'));
    root.dataset.theme = theme;
    root.toggleAttribute('data-iceman-account', team === 'bears');
    root.toggleAttribute('data-griddy-account', team === 'vikings');
    document.querySelector('meta[name="theme-color"]')?.setAttribute('content', teams[theme]?.color || (theme === 'dark' ? '#101319' : '#f5f4f9'));
    document.querySelectorAll('[data-theme-choice]').forEach(button => {
      const option = button.dataset.themeChoice;
      button.setAttribute('aria-pressed', String((option === 'light' && team ? team : option) === theme));
      if (option !== 'light') return;
      const label = config?.label || 'Light mode';
      button.setAttribute('aria-label', label);
      button.title = label;
      const logo = button.querySelector('.bears-theme-icon');
      const image = logo?.querySelector('img');
      if (!image) return;
      const src = config ? `https://sleepercdn.com/images/team_logos/nfl/${config.code.toLowerCase()}.png` : null;
      logo.querySelector('span').textContent = config?.code || 'CHI';
      if (image.getAttribute('src') !== src) {
        logo.classList.remove('logo-ready');
        if (src) image.src = src;
        else image.removeAttribute('src');
      }
    });
  }
  window.SCCTheme = Object.freeze({
    setLoadedAccount(username) {
      const account = typeof username === 'string' ? username.trim().toLowerCase() : '';
      const next = accounts.get(account) || null;
      root.toggleAttribute('data-bijan-account', ownPlayers.get(account) === 'bijan');
      if (next === team) return;
      window.SCCIceman?.cancel();
      window.SCCGriddy?.cancel();
      team = next;
      selected = false;
      apply();
      if (team) window[teams[team].engine]?.preload();
    }
  });
  apply();
  media.addEventListener('change', apply);
  document.addEventListener('DOMContentLoaded', () => {
    const logo = document.querySelector('.bears-theme-icon');
    const image = logo?.querySelector('img');
    image?.addEventListener('load', () => logo.classList.toggle('logo-ready', image.naturalWidth > 0 && image.hasAttribute('src')));
    image?.addEventListener('error', () => logo.classList.remove('logo-ready'));
    document.querySelectorAll('[data-theme-choice]').forEach(button => {
      button.addEventListener('click', () => {
        if (team) {
          const next = button.dataset.themeChoice === 'light';
          if (selected === next) return;
          selected = next;
          apply();
          if (selected) window[teams[team].engine]?.play(button);
          else window[teams[team].engine]?.cancel();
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
