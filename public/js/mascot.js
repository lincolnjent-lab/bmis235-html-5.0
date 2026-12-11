// The cassette guide: slides along the track to sit under whichever dial option
// the cursor (or keyboard focus) is on, and the speech-bubble tail follows him.
// His tape is tied to "Play it safe": every move pulls more of it out of him,
// piling up in loops, until he runs out. Poke him and he gets angry (and,
// if he's out of tape, rewinds it in a huff).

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
  tape.innerHTML = `<defs><filter id="tape-blur" x="-20%" y="-200%" width="140%" height="500%"><feGaussianBlur stdDeviation="3"/></filter></defs>
    <ellipse class="tape-shadow" fill="#000" filter="url(#tape-blur)"/><g class="tape-ribbon"></g>`;
  const shadow = tape.querySelector('.tape-shadow');
  const ribbon = tape.querySelector('.tape-ribbon');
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
      guy.setAttribute('aria-label', 'The cassette guy is out of tape. Poke him to rewind.');
    }
  }

  // Poking him makes him angry, and angrier the more you keep at it.
  let anger = 0;
  let calmTimer;
  guy.addEventListener('click', () => {
    anger = Math.min(anger + 1, 4);
    guy.style.setProperty('--anger', anger);
    guy.classList.add('is-angry');
    clearTimeout(calmTimer);
    calmTimer = setTimeout(() => { anger = 0; guy.classList.remove('is-angry'); }, 1300);
    if (!empty) return;
    empty = false; // rewinds in a huff
    pulled = 0;
    guy.classList.remove('is-empty');
    guy.setAttribute('aria-label', 'Poke the cassette guy');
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

    // Tape comes out from behind his bottom edge.
    const sx = svgBox.left + svgBox.width / 2 - m.left;
    const sy = svgBox.top + svgBox.height * 0.8 - m.top;
    const ax = a.left + a.width / 2 - m.left;
    const ay = a.top + 3 - m.top;

    const f = Math.min(shown / capacity(), 1);
    const loops = Math.round(f * 11);
    const R = 4 + 11 * f;
    // The pile runs from his side toward the button and ends right where the tape is tied on.
    const spread = Math.max(Math.abs(ax - sx), 260 * f);
    let side = Math.sign(sx - ax) || -1;
    if (ax + side * spread < 10 || ax + side * spread > m.width - 10) side = -side; // stay on screen
    const x0 = ax + side * spread;
    const x1 = ax;
    const dir = -side;
    // Path: out of his bottom edge, down to the floor, through the tangled pile, into the button.
    const pts = [];
    const [fx, fy] = [x0, floor];
    for (let i = 0; i <= 10; i++) { // quadratic drop from him to the floor
      const t = i / 10, u = 1 - t;
      pts.push([u * u * sx + 2 * u * t * sx + t * t * fx, u * u * sy + 2 * u * t * fy + t * t * fy]);
    }
    const steps = 24 + loops * 22;
    for (let i = 1; i <= steps; i++) {
      const t = i / steps;
      const theta = t * loops * Math.PI * 2;
      const k = Math.floor(t * loops);
      const r = loops ? R * (0.6 + 0.4 * Math.sin(k * 2.3 + 1)) * Math.sin(Math.PI * t) ** 0.4 : 0;
      const lean = Math.sin(k * 1.7) * 0.35; // loops tip over at different angles
      const lx = -dir * r * Math.sin(theta);
      const ly = -r * (1 - Math.cos(theta));
      pts.push([x0 + (x1 - x0) * t + lx + ly * lean, floor + ly * 0.85]);
    }
    pts.push([ax, ay]);
    drawRibbon(pts, svgBox.width / 16);

    shadow.setAttribute('cx', (x0 + x1) / 2);
    shadow.setAttribute('cy', floor + 1);
    shadow.setAttribute('rx', Math.abs(x1 - x0) / 2 + R);
    shadow.setAttribute('ry', 2 + R * 0.25);
    shadow.setAttribute('opacity', (0.15 + 0.4 * f).toFixed(2));
  }

  // Draw the tape as a flat ribbon that twists: wide where it faces you (matte brown),
  // thin at each twist, and dark and shiny where its back side shows.
  function drawRibbon(pts, W) {
    const twist = 64; // px of tape per half-turn
    let len = 0;
    const samples = pts.map((p, i) => {
      if (i) len += Math.hypot(p[0] - pts[i - 1][0], p[1] - pts[i - 1][1]);
      const c = Math.cos((len / twist) * Math.PI + 0.6);
      return { p, w: W * (0.3 + 0.7 * Math.abs(c)), back: c < 0 };
    });
    // Offset each point sideways by half its width to get the ribbon's two edges.
    const edges = samples.map(({ p, w }, i) => {
      const a = pts[Math.max(i - 1, 0)], b = pts[Math.min(i + 1, pts.length - 1)];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      const n = Math.hypot(dx, dy) || 1;
      const ox = (-dy / n) * (w / 2), oy = (dx / n) * (w / 2);
      return [[p[0] + ox, p[1] + oy], [p[0] - ox, p[1] - oy]];
    });
    const f = (q) => `${q[0].toFixed(1)} ${q[1].toFixed(1)}`;
    let out = '';
    let start = 0;
    for (let i = 1; i <= samples.length; i++) {
      if (i < samples.length && samples[i].back === samples[start].back) continue;
      const end = Math.min(i, samples.length - 1);
      const top = [], bottom = [];
      for (let j = start; j <= end; j++) { top.push(f(edges[j][0])); bottom.unshift(f(edges[j][1])); }
      const back = samples[start].back;
      out += `<path class="${back ? 'tape-back' : 'tape-front'}" d="M${top.join('L')}L${bottom.join('L')}Z"/>`;
      if (back) {
        const mid = samples.slice(start, end + 1).map((s) => f(s.p));
        out += `<path class="tape-gloss" d="M${mid.join('L')}"/>`;
      }
      start = i;
    }
    ribbon.innerHTML = out;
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
