import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseCSV, readPlays, buildProfile, describe, splitTrack, songKey } from '../public/js/parse.js';

test('parseCSV handles quotes, escaped quotes, commas and CRLF', () => {
  const rows = parseCSV('a,b\r\n"x, y","say ""hi"""\r\n');
  assert.deepEqual(rows, [['a', 'b'], ['x, y', 'say "hi"']]);
});

test('reads the Play Activity format and ignores skips under 30 seconds', () => {
  const csv = [
    'Song Name,Artist Name,Genre,Event Start Timestamp,Play Duration Milliseconds',
    'One,Alpha,Pop,2026-01-01T23:00:00Z,200000',
    'One,Alpha,Pop,2026-01-02T23:30:00Z,180000',
    'Two,Beta,Rock,2026-01-03T09:00:00Z,5000'
  ].join('\n');
  const profile = buildProfile(readPlays(csv));
  assert.equal(profile.totalPlays, 2);
  assert.equal(profile.skipped, 1);
  assert.deepEqual(profile.topArtists, [{ name: 'Alpha', plays: 2 }]);
  assert.equal(profile.usualTime, 'late at night');
  assert.ok(profile.heard.has(songKey('Beta', 'Two')), 'skipped songs still count as heard');
  assert.equal(describe(profile), 'Mostly Pop, played late at night.');
});

test('reads the Daily Tracks format with "Artist - Song" and play counts', () => {
  const csv = 'Track Description,Play Count,Date Played\nAlpha - One,3,20260101\nBeta - Two - Live,1,20260102\n';
  const plays = readPlays(csv);
  assert.deepEqual(plays.map((p) => [p.artist, p.song, p.count]), [['Alpha', 'One', 3], ['Beta', 'Two - Live', 1]]);
  assert.equal(buildProfile(plays).totalPlays, 4);
});

test('matches headers regardless of case and punctuation', () => {
  const plays = readPlays('SONG_NAME,artist-name\nOne,Alpha\n');
  assert.equal(plays[0].artist, 'Alpha');
});

test('gives a readable error for files it cannot use', () => {
  assert.throws(() => readPlays('Date,Amount\n2026-01-01,5\n'), /Couldn't find song names/);
  assert.throws(() => readPlays(''), /empty/);
});

test('splitTrack splits on the first " - " only', () => {
  assert.deepEqual(splitTrack('A - B - C'), { artist: 'A', song: 'B - C' });
  assert.deepEqual(splitTrack('Solo'), { artist: '', song: 'Solo' });
});

test('sample file produces a sensible profile', () => {
  const text = readFileSync(new URL('../public/sample/apple-music-play-activity-sample.csv', import.meta.url), 'utf8');
  const profile = buildProfile(readPlays(text));
  assert.equal(profile.topArtists[0].name, 'Lumen Park');
  assert.equal(profile.artistCount, 8);
  assert.ok(profile.skipped > 0);
  assert.equal(profile.usualTime, 'late at night');
  assert.match(describe(profile), /^Mostly Dream Pop/);
});
