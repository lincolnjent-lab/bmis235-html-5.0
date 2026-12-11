// Apple Music or Spotify. Picking Spotify (in Know your style) switches the whole site
// to the Spotify design and changes the words and links that name the service.
const KEY = 'freshfinds-service';
const listeners = new Set();

export const getService = () => (document.documentElement.dataset.service === 'spotify' ? 'spotify' : 'apple');
export const onServiceChange = (fn) => listeners.add(fn);

const TEXT = {
  apple: { ask: 'Hey! Show me your Apple Music export.', open: 'Open in Apple', sample: 'sample/apple-music-play-activity-sample.csv' },
  spotify: { ask: 'Hey! Show me your Spotify history.', open: 'Open in Spotify', sample: 'sample/spotify-streaming-history-sample.json' }
};
export const serviceText = (key) => TEXT[getService()][key];

// Cassette guy colors: the Spotify version is green with dark side panels.
const GUY_SPOTIFY = { '#e9b92d': '#1ed760', '#c8961a': '#169c46', '#f2e7c3': '#2a2a2a', '#e8594f': '#1ed760', '#2bb5c4': '#b3b3b3' };

export function initService() {
  const buttons = document.querySelectorAll('.service button');
  // Remember the guy's original colors so we can switch back.
  const parts = [...document.querySelectorAll('#guy [fill], #guy [stroke]')].flatMap((el) =>
    ['fill', 'stroke'].filter((a) => el.hasAttribute(a)).map((a) => [el, a, el.getAttribute(a)]));

  function apply(service, save = true) {
    document.documentElement.dataset.service = service;
    if (save) {
      try { localStorage.setItem(KEY, service); } catch { /* private mode */ }
    }
    buttons.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.service === service)));
    for (const [el, attr, color] of parts) {
      el.setAttribute(attr, service === 'spotify' ? GUY_SPOTIFY[color.toLowerCase()] || color : color);
    }
    const ask = document.getElementById('taste-ask');
    if (ask) ask.textContent = serviceText('ask');
    listeners.forEach((fn) => fn(service));
  }

  // Switching animates the whole page into its new layout (see the end of spotify.css).
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const root = document.documentElement;
  const NAMED = [['header', 'vt-header'], ['.host', 'vt-host'], ['.dial-wrap', 'vt-dial'], ['#songs-area', 'vt-songs'], ['#style-panel', 'vt-style'], ['.boom-stage', 'vt-boom']];

  function switchTo(service, from) {
    if (service === getService()) return;
    const guy = document.getElementById('guy');
    guy.classList.remove('is-flipping');
    void guy.offsetWidth; // restart his flip
    guy.classList.add('is-flipping');
    setTimeout(() => guy.classList.remove('is-flipping'), 950);

    if (reduceMotion.matches) return apply(service);
    if (!document.startViewTransition) {
      root.classList.add('is-swapping-service');
      setTimeout(() => apply(service), 200);
      setTimeout(() => root.classList.remove('is-swapping-service'), 520);
      return;
    }
    // The new design floods out from the button that was pressed.
    const r = from.getBoundingClientRect();
    root.style.setProperty('--flood-x', `${r.left + r.width / 2}px`);
    root.style.setProperty('--flood-y', `${r.top + r.height / 2}px`);
    // Give each section and visible card a name so the browser can move it to its new spot.
    const named = [];
    for (const [sel, name] of NAMED) {
      const el = document.querySelector(sel);
      if (el && !el.hidden) named.push([el, name]);
    }
    document.querySelectorAll('#songs-area:not([hidden]) .card').forEach((el, i) => named.push([el, `vt-card-${i}`]));
    named.forEach(([el, name]) => { el.style.viewTransitionName = name; });
    const t = document.startViewTransition(() => apply(service));
    t.finished.finally(() => named.forEach(([el]) => { el.style.viewTransitionName = ''; }));
  }

  buttons.forEach((b) => b.addEventListener('click', () => switchTo(b.dataset.service, b)));
  apply(getService(), false);
}
