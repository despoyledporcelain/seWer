import assert from 'node:assert/strict';
import test from 'node:test';
import { createTrackArtwork } from '../src/shared/tracks/track-artwork.js';
import { createLyricLine, lyricTimeline, watchLyricPosition } from '../src/features/lyrics/lyric-clock.js';

const settle = () => new Promise(resolve => setImmediate(resolve));

test('only observed local covers are requested in bounded batches and notifications stay per track', async () => {
  const calls = [];
  const tracks = Array.from({ length: 100 }, (_, id) => ({ path: `C:\\music\\${id}.mp3` }));
  const artwork = createTrackArtwork(async paths => {
    calls.push(paths);
    return Object.fromEntries(paths.map(path => [path, 'asset:' + path]));
  });
  artwork.replaceLibrary(tracks);
  let visibleUpdates = 0, hiddenUpdates = 0;
  for (const { path } of tracks.slice(0, 40)) {
    artwork.subscribe(path, () => visibleUpdates++);
    artwork.requestLocal(path);
    artwork.requestLocal(path);
  }
  const hidden = tracks[50].path;
  const unsubscribe = artwork.subscribe(hidden, () => hiddenUpdates++);
  artwork.requestLocal(hidden);
  unsubscribe();
  await settle();
  assert.deepEqual(calls.map(batch => batch.length), [32, 8]);
  assert.equal(visibleUpdates, 40);
  assert.equal(hiddenUpdates, 0);
  assert.equal(artwork.localCover(hidden), undefined);
  artwork.requestLocal(tracks[0].path);
  await settle();
  assert.equal(calls.length, 2);
});

test('a late cover from a previous scan cannot overwrite the refreshed artwork', async () => {
  const pending = [];
  const artwork = createTrackArtwork(paths => new Promise(done => pending.push(() => done({ [paths[0]]: pending.length === 1 ? 'old' : 'new' }))));
  const path = 'file.mp3';
  const pictures = [];
  artwork.replaceLibrary([{ path }]);
  artwork.subscribe(path, () => pictures.push(artwork.localCover(path)));
  artwork.requestLocal(path);
  await settle();
  artwork.replaceLibrary([{ path }]);
  pending[0]();
  await settle();
  assert.deepEqual(pictures, []);
  pending[1]();
  await settle();
  assert.deepEqual(pictures, ['new']);
});

test('SoundCloud covers only match the URL requested and can be invalidated', () => {
  const artwork = createTrackArtwork(async () => ({}));
  const updates = [];
  artwork.subscribe('sc:42', () => updates.push(artwork.cloudCover(42, 'original')));
  artwork.addCloud([{ id: 42, url: 'original' }], { 42: 'local' });
  assert.equal(artwork.cloudCover(42, 'replacement'), undefined);
  artwork.addCloud([{ id: 42, url: 'original' }], { 42: 'local' });
  artwork.clearCloud();
  assert.deepEqual(updates, ['local', undefined]);
});

test('lyrics select the latest eligible timestamp, preserve row order and publish only line changes', () => {
  const at = lyricTimeline([{ t: 10 }, { t: null }, { t: 2 }, { t: 10 }, { t: 7 }]);
  const line = createLyricLine();
  const updates = [];
  const unsubscribe = line.subscribe(() => updates.push(line.getSnapshot()));
  for (const sample of [0, 2, 2.5, 6, 8, 10, 11, 3]) line.set(at(sample).line);
  unsubscribe();
  line.set(-1);
  assert.deepEqual(updates, [2, 4, 3, 2]);
});

test('lyrics only use animation frames near the deadline and reschedule on speed, seek and pause', () => {
  const audio = Object.assign(new EventTarget(), {
    duration: 30, currentTime: 0, playbackRate: 1, readyState: 4, paused: false,
  });
  const doc = Object.assign(new EventTarget(), { hidden: false });
  let frame, timer, line;
  const samples = [];
  const dispose = watchLyricPosition({
    audio, duration: 30, getProgress: () => 0, doc,
    findLine: lyricTimeline([{ t: 10 }, { t: 20 }]),
    setLine: value => { line = value; },
    publishClock: clock => samples.push(clock),
    requestFrame: callback => { frame = callback; return 1; },
    cancelFrame: () => { frame = undefined; },
    startTimer: (callback, delay) => { timer = { callback, delay }; return 1; },
    stopTimer: () => { timer = undefined; },
  });
  assert.equal(line, -1);
  assert.equal(frame, undefined);
  assert.equal(timer.delay, 9964);
  audio.playbackRate = 2;
  audio.dispatchEvent(new Event('ratechange'));
  assert.equal(timer.delay, 4964);
  assert.equal(samples.at(-1).rate, 2);
  audio.currentTime = 9.95;
  timer.callback();
  assert.equal(timer, undefined);
  assert.equal(typeof frame, 'function');
  audio.currentTime = 10;
  frame();
  assert.equal(line, 0);
  audio.paused = true;
  audio.dispatchEvent(new Event('pause'));
  assert.equal(timer, undefined);
  audio.currentTime = 21;
  audio.dispatchEvent(new Event('seeked'));
  assert.equal(line, 1);
  assert.equal(samples.at(-1).time, 21);
  assert.equal(samples.at(-1).rate, 0);
  dispose();
  audio.currentTime = 0;
  audio.dispatchEvent(new Event('timeupdate'));
  assert.equal(line, 1);
});
