// The page accent (top bar, headline word, buttons) follows whatever song is in focus.
const root = document.documentElement;
let base = 'var(--red)';

export function setAccent(color) {
  root.style.setProperty('--accent', color || base);
}

// The color the accent returns to, e.g. the rarest find's cover once it's revealed.
export function setBaseAccent(color) {
  base = color;
  setAccent(color);
}
