// Parse an Apple Music listening-history CSV and build a taste profile.
// Runs entirely in the browser: nothing here sends data anywhere.

// Split CSV text into rows of fields. Handles quoted fields, escaped quotes ("")
// and commas or newlines inside quotes.
export function parseCSV(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;
  text = text.replace(/^﻿/, ''); // strip byte-order mark

  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; }
        else inQuotes = false;
      } else {
        field += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ',') {
      row.push(field); field = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); field = '';
      if (row.some((f) => f !== '')) rows.push(row);
      row = [];
    } else {
      field += c;
    }
  }
  row.push(field);
  if (row.some((f) => f !== '')) rows.push(row);
  return rows;
}

// Apple has used different column names across export versions.
// Each key lists the header names we accept, compared without case or punctuation.
const COLUMNS = {
  song: ['song name', 'content name', 'track name', 'title', 'name', 'song'],
  artist: ['artist name', 'artist', 'container artist name'],
  album: ['album name', 'album', 'container album name'],
  genre: ['genre', 'genre name'],
  combined: ['track description', 'track'], // "Artist - Song" in one column
  duration: ['play duration milliseconds', 'play duration ms', 'duration ms', 'media duration in milliseconds'],
  time: ['event start timestamp', 'event timestamp', 'date played', 'last played date', 'play date utc', 'timestamp'],
  count: ['play count', 'plays']
};

const norm = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

export function findColumns(header) {
  const names = header.map(norm);
  const found = {};
  for (const [key, aliases] of Object.entries(COLUMNS)) {
    const idx = aliases.map(norm).map((a) => names.indexOf(a)).find((i) => i >= 0);
    if (idx !== undefined) found[key] = idx;
  }
  return found;
}

// Turn CSV text into a list of plays: { song, artist, album, genre, ms, time, count }.
// Throws an Error with a readable message if the file can't be used.
export function readPlays(text) {
  const rows = parseCSV(text);
  if (rows.length < 2) throw new Error('This file looks empty.');
  const cols = findColumns(rows[0]);
  const hasNames = cols.song !== undefined || cols.combined !== undefined;
  if (!hasNames) {
    throw new Error("Couldn't find song names in this file. Try the file with \"Play Activity\" or \"Play History\" in its name.");
  }

  const plays = [];
  for (const r of rows.slice(1)) {
    const get = (k) => (cols[k] !== undefined ? (r[cols[k]] || '').trim() : '');
    let song = get('song');
    let artist = get('artist');
    if ((!song || !artist) && get('combined')) {
      const split = splitTrack(get('combined'));
      song = song || split.song;
      artist = artist || split.artist;
    }
    if (!song) continue;
    const ms = Number(get('duration'));
    const count = Number(get('count'));
    plays.push({
      song,
      artist: artist || 'Unknown artist',
      album: get('album'),
      genre: get('genre'),
      ms: Number.isFinite(ms) && get('duration') !== '' ? ms : null,
      time: get('time'),
      count: Number.isFinite(count) && count > 0 ? count : 1
    });
  }
  if (!plays.length) throw new Error('No plays found in this file.');
  return plays;
}

// "Artist - Song" -> { artist, song }. Splits on the first " - ".
export function splitTrack(text) {
  const i = text.indexOf(' - ');
  if (i < 0) return { artist: '', song: text };
  return { artist: text.slice(0, i).trim(), song: text.slice(i + 3).trim() };
}

const MIN_PLAY_MS = 30000; // shorter plays count as skips

const PARTS_OF_DAY = [
  { name: 'late at night', from: 22, to: 4 },
  { name: 'in the morning', from: 5, to: 11 },
  { name: 'in the afternoon', from: 12, to: 16 },
  { name: 'in the evening', from: 17, to: 21 }
];

function partOfDay(time) {
  const d = new Date(time);
  if (!time || Number.isNaN(d.getTime())) return null;
  const h = d.getHours();
  return PARTS_OF_DAY.find((p) => (p.from <= p.to ? h >= p.from && h <= p.to : h >= p.from || h <= p.to)).name;
}

const top = (map, n) => [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, n);
const bump = (map, key, by) => map.set(key, (map.get(key) || 0) + by);

// Build the taste profile shown in the app (and later summarized for recommendations).
export function buildProfile(plays) {
  const real = plays.filter((p) => p.ms === null || p.ms >= MIN_PLAY_MS);
  const artists = new Map();
  const songs = new Map();
  const genres = new Map();
  const times = new Map();
  const heard = new Set();

  for (const p of plays) heard.add(songKey(p.artist, p.song)); // skipped songs still count as heard
  for (const p of real) {
    bump(artists, p.artist, p.count);
    bump(songs, `${p.song}\u0000${p.artist}`, p.count);
    if (p.genre) bump(genres, p.genre, p.count);
    const part = partOfDay(p.time);
    if (part) bump(times, part, p.count);
  }

  return {
    totalPlays: real.reduce((n, p) => n + p.count, 0),
    skipped: plays.length - real.length,
    artistCount: artists.size,
    songCount: heard.size,
    topArtists: top(artists, 10).map(([name, plays]) => ({ name, plays })),
    topSongs: top(songs, 10).map(([key, plays]) => {
      const [song, artist] = key.split('\u0000');
      return { song, artist, plays };
    }),
    topGenres: top(genres, 3).map(([name]) => name),
    usualTime: top(times, 1).map(([name]) => name)[0] || null,
    heard // every song in the history, used to filter out songs already played
  };
}

export function songKey(artist, song) {
  return `${norm(artist)}|${norm(song)}`;
}

// One-line summary for the taste card, e.g. "Mostly dream pop, indie and R&B, played late at night."
export function describe(profile) {
  const g = profile.topGenres;
  let genres = '';
  if (g.length === 1) genres = g[0];
  else if (g.length === 2) genres = `${g[0]} and ${g[1]}`;
  else if (g.length >= 3) genres = `${g[0]}, ${g[1]} and ${g[2]}`;

  if (genres && profile.usualTime) return `Mostly ${genres}, played ${profile.usualTime}.`;
  if (genres) return `Mostly ${genres}.`;
  if (profile.usualTime) return `You listen most ${profile.usualTime}.`;
  return `${profile.artistCount} artists across ${profile.songCount} songs.`;
}

// Spotify's listening history (JSON). Two versions exist:
//   "Account data":       StreamingHistory_music_0.json  { endTime, artistName, trackName, msPlayed }
//   "Extended history":   Streaming_History_Audio_*.json { ts, master_metadata_track_name,
//                          master_metadata_album_artist_name, master_metadata_album_album_name, ms_played }
// Podcast episodes have no track name and are left out. Spotify has no genres in these files.
export function readSpotify(text) {
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("This doesn't look like a Spotify history file. Try one named StreamingHistory_music_0.json.");
  }
  if (!Array.isArray(data)) throw new Error("This doesn't look like a Spotify history file. Try one named StreamingHistory_music_0.json.");
  const plays = [];
  for (const r of data) {
    if (!r || typeof r !== 'object') continue;
    const song = (r.trackName ?? r.master_metadata_track_name ?? '').trim();
    if (!song) continue;
    const ms = Number(r.msPlayed ?? r.ms_played);
    // endTime is UTC written as "2024-01-31 22:15"; ts is already a full timestamp.
    const time = r.ts || (r.endTime ? `${r.endTime.replace(' ', 'T')}:00Z` : '');
    plays.push({
      song,
      artist: (r.artistName ?? r.master_metadata_album_artist_name ?? '').trim() || 'Unknown artist',
      album: (r.master_metadata_album_album_name ?? '').trim(),
      genre: '',
      ms: Number.isFinite(ms) ? ms : null,
      time,
      count: 1
    });
  }
  if (!plays.length) throw new Error('No songs found in this file. Spotify podcast-only files have no music in them.');
  return plays;
}

// Any supported file: Spotify JSON or Apple Music CSV.
export function readHistory(text) {
  return text.trimStart().startsWith('[') ? readSpotify(text) : readPlays(text);
}
