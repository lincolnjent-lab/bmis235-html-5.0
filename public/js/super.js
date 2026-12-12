// "Super Specific": a swipe quiz that sharpens the results of "Who are you?".
// It unlocks once that quiz is done, and shows one artist at a time:
//   right  I know them          (their genre counts for more)
//   left   never heard of them  (they go to the front of your recommendations)
//   down   I don't like them    (never suggested; two in a genre, with none known there, rules the genre out)
//   up     flip the card over to an "Artist's Profile" link (their Apple Music or Spotify page)
// It starts with the artists from your genres that the first quiz didn't show, then goes
// deeper: artists similar to the ones you know (from Deezer), which narrows in on your niche.
// It never runs out on its own; after 25 swipes it reminds you that you can stop.

import { GENRES } from './artists.js';
import { findArtist, related, fans } from './weird.js';
import { squash } from './itunes.js';
import { getService, onServiceChange } from './service.js';
import { artistLinkNow, findArtistLink } from './links.js';

const REMIND_AT = 25;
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
  let queue = [];     // artists still to show
  let used = new Set();
  let answers = [];   // { artist, dir }
  let growing = null; // a Deezer lookup for more artists, while one runs
  let card = null;    // the card on top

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

  function close() {
    panel.hidden = true;
    $('style-start').hidden = false;
    deck.replaceChildren();
    card = null;
  }

  // ---- Who shows up ----
  // Your genres, best first; your top genre comes up twice as often.
  function buildQueue() {
    const out = new Set(base.questioned || []);
    used = new Set([
      ...base.favorites, ...base.known, ...(base.skipped || []), ...(base.unheard || [])
    ].map((a) => squash(a.name)));
    (base.disliked || []).forEach((n) => used.add(squash(n)));
    const genres = base.genres.map(([g]) => g).filter((g) => GENRES[g] && !out.has(g)).slice(0, 4);
    const lists = genres.map((g) => GENRES[g].artists.filter((n) => !used.has(squash(n))).map((name) => ({ name, genre: g })));
    queue = [];
    for (let round = 0; lists.some((l) => l.length); round++) {
      lists.forEach((l, i) => {
        const take = i === 0 ? 2 : 1;
        for (let k = 0; k < take && l.length; k++) queue.push(l.shift());
      });
    }
    queue.forEach((a) => used.add(squash(a.name)));
  }

  // When the list runs low, add artists similar to the ones you know.
  function grow() {
    if (growing) return growing;
    const knownNow = answers.filter((a) => a.dir === 'right').map((a) => a.artist).reverse();
    const seeds = [...knownNow, ...base.favorites, ...base.known.slice().reverse()].slice(0, 6);
    growing = (async () => {
      for (const seed of seeds) {
        const from = seed.id ? seed : await findArtist(seed.name);
        if (!from) continue;
        seed.id = from.id;
        const near = (await related(from)).filter((a) => !used.has(squash(a.name)));
        near.slice(0, 8).forEach((a) => {
          used.add(squash(a.name));
          queue.push({ name: a.name, genre: seed.genre, id: a.id, img: a.picture_big || a.picture_medium, fans: a.nb_fan, via: seed.name });
        });
        if (near.length) break;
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

  async function next() {
    if (queue.length < 5) {
      const more = grow();
      if (!queue.length) {
        deck.replaceChildren(Object.assign(document.createElement('p'), { className: 'ss-empty', textContent: 'Finding more artists…' }));
        await more;
      }
    }
    if (!queue.length) {
      deck.replaceChildren(Object.assign(document.createElement('p'), { className: 'ss-empty', textContent: "That's everyone I can find for now. Press I'm done." }));
      card = null;
      doneBtn.classList.add('is-ready');
      return;
    }
    const artist = queue.shift();
    queue.slice(0, 3).forEach(prepare);
    card = makeCard(artist);
    const behind = queue[0] ? makeCard(queue[0], true) : null;
    deck.replaceChildren(...[behind, card].filter(Boolean));
    prepare(artist).then(() => paint(card, artist));
    if (behind) prepare(queue[0]).then(() => paint(behind, behind.artist));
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
    if (isBehind) { el.inert = true; return el; }
    el.tabIndex = 0;
    el.setAttribute('role', 'group');
    el.setAttribute('aria-label', `${artist.name}. Right: I know them. Left: never heard of them. Down: don't like them. Up: their profile.`);
    drag(el);
    return el;
  }

  function paint(el, artist) {
    if (!el?.isConnected && el !== card) return;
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
    answers.push({ artist: el.artist, dir });
    el.classList.add('is-gone', `to-${dir}`);
    el.style.transform = '';
    const stamp = el.querySelector(`.ss-stamp[data-dir="${dir}"]`);
    if (stamp) stamp.style.opacity = 1;
    count.textContent = `${answers.length} swiped`;
    const lines = {
      right: `${el.artist.name}: noted. More ${el.artist.genre} like that.`,
      left: `${el.artist.name} goes on your list to try.`,
      down: `Okay, no ${el.artist.name}. Ever.`
    };
    say(lines[dir]);
    if (answers.length === REMIND_AT) {
      remind.hidden = false;
      doneBtn.classList.add('is-ready');
      say(`${REMIND_AT} swipes! Your picks are already sharper. Stop whenever you like, or keep going.`);
    }
    setTimeout(next, 260);
  }

  document.addEventListener('keydown', (e) => {
    if (panel.hidden || play.hidden || e.target.closest('input, textarea')) return;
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
