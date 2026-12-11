// The cassette guide: slides along the track to sit under whichever dial option
// the cursor (or keyboard focus) is on, and the speech-bubble tail follows him.
// Poke him and he gets angry, angrier the more you keep at it.

export function initMascot({ guy, track, bubble, dial }) {
  const buttons = [...dial.querySelectorAll('button')];
  const pressed = () => buttons.find((b) => b.getAttribute('aria-pressed') === 'true') || buttons[0];
  let x = null;
  let walkTimer;

  function moveTo(btn, animate = true) {
    const t = track.getBoundingClientRect();
    const b = btn.getBoundingClientRect();
    const target = b.left + b.width / 2 - t.left;
    if (x !== null && Math.abs(target - x) > 2 && animate) {
      guy.style.setProperty('--face', target < x ? -1 : 1);
      guy.classList.add('walking');
      clearTimeout(walkTimer);
      walkTimer = setTimeout(() => guy.classList.remove('walking'), 560);
    }
    if (!animate) guy.style.transition = 'none';
    guy.style.left = `${target}px`;
    if (!animate) requestAnimationFrame(() => { guy.style.transition = ''; });
    x = target;

    const bub = bubble.getBoundingClientRect();
    const tail = Math.min(Math.max(b.left + b.width / 2 - bub.left, 28), bub.width - 28);
    bubble.style.setProperty('--tail-x', `${tail}px`);
  }

  let anger = 0;
  let calmTimer;
  guy.addEventListener('click', () => {
    anger = Math.min(anger + 1, 4);
    guy.style.setProperty('--anger', anger);
    guy.classList.add('is-angry');
    clearTimeout(calmTimer);
    calmTimer = setTimeout(() => { anger = 0; guy.classList.remove('is-angry'); }, 1300);
  });

  buttons.forEach((btn) => {
    btn.addEventListener('mouseenter', () => moveTo(btn));
    btn.addEventListener('focus', () => moveTo(btn));
  });
  dial.addEventListener('mouseleave', () => moveTo(pressed()));
  dial.addEventListener('focusout', (e) => {
    if (!dial.contains(e.relatedTarget)) moveTo(pressed());
  });
  window.addEventListener('resize', () => moveTo(pressed(), false));
  moveTo(pressed(), false);

  return { moveTo, settle: () => moveTo(pressed()) };
}
