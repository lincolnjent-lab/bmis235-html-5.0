// A custom mouse pointer: the usual arrow, redrawn cleaner, in one of five looks.
// While a song preview plays it bobs on the beat (the real beat when the song's audio can
// be read, otherwise a typical tempo for its genre; see player.js). Computers only:
// phones and tablets keep their normal touch behavior.
//   Pick a look with ?cursor=classic | midnight | accent | glass | neon (it's remembered).
import { nowPlaying } from './player.js';

const ARROW = 'M4 2.6v16.5c0 .9 1 1.3 1.6.7l3.2-2.9 2.6 5.8c.3.6 1 .9 1.6.6l1.5-.7c.6-.3.9-1 .6-1.6l-2.6-5.7h4.4c.9 0 1.3-1.1.7-1.7L5.7 1.8C5.1 1.2 4 1.6 4 2.6z';

export const LOOKS = {
  // White with a fine dark edge and a soft shadow: the familiar arrow, just sharper.
  classic: `<path d="${ARROW}" fill="#fff" stroke="#111" stroke-width="1.1" stroke-linejoin="round"/>`,
  // Black with a crisp white edge.
  midnight: `<path d="${ARROW}" fill="#0d0d0f" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/>`,
  // Filled with the page's accent, so it takes on each album's color.
  accent: `<path d="${ARROW}" fill="currentColor" stroke="#fff" stroke-width="1.3" stroke-linejoin="round"/><path d="M5.6 4.4v11.3" stroke="#fff" stroke-opacity=".45" stroke-width="1.1" stroke-linecap="round"/>`,
  // Frosted glass: see-through with a bright rim and a highlight.
  glass: `<defs><linearGradient id="cur-glass" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#fff" stop-opacity=".75"/><stop offset="1" stop-color="#fff" stop-opacity=".12"/></linearGradient></defs><path d="${ARROW}" fill="url(#cur-glass)" stroke="#fff" stroke-width="1.2" stroke-linejoin="round"/><path d="M5.5 5v8.5" stroke="#fff" stroke-width="1.2" stroke-linecap="round" opacity=".8"/>`,
  // Just a glowing outline in the accent color.
  neon: `<path d="${ARROW}" fill="rgba(0,0,0,.35)" stroke="currentColor" stroke-width="1.6" stroke-linejoin="round"/>`
};
const KEY = 'freshfinds-cursor';

export function initCursor() {
  if (!window.matchMedia('(pointer: fine)').matches) return;
  const asked = new URLSearchParams(location.search).get('cursor');
  if (asked && LOOKS[asked]) {
    try { localStorage.setItem(KEY, asked); } catch { /* private mode */ }
  }
  let look = asked && LOOKS[asked] ? asked : null;
  try { look = look || localStorage.getItem(KEY); } catch { /* private mode */ }
  if (!LOOKS[look]) look = 'classic';

  const el = document.createElement('div');
  el.className = `cursor cursor-${look}`;
  el.setAttribute('aria-hidden', 'true');
  el.innerHTML = `<div class="cursor-bob"><svg viewBox="0 0 24 24">${LOOKS[look]}</svg></div>`;
  document.body.append(el);
  document.documentElement.classList.add('has-cursor');
  const bob = el.firstElementChild;
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');

  let x = -100;
  let y = -100;
  addEventListener('pointermove', (e) => {
    if (e.pointerType !== 'mouse') return;
    x = e.clientX;
    y = e.clientY;
    // Over a text box the normal I-beam takes over.
    el.classList.toggle('is-hidden', Boolean(e.target.closest?.('input:not([type=range]):not([type=checkbox]):not([type=file]), textarea, [contenteditable]')));
  });
  document.addEventListener('pointerleave', () => el.classList.add('is-gone'));
  document.addEventListener('pointerenter', () => el.classList.remove('is-gone'));
  addEventListener('pointerdown', () => el.classList.add('is-down'));
  addEventListener('pointerup', () => el.classList.remove('is-down'));

  function frame() {
    el.style.transform = `translate3d(${x}px, ${y}px, 0)`;
    // On each beat it dips down and springs back up, tilting slightly.
    const beat = nowPlaying();
    if (beat && !still.matches) {
      const t = (beat.audio.currentTime - beat.offset) * (beat.bpm / 60);
      const phase = ((t % 1) + 1) % 1;
      const dip = phase < 0.12 ? phase / 0.12 : Math.max(0, 1 - (phase - 0.12) / 0.5) ** 2;
      bob.style.transform = `translateY(${dip * 4}px) rotate(${dip * -6}deg) scale(${1 - dip * 0.06})`;
      el.classList.add('is-grooving');
    } else if (el.classList.contains('is-grooving')) {
      bob.style.transform = '';
      el.classList.remove('is-grooving');
    }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
}
