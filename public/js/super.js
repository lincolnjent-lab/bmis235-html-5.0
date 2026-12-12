// "Super Specific": a swipe quiz that sharpens the results of "Who are you?".
// It unlocks once that quiz is done, and shows one artist at a time:
//   right  I know them          (their genre counts for more)
//   left   never heard of them  (they go to the front of your recommendations)
//   down   I don't like them    (never suggested; two in a genre, with none known there, rules the genre out)
//   up     flip the card over to an "Artist's Profile" link (their Apple Music or Spotify page)
// Artists come from your genres first (ones the first quiz didn't show), mixed with the
// genres next door and now and then something further out; then from artists similar to
// the ones you know (Deezer). It keeps moving between genres so it never gets samey.
// It never runs out on its own; after 50 swipes it reminds you that you can stop.

import { GENRES, NEAR } from './artists.js';
import { findArtist, related, fans } from './weird.js';
import { squash } from './itunes.js';
import { getService, onServiceChange } from './service.js';
import { artistLinkNow, findArtistLink } from './links.js';

const REMIND_AT = 50;
const MAX_RUN = 2;  // cards in a row from one genre
const BORED = 3;    // "never heard of them" swipes in a row before we change genre
const COOL = 6;     // cards before that genre can come back
const FAR = 90; // pixels of drag that count as a swipe
const DIRS = { right: 'I know them', left: 'Never heard of them', down: "Don't like them", up: "Artist's profile" };

export function initSuper({ $, say, saved, onDone }) {
  const startBtn = $('ss-start');
  const lock = $('ss-lock');
  const panel = $('ss');
  const rules = $('ss-rules');
  const play = $('ss-play');
  const deck = $('ss-deck');
  const count = $('ss-count');
  const remind = $('ss-remind');
  const doneBtn = $('ss-done');

  let base = null;    // the saved quiz result we're sharpening
  let queue = [];     // the next few cards
  let used = new Set();
  let answers = [];   // { artist, dir }
  let growing = null; // a Deezer lookup for more artists, while one runs
  let card = null;    // the card on top
  let behind = null;  // the card waiting under it
  let history = [];   // what things looked like before each swipe, for Undo
  const undoBtn = $('ss-undo');
  let buckets = new Map(); // genre -> artists still to show
  let weights = {};   // how often each genre comes up
  let cool = new Map(); // genre -> cards until it can come back
  let lastGenre = null;
  let run = 0;        // cards in a row from lastGenre
  let lefts = 0;      // "never heard of them" swipes in a row

  // ---- Locked until "Who are you?" is done ----
  function refresh() {
    const ready = Boolean(saved()?.result);
    startBtn.disabled = !ready;
    startBtn.setAttribute('aria-describedby', ready ? '' : 'ss-lock');
    lock.hidden = ready;
  }
  refresh();

  startBtn.addEventListener('click', () => {
    base = saved()?.result;
    if (!base) return refresh();
    $('style-start').hidden = true;
    panel.hidden = false;
    rules.hidden = false;
    play.hidden = true;
    say("Super Specific: swipe through artists and I'll zero in on exactly what you like.");
    $('ss-go').focus();
  });

  $('ss-go').addEventListener('click', () => {
    rules.hidden = true;
    play.hidden = false;
    answers = [];
    history = [];
    undoBtn.disabled = true;
    remind.hidden = true;
    doneBtn.classList.remove('is-ready');
    buildQueue();
    count.textContent = '0 swiped';
    say('Right if you know them, left if they\'re new, down if they\'re not for you. Up flips the card.');
    next();
    play.scrollIntoView({ behavior: 'smooth', block: 'center' });
  });

  $('ss-cancel').addEventListener('click', () => {
    close();
    say('No worries. Those swipes are forgotten, so come back anytime.');
  });

  doneBtn.addEventListener('click', finish);
  undoBtn.addEventListener('click', undo);

  function close() {
    panel.hidden = true;
    $('style-start').hidden = false;
    deck.replaceChildren();
    card = null;
    behind = null;
  }

  // ---- Who shows up ----
  // Each genre has its own pile. Every card, a genre is drawn at random: your genres
  // most often, the ones next to them sometimes, the rest now and then. No more than
  // MAX_RUN cards in a row from one genre, and after BORED "never heard of them" swipes
  // in a row that genre takes a break for COOL cards.
  function buildQueue() {
    const out = new Set(base.questioned || []);
    const ok = (g) => GENRES[g] && !out.has(g);
    used = new Set([
      ...base.favorites, ...base.known, ...(base.skipped || []), ...(base.unheard || [])
    ].map((a) => squash(a.name)));
    (base.disliked || []).forEach((n) => used.add(squash(n)));
    const top = base.genres.map(([g]) => g).filter(ok);
    const nearby = top.flatMap((g) => NEAR[g] || []).filter(ok);
    weights = {};
    Object.keys(GENRES).filter(ok).forEach((g) => { weights[g] = 1; });
    nearby.forEach((g) => { weights[g] = 2; });
    top.slice(0, 4).forEach((g) => { weights[g] = 6; });
    buckets = new Map(Object.keys(weights).map((g) => [g, shuffle(GENRES[g].artists.filter((n) => !used.has(squash(n)))).map((name) => ({ name, genre: g }))]));
    buckets.forEach((list) => list.forEach((a) => used.add(squash(a.name))));
    cool = new Map();
    lastGenre = null;
    run = 0;
    lefts = 0;
    queue = [];
    fill();
  }

  const left = () => [...buckets.values()].reduce((n, l) => n + l.length, 0);

  function draw() {
    cool.forEach((n, g) => (n <= 1 ? cool.delete(g) : cool.set(g, n - 1)));
    const has = [...buckets].filter(([, l]) => l.length).map(([g]) => g);
    const fresh = (g) => !(g === lastGenre && run >= MAX_RUN);
    const pool = [has.filter((g) => fresh(g) && !cool.has(g)), has.filter(fresh), has].find((t) => t.length);
    if (!pool) return null;
    let roll = Math.random() * pool.reduce((n, g) => n + weights[g], 0);
    const g = pool.find((x) => (roll -= weights[x]) < 0) || pool[0];
    run = g === lastGenre ? run + 1 : 1;
    lastGenre = g;
    return buckets.get(g).shift();
  }

  // The next few cards, picked ahead so their photos can load.
  function fill() {
    while (queue.length < 3) {
      const a = draw();
      if (!a) break;
      queue.push(a);
    }
  }

  // Too many new names in a row: give that genre a rest and move on.
  function moveOn(genre) {
    cool.set(genre, COOL);
    const back = queue.filter((a) => a.genre === genre);
    buckets.get(genre)?.unshift(...back);
    queue = queue.filter((a) => a.genre !== genre);
    lastGenre = genre;
    run = MAX_RUN;
    fill();
  }

  // When the piles run low, add artists similar to ones you know, spread over genres.
  function grow() {
    if (growing) return growing;
    const knownNow = answers.filter((a) => a.dir === 'right').map((a) => a.artist).reverse();
    const seeds = [...knownNow, ...base.favorites, ...base.known.slice().reverse()].filter((a) => weights[a.genre]);
    growing = (async () => {
      const done = new Set();
      for (const seed of seeds) {
        if (done.size >= 2) break;
        if (done.has(seed.genre) || (buckets.get(seed.genre)?.length || 0) >= 4) continue;
        const from = seed.id ? seed : await findArtist(seed.name);
        if (!from) continue;
        seed.id = from.id;
        const near = (await related(from)).filter((a) => !used.has(squash(a.name)));
        near.slice(0, 6).forEach((a) => {
          used.add(squash(a.name));
          buckets.get(seed.genre).push({ name: a.name, genre: seed.genre, id: a.id, img: a.picture_big || a.picture_medium, fans: a.nb_fan, via: seed.name });
        });
        if (near.length) done.add(seed.genre);
      }
    })().finally(() => { growing = null; });
    return growing;
  }

  // Photo and fan count, looked up a few cards ahead.
  function prepare(artist) {
    if (artist.ready) return artist.ready;
    artist.ready = artist.img ? Promise.resolve() : findArtist(artist.name).then((a) => {
      if (!a) return;
      artist.id = a.id;
      artist.img = a.picture_big || a.picture_medium;
      artist.fans = a.nb_fan;
    }).catch(() => {});
    return artist.ready;
  }

  const empty = (text) => {
    deck.replaceChildren(Object.assign(document.createElement('p'), { className: 'ss-empty', textContent: text }));
    card = null;
    behind = null;
  };

  async function next() {
    fill();
    if (left() < 10) {
      const more = grow();
      if (!queue.length) {
        if (!deck.querySelector('.ss-card:not(.is-gone)')) empty('Finding more artists…');
        await more;
        fill();
      }
    }
    if (!queue.length) {
      empty("That's everyone I can find for now. Press I'm done.");
      doneBtn.classList.add('is-ready');
      return;
    }
    deck.querySelector('.ss-empty')?.remove();
    const artist = queue.shift();
    fill();
    queue.forEach(prepare);
    // The waiting card slides up to the front; a new one fades in behind it.
    if (behind && behind.artist === artist) {
      card = behind;
      wake(card);
    } else {
      behind?.remove();
      card = makeCard(artist);
      deck.append(card);
    }
    behind = null;
    prepare(artist).then(() => paint(card, artist));
    addBehind();
  }

  function addBehind() {
    if (!queue[0]) return;
    const el = makeCard(queue[0], true);
    el.classList.add('is-entering');
    deck.prepend(el);
    void el.offsetWidth; // start the fade from the entering state
    el.classList.remove('is-entering');
    behind = el;
    prepare(queue[0]).then(() => paint(el, el.artist));
  }

  function wake(el) {
    el.classList.remove('is-behind');
    el.inert = false;
  }

  function sleep(el) {
    el.classList.add('is-behind');
    el.classList.remove('is-flipped');
    el.querySelector('.ss-back').inert = true;
    el.inert = true;
  }

  // ---- The card ----
  function makeCard(artist, isBehind = false) {
    const el = document.createElement('div');
    el.className = `ss-card${isBehind ? ' is-behind' : ''}`;
    el.artist = artist;
    el.style.setProperty('--genre', GENRES[artist.genre]?.color || 'var(--accent)');
    el.innerHTML = `
      <div class="ss-flip">
        <div class="ss-face ss-front">
          <div class="ss-photo"><span class="ss-initial"></span></div>
          <div class="ss-info"><b class="ss-name"></b><span class="ss-meta"></span></div>
          <i class="ss-stamp" data-dir="right">KNOW 'EM</i>
          <i class="ss-stamp" data-dir="left">NEW TO ME</i>
          <i class="ss-stamp" data-dir="down">NOPE</i>
        </div>
        <div class="ss-face ss-back" inert>
          <a class="ss-profile" target="_blank" rel="noopener">Artist's Profile</a>
          <p class="ss-back-hint">Swipe up to flip back</p>
        </div>
      </div>`;
    el.querySelector('.ss-initial').textContent = artist.name.slice(0, 1);
    el.querySelector('.ss-name').textContent = artist.name;
    paint(el, artist);
    if (isBehind) el.inert = true;
    el.tabIndex = 0;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', `${artist.name}. Right: I know them. Left: never heard of them. Down: don't like them. Up: their profile.`);
    drag(el);
    return el;
  }

  function paint(el, artist) {
    if (!el) return;
    if (artist.img) el.querySelector('.ss-photo').style.backgroundImage = `url("${artist.img}")`;
    const bits = [artist.genre];
    if (artist.fans != null) bits.push(fans(artist.fans));
    el.querySelector('.ss-meta').textContent = bits.join(' · ');
    const link = el.querySelector('.ss-profile');
    link.href = artistLinkNow(artist, getService());
  }

  onServiceChange(() => { if (card) paint(card, card.artist); });

  function flip(el) {
    const on = !el.classList.contains('is-flipped');
    el.classList.toggle('is-flipped', on);
    el.querySelector('.ss-back').inert = !on;
    if (on) {
      const service = getService();
      findArtistLink(el.artist, service).then((better) => { if (better && el === card) paint(el, el.artist); });
      say(`${el.artist.name}'s page is one tap away. Swipe up again to flip back.`);
    }
  }

  function drag(el) {
    let start = null;
    const flipEl = el.querySelector('.ss-flip');
    const stamps = [...el.querySelectorAll('.ss-stamp')];
    const place = (dx, dy) => {
      el.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx / 14}deg)`;
      const dir = which(dx, dy, 0);
      stamps.forEach((s) => { s.style.opacity = s.dataset.dir === dir ? Math.min(1, Math.max(Math.abs(dx), Math.abs(dy)) / FAR) : 0; });
    };
    el.addEventListener('pointerdown', (e) => {
      if (e.target.closest('a') || e.button > 0) return;
      start = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
      el.classList.add('is-dragging');
    });
    el.addEventListener('pointermove', (e) => {
      if (!start) return;
      place(e.clientX - start.x, e.clientY - start.y);
    });
    const end = (e) => {
      if (!start) return;
      const dx = e.clientX - start.x;
      const dy = e.clientY - start.y;
      start = null;
      el.classList.remove('is-dragging');
      const dir = which(dx, dy, FAR);
      if (dir) answer(dir);
      else snapBack();
    };
    const snapBack = () => {
      el.style.transform = '';
      stamps.forEach((s) => { s.style.opacity = 0; });
    };
    el.snapBack = snapBack;
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', () => { start = null; el.classList.remove('is-dragging'); snapBack(); });
    flipEl.addEventListener('dragstart', (e) => e.preventDefault());
  }

  function which(dx, dy, far) {
    if (Math.max(Math.abs(dx), Math.abs(dy)) < Math.max(far, 8)) return null;
    if (Math.abs(dx) >= Math.abs(dy)) return dx > 0 ? 'right' : 'left';
    return dy > 0 ? 'down' : 'up';
  }

  // ---- Answers ----
  function answer(dir) {
    const el = card;
    if (!el || el.classList.contains('is-gone')) return;
    if (dir === 'up') {
      el.snapBack?.();
      flip(el);
      return;
    }
    history.push({
      artist: el.artist, dir, queue: [...queue], lastGenre, run, lefts,
      buckets: new Map([...buckets].map(([g, l]) => [g, [...l]])),
      cool: new Map(cool), reminded: !remind.hidden
    });
    undoBtn.disabled = false;
    answers.push({ artist: el.artist, dir });
    lefts = dir === 'left' ? lefts + 1 : 0;
    el.classList.add('is-gone', `to-${dir}`);
    el.style.transform = '';
    setTimeout(() => el.remove(), 600);
    const stamp = el.querySelector(`.ss-stamp[data-dir="${dir}"]`);
    if (stamp) stamp.style.opacity = 1;
    count.textContent = `${answers.length} swiped`;
    const lines = {
      right: `${el.artist.name}: noted. More ${el.artist.genre} like that.`,
      left: `${el.artist.name} goes on your list to try.`,
      down: `Okay, no ${el.artist.name}. Ever.`
    };
    say(lines[dir]);
    if (lefts >= BORED) {
      lefts = 0;
      moveOn(el.artist.genre);
      say(`Lots of new names in ${el.artist.genre}. Let's switch it up.`);
    }
    if (answers.length === REMIND_AT) {
      remind.hidden = false;
      doneBtn.classList.add('is-ready');
      say(`${REMIND_AT} swipes! Your picks are already sharper. Stop whenever you like, or keep going.`);
    }
    next();
  }

  // ---- Undo: the last card comes back from where it went ----
  function undo() {
    const last = history.pop();
    if (!last) return;
    ({ queue, lastGenre, run, lefts, buckets, cool } = last);
    answers.pop();
    undoBtn.disabled = !history.length;
    count.textContent = `${answers.length} swiped`;
    remind.hidden = !last.reminded;
    doneBtn.classList.toggle('is-ready', last.reminded);
    deck.querySelectorAll('.ss-card.is-gone, .ss-empty').forEach((x) => x.remove());
    behind?.remove();
    behind = null;
    if (card) { sleep(card); behind = card; }
    card = makeCard(last.artist);
    card.classList.add(`from-${last.dir}`);
    deck.append(card);
    void card.offsetWidth;
    card.classList.remove(`from-${last.dir}`);
    paint(card, last.artist);
    card.focus({ preventScroll: true });
    say(`Take two: ${last.artist.name}.`);
  }

  document.addEventListener('keydown', (e) => {
    if (panel.hidden || play.hidden || e.target.closest('input, textarea')) return;
    if (e.key === 'Backspace' || (e.key === 'z' && (e.metaKey || e.ctrlKey))) {
      e.preventDefault();
      undo();
      return;
    }
    const dir = { ArrowRight: 'right', ArrowLeft: 'left', ArrowDown: 'down', ArrowUp: 'up' }[e.key];
    if (!dir) return;
    e.preventDefault();
    answer(dir);
  });
  play.querySelectorAll('.ss-buttons button').forEach((b) => {
    b.setAttribute('aria-label', DIRS[b.dataset.dir]);
    b.addEventListener('click', () => answer(b.dataset.dir));
  });

  // ---- Done: fold the swipes into the saved quiz result ----
  function finish() {
    const result = merge(base, answers);
    const n = answers.length;
    close();
    say(welcome(n));
    if (n) onDone(result, n);
  }

  function welcome(n) {
    return n ? `Thanks! ${n} swipe${n === 1 ? '' : 's'} in. Your picks just got sharper.` : 'Nothing swiped, nothing changed. Come back anytime.';
  }

  return { refresh };
}

// The swipes on top of the quiz result, in the same shape buildRecs reads.
export function merge(base, answers) {
  const weights = Object.fromEntries(base.genres);
  const questioned = new Set(base.questioned || []);
  const pick = (dir) => answers.filter((a) => a.dir === dir).map(({ artist: { name, genre } }) => ({ name, genre }));
  const knownNow = pick('right');
  const unheardNow = pick('left');
  const dislikedNow = pick('down');
  knownNow.forEach((a) => { weights[a.genre] = (weights[a.genre] || 0) + 1; });
  // A genre is ruled out by two dislikes there and nothing known there this round.
  const tally = {};
  dislikedNow.forEach((a) => {
    weights[a.genre] = (weights[a.genre] || 0) - 1;
    tally[a.genre] = (tally[a.genre] || 0) + 1;
  });
  Object.entries(tally).forEach(([g, bad]) => {
    if (bad >= 2 && !knownNow.some((a) => a.genre === g)) questioned.add(g);
  });
  const genres = Object.entries(weights).filter(([g, w]) => !questioned.has(g) && w > 0).sort((a, b) => b[1] - a[1]);
  const out = (list) => list.filter((a) => !questioned.has(a.genre));
  return {
    ...base,
    known: [...base.known, ...out(knownNow)],
    unheard: [...out(base.unheard || []), ...out(unheardNow)],
    disliked: [...(base.disliked || []), ...dislikedNow.map((a) => a.name)],
    questioned: [...questioned],
    genres: genres.length ? genres : base.genres,
    swipes: (base.swipes || 0) + answers.length
  };
}

function shuffle(list) {
  return list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
}
