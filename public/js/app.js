import { readPlays, buildProfile, describe } from './parse.js';

const $ = (id) => document.getElementById(id);
const root = document.documentElement;
const setAccent = (color) => root.style.setProperty('--accent', color || 'var(--red)');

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
