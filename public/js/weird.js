// "Get weird": songs by artists almost nobody listens to, who still sound like you.
// Starting from artists you like, we hop from artist to similar artist on Deezer, each
// time stepping toward the one with the fewest fans, and keep the small ones we pass.
//   tiny:  fewer than 1,000 fans
//   small: fewer than 25,000 fans
// Each song carries its artist's fan count, a reason and a 30-second preview.

import { deezer } from './deezer.js';
import { squash } from './itunes.js';

export const TINY = 1000;
export const SMALL = 25000;
const SEEDS = 4;      // artists you like that we start from
const HOPS = 5;       // steps away from each one
const PER_GROUP = 8;  // songs per row (3 show; the rest swap in)
const MIN_FANS = 10;  // fewer and it's usually an empty or duplicate page

const shuffle = (list) => list.map((v) => [Math.random(), v]).sort((a, b) => a[0] - b[0]).map(([, v]) => v);
export const fans = (count) => `${count.toLocaleString('en-US')} fan${count === 1 ? '' : 's'}`;

export async function findArtist(name) {
  try {
    const { data = [] } = await deezer('search/artist', { q: name, limit: 5 });
    const want = squash(name);
    return data.find((a) => squash(a.name) === want) || data[0] || null;
  } catch {
    return null;
  }
}

export async function related(artist) {
  try {
    const { data = [] } = await deezer(`artist/${artist.id}/related`, { limit: 40 });
    return data;
  } catch {
    return [];
  }
}

export async function findWeird(likedNames) {
  const names = shuffle([...new Set(likedNames.filter(Boolean))]).slice(0, SEEDS);
  const seen = new Set();
  const found = new Map(); // artist id -> { artist, seed, via }
  const tinyCount = () => [...found.values()].filter((f) => f.artist.nb_fan < TINY).length;

  await Promise.all(names.map(async (name) => {
    const seed = await findArtist(name);
    if (!seed) return;
    seen.add(seed.id);
    let here = seed;
    for (let hop = 0; hop < HOPS && tinyCount() < PER_GROUP + 2; hop++) {
      const near = (await related(here))
        .filter((a) => !seen.has(a.id) && a.nb_fan >= MIN_FANS)
        .sort((a, b) => a.nb_fan - b.nb_fan);
      if (!near.length) break;
      near.forEach((a) => {
        seen.add(a.id);
        if (a.nb_fan < SMALL) found.set(a.id, { artist: a, seed: seed.name, via: here.name });
      });
      // Step toward the smallest, with a little luck so every visit is different.
      here = near[Math.floor(Math.random() * Math.min(3, near.length))];
    }
  }));

  const all = [...found.values()].sort((a, b) => a.artist.nb_fan - b.artist.nb_fan);
  const pick = (list) => list.slice(0, PER_GROUP + 4);
  const [tiny, small] = await Promise.all([
    songsFor(pick(all.filter((f) => f.artist.nb_fan < TINY))),
    songsFor(pick(shuffle(all.filter((f) => f.artist.nb_fan >= TINY))))
  ]);
  if (!tiny.length && !small.length) throw new Error("Couldn't find small artists right now");
  return { tiny: tiny.slice(0, PER_GROUP), small: small.slice(0, PER_GROUP) };
}

// Each artist's most played song that has a preview.
async function songsFor(list) {
  const songs = await Promise.all(list.map(async ({ artist, seed, via }) => {
    try {
      const { data = [] } = await deezer(`artist/${artist.id}/top`, { limit: 5 });
      const t = data.find((x) => x.preview) || data[0];
      if (!t) return null;
      const close = via === seed ? seed : `${via}, which leads back to ${seed}`;
      return {
        title: t.title_short || t.title,
        artist: artist.name,
        album: t.album?.title || '',
        art: t.album?.cover_big || t.album?.cover_medium || '',
        thumb: t.album?.cover_small || '',
        preview: t.preview || '',
        url: '',
        fans: artist.nb_fan,
        why: `Only ${fans(artist.nb_fan)}. Sounds close to ${close}.`
      };
    } catch {
      return null;
    }
  }));
  return songs.filter(Boolean);
}
