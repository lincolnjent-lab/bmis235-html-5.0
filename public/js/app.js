import { readPlays, buildProfile, describe } from './parse.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
let baseAccent = 'var(--red)'; // becomes the rarest find's cover color once it's revealed
const setAccent = (color) => root.style.setProperty('--accent', color || baseAccent);

// ---- Upload and taste profile ----

const fileInput = $('file-input');
const errorBox = $('upload-error');
let profile = null; // kept for the recommendation step

document.querySelectorAll('[data-pick-file]').forEach((btn) => {
  btn.addEventListener('click', () => fileInput.click());
});

fileInput.addEventListener('change', async () => {
  const file = fileInput.files[0];
  fileInput.value = ''; // let the same file be picked again
  if (file) loadText(await file.text(), file.name);
});

$('try-sample').addEventListener('click', async () => {
  try {
    const res = await fetch('sample/apple-music-play-activity-sample.csv');
    if (!res.ok) throw new Error('Could not load the sample file.');
    loadText(await res.text(), 'sample data');
  } catch (err) {
    showError(err.message);
  }
});

function loadText(text, source) {
  try {
    profile = buildProfile(readPlays(text));
    showProfile(profile, source);
  } catch (err) {
    showError(err.message);
  }
}

function showError(message) {
  errorBox.textContent = message;
  errorBox.hidden = false;
}

function showProfile(p, source) {
  errorBox.hidden = true;
  const chips = $('artist-chips');
  chips.replaceChildren(...p.topArtists.slice(0, 5).map((a) => {
    const li = document.createElement('li');
    li.textContent = a.name;
    const count = document.createElement('span');
    count.textContent = a.plays;
    count.setAttribute('aria-label', `${a.plays} plays`);
    li.append(count);
    return li;
  }));
  $('taste-summary').textContent = describe(p);
  const parts = [`${p.totalPlays.toLocaleString()} plays`, `${p.artistCount} artists`, `${p.songCount} songs`];
  if (p.skipped) parts.push(`${p.skipped} skips ignored`);
  $('taste-stats').textContent = `From ${source}: ${parts.join(' · ')}`;
  $('taste-label').textContent = 'Your taste, from your upload';
  $('taste-empty').hidden = true;
  $('taste-full').hidden = false;
}

// ---- Discovery dial: one option pressed at a time ----

const dialButtons = document.querySelectorAll('.dial button');
dialButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    dialButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
    $('dial-hint').textContent = btn.dataset.hint;
  });
});

// ---- Song tiles: hover or focus previews the song's color; click picks it ----

const tiles = document.querySelectorAll('.tile');
let picked = null;
const songColor = (tile) => tile && tile.style.getPropertyValue('--song');
tiles.forEach((tile) => {
  tile.addEventListener('mouseenter', () => setAccent(songColor(tile)));
  tile.addEventListener('focus', () => setAccent(songColor(tile)));
  tile.addEventListener('mouseleave', () => setAccent(songColor(picked)));
  tile.addEventListener('blur', () => setAccent(songColor(picked)));
  tile.addEventListener('click', () => {
    picked = picked === tile ? null : tile;
    tiles.forEach((t) => t.setAttribute('aria-pressed', String(t === picked)));
    setAccent(songColor(picked) || songColor(tile));
  });
});

document.querySelectorAll('[data-soon]').forEach((btn) => {
  btn.addEventListener('click', () => alert('Coming soon: recommendations are the next step.'));
});

// ---- Rarest find: blow the dust off the boombox ----

// Placeholder until real recommendations exist. `cover` is the album cover's main color;
// set it to null for a song with no cover and the boombox keeps its original colors.
const RAREST = {
  title: 'Dust Jacket',
  artist: 'Marrow Lane',
  cover: '#4cc9f0',
  meta: 'Sample · about 900 listeners',
  why: 'A lo-fi B-side with the hazy guitars of your top artists, from a debut almost nobody found.'
};

const boombox = $('boombox');
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
let revealed = false;

boombox.addEventListener('click', () => {
  if (!revealed) reveal(RAREST);
  else boombox.classList.toggle('is-playing'); // after the reveal, click to pause or play
});

function reveal(song) {
  revealed = true;
  const delay = reduceMotion ? 0 : 450;
  if (!reduceMotion) {
    boombox.classList.add('is-shaking');
    puffDust();
  }
  setTimeout(() => {
    boombox.classList.remove('is-shaking', 'is-dusty');
    if (song.cover) paintBoombox(song.cover);
    boombox.classList.add('is-playing');
    showRevealCard(song);
  }, delay);
}

// Recolor the boombox from the cover: the deck takes the cover color,
// the casing a muted version of it, the tape window a light version.
function paintBoombox(cover) {
  boombox.style.setProperty('--boom-main', cover);
  boombox.style.setProperty('--boom-body', `color-mix(in srgb, ${cover} 35%, #8f8d80)`);
  boombox.style.setProperty('--boom-trim', `color-mix(in srgb, ${cover} 45%, #fff4d6)`);
  boombox.style.setProperty('--boom-key', `color-mix(in srgb, ${cover} 20%, #e6e2d4)`);
}

function puffDust() {
  const layer = boombox.querySelector('.puffs');
  for (let i = 0; i < 18; i++) {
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

function showRevealCard(song) {
  const color = song.cover || '#e2382f';
  const card = $('reveal-card');
  card.style.setProperty('--reveal', color);
  $('reveal-title').textContent = song.title;
  $('reveal-artist').textContent = song.artist;
  $('reveal-meta').textContent = song.meta;
  $('reveal-why').textContent = song.why;
  card.hidden = false;
  $('boom-cta').textContent = 'Click the boombox to pause or play';
  boombox.setAttribute('aria-label', `Boombox playing ${song.title} by ${song.artist}. Click to pause or play.`);
  $('reveal-announce').textContent = `Your rarest find: ${song.title} by ${song.artist}.`;
  baseAccent = color;
  setAccent(color);
}
