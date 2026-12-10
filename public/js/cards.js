import { setAccent } from './accent.js';

// Song cards: click to flip toward the side you clicked. The back has
// Copy song / Already heard it / VERY familiar, plus a battery or a few exposed wires.

const STORE = 'freshfinds-feedback';
const feedback = JSON.parse(localStorage.getItem(STORE) || '{}');
const save = () => localStorage.setItem(STORE, JSON.stringify(feedback));
const keyOf = (card) => `${card.dataset.artist}|${card.dataset.title}`.toLowerCase();

export function initCards(cards, announce) {
  cards.forEach((card, i) => {
    const flip = card.querySelector('.flip');
    const front = card.querySelector('.front');
    const back = card.querySelector('.back');
    const color = card.style.getPropertyValue('--song');
    let angle = 0;

    back.querySelector('.back-art').innerHTML = backArt(i);

    const turn = (e, el) => {
      // Pressing the left half pushes that side away (left edge goes back, card turns right), and vice versa.
      // Keyboard presses have no position, so they turn the card to the right.
      const r = el.getBoundingClientRect();
      const left = e.detail === 0 ? true : e.clientX - r.left < r.width / 2;
      angle += left ? -180 : 180;
      flip.style.setProperty('--turn', `${angle}deg`);
      const flipped = Math.abs(angle / 180) % 2 === 1;
      front.inert = flipped;
      back.inert = !flipped;
      (flipped ? back.querySelector('.back-btn') : front).focus({ preventScroll: true });
    };

    front.addEventListener('click', (e) => turn(e, front));
    back.addEventListener('click', (e) => {
      if (e.target.closest('.back-btn')) return; // the action buttons don't flip
      turn(e, back);
    });
    back.addEventListener('keydown', (e) => {
      if (e.key === 'Escape') back.querySelector('.flip-back').click();
    });

    front.addEventListener('mouseenter', () => setAccent(color));
    front.addEventListener('focus', () => setAccent(color));
    front.addEventListener('mouseleave', () => setAccent());
    front.addEventListener('blur', () => setAccent());

    const title = card.dataset.title;
    const artist = card.dataset.artist;
    back.querySelectorAll('.back-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const act = btn.dataset.act;
        if (act === 'copy') {
          const text = `${title} - ${artist}`;
          try {
            await navigator.clipboard.writeText(text);
            flash(btn, 'Copied!');
            announce(`Copied ${text}`);
          } catch {
            flash(btn, 'Copy failed');
          }
          return;
        }
        const key = keyOf(card);
        feedback[key] = feedback[key] === act ? undefined : act; // click again to undo
        save();
        render(card);
        announce(feedback[key] === 'heard' ? `Marked ${title} as already heard. It won't be suggested again.`
          : feedback[key] === 'familiar' ? `Marked ${title} as very familiar. Picks will steer further from it.`
          : `Cleared your note on ${title}.`);
      });
    });
    render(card);
  });
}

function render(card) {
  const state = feedback[keyOf(card)];
  card.querySelectorAll('.back-btn[data-act="heard"], .back-btn[data-act="familiar"]').forEach((b) => {
    b.setAttribute('aria-pressed', String(b.dataset.act === state));
  });
  const badge = card.querySelector('.badge');
  badge.hidden = !state;
  badge.textContent = state === 'heard' ? 'Heard it' : state === 'familiar' ? 'Too familiar' : '';
}

function flash(btn, text) {
  const old = btn.textContent;
  btn.textContent = text;
  setTimeout(() => { btn.textContent = old; }, 1400);
}

// ---- Back art: a small flat icon in the corner. Even cards get a battery, odd cards get wires ----

const BATTERIES = [lowBattery, batteryPair, singleBattery];
const WIRES = [coiledWire, cutCable, looseWires];

function backArt(i) {
  const n = Math.floor(i / 2) % 3;
  return `<svg viewBox="0 0 120 70" aria-hidden="true">${(i % 2 === 0 ? BATTERIES : WIRES)[n]()}</svg>`;
}

// Outline battery that's nearly empty.
function lowBattery() {
  return `<rect x="6" y="14" width="80" height="42" rx="8" fill="none" stroke="#d4d4d8" stroke-width="5"/>
    <rect x="86" y="26" width="9" height="18" rx="3" fill="#d4d4d8"/>
    <rect x="14" y="22" width="12" height="26" rx="2" fill="#fa243c"/>`;
}

// Two AA batteries stacked, offset.
function batteryPair() {
  const aa = (x, y, flip) => {
    const cap = flip ? x : x + 40;
    const nub = flip ? x - 4 : x + 64;
    return `<rect x="${x}" y="${y}" width="64" height="24" rx="12" fill="#2b2d6e"/>
      <rect x="${cap}" y="${y}" width="24" height="24" fill="#f2c14e" ${flip ? 'rx="12"' : ''}/>
      <rect x="${flip ? x + 12 : x + 40}" y="${y}" width="12" height="24" fill="#f2c14e"/>
      <rect x="${nub}" y="${y + 7}" width="4" height="10" rx="2" fill="#f7e7b4"/>
      <text x="${flip ? x + 20 : x + 50}" y="${y + 16}" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="11" fill="#2b2d6e">+</text>`;
  };
  return aa(26, 10, false) + aa(34, 36, true);
}

// One AA battery lying at a slight angle.
function singleBattery() {
  return `<g transform="rotate(-14 60 35)">
    <rect x="22" y="24" width="72" height="24" rx="12" fill="#1f6f5c"/>
    <rect x="70" y="24" width="24" height="24" rx="12" fill="#e9e3d0"/>
    <rect x="70" y="24" width="12" height="24" fill="#e9e3d0"/>
    <rect x="94" y="31" width="4" height="10" rx="2" fill="#bfbfbf"/>
    <text x="46" y="40" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="10" fill="#e9e3d0">AA</text>
  </g>`;
}

const strands = (x, y, a) => ['#ffd166', '#06d6a0', '#ef476f'].map((c, k) =>
  `<path d="M${x} ${y} l${Math.cos(a + (k - 1) * .35) * 9} ${Math.sin(a + (k - 1) * .35) * 9}" stroke="${c}" stroke-width="1.6" stroke-linecap="round"/>`).join('');

// Red cable coiled into a loop with stripped ends.
function coiledWire() {
  return `<path d="M14 18 C 26 30, 22 46, 40 54 C 62 64, 86 52, 76 38 C 66 26, 40 34, 48 50 C 54 60, 78 62, 98 54" fill="none" stroke="#e5484d" stroke-width="6" stroke-linecap="round"/>
    <path d="M14 18 C 26 30, 22 46, 40 54" fill="none" stroke="#ff8a8d" stroke-width="1.6" stroke-linecap="round" opacity=".7"/>
    ${strands(14, 18, -2.3)}${strands(98, 54, -0.3)}`;
}

// Thick lavender cable, bent, with colored wires poking out the end.
function cutCable() {
  return `<path d="M24 52 C 24 34, 50 22, 86 22" fill="none" stroke="#8f8ae0" stroke-width="12" stroke-linecap="round"/>
    <path d="M24 52 C 24 36, 48 26, 84 25" fill="none" stroke="#b5b1f2" stroke-width="3" stroke-linecap="round"/>
    <ellipse cx="88" cy="22" rx="4" ry="7" fill="#d9d7fb"/>
    <path d="M90 18 l12 -5 M91 21 l13 0 M90 25 l12 5" stroke-width="2.4" stroke-linecap="round" stroke="#ffd166"/>
    <path d="M91 21 l13 0" stroke="#06d6a0" stroke-width="2.4" stroke-linecap="round"/>
    <path d="M90 25 l12 5" stroke="#ef476f" stroke-width="2.4" stroke-linecap="round"/>`;
}

// Two short loose wires, crossed.
function looseWires() {
  return `<path d="M16 56 C 36 52, 50 30, 72 24" fill="none" stroke="#3a86ff" stroke-width="5" stroke-linecap="round"/>
    <path d="M30 20 C 46 30, 64 50, 92 52" fill="none" stroke="#ffb703" stroke-width="5" stroke-linecap="round"/>
    ${strands(72, 24, -0.4)}${strands(92, 52, 0.2)}`;
}
