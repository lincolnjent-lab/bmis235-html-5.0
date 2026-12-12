// Performative.com server. Everything except /api/* is the static site in public/.
// GET /api/apple?title=&artist= finds a song's Apple Music link with Apple's free
// public search (no key needed).
// GET /api/spotify?title=&artist= finds a song's own Spotify page. It needs a free
// Spotify developer app: add its keys as the Worker secrets SPOTIFY_CLIENT_ID and
// SPOTIFY_CLIENT_SECRET. Without them it answers 503 and the page uses a Spotify search.
// GET /api/spotify?artist= alone finds an artist's Spotify page instead.
// GET /api/genre?artist= gives an artist's main genre, from the same search, for
// artists the "Who are you?" quiz doesn't already know.

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/apple') return findOnApple(url);
    if (url.pathname === '/api/genre') return findGenre(url);
    if (url.pathname === '/api/spotify') return findOnSpotify(url, env);
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found.' }, 404);
    return env.ASSETS.fetch(request);
  }
};

async function findOnApple(url) {
  const title = (url.searchParams.get('title') || '').slice(0, 200);
  const artist = (url.searchParams.get('artist') || '').slice(0, 200);
  if (!title || !artist) return json({ error: 'Send title and artist.' }, 400);

  const search = new URL('https://itunes.apple.com/search');
  search.search = new URLSearchParams({ term: `${title} ${artist}`, entity: 'song', limit: '10', country: 'us' });
  let results = [];
  try {
    const res = await fetch(search, { cf: { cacheTtl: 86400 } });
    if (res.ok) ({ results = [] } = await res.json());
  } catch {
    // Apple's search is down or slow: the page falls back to an Apple Music search link.
  }
  const same = (a, b) => clean(a) === clean(b);
  const near = (a, b) => clean(a).includes(clean(b)) || clean(b).includes(clean(a));
  const hit = results.find((r) => same(r.trackName, title) && same(r.artistName, artist))
    || results.find((r) => near(r.trackName, title) && near(r.artistName, artist));
  const link = hit?.trackViewUrl?.replace('https://itunes.apple.com/', 'https://music.apple.com/') || null;
  return json({ url: link }, 200, { 'cache-control': 'public, max-age=86400' });
}

// GET /api/spotify?artist= (no title) finds an artist's own Spotify page.
async function findArtistOnSpotify(url, env) {
  const artist = (url.searchParams.get('artist') || '').slice(0, 200);
  if (!artist) return json({ error: 'Send artist.' }, 400);
  let items = [];
  try {
    const token = await spotifyAuth(env);
    const search = new URL('https://api.spotify.com/v1/search');
    search.search = new URLSearchParams({ q: artist, type: 'artist', limit: '5', market: 'US' });
    const res = await fetch(search, { headers: { authorization: `Bearer ${token}` } });
    if (res.status === 401) spotifyToken = { value: '', until: 0 };
    if (res.ok) ({ artists: { items = [] } = {} } = await res.json());
  } catch {
    // falls back to a Spotify search link
  }
  const hit = items.find((a) => clean(a.name) === clean(artist)) || items[0];
  const link = hit?.external_urls?.spotify || null;
  return json({ url: link }, 200, link ? { 'cache-control': 'public, max-age=86400' } : { 'cache-control': 'no-store' });
}

// Spotify's app token (no user sign-in), reused until it runs out.
let spotifyToken = { value: '', until: 0 };
async function spotifyAuth(env) {
  if (spotifyToken.value && Date.now() < spotifyToken.until) return spotifyToken.value;
  const res = await fetch('https://accounts.spotify.com/api/token', {
    method: 'POST',
    headers: {
      authorization: `Basic ${btoa(`${env.SPOTIFY_CLIENT_ID}:${env.SPOTIFY_CLIENT_SECRET}`)}`,
      'content-type': 'application/x-www-form-urlencoded'
    },
    body: 'grant_type=client_credentials'
  });
  if (!res.ok) throw new Error(`Spotify token: ${res.status}`);
  const { access_token: value, expires_in: secs } = await res.json();
  spotifyToken = { value, until: Date.now() + (secs - 60) * 1000 };
  return value;
}

async function findOnSpotify(url, env) {
  if (!env.SPOTIFY_CLIENT_ID || !env.SPOTIFY_CLIENT_SECRET) return json({ error: 'not_configured' }, 503);
  if (url.searchParams.has('artist') && !url.searchParams.has('title')) return findArtistOnSpotify(url, env);
  const title = (url.searchParams.get('title') || '').slice(0, 200);
  const artist = (url.searchParams.get('artist') || '').slice(0, 200);
  if (!title || !artist) return json({ error: 'Send title and artist.' }, 400);
  let items = [];
  try {
    const token = await spotifyAuth(env);
    const search = new URL('https://api.spotify.com/v1/search');
    search.search = new URLSearchParams({ q: `track:${title} artist:${artist}`, type: 'track', limit: '10', market: 'US' });
    const res = await fetch(search, { headers: { authorization: `Bearer ${token}` } });
    if (res.status === 401) spotifyToken = { value: '', until: 0 };
    if (res.ok) ({ tracks: { items = [] } = {} } = await res.json());
  } catch {
    // Spotify is down or the keys are wrong: the page falls back to a Spotify search link.
  }
  const same = (a, b) => clean(a) === clean(b);
  const near = (a, b) => clean(a).includes(clean(b)) || clean(b).includes(clean(a));
  const by = (t, test) => t.artists?.some((a) => test(a.name, artist));
  const hit = items.find((t) => same(t.name, title) && by(t, same)) || items.find((t) => near(t.name, title) && by(t, near));
  const link = hit?.external_urls?.spotify || null;
  return json({ url: link }, 200, link ? { 'cache-control': 'public, max-age=86400' } : { 'cache-control': 'no-store' });
}

async function findGenre(url) {
  const artist = (url.searchParams.get('artist') || '').slice(0, 200).trim();
  if (!artist) return json({ error: 'Send artist.' }, 400);
  const search = new URL('https://itunes.apple.com/search');
  search.search = new URLSearchParams({ term: artist, entity: 'musicArtist', limit: '5', country: 'us' });
  // Apple's search sometimes turns requests away when it's busy, so try twice.
  let results = [];
  for (let attempt = 0; attempt < 2 && !results.length; attempt++) {
    try {
      const res = await fetch(search, { cf: { cacheTtlByStatus: { '200-299': 86400, '400-599': 0 } } });
      if (res.ok) ({ results = [] } = await res.json());
    } catch {
      // No answer from Apple: the quiz just leans on the other artists.
    }
  }
  const hit = results.find((r) => clean(r.artistName) === clean(artist)) || results[0];
  if (!hit) return json({ name: null, genre: null }, 200, { 'cache-control': 'no-store' });
  return json({ name: hit.artistName, genre: hit.primaryGenreName || null }, 200, { 'cache-control': 'public, max-age=86400' });
}

// Lowercase, drop accents, "(Remastered)"-style extras and punctuation, for comparing names.
function clean(s = '') {
  return s.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/\s*[([].*?[)\]]/g, '').replace(/[^a-z0-9]+/g, ' ').trim();
}

function json(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', ...headers } });
}
