import { setBaseAccent } from './accent.js';
import { preview, forget } from './player.js';

// The rarest find: a dusty boombox that takes 4 clicks to clean off.
// Each click squashes and stretches it harder and blows away more dust; the 4th
// pops the last of the dust off with a boom and reveals the song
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

  // Each click hits harder: the box squashes and stretches further and stays a little
  // more swollen, more dust flies, the thump gets louder. The 4th click: BOOM.
  boombox.addEventListener('click', () => {
    if (clicks >= CLICKS) {
      playing(!boombox.classList.contains('is-playing')); // after the reveal, click to pause or play
      return;
    }
    clicks += 1;
    const left = CLICKS - clicks;
    boombox.style.setProperty('--k', clicks);
    if (clicks >= 2) boombox.classList.add('webs-gone');
    boombox.classList.toggle('is-straining', clicks >= 2 && left > 0); // it starts to tremble
    thump(clicks);
    if (left > 0) {
      boombox.style.setProperty('--dust', left / CLICKS);
      if (!reduceMotion) {
        restart(boombox, 'is-hit');
        puffDust(boombox, 6 + clicks * 8, clicks);
      }
      announce(`${left} more ${left === 1 ? 'click' : 'clicks'} to go.`);
      return;
    }
    // The big one.
    boombox.style.setProperty('--dust', 0);
    if (!reduceMotion) {
      boombox.classList.remove('is-hit');
      restart(boombox, 'is-boom');
      puffDust(boombox, 46, 5);
      shockwave(boombox);
      document.documentElement.classList.add('is-quaking');
      setTimeout(() => document.documentElement.classList.remove('is-quaking'), 550);
      setTimeout(() => boombox.classList.remove('is-boom'), 1000);
    }
    boombox.classList.remove('is-dusty');
    boombox.style.setProperty('--k', 0);
    setTimeout(() => {
      if (song.cover) paint(boombox, song.cover);
      playing(true);
      showCard(song, $, boombox, announce);
    }, reduceMotion ? 0 : 350);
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

function restart(el, cls) {
  el.classList.remove(cls);
  void el.offsetWidth; // so the animation plays again
  el.classList.add(cls);
}

// A ring of air that blasts out from the box on the final click.
function shockwave(boombox) {
  for (const delay of [0, 120]) {
    const ring = document.createElement('span');
    ring.className = 'shockwave';
    ring.style.animationDelay = `${delay}ms`;
    boombox.querySelector('.puffs').append(ring);
    ring.addEventListener('animationend', () => ring.remove());
  }
}

// A low drum thump made on the spot (no sound file), deeper and louder each click.
let ctx;
function thump(level) {
  try {
    ctx = ctx || new (window.AudioContext || window.webkitAudioContext)();
    const now = ctx.currentTime;
    const big = level >= CLICKS;
    const out = ctx.createGain();
    out.gain.setValueAtTime(big ? 0.9 : 0.18 + level * 0.1, now);
    out.gain.exponentialRampToValueAtTime(0.001, now + (big ? 0.9 : 0.3));
    out.connect(ctx.destination);
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(big ? 140 : 220 - level * 30, now);
    osc.frequency.exponentialRampToValueAtTime(big ? 32 : 60, now + (big ? 0.6 : 0.2));
    osc.connect(out);
    osc.start(now);
    osc.stop(now + 1);
    if (big) {
      // a burst of noise on top for the "pop"
      const len = ctx.sampleRate * 0.35;
      const buf = ctx.createBuffer(1, len, ctx.sampleRate);
      const data = buf.getChannelData(0);
      for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
      const noise = ctx.createBufferSource();
      noise.buffer = buf;
      const ng = ctx.createGain();
      ng.gain.value = 0.35;
      noise.connect(ng).connect(ctx.destination);
      noise.start(now);
    }
  } catch { /* no audio: the boom is still visual */ }
}

function puffDust(boombox, count, power = 1) {
  const layer = boombox.querySelector('.puffs');
  for (let i = 0; i < count; i++) {
    const puff = document.createElement('span');
    puff.className = 'puff';
    const angle = Math.random() * Math.PI * 2;
    const dist = (60 + Math.random() * 90) * (0.7 + power * 0.35);
    puff.style.left = `${15 + Math.random() * 70}%`;
    puff.style.top = `${20 + Math.random() * 60}%`;
    puff.style.setProperty('--size', `${(30 + Math.random() * 40) * (0.8 + power * 0.25)}px`);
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
