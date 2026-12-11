// "Who are you?": a quick way in when there's no listening history to upload.
// 1. Name three artists from different genres.
// 2. Five artists show up. Click the ones you've listened to: each one clicked is
//    replaced by a similar artist. After 10 clicks it builds your taste and goes home.
import { GENRES, NEAR, ALL_ARTISTS, findArtist, genreFromApple } from './artists.js';
import { setAccent } from './accent.js';

const GOAL = 10;
const SLOTS = 5;

export function initWho({ $, say, onDone }) {
  const panel = $('who');
  const form = $('who-form');
  const pickStep = $('who-pick');
  const grid = $('who-grid');
  const error = $('who-error');
  const count = $('who-count');
  const bar = $('who-bar');
  const inputs = [...form.querySelectorAll('input')];

  // Suggestions while typing.
  const list = $('artist-list');
  list.replaceChildren(...ALL_ARTISTS.map(({ name }) => Object.assign(document.createElement('option'), { value: name })));

  let favorites = []; // [{ name, genre }]
  let known = []; // artists clicked
  let used = new Set(); // names shown or typed, so nothing repeats
  let weights = {};

  $('who-start').addEventListener('click', () => {
    panel.hidden = false;
    $('shot-area').hidden = true;
    $('who-start').hidden = true;
    say('Who are you? Give me three artists from different genres.');
    inputs[0].focus();
  });
  $('who-cancel').addEventListener('click', close);

  function close() {
    panel.hidden = true;
    form.hidden = false;
    pickStep.hidden = true;
    $('shot-area').hidden = false;
    $('who-start').hidden = false;
    error.hidden = true;
  }

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const typed = inputs.map((i) => i.value.trim());
    if (typed.some((t) => !t)) {
      error.textContent = 'Fill in all three.';
      error.hidden = false;
      return;
    }
    error.hidden = true;
    const next = form.querySelector('button[type="submit"]');
    next.disabled = true;
    favorites = await Promise.all(typed.map(lookUp));
    next.disabled = false;

    known = [];
    weights = {};
    used = new Set(favorites.map((f) => f.name.toLowerCase()));
    favorites.forEach((f) => { if (f.genre) weights[f.genre] = (weights[f.genre] || 0) + 3; });
    startPicking();
  });

  // Our list first; if it isn't there, ask Apple's search for the genre.
  async function lookUp(typed) {
    const found = findArtist(typed);
    if (found) return found;
    try {
      const res = await fetch(`/api/genre?${new URLSearchParams({ artist: typed })}`);
      if (res.ok) {
        const { name, genre } = await res.json();
        return { name: name || typed, genre: genreFromApple(genre) };
      }
    } catch { /* offline: the other two artists carry it */ }
    return { name: typed, genre: null };
  }

  function startPicking() {
    form.hidden = true;
    pickStep.hidden = false;
    // Spread the five over your three genres and the genres closest to them.
    let mine = [...new Set(favorites.map((f) => f.genre).filter(Boolean))];
    if (!mine.length) mine = ['Pop', 'Hip-Hop', 'Indie'];
    const order = [...mine, ...mine.flatMap((g) => NEAR[g]).filter((g) => !mine.includes(g))];
    const picks = [];
    for (let i = 0; picks.length < SLOTS && i < 40; i++) {
      const genre = order[i % order.length];
      const fav = favorites.find((f) => f.genre === genre && GENRES[genre].artists.includes(f.name));
      const a = nearest(genre, fav?.name);
      if (a) picks.push(a);
    }
    grid.replaceChildren(...picks.map(tile));
    update();
    say("Click the artists you've listened to.");
    grid.querySelector('button')?.focus();
  }

  // The unused artist closest to `name` in its genre's list (or the first unused one).
  function nearest(genre, name) {
    const names = GENRES[genre].artists;
    const from = Math.max(names.indexOf(name), 0);
    for (let d = 0; d < names.length; d++) {
      for (const i of [from + d, from - d]) {
        const n = names[(i + names.length) % names.length];
        if (!used.has(n.toLowerCase())) {
          used.add(n.toLowerCase());
          return { name: n, genre };
        }
      }
    }
    return null;
  }

  function similar(artist) {
    return nearest(artist.genre, artist.name) || NEAR[artist.genre].map((g) => nearest(g)).find(Boolean);
  }

  function tile(artist) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'who-artist';
    fill(btn, artist);
    btn.addEventListener('mouseenter', () => setAccent(GENRES[btn.dataset.genre].color));
    btn.addEventListener('click', () => listened(btn));
    li.append(btn);
    return li;
  }

  function fill(btn, artist) {
    btn.dataset.name = artist.name;
    btn.dataset.genre = artist.genre;
    btn.style.setProperty('--song', GENRES[artist.genre].color);
    const initials = artist.name.replace(/^the\s+/i, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    btn.innerHTML = '<span class="who-face" aria-hidden="true"></span><span class="title"></span><span class="artist"></span>';
    btn.querySelector('.who-face').textContent = initials;
    btn.querySelector('.title').textContent = artist.name;
    btn.querySelector('.artist').textContent = artist.genre;
  }

  function listened(btn) {
    if (known.length >= GOAL) return;
    const artist = { name: btn.dataset.name, genre: btn.dataset.genre };
    known.push(artist);
    weights[artist.genre] = (weights[artist.genre] || 0) + 1;
    update();
    if (known.length >= GOAL) return finish();
    swap(btn, similar(artist));
  }

  function swap(btn, artist) {
    if (!artist) return;
    btn.classList.remove('is-new');
    void btn.offsetWidth; // restart the pop-in
    fill(btn, artist);
    btn.classList.add('is-new');
  }

  // None of these: new faces in every spot, without counting a click.
  $('who-shuffle').addEventListener('click', () => {
    grid.querySelectorAll('.who-artist').forEach((btn) => {
      const genres = [btn.dataset.genre, ...NEAR[btn.dataset.genre]];
      swap(btn, genres.map((g) => nearest(g)).find(Boolean));
    });
  });

  function update() {
    count.textContent = `${known.length} / ${GOAL}`;
    bar.style.width = `${(known.length / GOAL) * 100}%`;
    const left = GOAL - known.length;
    if (known.length && left) say(left === 1 ? 'One more!' : `Nice. ${left} more.`);
  }

  function finish() {
    say('Got it. I know who you are now.');
    grid.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    const genres = Object.entries(weights).sort((a, b) => b[1] - a[1]);
    setTimeout(() => {
      close();
      say('Show me some album covers you love.');
      onDone({ favorites, known, genres });
    }, 900);
  }
}

// "Mostly R&B and Indie, with some Folk."
export function describeWho({ genres }) {
  const names = genres.map(([g]) => g);
  if (!names.length) return 'You listen to a bit of everything.';
  const main = names.slice(0, 2).join(' and ');
  return names[2] ? `Mostly ${main}, with some ${names[2]}.` : `Mostly ${main}.`;
}
