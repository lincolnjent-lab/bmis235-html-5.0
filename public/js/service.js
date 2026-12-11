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

  buttons.forEach((b) => b.addEventListener('click', () => apply(b.dataset.service)));
  apply(getService(), false);
}
