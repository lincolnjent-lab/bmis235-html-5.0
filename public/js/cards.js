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

// ---- Back art: even cards get an AA battery, odd cards get exposed wires, each one different ----

const BATTERIES = [
  { body: '#1b1b1b', cap: '#c87533', rot: -28, x: 50 },
  { body: '#2c6e49', cap: '#e9c46a', rot: 22, x: 48 },
  { body: '#1f4e79', cap: '#d9d9d9', rot: -12, x: 54 }
];
const WIRES = [
  { colors: ['#e63946', '#f1c40f', '#2a9d8f'], spark: [70, 34] },
  { colors: ['#1d3557', '#e76f51', '#8ecae6'], spark: [28, 40] },
  { colors: ['#6a4c93', '#ffca3a', '#8ac926'], spark: [62, 26] }
];

function backArt(i) {
  const n = Math.floor(i / 2) % 3;
  return i % 2 === 0 ? battery(BATTERIES[n]) : wires(WIRES[n], n);
}

function battery({ body, cap, rot, x }) {
  return `<svg viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice">
    <g transform="rotate(${rot} ${x} 78)">
      <rect x="${x - 6}" y="20" width="12" height="9" rx="2" fill="#b9b9b9"/>
      <rect x="${x - 19}" y="27" width="38" height="104" rx="8" fill="${body}"/>
      <rect x="${x - 19}" y="27" width="38" height="34" rx="8" fill="${cap}"/>
      <rect x="${x - 19}" y="50" width="38" height="11" fill="${cap}"/>
      <rect x="${x - 13}" y="32" width="5" height="94" rx="2.5" fill="#fff" opacity=".18"/>
      <text x="${x}" y="88" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="15" fill="#fff">AA</text>
      <text x="${x}" y="104" text-anchor="middle" font-family="Inter, sans-serif" font-weight="600" font-size="8" fill="#fff" opacity=".8">1.5V</text>
      <text x="${x}" y="45" text-anchor="middle" font-family="Inter, sans-serif" font-weight="800" font-size="14" fill="#111">+</text>
    </g>
  </svg>`;
}

function wires({ colors, spark }, n) {
  const paths = [
    ['M10 140 C 18 100, 60 112, 58 70 S 30 40, 44 22', 'M40 140 C 44 110, 86 108, 80 76 S 60 52, 74 30', 'M78 140 C 70 116, 30 118, 24 90 S 10 60, 22 44'],
    ['M90 140 C 80 104, 40 116, 36 78 S 54 46, 30 30', 'M60 140 C 62 112, 16 110, 20 80 S 44 60, 26 46', 'M24 140 C 36 116, 80 118, 78 86 S 60 58, 76 40'],
    ['M50 140 C 50 110, 20 104, 26 76 S 64 52, 58 20', 'M16 140 C 30 120, 70 120, 72 92 S 44 62, 66 36', 'M86 140 C 76 120, 52 108, 64 80 S 90 60, 78 44']
  ][n];
  const ends = [[[44, 22], [74, 30], [22, 44]], [[30, 30], [26, 46], [76, 40]], [[58, 20], [66, 36], [78, 44]]][n];
  const strands = ([x, y]) => `<path d="M${x} ${y} l-4 -7 M${x} ${y} l0 -8 M${x} ${y} l4 -7" stroke="#d08b4b" stroke-width="1.6" stroke-linecap="round"/>`;
  return `<svg viewBox="0 0 100 140" preserveAspectRatio="xMidYMid slice">
    ${paths.map((d, k) => `<path d="${d}" fill="none" stroke="${colors[k]}" stroke-width="6" stroke-linecap="round"/>`).join('')}
    ${ends.map(strands).join('')}
    <path d="M${spark[0]} ${spark[1] - 8} l2 6 6 2 -6 2 -2 6 -2 -6 -6 -2 6 -2 Z" fill="#ffe066"/>
  </svg>`;
}
