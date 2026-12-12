import { readHistory, buildProfile, describe } from './parse.js';
import { initService, serviceText, onServiceChange } from './service.js';
import { setAccent } from './accent.js';
import { initMascot } from './mascot.js';
import { initCards } from './cards.js';
import { initBoombox } from './boombox.js';
import { initWho, describeWho, welcome } from './who.js';
import { initUploadHelp } from './upload-help.js';
import { initDots } from './dots.js';
import { buildRecs, coverColor } from './recs.js';
import { findWeird } from './weird.js';
import { initSuper } from './super.js';

const $ = (id) => document.getElementById(id);
const announce = (text) => { $('card-announce').textContent = text; };

// ---- Upload and taste profile ----

const fileInput = $('file-input');
const errorBox = $('upload-error');
let profile = null; // kept for the recommendation step

// The upload buttons explain how to get your history first (a pop-up, or on a phone a
// small window that then asks whether to pick the file).
initUploadHelp({ pick: () => fileInput.click() });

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

// Modes: "songs" (Play it safe), "style" (Know your style) and "weird" (Get weird).
function setMode(mode) {
  const style = mode === 'style';
  const weird = mode === 'weird';
  $('songs-area').hidden = style;
  $('main-groups').hidden = weird;
  $('weird-groups').hidden = !weird;
  $('songs-label').textContent = weird ? 'Small creators' : 'Your fresh finds';
  $('style-panel').hidden = !style;
  $('bubble-taste').hidden = style || weird;
  $('bubble-style').hidden = !style;
  $('bubble-weird').hidden = !weird;
  if (style && $('who').hidden && $('ss').hidden) $('style-say').textContent = welcome();
  if (style) superQuiz?.refresh();
  if (weird) loadWeird();
  // Code can change the mode too (the quiz, an upload): keep the dial in step.
  const pressed = dialButtons.find((b) => b.getAttribute('aria-pressed') === 'true');
  if (pressed?.dataset.mode !== mode) press(dialButtons.find((b) => b.dataset.mode === mode) || dialButtons[0]);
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

// ---- Song cards and the boombox ----

initCards(announce);

// Placeholder until real recommendations exist. `cover` is the album cover's main color;
// set it to null for a song with no cover and the boombox keeps its original colors.
const boom = initBoombox({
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


// "Who are you?": three favorite artists plus 15–25 clicks on artists you know.
// Its answers fill the taste box, then real songs from Apple replace the sample cards.
const QUIZ_KEY = 'freshfinds-quiz-v1';

const savedQuiz = () => { try { return JSON.parse(localStorage.getItem(QUIZ_KEY) || 'null'); } catch { return null; } };

// Both quizzes end here: show the taste, then find real songs for it.
async function useResult(result, note) {
  setMode('songs'); // back to the home page (Play it safe)
  mascot.settle();
  window.scrollTo({ top: 0, behavior: 'smooth' });
  showQuizTaste(result);
  announce(`${note} ${describeWho(result)} Finding songs for you…`);
  const grids = document.querySelectorAll('#main-groups .grid[data-group]');
  grids.forEach((g) => g.classList.add('is-loading'));
  try {
    const recs = await buildRecs(result);
    await paintCovers(recs);
    showRecs(recs);
    announce(`Here are your fresh finds. ${describeWho(result)}`);
    try { localStorage.setItem(QUIZ_KEY, JSON.stringify({ result, recs })); } catch { /* full or private */ }
  } catch {
    try { localStorage.setItem(QUIZ_KEY, JSON.stringify({ result, recs: savedQuiz()?.recs || null })); } catch { /* full or private */ }
    $('taste-stats').textContent += " · Couldn't reach Apple's catalog, so these are sample songs";
  } finally {
    grids.forEach((g) => g.classList.remove('is-loading'));
    superQuiz.refresh();
  }
}

const sayStyle = (text) => { $('style-say').textContent = text; };
initWho({ $, say: sayStyle, onDone: (result) => useResult(remember(result), 'Got it.') });

// Taking "Who are you?" again doesn't wipe what we already learned: artists you said you
// know (in either quiz) stay known, dislikes stay, and your old genres still count for half.
function remember(fresh) {
  const old = savedQuiz()?.result;
  if (!old) return fresh;
  const liked = new Set([...fresh.favorites, ...fresh.known].map((a) => a.genre));
  const out = new Set([...(fresh.questioned || []), ...(old.questioned || []).filter((g) => !liked.has(g))]);
  const names = new Set([...fresh.favorites, ...fresh.known].map((a) => a.name));
  const known = [...fresh.known];
  [...old.favorites, ...old.known].forEach((a) => {
    if (!names.has(a.name) && !out.has(a.genre)) { names.add(a.name); known.push(a); }
  });
  const weights = {};
  old.genres.forEach(([g, n]) => { weights[g] = n / 2; });
  fresh.genres.forEach(([g, n]) => { weights[g] = (weights[g] || 0) + n; });
  return {
    ...fresh,
    known,
    disliked: [...new Set([...(old.disliked || []), ...(fresh.disliked || [])])],
    unheard: (old.unheard || []).filter((a) => !names.has(a.name) && !out.has(a.genre)),
    questioned: [...out],
    genres: Object.entries(weights).filter(([g]) => !out.has(g)).sort((a, b) => b[1] - a[1]),
    swipes: old.swipes || 0
  };
}

// "Super Specific": the swipe quiz, unlocked by "Who are you?".
const superQuiz = initSuper({ $, say: sayStyle, saved: savedQuiz, onDone: (result, n) => useResult(result, `${n} swipes in.`) });

function showQuizTaste(result) {
  profile = result;
  errorBox.hidden = true;
  const out = new Set(result.questioned || []);
  const names = [...result.favorites.map((f) => f.name), ...result.known.filter((k) => !out.has(k.genre)).map((k) => k.name)];
  $('artist-chips').replaceChildren(...names.slice(0, 6).map((name) => {
    const li = document.createElement('li');
    li.textContent = name;
    return li;
  }));
  $('taste-summary').textContent = describeWho(result);
  $('taste-stats').textContent = `From Who are you?: 3 favorites · ${result.known.length} artists you know · ${result.genres.length} genres${result.swipes ? ` · ${result.swipes} swipes` : ''}`;
  $('taste-label').textContent = 'Your taste, from Who are you?';
  $('taste-empty').hidden = true;
  $('taste-full').hidden = false;
}

// Each song's color comes from its real cover.
async function paintCovers(recs) {
  const all = [...recs.main, ...recs.rare, ...(recs.rarest ? [recs.rarest] : [])];
  await Promise.all(all.map(async (s) => { s.color = await coverColor(s); }));
  if (recs.rarest) recs.rarest.cover = recs.rarest.color;
}

function showRecs(recs) {
  initCards(announce, { main: recs.main, rare: recs.rare });
  const genresOf = (list) => [...new Set(list.map((s) => s.genre))].slice(0, 3);
  const label = (list, fallback) => (list.length ? `From ${genresOf(list).join(', ').replace(/, ([^,]*)$/, ' and $1')}` : fallback);
  $('g-main').textContent = label(recs.main, 'From your main genres');
  $('g-rare').textContent = label(recs.rare, 'From your rarer genres');
  if (recs.rarest) boom.setSong(recs.rarest);
}

// ---- Get weird: small artists who still sound like you ----

let weirdFor = null; // the liked artists the current small-artist songs came from
let weirdLoading = null;

function likedArtists() {
  if (profile?.topArtists) return profile.topArtists.map((a) => a.name);
  if (profile?.favorites) return [...profile.favorites, ...profile.known].map((a) => a.name);
  return ['Phoebe Bridgers', 'Mac DeMarco', 'Frank Ocean', 'Tame Impala', 'Clairo', 'Steve Lacy'];
}

async function loadWeird() {
  const liked = likedArtists();
  const key = liked.join('|');
  if (weirdFor === key || weirdLoading) return;
  const say = (text) => { $('weird-say').textContent = text; };
  const grids = document.querySelectorAll('#weird-groups .grid');
  say('Digging through the crates for artists almost nobody has found yet…');
  grids.forEach((g) => g.classList.add('is-loading'));
  try {
    weirdLoading = findWeird(liked);
    const songs = await weirdLoading;
    await Promise.all([...songs.tiny, ...songs.small].map(async (s) => { s.color = await coverColor(s); }));
    initCards(announce, songs);
    $('g-tiny').parentElement.hidden = !songs.tiny.length;
    $('g-small').parentElement.hidden = !songs.small.length;
    weirdFor = key;
    say('These artists have tiny fanbases, and some have barely a hundred fans. Find one you like? Follow them, save the song, tell a friend. That\'s how small creators keep going.');
  } catch {
    say("I couldn't reach the small artists right now. Press Get weird again in a bit.");
  } finally {
    weirdLoading = null;
    grids.forEach((g) => g.classList.remove('is-loading'));
  }
}

// Hover, focus or play a song and the guide says why it was picked.
document.addEventListener('song-focus', ({ detail: song }) => {
  if (song.fans != null) {
    $('weird-why').textContent = `${song.title}: ${song.why}`;
    $('weird-why').hidden = false;
    return;
  }
  const line = $('taste-why');
  line.textContent = `${song.title}: ${song.why}`;
  line.hidden = false;
});

// Coming back later: show the last quiz's taste and songs.
try {
  const saved = JSON.parse(localStorage.getItem(QUIZ_KEY) || 'null');
  if (saved?.result) showQuizTaste(saved.result);
  if (saved?.recs) showRecs(saved.recs);
} catch { /* nothing saved */ }
document.querySelectorAll('[data-soon]').forEach((btn) => {
  btn.addEventListener('click', () => alert('Coming soon: recommendations are the next step.'));
});

setAccent();
initDots();
