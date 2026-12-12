// One preview at a time: starting any song's preview (a card or the boombox) pauses the rest.
// It also works out each song's tempo so the cursor can bob along (see cursor.js):
// a guess from the genre straight away, then the real beat if the audio can be read.
const all = new Set();
let current = null; // { audio, bpm, offset }

// Typical tempos, used until (or unless) the real one is measured.
const GENRE_BPM = { 'Pop': 116, 'Hip-Hop': 90, 'R&B': 78, 'Indie': 112, 'Rock': 122, 'Electronic': 124, 'Country': 104, 'Latin': 96, 'K-Pop': 120, 'Metal': 140, 'Folk': 100, 'Jazz': 110 };

export function preview(url, song = {}) {
  const audio = new Audio(url);
  audio.preload = 'none';
  audio.volume = 0.7;
  all.add(audio);
  const beat = { audio, bpm: GENRE_BPM[song.genre] || 110, offset: 0 };
  let measured = false;
  audio.addEventListener('play', () => {
    all.forEach((a) => { if (a !== audio) a.pause(); });
    current = beat;
    if (!measured) {
      measured = true;
      measureBeat(url).then((found) => { if (found) Object.assign(beat, found); });
    }
  });
  const stop = () => { if (current === beat) current = null; };
  audio.addEventListener('pause', stop);
  audio.addEventListener('ended', stop);
  return audio;
}

export function forget(audio) {
  if (!audio) return;
  audio.pause();
  all.delete(audio);
}

// What's playing right now and its beat, or null.
export const nowPlaying = () => (current && !current.audio.paused ? current : null);

// Reads the song's audio (only works if its host allows it) and finds the tempo and where
// the first beat falls, by looking for the steadiest repeating pulse in its loudness.
async function measureBeat(url) {
  try {
    const res = await fetch(url, { mode: 'cors' });
    if (!res.ok) return null;
    const AC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const data = await new AC(1, 44100, 44100).decodeAudioData(await res.arrayBuffer());
    const raw = data.getChannelData(0);
    const rate = 100; // loudness samples per second
    const step = Math.floor(data.sampleRate / rate);
    const env = [];
    for (let i = 0; i + step < raw.length && env.length < rate * 20; i += step) {
      let sum = 0;
      for (let j = i; j < i + step; j++) sum += raw[j] * raw[j];
      env.push(Math.sqrt(sum / step));
    }
    // Onsets: how much louder each moment is than the one before.
    const onset = env.map((v, i) => Math.max(0, v - (env[i - 1] || 0)));
    let best = { score: 0, bpm: 0 };
    for (let bpm = 70; bpm <= 160; bpm += 0.5) {
      const lag = (60 / bpm) * rate;
      let score = 0;
      for (let i = 0; i + lag < onset.length; i++) score += onset[i] * onset[Math.round(i + lag)];
      if (score > best.score) best = { score, bpm };
    }
    if (!best.bpm) return null;
    const period = (60 / best.bpm) * rate;
    let bestPhase = { score: -1, at: 0 };
    for (let at = 0; at < period; at++) {
      let score = 0;
      for (let t = at; t < onset.length; t += period) score += onset[Math.round(t)] || 0;
      if (score > bestPhase.score) bestPhase = { score, at };
    }
    return { bpm: best.bpm, offset: bestPhase.at / rate };
  } catch {
    return null; // the host doesn't allow reading it: keep the genre's tempo
  }
}
