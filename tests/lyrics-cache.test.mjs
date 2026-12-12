import assert from 'node:assert/strict';
import test from 'node:test';
import { cleanLyricsCache, putLyricsCache, lyricsQueryFor, lyricsTrackKey } from '../src/features/lyrics/lyrics-cache.js';
import { cleanLyricsSources } from '../src/features/lyrics/lyrics-sources.js';

test('legacy lyrics entries survive normalization while invalid lines and sources are dropped', () => {
  const lines = [{ text: 'Intro', t: 0 }];
  const cache = cleanLyricsCache({
    song: { lines: [null, ...lines, { text: 10 }], synced: true, source: 'lrclib', at: '9', misses: ['genius', 'unknown', 'genius'] },
    bad: { alts: [{ lines: [] }] },
  });
  assert.deepEqual(cache, { song: { alts: [{ lines, synced: true, source: 'lrclib' }], at: 9, misses: ['genius'] } });
  assert.deepEqual(cleanLyricsSources([]), []);
  assert.deepEqual(cleanLyricsSources(['genius', 'lrclib', 'genius']), ['genius', 'lrclib']);
});

test('manual lyrics queries survive rescans and empty overrides fall back to metadata', () => {
  const track = { id: 1, title: 'Song', artist: 'Artist' };
  assert.equal(lyricsTrackKey(track), lyricsTrackKey({ ...track, id: 2, artist: ' ARTIST ' }));
  assert.deepEqual(lyricsQueryFor(track, { title: '  ' }), { artist: 'Artist', title: 'Song' });
  assert.deepEqual(lyricsQueryFor(track, { title: ' Edit ', artist: ' A ' }), { artist: 'A', title: 'Edit' });
});

test('adding a 301st entry evicts the oldest timestamp without changing the saved cache', () => {
  const old = Object.fromEntries(Array.from({ length: 300 }, (_, i) => ['song' + i, { at: 300 - i }]));
  const next = putLyricsCache(old, 'new', { at: 301 });
  assert.equal(Object.keys(next).length, 300);
  assert.equal(next.song299, undefined);
  assert.equal(next.new.at, 301);
  assert.equal(old.song299.at, 1);
  assert.equal(old.new, undefined);
});
