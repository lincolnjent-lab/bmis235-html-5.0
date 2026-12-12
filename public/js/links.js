// Where "Open in Apple" / "Open in Spotify" goes.
// The button is a real link that already holds the address before you tap it. That way
// there's no blank tab while a link is looked up, and phones (which only hand a link to
// the Music or Spotify app when you tap a real link) open the song in the app.
//   Apple:   the song's own Apple Music page (real songs carry it; for others we ask our
//            server), else an Apple Music search. On a Mac, iPhone or iPad it asks to open
//            the Music app directly.
//   Spotify: the song's own Spotify page when our server can find it (needs the Spotify
//            keys, see src/worker.js), else a Spotify search.

const appleDevice = /Mac|iPhone|iPad|iPod/.test(navigator.userAgent);
const query = ({ title, artist }) => encodeURIComponent(`${title} ${artist}`);

function openInMusicApp(url) {
  if (!appleDevice) return url;
  const u = new URL(url);
  u.searchParams.set('app', 'music');
  return u.toString();
}

// The best link we have right now, without waiting.
export function linkNow(song, service) {
  if (service === 'spotify') return song.spotifyUrl || `https://open.spotify.com/search/${query(song)}`;
  return song.url ? openInMusicApp(song.url) : `https://music.apple.com/us/search?term=${query(song)}`;
}

// Looks up the song's exact page (once per song) and remembers it on the song.
// Resolves true if it found a better link than linkNow had.
export async function findLink(song, service) {
  const key = service === 'spotify' ? 'spotifyUrl' : 'url';
  if (song[key]) return false;
  const tried = service === 'spotify' ? '_spotifyTried' : '_appleTried';
  if (song[tried]) return false;
  song[tried] = true;
  try {
    const res = await fetch(`/api/${service === 'spotify' ? 'spotify' : 'apple'}?${new URLSearchParams({ title: song.title, artist: song.artist })}`);
    if (!res.ok) return false;
    const { url } = await res.json();
    if (!url) return false;
    song[key] = url;
    return true;
  } catch {
    return false; // offline or no server: the search link stays
  }
}

// An artist's own page, for Super Specific's "Artist's Profile" button.
export function artistLinkNow(artist, service) {
  const q = encodeURIComponent(artist.name);
  if (service === 'spotify') return artist.spotifyUrl || `https://open.spotify.com/search/${q}/artists`;
  return artist.appleUrl ? openInMusicApp(artist.appleUrl) : `https://music.apple.com/us/search?term=${q}`;
}

export async function findArtistLink(artist, service) {
  const key = service === 'spotify' ? 'spotifyUrl' : 'appleUrl';
  if (artist[key]) return false;
  try {
    if (service === 'spotify') {
      const res = await fetch(`/api/spotify?${new URLSearchParams({ artist: artist.name })}`);
      if (!res.ok) return false;
      const { url } = await res.json();
      if (!url) return false;
      artist.spotifyUrl = url;
    } else {
      const { searchApple, squash } = await import('./itunes.js');
      const results = await searchApple({ term: artist.name, entity: 'musicArtist', limit: '5' });
      const hit = results.find((r) => squash(r.artistName) === squash(artist.name)) || results[0];
      if (!hit?.artistLinkUrl) return false;
      artist.appleUrl = hit.artistLinkUrl.replace('https://itunes.apple.com/', 'https://music.apple.com/').replace(/\?.*$/, '');
    }
    return true;
  } catch {
    return false; // the search link stays
  }
}
