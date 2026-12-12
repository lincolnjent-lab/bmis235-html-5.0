// The Apple Music background: a field of small dots that slide out of the cursor's way
// (or your finger's) and drift back once it has passed. Spotify mode doesn't use it.
import { getService, onServiceChange } from './service.js';

const GAP = 24; // space between dots
const REACH = 120; // how far from the pointer dots are pushed
const PUSH = 26; // how far the nearest dots move

export function initDots() {
  const canvas = document.createElement('canvas');
  canvas.className = 'dots';
  canvas.setAttribute('aria-hidden', 'true');
  document.body.prepend(canvas);
  const ctx = canvas.getContext('2d');
  const still = window.matchMedia('(prefers-reduced-motion: reduce)');
  let dots = [];
  let w = 0;
  let h = 0;
  let px = -9999;
  let py = -9999;
  let running = false;

  function build() {
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    w = window.innerWidth;
    h = window.innerHeight;
    canvas.width = w * dpr;
    canvas.height = h * dpr;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    dots = [];
    const ox = (w % GAP) / 2;
    const oy = (h % GAP) / 2;
    for (let y = oy; y <= h; y += GAP) {
      for (let x = ox; x <= w; x += GAP) dots.push({ hx: x, hy: y, x, y });
    }
    draw();
  }

  function draw() {
    ctx.clearRect(0, 0, w, h);
    ctx.fillStyle = 'rgba(255, 255, 255, .2)';
    ctx.beginPath();
    for (const d of dots) {
      ctx.moveTo(d.x + 1.35, d.y);
      ctx.arc(d.x, d.y, 1.35, 0, Math.PI * 2);
    }
    ctx.fill();
  }

  // Each frame, every dot heads toward its home pushed away from the pointer.
  // The loop stops by itself once everything has settled.
  function step() {
    let moving = false;
    for (const d of dots) {
      let tx = d.hx;
      let ty = d.hy;
      const dx = d.hx - px;
      const dy = d.hy - py;
      const dist = Math.hypot(dx, dy);
      if (dist < REACH && dist > 0.01) {
        const f = (1 - dist / REACH) ** 2 * PUSH;
        tx += (dx / dist) * f;
        ty += (dy / dist) * f;
      }
      d.x += (tx - d.x) * 0.16;
      d.y += (ty - d.y) * 0.16;
      if (Math.abs(tx - d.x) > 0.05 || Math.abs(ty - d.y) > 0.05) moving = true;
    }
    draw();
    if (moving) requestAnimationFrame(step);
    else running = false;
  }
  const wake = () => {
    if (running || still.matches || getService() !== 'apple') return;
    running = true;
    requestAnimationFrame(step);
  };

  addEventListener('pointermove', (e) => { px = e.clientX; py = e.clientY; wake(); }, { passive: true });
  document.addEventListener('pointerleave', () => { px = py = -9999; wake(); });
  addEventListener('pointerup', (e) => { if (e.pointerType !== 'mouse') { px = py = -9999; wake(); } });
  addEventListener('resize', build);
  onServiceChange(() => { px = py = -9999; build(); });
  build();
}
