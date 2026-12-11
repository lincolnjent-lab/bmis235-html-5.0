import Anthropic from '@anthropic-ai/sdk';

// Fresh Finds server. Everything except /api/* is the static site in public/.
// POST /api/style takes album-cover screenshots and asks Claude what they say about
// someone's music taste. The Claude API key lives in a Cloudflare secret
// (ANTHROPIC_API_KEY) and never reaches the browser.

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

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
}
