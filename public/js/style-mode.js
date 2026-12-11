// "Know your style": add screenshots of album covers and get a read on your taste.
// Claude reads the covers through our server (/api/style). Until the Claude API key is
// set up there, a quick read from the covers' colors stands in. Images are only sent
// to our server when you press the button, and nothing is stored.

const MAX = 12;
const SIDE = 1024; // shrink big screenshots before sending

export function initStyleMode({ $ }) {
  const input = $('shot-input');
  const zone = $('dropzone');
  const list = $('shots');
  const analyze = $('analyze');
  const msg = $('style-msg');
  const say = $('style-say');
  const chips = $('style-chips');
  const albums = $('style-albums');
  const shots = []; // { file, url }

  input.addEventListener('change', () => {
    add([...input.files]);
    input.value = '';
  });
  zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('is-over'); });
  zone.addEventListener('dragleave', () => zone.classList.remove('is-over'));
  zone.addEventListener('drop', (e) => {
    e.preventDefault();
    zone.classList.remove('is-over');
    add([...e.dataTransfer.files]);
  });

  function add(files) {
    const images = files.filter((f) => f.type.startsWith('image/'));
    const skipped = files.length - images.length;
    const room = MAX - shots.length;
    images.slice(0, room).forEach((file) => shots.push({ file, url: URL.createObjectURL(file) }));
    const notes = [];
    if (skipped) notes.push(`${skipped} file${skipped > 1 ? 's weren’t images' : ' wasn’t an image'}.`);
    if (images.length > room) notes.push(`Only ${MAX} fit.`);
    msg.textContent = notes.join(' ');
    render();
  }

  function render() {
    list.replaceChildren(...shots.map((s, i) => {
      const li = document.createElement('li');
      const img = document.createElement('img');
      img.src = s.url;
      img.alt = `Album screenshot ${i + 1}`;
      const del = document.createElement('button');
      del.type = 'button';
      del.textContent = '×';
      del.setAttribute('aria-label', `Remove screenshot ${i + 1}`);
      del.addEventListener('click', () => {
        URL.revokeObjectURL(s.url);
        shots.splice(i, 1);
        render();
        msg.textContent = '';
      });
      li.append(img, del);
      return li;
    }));
    analyze.disabled = shots.length === 0;
    analyze.textContent = shots.length ? `Read my style from these ${shots.length}` : 'Read my style';
  }

  analyze.addEventListener('click', async () => {
    analyze.disabled = true;
    const label = analyze.textContent;
    analyze.textContent = 'Reading your covers…';
    msg.textContent = '';
    try {
      const imgs = await Promise.all(shots.map((s) => loadImage(s.url)));
      let result = await askClaude(imgs);
      if (!result) result = colorRead(imgs);
      show(result);
    } catch (err) {
      msg.textContent = err.message || 'Something went wrong reading those. Try again.';
    } finally {
      analyze.disabled = shots.length === 0;
      analyze.textContent = label;
    }
  });

  function show({ summary, genres, moods, albums: found, quick }) {
    say.textContent = summary;
    chips.replaceChildren(...[...genres, ...moods].slice(0, 8).map((g) => {
      const li = document.createElement('li');
      li.textContent = g;
      return li;
    }));
    chips.hidden = chips.children.length === 0;
    if (found?.length) {
      albums.textContent = `I spotted: ${found.slice(0, 6).map((a) => `${a.title} (${a.artist})`).join(', ')}${found.length > 6 ? ` and ${found.length - 6} more` : ''}.`;
    } else {
      albums.textContent = quick ? 'Quick read from the cover colors.' : '';
    }
    albums.hidden = !albums.textContent;
    say.closest('.bubble').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }

  return { count: () => shots.length };
}

// Returns Claude's reading, or null if the server isn't set up for it yet.
async function askClaude(imgs) {
  let res;
  try {
    res = await fetch('/api/style', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ images: imgs.map(toJpeg) })
    });
  } catch {
    return null; // offline, or no server (local preview)
  }
  if (res.status === 503 || res.status === 404 || res.status === 405 || res.status === 501) return null;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error || 'Couldn’t read those covers. Try again.');
  return body;
}

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('One of those images couldn’t be opened.'));
    img.src = url;
  });
}

function toJpeg(img) {
  const scale = Math.min(1, SIDE / Math.max(img.naturalWidth, img.naturalHeight));
  const c = document.createElement('canvas');
  c.width = Math.round(img.naturalWidth * scale);
  c.height = Math.round(img.naturalHeight * scale);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
  return { type: 'image/jpeg', data: c.toDataURL('image/jpeg', 0.85).split(',')[1] };
}

// ---- Quick read from colors (used until Claude is connected) ----

function colorRead(imgs) {
  let light = 0, sat = 0, warm = 0, cool = 0;
  for (const img of imgs) {
    const c = document.createElement('canvas');
    c.width = c.height = 32;
    const ctx = c.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0, 32, 32);
    const px = ctx.getImageData(0, 0, 32, 32).data;
    for (let i = 0; i < px.length; i += 4) {
      const [h, s, l] = hsl(px[i], px[i + 1], px[i + 2]);
      light += l;
      sat += s;
      if (s > 0.25) {
        if (h < 70 || h > 320) warm += s;
        else if (h > 160 && h < 290) cool += s;
      }
    }
  }
  const n = imgs.length * 32 * 32;
  light /= n;
  sat /= n;
  const tone = light < 0.32 ? 'dark' : light > 0.6 ? 'bright' : 'mid';
  const color = sat < 0.18 ? 'muted' : sat > 0.42 ? 'vivid' : 'soft';
  const temp = warm > cool * 1.2 ? 'warm' : cool > warm * 1.2 ? 'cool' : 'mixed';

  const GENRES = {
    'dark-muted': ['Post-punk', 'Alternative', 'Hip-hop'],
    'dark-soft': ['Indie rock', 'Trip-hop', 'R&B'],
    'dark-vivid': ['Synthwave', 'Electronic', 'Trap'],
    'bright-vivid': ['Pop', 'Dance', 'K-pop'],
    'bright-soft': ['Indie pop', 'Bedroom pop', 'Funk'],
    'bright-muted': ['Indie folk', 'Acoustic', 'Singer-songwriter'],
    'mid-warm': ['Soul', 'Classic rock', 'Neo-soul'],
    'mid-cool': ['Dream pop', 'Shoegaze', 'Ambient'],
    'mid-mixed': ['Indie', 'Alt-pop', 'Lo-fi']
  };
  const genres = GENRES[`${tone}-${color}`] || GENRES[`mid-${temp}`] || GENRES['mid-mixed'];
  const moods = [
    { dark: 'moody', bright: 'sunny', mid: null }[tone],
    { muted: 'mellow', vivid: 'loud', soft: null }[color],
    { warm: 'warm', cool: 'dreamy', mixed: null }[temp]
  ].filter(Boolean);
  if (!moods.length) moods.push('easygoing');
  const list = (a) => (a.length > 1 ? `${a.slice(0, -1).join(', ')} and ${a.at(-1)}` : a[0]);
  return {
    quick: true,
    albums: [],
    genres,
    moods,
    summary: `Your covers feel ${list(moods)}. My guess: you're into ${list(genres.map((g) => (/[&]|^K-/.test(g) ? g : g.toLowerCase())))}.`
  };
}

function hsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2;
  if (max === min) return [0, 0, l];
  const d = max - min;
  const s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
  const h = max === r ? (g - b) / d + (g < b ? 6 : 0) : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h * 60, s, l];
}
