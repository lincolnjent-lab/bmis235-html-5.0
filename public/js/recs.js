// Real song picks from the "Who are you?" quiz, from Apple's catalog.
//   Main genres:  artists you didn't click, closest to the ones you know in your top genres.
//   Rarer genres: artists from the genres next door to yours.
//   Rarest find:  a deep cut (an album track far down the list) from one step further out.
// Each song carries a reason, its real cover and a 30-second preview.
import { GENRES, NEAR } from './artists.js';
import { searchApple, squash } from './itunes.js';

const ARTISTS_PER_GROUP = 6;
const SONGS_PER_ARTIST = 3;

export async function buildRecs({ favorites, known, skipped = [], genres, disliked = [], questioned = [], unheard = [] }) {
  // No Likey: those artists never come up, and neither does their genre.
  const out = new Set(questioned);
  const allowed = (g) => !out.has(g);
  const knownNames = new Set([...favorites, ...known].map((a) => a.name));
  const knownIn = (g) => [...favorites, ...known].filter((a) => a.genre === g).map((a) => a.name);
  const order = genres.map(([g]) => g).filter((g) => GENRES[g] && allowed(g));
  if (!order.length) order.push(...['Pop', 'Indie', 'Hip-Hop', 'Rock'].filter(allowed).slice(0, 2));
  const top = order.slice(0, 2);
  const taken = new Set([...knownNames, ...disliked]);

  // Artists in a genre you haven't marked as known, closest (in the list) to ones you have.
  // Ones you were shown and skipped come after the rest: you may have passed on them.
  // Artists swiped left in Super Specific ("never heard of them") come first.
  const unheardSet = new Set(unheard.map((a) => a.name));
  function candidates(genre) {
    const list = GENRES[genre].artists;
    const names = [...list, ...unheard.filter((a) => a.genre === genre && !list.includes(a.name)).map((a) => a.name)];
    const anchors = knownIn(genre).map((n) => list.indexOf(n)).filter((i) => i >= 0);
    const skippedSet = new Set(skipped.map((a) => a.name));
    const dist = (i) => (anchors.length ? Math.min(...anchors.map((a) => Math.abs(a - i))) : i);
    return names.map((name, i) => ({ name, genre, d: unheardSet.has(name) ? -1 : dist(i) + (skippedSet.has(name) ? 4 : 0) }))
      .filter((a) => !taken.has(a.name))
      .sort((a, b) => a.d - b.d);
  }
  function pickFrom(genreList, count) {
    const lists = genreList.map(candidates);
    const out = [];
    for (let round = 0; out.length < count && round < 14; round++) {
      for (const l of lists) {
        const a = l.find((x) => !taken.has(x.name));
        if (a && out.length < count) { taken.add(a.name); out.push(a); }
      }
    }
    return out;
  }

  const mainArtists = pickFrom(top, ARTISTS_PER_GROUP);
  const rareGenres = [...new Set([...order.slice(2), ...top.flatMap((g) => NEAR[g])])].filter((g) => !top.includes(g) && allowed(g)).slice(0, 3);
  const rareArtists = pickFrom(rareGenres, ARTISTS_PER_GROUP);
  const farGenres = Object.keys(GENRES).filter((g) => !top.includes(g) && !rareGenres.includes(g) && allowed(g));
  const rarestGenre = rareGenres.flatMap((g) => NEAR[g]).find((g) => farGenres.includes(g)) || farGenres[0];
  const rarestArtists = pickFrom([rarestGenre], 3);

  const why = {
    main(a) {
      if (unheardSet.has(a.name)) return `You'd never heard of them in Super Specific, and they're right in your ${a.genre} lane.`;
      const near = knownIn(a.genre).slice(0, 2);
      return near.length ? `Because you know ${near.join(' and ')}.` : `Right in your ${a.genre} lane.`;
    },
    rare(a) {
      if (unheardSet.has(a.name)) return `New to you in Super Specific: ${a.genre}, next door to what you love.`;
      const from = top.find((g) => NEAR[g].includes(a.genre)) || top[0];
      return `${a.genre} sits right next to the ${from} you love.`;
    }
  };

  const [main, rare, rarest] = await Promise.all([
    songsFor(mainArtists, (a, s) => ({ ...s, why: why.main(a) })),
    songsFor(rareArtists, (a, s) => ({ ...s, why: why.rare(a) })),
    deepCut(rarestArtists)
  ]);
  if (!main.length && !rare.length) throw new Error("Couldn't reach Apple's catalog");
  return { main, rare, rarest };
}

async function songsFor(artists, dress) {
  const lists = await Promise.all(artists.map(async (a) => {
    const songs = await topSongs(a.name);
    return songs.slice(0, SONGS_PER_ARTIST).map((s) => dress(a, { ...s, genre: a.genre }));
  }));
  // Interleave so the first three cards are three different artists.
  const out = [];
  for (let i = 0; i < SONGS_PER_ARTIST; i++) lists.forEach((l) => l[i] && out.push(l[i]));
  return out;
}

async function deepCut(artists) {
  for (const a of artists) {
    const songs = await topSongs(a.name, 40);
    if (songs.length < 4) continue;
    const s = songs[Math.min(songs.length - 1, Math.max(8, Math.floor(songs.length * 0.75)))];
    const year = s.year ? ` (${s.year})` : '';
    return {
      ...s,
      genre: a.genre,
      meta: `Deep cut · ${s.album}${year}`,
      why: `Not one of ${a.name}'s hits: a ${a.genre} album track most people skip past, a step outside your usual.`
    };
  }
  return null;
}

// An artist's songs, most popular first, one per title.
async function topSongs(artist, limit = 25) {
  let results = [];
  try {
    results = await searchApple({ term: artist, entity: 'song', attribute: 'artistTerm', limit: String(limit) });
  } catch {
    return [];
  }
  const want = squash(artist);
  const seen = new Set();
  const out = [];
  for (const r of results) {
    if (r.kind !== 'song' || !squash(r.artistName).startsWith(want)) continue;
    const key = squash(r.trackName.replace(/\s*[([].*?[)\]]/g, ''));
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      title: r.trackName,
      artist,
      album: r.collectionName || '',
      year: r.releaseDate ? r.releaseDate.slice(0, 4) : '',
      art: (r.artworkUrl100 || '').replace('100x100bb', '600x600bb'),
      thumb: r.artworkUrl100 || '',
      preview: r.previewUrl || '',
      url: (r.trackViewUrl || '').replace('https://itunes.apple.com/', 'https://music.apple.com/')
    });
  }
  return out;
}

// The cover's main color, for the page accent. Falls back to the genre's color
// if the image can't be read.
export function coverColor(song) {
  const fallback = GENRES[song.genre]?.color || '#fa243c';
  if (!song.thumb) return Promise.resolve(fallback);
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    const timer = setTimeout(() => resolve(fallback), 4000);
    img.onerror = () => { clearTimeout(timer); resolve(fallback); };
    img.onload = () => {
      clearTimeout(timer);
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 24;
        const ctx = c.getContext('2d');
        ctx.drawImage(img, 0, 0, 24, 24);
        const px = ctx.getImageData(0, 0, 24, 24).data;
        // Average the most colorful pixels so grey and black backgrounds don't win.
        const all = [];
        for (let i = 0; i < px.length; i += 4) {
          const [r, g, b] = [px[i], px[i + 1], px[i + 2]];
          const max = Math.max(r, g, b);
          const min = Math.min(r, g, b);
          all.push({ r, g, b, sat: max ? (max - min) / max : 0, light: max });
        }
        const vivid = all.filter((p) => p.sat > 0.3 && p.light > 60);
        const use = vivid.length > 20 ? vivid : all;
        const avg = (k) => Math.round(use.reduce((s, p) => s + p[k], 0) / use.length);
        let [r, g, b] = [avg('r'), avg('g'), avg('b')];
        // Lift very dark covers so the accent still shows up on the dark page.
        const peak = Math.max(r, g, b);
        if (peak < 140) { const k = 140 / Math.max(peak, 1); [r, g, b] = [r, g, b].map((v) => Math.min(255, Math.round(v * k))); }
        resolve(`rgb(${r}, ${g}, ${b})`);
      } catch {
        resolve(fallback); // the image host didn't allow reading its pixels
      }
    };
    img.src = song.thumb;
  });
}
