import { setAccent } from './accent.js';
import { POOL } from './songs.js';
import { getService, serviceText, onServiceChange } from './service.js';
import { preview, forget } from './player.js';
import { linkNow, findLink } from './links.js';
import { fans } from './weird.js';

// Song cards: click to flip toward the side you clicked. Real songs have a play button
// in the middle of the cover for their 30-second preview. "Open in …" works on one press;
// on a computer the other two buttons only fire on the third press (a little bar fills up
// with each press); on a phone every button works on one press.
// Hovering, focusing or playing a song sends a "song-focus" event so the guide can say why it was picked.
//   Open in Apple    opens the song in Apple Music (or an Apple Music search if it isn't found);
//                    in Spotify mode it's "Open in Spotify" and opens a Spotify search for the song
//   Already heard it swaps in another song by the same (familiar) artist
//   Something Else   rejects the artist and swaps in a song by a different artist

const STORE = 'freshfinds-feedback-v2';
const PRESSES = 3; // for Already heard it and Something Else, on computers
const phone = window.matchMedia('(pointer: coarse), (max-width: 639px)');
const state = Object.assign({ heard: [], rejected: [] }, JSON.parse(localStorage.getItem(STORE) || '{}'));
const save = () => localStorage.setItem(STORE, JSON.stringify(state));
const keyOf = (s) => `${s.artist}|${s.title}`.toLowerCase();

const shown = new Set(); // songs on screen right now
const isFree = (s) => !shown.has(keyOf(s)) && !state.heard.includes(keyOf(s)) && !state.rejected.includes(s.artist);

// Rename and re-point the "Open in …" links when the service changes.
onServiceChange(() => {
  document.querySelectorAll('.back-btn[data-act="apple"]').forEach((btn) => {
    btn.querySelector('.back-label').textContent = serviceText('open');
  });
  document.querySelectorAll('.card').forEach((card) => card.refreshLink?.());
});

// Fill the grids. `songs` is { main: [...], rare: [...] }: the sample songs until
// the quiz finds real ones (see recs.js), which can call this again.
// Only the grids named in `songs` are refilled; the others keep their cards.
export function initCards(announce, songs = POOL) {
  document.querySelectorAll('.grid[data-group]').forEach((grid) => {
    if (!(grid.dataset.group in songs)) return;
    grid.querySelectorAll('.card').forEach((c) => shown.delete(c.dataset.key));
    const pool = songs[grid.dataset.group] || [];
    const picks = [];
    // One song per artist to start, skipping anything already heard or rejected.
    for (const s of pool) {
      if (picks.length === 3) break;
      if (isFree(s) && !picks.some((p) => p.artist === s.artist)) { picks.push(s); shown.add(keyOf(s)); }
    }
    grid.replaceChildren(...picks.map((song) => makeCard(song, pool, announce)));
  });
}

function makeCard(first, pool, announce) {
  const card = document.createElement('li');
  card.className = 'card';
  card.innerHTML = `
    <div class="flip">
      <button class="face front" type="button"><span class="art"></span><span class="title"></span><span class="artist"></span></button>
      <div class="play-zone"><button class="play" type="button" hidden><span class="play-icon" aria-hidden="true"></span></button></div>
      <div class="face back" inert>
        <button class="flip-back" type="button">
          <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12a8 8 0 1 0 2.4-5.7M4 4v5h5" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"></path></svg>
        </button>
        <div class="back-actions">
          ${action('apple', serviceText('open'))}
          ${action('heard', 'Already heard it')}
          ${action('familiar', 'Something Else')}
        </div>
      </div>
    </div>`;
  const flip = card.querySelector('.flip');
  const front = card.querySelector('.front');
  const back = card.querySelector('.back');
  let song = first;
  let angle = 0;
  const play = card.querySelector('.play');
  let audio = null;
  const playing = (on) => card.classList.toggle('is-playing', on);

  function show(s) {
    song = s;
    card.style.setProperty('--song', s.color);
    card.querySelector('.title').textContent = s.title;
    card.dataset.key = keyOf(s);
    card.querySelector('.artist').textContent = s.artist;
    if (s.fans != null) {
      const f = document.createElement('span');
      f.className = 'fans';
      f.textContent = fans(s.fans);
      card.querySelector('.artist').append(f);
    }
    // Real songs have a cover; the sample songs are just their color.
    card.querySelector('.art').style.backgroundImage = s.art ? `url("${s.art}")` : '';
    front.setAttribute('aria-label', `${s.title} by ${s.artist}. Flip for options.`);
    card.querySelector('.flip-back').setAttribute('aria-label', `Flip ${s.title} back over`);
    // A new song stops the old one's preview.
    forget(audio);
    audio = null;
    playing(false);
    play.hidden = !s.preview;
    card.classList.toggle('has-preview', Boolean(s.preview));
    play.setAttribute('aria-label', `Play a preview of ${s.title}`);
    refreshLink();
  }

  // The "Open in …" link: the best address straight away, then the song's exact page
  // as soon as it's found.
  const openLink = card.querySelector('.back-btn[data-act="apple"]');
  function refreshLink() {
    const service = getService();
    const current = song;
    openLink.href = linkNow(current, service);
    findLink(current, service).then((better) => {
      if (better && song === current && getService() === service) openLink.href = linkNow(current, service);
    });
  }
  card.refreshLink = refreshLink;
  show(first);

  play.addEventListener('click', () => {
    if (!audio) {
      audio = preview(song.preview);
      audio.addEventListener('play', () => { playing(true); play.setAttribute('aria-label', `Pause ${song.title}`); });
      audio.addEventListener('pause', () => { playing(false); play.setAttribute('aria-label', `Play a preview of ${song.title}`); });
      audio.addEventListener('ended', () => playing(false));
    }
    if (audio.paused) audio.play().catch(() => playing(false));
    else audio.pause();
  });

  const isFlipped = () => Math.abs(angle / 180) % 2 === 1;
  function turn(toLeft) {
    angle += toLeft ? -180 : 180;
    flip.style.setProperty('--turn', `${angle}deg`);
    front.inert = isFlipped();
    play.inert = isFlipped();
    card.classList.toggle('is-flipped', isFlipped()); // hides the play button while the back shows
    back.inert = !isFlipped();
    (isFlipped() ? back.querySelector('.back-btn') : front).focus({ preventScroll: true });
  }
  // Pressing the left half pushes that side away (the card turns right), and vice versa.
  // Keyboard presses have no position, so they turn the card to the right.
  const sideOf = (e, el) => {
    const r = el.getBoundingClientRect();
    return e.detail === 0 ? true : e.clientX - r.left < r.width / 2;
  };

  front.addEventListener('click', (e) => turn(sideOf(e, front)));
  back.addEventListener('click', (e) => {
    if (e.target.closest('.back-btn')) return; // the action buttons don't flip
    turn(sideOf(e, back));
  });
  back.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') turn(true);
  });

  const tellWhy = () => { if (song.why) document.dispatchEvent(new CustomEvent('song-focus', { detail: song })); };
  front.addEventListener('mouseenter', tellWhy);
  front.addEventListener('focus', tellWhy);
  play.addEventListener('click', tellWhy);
  front.addEventListener('mouseenter', () => setAccent(song.color));
  front.addEventListener('focus', () => setAccent(song.color));
  front.addEventListener('mouseleave', () => setAccent());
  front.addEventListener('blur', () => setAccent());

  // Swap this card's song and flip it back to the front.
  function replaceWith(next, message) {
    shown.delete(keyOf(song));
    shown.add(keyOf(next));
    card.classList.add('is-swapping');
    setTimeout(() => card.classList.remove('is-swapping'), 450);
    show(next);
    if (isFlipped()) turn(false);
    announce(message);
  }

  const acts = {
    apple() {
      // It's a real link, so the browser (or the app) takes it from here.
      announce(`Opening ${song.title} in ${getService() === 'spotify' ? 'Spotify' : 'Apple Music'}.`);
    },
    heard(btn) {
      state.heard.push(keyOf(song));
      save();
      // Another song by the same artist; if they're all used up, another familiar pick from this group.
      const next = pool.find((s) => s.artist === song.artist && isFree(s)) || pool.find(isFree);
      if (!next) return flash(btn, 'No more picks');
      replaceWith(next, `Skipped ${song.title}. Here's ${next.title} by ${next.artist}.`);
    },
    familiar(btn) {
      if (!state.rejected.includes(song.artist)) state.rejected.push(song.artist);
      save();
      // Rejected artists are filtered out by isFree; prefer an artist who isn't on screen yet.
      const onScreen = new Set([...shown].map((k) => k.split('|')[0]));
      const next = pool.find((s) => isFree(s) && !onScreen.has(s.artist.toLowerCase())) || pool.find(isFree);
      if (!next) return flash(btn, 'No more picks');
      replaceWith(next, `Rejected ${song.title}. No more ${song.artist}. Here's ${next.title} by ${next.artist}.`);
    }
  };

  back.querySelectorAll('.back-btn').forEach((btn) => {
    let count = 0;
    let idle;
    const segs = btn.querySelectorAll('.press-bar i');
    const fill = () => segs.forEach((seg, i) => seg.classList.toggle('on', i < count));
    btn.addEventListener('click', () => {
      // Opening a song is always one press, and on a phone so is everything else.
      if (btn.dataset.act === 'apple' || phone.matches) return acts[btn.dataset.act](btn);
      count += 1;
      fill();
      clearTimeout(idle);
      if (count < PRESSES) {
        idle = setTimeout(() => { count = 0; fill(); }, 2500); // stop pressing and it drains
        return;
      }
      btn.classList.add('is-go');
      setTimeout(() => { count = 0; fill(); btn.classList.remove('is-go'); }, 350);
      acts[btn.dataset.act](btn);
    });
  });

  return card;
}

function action(act, label) {
  if (act === 'apple') {
    return `<a class="back-btn" data-act="${act}" href="#" target="_blank" rel="noopener"><span class="back-label">${label}</span></a>`;
  }
  return `<button class="back-btn" type="button" data-act="${act}"${phone.matches ? '' : ` aria-label="${label} (press 3 times)"`}>
    <span class="back-label">${label}</span><span class="press-bar" aria-hidden="true"><i></i><i></i><i></i></span>
  </button>`;
}

function flash(btn, text) {
  const label = btn.querySelector('.back-label');
  const old = label.textContent;
  label.textContent = text;
  setTimeout(() => { label.textContent = old; }, 1400);
}
