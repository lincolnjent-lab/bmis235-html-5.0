// The cassette guide: slides along the track to sit under whichever dial option
// the cursor (or keyboard focus) is on, and the speech-bubble tail follows him.
// His tape is tied to "Play it safe": every move pulls more of it out of him,
// piling up in loops, until he runs out. Click him then to rewind.

const SVG = 'http://www.w3.org/2000/svg';

export function initMascot({ guy, track, bubble, dial }) {
  const buttons = [...dial.querySelectorAll('button')];
  const anchorBtn = buttons[0]; // "Play it safe"
  const pressed = () => buttons.find((b) => b.getAttribute('aria-pressed') === 'true') || buttons[0];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const main = guy.closest('main');
  let x = null;
  let walkTimer;

  // ---- tape state ----
  let pulled = 0; // px of tape out of him
  let shown = 0; // the amount currently drawn, eased toward `pulled`
  let empty = false;
  let busyUntil = 0;
  let frame = 0;
  const capacity = () => track.clientWidth * 6;

  const tape = document.createElementNS(SVG, 'svg');
  tape.classList.add('tape');
  tape.setAttribute('aria-hidden', 'true');
  const strip = document.createElementNS(SVG, 'path');
  const shine = document.createElementNS(SVG, 'path');
  shine.classList.add('tape-shine');
  tape.append(strip, shine);
  main.append(tape);

  function moveTo(btn, animate = true, pull = true) {
    if (empty && animate) return; // out of tape: he can't go anywhere
    const t = track.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    const target = b.left + b.width / 2 - t.left;
    if (x !== null && Math.abs(target - x) > 2 && animate) {
      guy.style.setProperty('--face', target < x ? -1 : 1);
      guy.classList.add('walking');
      clearTimeout(walkTimer);
      walkTimer = setTimeout(() => guy.classList.remove('walking'), 560);
      if (pull) pullTape(Math.abs(target - x));
    }
    if (!animate) guy.style.transition = 'none';
    guy.style.left = `${target}px`;
    if (!animate) requestAnimationFrame(() => { guy.style.transition = ''; });
    x = target;

    const bub = bubble.getBoundingClientRect();
    const tail = Math.min(Math.max(b.left + b.width / 2 - bub.left, 28), bub.width - 28);
    bubble.style.setProperty('--tail-x', `${tail}px`);
    redrawFor(animate ? 650 : 0);
  }

  function pullTape(dist) {
    pulled = Math.min(pulled + dist, capacity());
    if (pulled >= capacity()) {
      empty = true;
      guy.classList.add('is-empty');
      guy.disabled = false;
      guy.setAttribute('aria-label', 'Out of tape. Rewind it.');
    }
  }

  guy.addEventListener('click', () => {
    if (!empty) return;
    empty = false;
    pulled = 0;
    guy.classList.remove('is-empty');
    guy.disabled = true;
    guy.setAttribute('aria-label', 'Cassette guide');
    moveTo(pressed(), true, false);
    redrawFor(1100);
  });

  // ---- drawing ----
  function redrawFor(ms) {
    busyUntil = Math.max(busyUntil, performance.now() + ms);
    if (!frame) frame = requestAnimationFrame(tick);
  }

  function tick(now) {
    frame = 0;
    const ease = reduceMotion ? 1 : 0.12;
    shown += (pulled - shown) * ease;
    if (Math.abs(pulled - shown) < 0.5) shown = pulled;
    draw();
    if (now < busyUntil || shown !== pulled) frame = requestAnimationFrame(tick);
  }

  function draw() {
    const m = main.getBoundingClientRect();
    const svgBox = guy.querySelector('svg').getBoundingClientRect();
    const a = anchorBtn.getBoundingClientRect();
    const floor = dial.getBoundingClientRect().top - m.top - 1;
    tape.setAttribute('width', m.width);
    tape.setAttribute('height', m.height);

    // Tape comes out of the slot under his mouth (y = 82 of his 100-unit drawing).
    const sx = svgBox.left + svgBox.width / 2 - m.left;
    const sy = svgBox.top + svgBox.height * 0.82 - m.top;
    const ax = a.left + a.width / 2 - m.left;
    const ay = a.top + 3 - m.top;

    const f = Math.min(shown / capacity(), 1);
    const loops = Math.round(f * 18);
    const R = 3 + 9 * f;
    const dir = Math.sign(ax - sx) || 1;
    const spread = Math.max(Math.abs(ax - sx), 170 * f);
    const mid = (sx + ax) / 2;
    // Keep the pile on screen: slide it right or left if it would spill over an edge.
    const half = spread / 2;
    const shift = Math.max(0, 10 - (mid - half)) - Math.max(0, mid + half - (m.width - 10));
    const x0 = mid + shift - dir * half;
    const x1 = mid + shift + dir * half;

    const pts = [];
    const steps = 24 + loops * 18;
    for (let i = 0; i <= steps; i++) {
      const t = i / steps;
      const theta = t * loops * Math.PI * 2;
      const k = Math.floor(t * loops);
      const r = loops ? R * (0.65 + 0.35 * Math.sin(k * 2.3 + 1)) * Math.sin(Math.PI * t) ** 0.4 : 0;
      pts.push([x0 + (x1 - x0) * t - dir * r * Math.sin(theta), floor - r * (1 - Math.cos(theta))]);
    }
    const line = pts.map(([px, py]) => `L${px.toFixed(1)} ${py.toFixed(1)}`).join('');
    const [fx, fy] = pts[0];
    const d = `M${sx.toFixed(1)} ${sy.toFixed(1)} Q${sx.toFixed(1)} ${fy.toFixed(1)} ${fx.toFixed(1)} ${fy.toFixed(1)}${line} L${ax.toFixed(1)} ${ay.toFixed(1)}`;
    strip.setAttribute('d', d);
    shine.setAttribute('d', d);
  }

  buttons.forEach((btn) => {
    btn.addEventListener('mouseenter', () => moveTo(btn));
    btn.addEventListener('focus', () => moveTo(btn));
  });
  dial.addEventListener('mouseleave', () => moveTo(pressed()));
  dial.addEventListener('focusout', (e) => {
    if (!dial.contains(e.relatedTarget)) moveTo(pressed());
  });
  window.addEventListener('resize', () => { if (!empty) moveTo(pressed(), false); redrawFor(0); });
  new ResizeObserver(() => redrawFor(0)).observe(main);
  moveTo(pressed(), false);

  return { moveTo, settle: () => moveTo(pressed()) };
}
