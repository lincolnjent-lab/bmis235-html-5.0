import { readHistory, buildProfile, describe } from './parse.js';
import { initService, serviceText, onServiceChange } from './service.js';
import { setAccent } from './accent.js';
import { initMascot } from './mascot.js';
import { initCards } from './cards.js';
import { initBoombox } from './boombox.js';
import { initStyleMode } from './style-mode.js';
import { initWho, describeWho } from './who.js';

const $ = (id) => document.getElementById(id);
const announce = (text) => { $('card-announce').textContent = text; };

// ---- Upload and taste profile ----

const fileInput = $('file-input');
const errorBox = $('upload-error');
let profile = null; // kept for the recommendation step

document.querySelectorAll('[data-pick-file]').forEach((btn) => {
  btn.addEventListener('click', () => fileInput.click());
});

// Spotify splits its history into several files (StreamingHistory_music_0.json, _1.json…),
// so more than one file can be picked at once; their plays are combined.
fileInput.addEventListener('change', async () => {
  const files = [...fileInput.files];
  fileInput.value = ''; // let the same file be picked again
  if (!files.length) return;
  try {
    const texts = await Promise.all(files.map((f) => f.text()));
    const plays = texts.flatMap((t) => readHistory(t));
    profile = buildProfile(plays);
    showProfile(profile, files.length === 1 ? files[0].name : `${files.length} files`);
  } catch (err) {
    showError(err.message);
  }
});

$('try-sample').addEventListener('click', async () => {
  try {
    const res = await fetch(serviceText('sample'));
    if (!res.ok) throw new Error('Could not load the sample file.');
    loadText(await res.text(), 'sample data');
  } catch (err) {
    showError(err.message);
  }
});

function loadText(text, source) {
  try {
    profile = buildProfile(readHistory(text));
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
  setMode('songs'); // the profile lives in the songs view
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

// ---- Discovery dial and page modes ----

initService();

const dial = $('dial');
const dialButtons = [...dial.querySelectorAll('button')];
const mascot = initMascot({ guy: $('guy'), track: $('track'), bubble: $('bubble'), dial });
// The layout changes with the service, so put the guy back under the pressed button.
onServiceChange(() => mascot.moveTo(dialButtons.find((b) => b.getAttribute('aria-pressed') === 'true') || dialButtons[0], false));

function setMode(mode) {
  const style = mode === 'style';
  $('songs-area').hidden = style;
  $('style-panel').hidden = !style;
  $('bubble-taste').hidden = style;
  $('bubble-style').hidden = !style;
  if (!style && dialButtons.find((b) => b.getAttribute('aria-pressed') === 'true')?.dataset.mode === 'style') {
    press(dialButtons[0]);
  }
}

function press(btn) {
  dialButtons.forEach((b) => b.setAttribute('aria-pressed', String(b === btn)));
}

dialButtons.forEach((btn) => {
  btn.addEventListener('click', () => {
    press(btn);
    setMode(btn.dataset.mode);
    mascot.settle();
  });
});

// ---- Song cards, the boombox and the style screenshots ----

initCards(announce);

// Placeholder until real recommendations exist. `cover` is the album cover's main color;
// set it to null for a song with no cover and the boombox keeps its original colors.
initBoombox({
  boombox: $('boombox'),
  $,
  announce,
  song: {
    title: 'Dust Jacket',
    artist: 'Marrow Lane',
    cover: '#4cc9f0',
    meta: 'Sample · about 900 listeners',
    why: 'A lo-fi B-side with the hazy guitars of your top artists, from a debut almost nobody found.'
  }
});

initStyleMode({ $ });

// "Who are you?": three favorite artists plus 10 clicks on artists you know.
initWho({
  $,
  say: (text) => { $('style-say').textContent = text; },
  onDone(result) {
    profile = result;
    errorBox.hidden = true;
    setMode('songs'); // back to the home page (Play it safe)
    mascot.settle();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    const names = [...result.favorites.map((f) => f.name), ...result.known.map((k) => k.name)];
    $('artist-chips').replaceChildren(...names.slice(0, 6).map((name) => {
      const li = document.createElement('li');
      li.textContent = name;
      return li;
    }));
    $('taste-summary').textContent = describeWho(result);
    $('taste-stats').textContent = `From Who are you?: 3 favorites · ${result.known.length} artists you know · ${result.genres.length} genres`;
    $('taste-label').textContent = 'Your taste, from Who are you?';
    $('taste-empty').hidden = true;
    $('taste-full').hidden = false;
    announce(`Got it. ${describeWho(result)}`);
  }
});

document.querySelectorAll('[data-soon]').forEach((btn) => {
  btn.addEventListener('click', () => alert('Coming soon: recommendations are the next step.'));
});

setAccent();
