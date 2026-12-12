// "Who are you?": a quick way in when there's no listening history to upload.
// 1. Name three artists from different genres. If two share a genre, a pop-up
//    suggests swapping one out (you can keep going anyway).
// 2. Four artists show up. Click the ones you've listened to: each one clicked is
//    replaced by a similar artist. After 15 clicks you can finish; at 25 it finishes itself.
//    None of these: four new artists, reshuffled across your genres.
//    No Likey: the artists start to shiver; click one and it shatters. That artist
//    is gone from your songs, and their whole genre is out of the quiz and the picks.
//    Undo: plays the last step backwards (a click, a reshuffle or a shatter, whose
//    shards fly back together), as many steps as you like.
import { GENRES, NEAR, ALL_ARTISTS, findArtist, genreFromApple } from './artists.js';
import { searchApple, squash } from './itunes.js';
import { setAccent } from './accent.js';

const MIN = 15;
const MAX = 25;
const SLOTS = 4;

// What the guide says when you open Know your style.
export function welcome() {
  let done = false;
  try { done = Boolean(localStorage.getItem('freshfinds-quiz-v1')); } catch { /* private mode */ }
  return done
    ? "Back for round two? Retake the quiz and I'll fine-tune your picks."
    : "Let's get to know you. Up for a quick quiz?";
}

export function initWho({ $, say, onDone }) {
  const panel = $('who');
  const form = $('who-form');
  const pickStep = $('who-pick');
  const grid = $('who-grid');
  const error = $('who-error');
  const count = $('who-count');
  const bar = $('who-bar');
  const done = $('who-done');
  const nudge = $('who-nudge');
  const inputs = [...form.querySelectorAll('input')];
  const next = form.querySelector('button[type="submit"]');

  // Suggestions while typing.
  const list = $('artist-list');
  list.replaceChildren(...ALL_ARTISTS.map(({ name }) => Object.assign(document.createElement('option'), { value: name })));

  let favorites = []; // [{ name, genre }]
  let known = []; // artists clicked
  let seen = []; // every artist shown
  let used = new Set(); // names shown or typed, so nothing repeats
  let weights = {};
  let finished = false;
  let disliked = []; // artist names
  let questioned = new Set(); // genres ruled out with No Likey
  let shuffles = 0;
  const noLikey = $('who-nolikey');
  const undoBtn = $('who-undo');
  let history = []; // snapshots taken before each step
  let timers = []; // delayed swaps still to come, cancelled by Undo
  const later = (fn, ms) => timers.push(setTimeout(fn, ms));

  $('who-start').addEventListener('click', () => {
    panel.hidden = false;
    $('style-start').hidden = true;
    say('First things first: three artists you love, from three different genres.');
    inputs[0].focus();
  });
  $('who-cancel').addEventListener('click', () => {
    close();
    say("No rush. I'll be right here when you're ready.");
  });

  function close() {
    panel.hidden = true;
    form.hidden = false;
    pickStep.hidden = true;
    nudge.hidden = true;
    $('style-start').hidden = false;
    error.hidden = true;
    inputs.forEach((i) => i.classList.remove('is-same'));
  }

  // Editing an artist puts the pop-up away.
  inputs.forEach((i) => i.addEventListener('input', () => {
    nudge.hidden = true;
    inputs.forEach((x) => x.classList.remove('is-same'));
  }));

  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const typed = inputs.map((i) => i.value.trim());
    if (typed.some((t) => !t)) {
      error.textContent = 'Fill in all three.';
      error.hidden = false;
      return;
    }
    error.hidden = true;
    next.disabled = true;
    next.textContent = 'Looking them up…';
    favorites = await Promise.all(typed.map(lookUp));
    next.disabled = false;
    next.textContent = 'Next';

    // Two (or three) in the same genre: suggest more variety before going on.
    const same = favorites.map((f, i) => f.genre && favorites.some((g, j) => j !== i && g.genre === f.genre));
    if (same.some(Boolean) && nudge.hidden) {
      inputs.forEach((input, i) => input.classList.toggle('is-same', same[i]));
      nudge.hidden = false;
      say('Those sound alike. Mix it up?');
      return;
    }
    nudge.hidden = true;
    begin();
  });

  $('who-change').addEventListener('click', () => {
    nudge.hidden = true;
    const i = inputs.findIndex((x) => x.classList.contains('is-same'));
    const last = inputs.map((x) => x.classList.contains('is-same')).lastIndexOf(true);
    inputs[last >= 0 ? last : Math.max(i, 0)].select();
  });
  $('who-keep').addEventListener('click', () => {
    nudge.hidden = true;
    begin();
  });

  function begin() {
    inputs.forEach((x) => x.classList.remove('is-same'));
    known = [];
    seen = [];
    weights = {};
    finished = false;
    disliked = [];
    questioned = new Set();
    shuffles = 0;
    history = [];
    undoBtn.disabled = true;
    setNoLikey(false);
    used = new Set(favorites.map((f) => f.name.toLowerCase()));
    favorites.forEach((f) => { if (f.genre) weights[f.genre] = (weights[f.genre] || 0) + 3; });
    startPicking();
  }

  // Our list first; if it isn't there, Apple's search (from the browser, then our server).
  async function lookUp(typed) {
    const found = findArtist(typed);
    if (found) return found;
    try {
      const results = await searchApple({ term: typed, entity: 'musicArtist', limit: '5' }, 5000);
      const hit = results.find((r) => squash(r.artistName) === squash(typed)) || results[0];
      if (hit) return { name: hit.artistName, genre: genreFromApple(hit.primaryGenreName) };
    } catch { /* try our server */ }
    try {
      const res = await fetch(`/api/genre?${new URLSearchParams({ artist: typed })}`);
      if (res.ok) {
        const { name, genre } = await res.json();
        return { name: name || typed, genre: genreFromApple(genre) };
      }
    } catch { /* offline: the other two artists carry it */ }
    return { name: typed, genre: null };
  }

  // Your genres first, then the ones next to them, then everything else;
  // never a genre you've ruled out with No Likey.
  function genreOrder() {
    let mine = [...new Set(favorites.map((f) => f.genre).filter(Boolean))];
    if (!mine.length) mine = ['Pop', 'Hip-Hop', 'Indie'];
    const order = [...new Set([...mine, ...mine.flatMap((g) => NEAR[g]), ...Object.keys(GENRES)])];
    const ok = order.filter((g) => !questioned.has(g));
    return ok.length ? ok : order;
  }
  // The first unused artist from any of these genres, in order.
  const firstFrom = (genres) => {
    for (const g of genres) {
      const a = nearest(g);
      if (a) return a;
    }
    return null;
  };

  function startPicking() {
    form.hidden = true;
    pickStep.hidden = false;
    // Spread the four over your genres and the genres closest to them.
    const order = genreOrder().slice(0, 6);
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
    if (!questioned.has(artist.genre)) {
      const a = nearest(artist.genre, artist.name);
      if (a) return a;
    }
    return firstFrom([...NEAR[artist.genre].filter((g) => !questioned.has(g)), ...genreOrder()]);
  }

  function tile(artist) {
    const li = document.createElement('li');
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'who-artist';
    fill(btn, artist);
    btn.addEventListener('mouseenter', () => setAccent(GENRES[btn.dataset.genre].color));
    btn.addEventListener('click', () => (pickStep.classList.contains('is-nolikey') ? shatter(btn) : listened(btn)));
    li.append(btn);
    return li;
  }

  function fill(btn, artist) {
    seen.push(artist);
    btn.dataset.name = artist.name;
    btn.dataset.genre = artist.genre;
    btn.style.setProperty('--song', GENRES[artist.genre].color);
    const initials = artist.name.replace(/^the\s+/i, '').split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase();
    btn.innerHTML = '<span class="who-face" aria-hidden="true"></span><span class="title"></span><span class="artist"></span>';
    btn.querySelector('.who-face').textContent = initials;
    btn.querySelector('.title').textContent = artist.name;
    btn.querySelector('.artist').textContent = artist.genre;
  }

  const tilesNow = () => [...grid.querySelectorAll('.who-artist')].map((b) => ({ name: b.dataset.name, genre: b.dataset.genre }));
  function snapshot(kind, extra = {}) {
    history.push({
      kind,
      known: [...known],
      seen: [...seen],
      used: new Set(used),
      weights: { ...weights },
      disliked: [...disliked],
      questioned: new Set(questioned),
      shuffles,
      tiles: tilesNow(),
      ...extra
    });
    undoBtn.disabled = false;
    return history[history.length - 1];
  }

  function listened(btn) {
    if (finished) return;
    snapshot('click');
    const artist = { name: btn.dataset.name, genre: btn.dataset.genre };
    known.push(artist);
    weights[artist.genre] = (weights[artist.genre] || 0) + 1;
    update();
    if (known.length >= MAX) return finish();
    swap(btn, similar(artist));
  }

  function swap(btn, artist) {
    if (!artist) return;
    btn.classList.remove('is-new');
    void btn.offsetWidth; // restart the pop-in
    fill(btn, artist);
    btn.classList.add('is-new');
  }

  // None of these: four brand-new artists, without counting a click. The genres are
  // reshuffled too, so every spot gets a different face and color.
  $('who-shuffle').addEventListener('click', () => {
    setNoLikey(false);
    snapshot('shuffle');
    shuffles += 1;
    const order = genreOrder();
    const start = (shuffles * 2) % Math.min(order.length, 6);
    const genres = [...order.slice(start, 6), ...order.slice(0, start), ...order.slice(6)];
    const onScreen = new Set([...grid.querySelectorAll('.who-artist')].map((b) => b.dataset.genre));
    // Prefer genres that aren't already in the spots, then any.
    const fresh = [...genres.filter((g) => !onScreen.has(g)), ...genres];
    [...grid.querySelectorAll('.who-artist')].forEach((btn, i) => {
      const pick = firstFrom([fresh[i % fresh.length], ...fresh]);
      later(() => swap(btn, pick), i * 70);
    });
    say('Fresh batch. Any of these?');
  });

  // No Likey: the artists shiver until you pick the one you don't like (or press it again).
  function setNoLikey(on) {
    pickStep.classList.toggle('is-nolikey', on);
    noLikey.setAttribute('aria-pressed', String(on));
    noLikey.textContent = on ? 'Never mind' : 'No Likey';
    grid.querySelectorAll('.who-artist').forEach((b, i) => {
      b.style.setProperty('--shiver-delay', `${-i * 0.09}s`);
      b.setAttribute('aria-label', on ? `Shatter ${b.dataset.name}` : b.dataset.name);
    });
  }
  noLikey.addEventListener('click', () => {
    const on = !pickStep.classList.contains('is-nolikey');
    setNoLikey(on);
    say(on ? "Who don't you like? Click them." : "Click the artists you've listened to.");
  });

  function shatter(btn) {
    const artist = { name: btn.dataset.name, genre: btn.dataset.genre };
    const snap = snapshot('shatter', { index: [...grid.querySelectorAll('.who-artist')].indexOf(btn) });
    setNoLikey(false);
    disliked.push(artist.name);
    questioned.add(artist.genre);
    delete weights[artist.genre];
    say(`No more ${artist.name}, and I'm done with ${artist.genre} altogether.`);
    snap.shards = breakApart(btn);
    // Any other artist from that genre on screen goes too, quietly.
    grid.querySelectorAll('.who-artist').forEach((b) => {
      if (b !== btn && b.dataset.genre === artist.genre) swap(b, firstFrom(genreOrder()));
    });
    later(() => swap(btn, firstFrom(genreOrder())), 650);
  }

  // Undo: put everything back as it was before the last step, and play it in reverse.
  undoBtn.addEventListener('click', () => {
    const snap = history.pop();
    undoBtn.disabled = !history.length;
    if (!snap || finished) return;
    timers.forEach(clearTimeout);
    timers = [];
    setNoLikey(false);
    ({ known, used, weights, disliked, questioned, shuffles } = snap);
    known = [...known];
    update();
    pickStep.classList.remove('is-rewinding');
    void pickStep.offsetWidth;
    pickStep.classList.add('is-rewinding');
    later(() => pickStep.classList.remove('is-rewinding'), 900);

    const btns = [...grid.querySelectorAll('.who-artist')];
    const order = snap.kind === 'shuffle' ? btns.map((_, i) => btns.length - 1 - i) : btns.map((_, i) => i);
    order.forEach((i, step) => {
      const btn = btns[i];
      const was = snap.tiles[i];
      if (!was) return;
      if (snap.kind === 'shatter' && i === snap.index) return rewindShatter(btn, was, snap.shards);
      if (btn.dataset.name !== was.name) later(() => unswap(btn, was), step * 70);
    });
    later(() => { seen = snap.seen; }, 1000);
    say({
      click: 'Rewound. Take that back.',
      shuffle: 'Rewound. Back to the last batch.',
      shatter: `Rewound. ${snap.tiles[snap.index]?.name} is back in one piece.`
    }[snap.kind]);
  });

  // The newer artist shrinks away (the pop-in, backwards) and the old one is back.
  function unswap(btn, artist) {
    btn.classList.remove('is-new', 'is-unpop');
    void btn.offsetWidth;
    btn.classList.add('is-unpop');
    later(() => {
      btn.classList.remove('is-unpop');
      fill(btn, artist);
      btn.classList.add('is-back');
      later(() => btn.classList.remove('is-back'), 300);
    }, 240);
  }

  // The replacement shrinks away, then the shards fly back in and fuse into the artist.
  function rewindShatter(btn, artist, shards = []) {
    btn.classList.remove('is-new');
    void btn.offsetWidth;
    btn.classList.add('is-unpop');
    later(() => {
      btn.classList.remove('is-unpop');
      fill(btn, artist);
      btn.classList.add('is-shattered');
      breakApart(btn, shards, true);
      later(() => {
        btn.classList.remove('is-shattered');
        btn.classList.add('is-fused');
        later(() => btn.classList.remove('is-fused'), 450);
      }, 640);
    }, 240);
  }

  // Splits the tile's circle into shards that fly apart. With `back`, the same shards
  // start scattered and fly together instead.
  function breakApart(btn, given = null, back = false) {
    const face = btn.querySelector('.who-face');
    const r = face.getBoundingClientRect();
    const layer = document.createElement('div');
    layer.className = 'shards';
    Object.assign(layer.style, { left: `${r.left + window.scrollX}px`, top: `${r.top + window.scrollY}px`, width: `${r.width}px`, height: `${r.height}px` });
    layer.style.setProperty('--song', btn.style.getPropertyValue('--song'));
    if (back) layer.classList.add('is-back');
    const cuts = 8;
    const shards = given?.length ? given : Array.from({ length: cuts }, (_, i) => {
      const mid = ((i + 0.5) / cuts) * Math.PI * 2;
      const dist = 50 + Math.random() * 60;
      return { dx: Math.cos(mid) * dist, dy: Math.sin(mid) * dist + 30, rot: (Math.random() - 0.5) * 200 };
    });
    shards.forEach((sh, i) => {
      const a1 = (i / cuts) * Math.PI * 2;
      const a2 = ((i + 1) / cuts) * Math.PI * 2;
      const pt = (a) => `${50 + 72 * Math.cos(a)}% ${50 + 72 * Math.sin(a)}%`;
      const shard = document.createElement('i');
      shard.style.clipPath = `polygon(50% 50%, ${pt(a1)}, ${pt(a2)})`;
      shard.style.setProperty('--dx', `${sh.dx}px`);
      shard.style.setProperty('--dy', `${sh.dy}px`);
      shard.style.setProperty('--rot', `${sh.rot}deg`);
      layer.append(shard);
    });
    document.body.append(layer);
    btn.classList.add('is-shattered');
    setTimeout(() => {
      layer.remove();
      if (!back) btn.classList.remove('is-shattered');
    }, 700);
    return shards;
  }

  done.addEventListener('click', finish);

  // The bar fills to the 15 mark first, then on toward 25.
  function update() {
    const n = known.length;
    const goal = n < MIN ? MIN : MAX;
    count.textContent = `${n} / ${goal}`;
    bar.style.width = `${(n / MAX) * 100}%`;
    bar.classList.toggle('is-past', n >= MIN);
    bar.style.setProperty('--n', Math.max(n, 1));
    done.hidden = n < MIN;
    if (!n) return;
    if (n < MIN) say(MIN - n === 1 ? 'One more!' : `Nice. ${MIN - n} more.`);
    else if (n === MIN) say(`That's enough to know you. Keep going (up to ${MAX}) or hit Done.`);
    else if (n < MAX) say(`${MAX - n} left, or hit Done.`);
  }

  function finish() {
    if (finished) return;
    finished = true;
    undoBtn.disabled = true;
    say('Got it. I know who you are now.');
    grid.querySelectorAll('button').forEach((b) => { b.disabled = true; });
    done.disabled = true;
    const genres = Object.entries(weights).filter(([g]) => !questioned.has(g)).sort((a, b) => b[1] - a[1]);
    const knownNames = new Set([...favorites, ...known].map((a) => a.name));
    const skipped = seen.filter((a) => !knownNames.has(a.name) && !disliked.includes(a.name));
    setTimeout(() => {
      close();
      done.disabled = false;
      say(welcome());
      onDone({ favorites, known, skipped, genres, disliked, questioned: [...questioned] });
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
