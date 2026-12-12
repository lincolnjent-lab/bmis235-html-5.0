// One preview at a time: starting any song's preview (a card or the boombox) pauses the rest.
const all = new Set();

export function preview(url) {
  const audio = new Audio(url);
  audio.preload = 'none';
  audio.volume = 0.7;
  all.add(audio);
  audio.addEventListener('play', () => all.forEach((a) => { if (a !== audio) a.pause(); }));
  return audio;
}

export function forget(audio) {
  if (!audio) return;
  audio.pause();
  all.delete(audio);
}
