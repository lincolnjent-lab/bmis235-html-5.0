import { setBaseAccent } from './accent.js';
import { preview, forget } from './player.js';

// The rarest find: a dusty boombox that takes 4 clicks to clean off.
// Each click shakes it and blows away a layer of dust; the 4th reveals the song
// and, for real songs, plays its 30-second preview. Click again to pause or play.

const CLICKS = 4;

export function initBoombox({ boombox, song, $, announce }) {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let clicks = 0;
  let audio = null;
  const playing = (on) => {
    boombox.classList.toggle('is-playing', on);
    if (!audio) return;
    if (on) audio.play().catch(() => boombox.classList.remove('is-playing'));
    else audio.pause();
  };
  function load(s) {
    forget(audio);
    audio = s.preview ? preview(s.preview) : null;
    if (audio) {
      // Paused by another preview starting, or finished: the reels stop.
      audio.addEventListener('pause', () => boombox.classList.remove('is-playing'));
      audio.addEventListener('ended', () => boombox.classList.remove('is-playing'));
    }
  }
  load(song);
  boombox.setAttribute('aria-label', 'A dusty boombox. Click 4 times to blow off the dust and reveal your rarest find.');

  boombox.addEventListener('click', () => {
    if (clicks >= CLICKS) {
      playing(!boombox.classList.contains('is-playing')); // after the reveal, click to pause or play
      return;
    }
    clicks += 1;
    const left = CLICKS - clicks;
    boombox.style.setProperty('--dust', left / CLICKS);
    if (clicks >= 2) boombox.classList.add('webs-gone');
    if (!reduceMotion) {
      boombox.classList.remove('is-shaking');
      void boombox.offsetWidth; // restart the shake animation
      boombox.classList.add('is-shaking');
      puffDust(boombox, 6 + left * 3);
    }
    if (left > 0) {
      announce(`${left} more ${left === 1 ? 'click' : 'clicks'} to go.`);
      return;
    }
    setTimeout(() => {
      boombox.classList.remove('is-shaking', 'is-dusty');
      if (song.cover) paint(boombox, song.cover);
      playing(true);
      showCard(song, $, boombox, announce);
    }, reduceMotion ? 0 : 450);
  });

  // A new rarest find (from the quiz). If the boombox is already open, show it right away.
  return {
    setSong(next) {
      song = next;
      load(next);
      if (clicks < CLICKS) return;
      boombox.classList.remove('is-playing');
      if (song.cover) paint(boombox, song.cover);
      showCard(song, $, boombox, announce);
    }
  };
}

// Deck takes the cover color, the casing a muted version, the tape window a light version.
// With no cover, nothing is set and the boombox keeps its own grey, red and yellow.
function paint(boombox, cover) {
  boombox.style.setProperty('--boom-main', cover);
  boombox.style.setProperty('--boom-body', `color-mix(in srgb, ${cover} 35%, #8f8d80)`);
  boombox.style.setProperty('--boom-trim', `color-mix(in srgb, ${cover} 45%, #fff4d6)`);
  boombox.style.setProperty('--boom-key', `color-mix(in srgb, ${cover} 20%, #e6e2d4)`);
}

function puffDust(boombox, count) {
  const layer = boombox.querySelector('.puffs');
  for (let i = 0; i < count; i++) {
    const puff = document.createElement('span');
    puff.className = 'puff';
    const angle = Math.random() * Math.PI * 2;
    const dist = 60 + Math.random() * 90;
    puff.style.left = `${15 + Math.random() * 70}%`;
    puff.style.top = `${20 + Math.random() * 60}%`;
    puff.style.setProperty('--size', `${30 + Math.random() * 40}px`);
    puff.style.setProperty('--dx', `${Math.cos(angle) * dist}px`);
    puff.style.setProperty('--dy', `${Math.sin(angle) * dist - 30}px`);
    puff.style.animationDelay = `${Math.random() * 150}ms`;
    layer.append(puff);
    puff.addEventListener('animationend', () => puff.remove());
  }
}

function showCard(song, $, boombox, announce) {
  const color = song.cover || '#e2382f';
  const card = $('reveal-card');
  card.style.setProperty('--reveal', color);
  $('reveal-title').textContent = song.title;
  $('reveal-artist').textContent = song.artist;
  $('reveal-meta').textContent = song.meta;
  $('reveal-why').textContent = song.why;
  $('reveal-art').style.backgroundImage = song.art ? `url("${song.art}")` : '';
  card.hidden = false;
  boombox.setAttribute('aria-label', `Boombox playing ${song.title} by ${song.artist}. Click to pause or play.`);
  announce(`Your rarest find: ${song.title} by ${song.artist}.`);
  setBaseAccent(color);
}
