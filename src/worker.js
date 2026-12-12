import Anthropic from '@anthropic-ai/sdk';

// Fresh Finds server. Everything except /api/* is the static site in public/.
// POST /api/style takes album-cover screenshots and asks Claude what they say about
// someone's music taste. The Claude API key lives in a Cloudflare secret
// (ANTHROPIC_API_KEY) and never reaches the browser.
// GET /api/apple?title=&artist= finds a song's Apple Music link with Apple's free
// public search (no key needed).
// GET /api/spotify?title=&artist= finds a song's own Spotify page. It needs a free
// Spotify developer app: add its keys as the Worker secrets SPOTIFY_CLIENT_ID and
// SPOTIFY_CLIENT_SECRET. Without them it answers 503 and the page uses a Spotify search.
// GET /api/genre?artist= gives an artist's main genre, from the same search, for
// artists the "Who are you?" quiz doesn't already know.

const MAX_IMAGES = 12;
const MAX_IMAGE_CHARS = 2_000_000; // base64 characters, about 1.5 MB per image
const TYPES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);

const SYSTEM = `You look at screenshots someone shares of album covers: their music library, a playlist, or a photo of records.
Work out what the covers say about their music taste.
- List every album you can identify, from the cover art or any visible text. Only list albums you're confident about; skip ones you can't place.
- From the albums you identified and the look of the covers, name the genres and moods they lean toward.
- Write a short, friendly summary (one or two sentences, no more than 40 words) spoken to them directly, as "you".`;

const SCHEMA = {
  type: 'object',
  properties: {
    albums: {
      type: 'array',
      items: {
        type: 'object',
        properties: { title: { type: 'string' }, artist: { type: 'string' } },
        required: ['title', 'artist'],
        additionalProperties: false
      }
    },
    genres: { type: 'array', items: { type: 'string' } },
    moods: { type: 'array', items: { type: 'string' } },
    summary: { type: 'string' }
  },
  required: ['albums', 'genres', 'moods', 'summary'],
  additionalProperties: false
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname === '/api/style') {
      if (request.method !== 'POST') return json({ error: 'Use POST.' }, 405);
      return readStyle(request, env);
    }
    if (url.pathname === '/api/apple') return findOnApple(url);
    if (url.pathname === '/api/genre') return findGenre(url);
    if (url.pathname === '/api/spotify') return findOnSpotify(url, env);
    if (url.pathname.startsWith('/api/')) return json({ error: 'Not found.' }, 404);
    return env.ASSETS.fetch(request);
  }
};

async function readStyle(request, env) {
  if (!env.ANTHROPIC_API_KEY) return json({ error: 'not_configured' }, 503);

  let images;
  try {
    ({ images } = await request.json());
  } catch {
    return json({ error: 'Send JSON: { images: [{ type, data }] }.' }, 400);
  }
  if (!Array.isArray(images) || images.length === 0 || images.length > MAX_IMAGES) {
    return json({ error: `Send between 1 and ${MAX_IMAGES} images.` }, 400);
  }
  for (const img of images) {
    if (!img || !TYPES.has(img.type) || typeof img.data !== 'string' || img.data.length > MAX_IMAGE_CHARS) {
      return json({ error: 'Each image must be a JPEG, PNG, WebP or GIF under 1.5 MB.' }, 400);
    }
  }

  const client = new Anthropic({ apiKey: env.ANTHROPIC_API_KEY });
  try {
    const response = await client.beta.messages.create({
      model: 'claude-opus-5-5',
      max_tokens: 16000,
      betas: ['server-side-fallback-2026-07-01'],
      fallbacks: 'default', // if a safety check declines, retry on Anthropic's recommended fallback model
      output_config: { effort: 'medium', format: { type: 'json_schema', schema: SCHEMA } },
      system: SYSTEM,
      messages: [{
        role: 'user',
        content: [
          ...images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.type, data: img.data } })),
          { type: 'text', text: 'Here are my album covers. What do they say about my taste?' }
        ]
      }]
    });

    if (response.stop_reason === 'refusal') return json({ error: 'Claude couldn’t read these images.' }, 422);
    const text = response.content.find((b) => b.type === 'text')?.text;
    if (!text) return json({ error: 'Claude didn’t send back a reading.' }, 502);
    return json(JSON.parse(text));
  } catch (err) {
    if (err instanceof Anthropic.RateLimitError) return json({ error: 'Too many requests right now. Try again in a minute.' }, 429);
    if (err instanceof Anthropic.AuthenticationError) return json({ error: 'not_configured' }, 503);
    if (err instanceof Anthropic.APIError) return json({ error: 'Claude had a problem reading these. Try again.' }, 502);
    if (err instanceof SyntaxError) return json({ error: 'Claude’s answer came back garbled. Try again.' }, 502);
    throw err;
  }
}

// Look the song up in Apple's public iTunes Search API and return its Apple Music link,
// or { url: null } if there's no confident match.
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
