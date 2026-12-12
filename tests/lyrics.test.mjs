import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { runInNewContext } from 'node:vm';
import { cleanLyricsPresentation, isLyricsFullscreenShortcut } from '../src/features/lyrics/lyrics-presentation.js';
import { prepareLyricWords, lyricWordProgress } from '../src/features/lyrics/lyrics-words.js';

const app = readFileSync(new URL('../src/app.jsx', import.meta.url), 'utf8');
const lyrics = app.slice(app.indexOf('function cleanTrackName('), app.indexOf('/* ── live accent'));

function lyricsLookup(handleRequest = () => { throw new Error('Unexpected request'); }) {
  return runInNewContext(lyrics + '\n({ trackQueries, lyricsMatch, fetchLrclib, fetchGenius })', {
    URLSearchParams,
    setTimeout,
    clearTimeout,
    window: { electronAPI: { netFetch: async url => handleRequest(new URL(url)) } },
  });
}

const json = (body, status = 200) => ({ status, body: JSON.stringify(body) });
const deadline = () => Date.now() + 5000;

test('lyrics display settings retain compatible defaults and bound saved sizes', () => {
  const defaults = { effect:'glow', align:'start', sync:'word', size:100, follow:true, shortcut:true };
  assert.deepEqual(cleanLyricsPresentation(), defaults);
  assert.deepEqual(cleanLyricsPresentation({ effect:'bad', align:'bad', size:'120', follow:'false', shortcut:null }), defaults);
  assert.deepEqual(cleanLyricsPresentation({ effect:'lift', align:'center', sync:'line', accentWord:false, size:147, follow:false, shortcut:false }),
    { effect:'lift', align:'center', sync:'line', size:130, follow:false, shortcut:false });
  assert.equal(cleanLyricsPresentation({ size:30 }).size, 85);
  assert.equal(cleanLyricsPresentation({ size:112 }).size, 110);
});

test('word highlighting preserves text and uses authored word timing when available', () => {
  const input = [
    { t:10, text:'<00:10.20>Ветер <00:11.00>тише!<00:12.50>' },
    { section:true, text:'[Chorus]' },
    { t:15, text:'Город дышит.' },
  ];
  const [line, section, closing] = prepareLyricWords(input, 18);
  assert.equal(line.parts.map(part => part.text).join(''), 'Ветер тише!');
  assert.deepEqual(line.timing, [{ start:10.2, end:11 }, { start:11, end:12.5 }]);
  assert.equal(section, null);
  assert.equal(closing.timing[0].start, 15);
  assert.equal(closing.timing.at(-1).end, 18);
  assert.equal(lyricWordProgress(10, line.timing[0]), 0);
  assert.equal(lyricWordProgress(10.245, line.timing[0]), 50);
  assert.equal(lyricWordProgress(10.3, line.timing[0]), 100);
  assert.equal(lyricWordProgress(10.21, { start:10.2, end:10.22 }), 50);
  assert.equal(lyricWordProgress(14, line.timing[1]), 100);
});

test('line timestamps give each word an interval', () => {
  const lines = [
    { t:3, text:'I hear music in the silence' },
    { t:6, text:'Свет остаётся.' },
    { t:null, text:'Plain text, unchanged.' },
  ];
  const [first, second, plain] = prepareLyricWords(lines);
  assert.equal(first.timing.length, 6);
  assert.equal(first.timing[0].start, 3);
  assert.ok(Math.abs(first.timing.at(-1).end - 6) < 1e-8);
  assert.ok(first.timing.every(({ start, end }) => end > start));
  assert.equal(second.timing[0].start, 6);
  assert.deepEqual(plain.timing, []);
});

test('the lyrics shortcut accepts both keyboard layouts and leaves editing and modified keys alone', () => {
  for (const event of [{ key:'f' }, { key:'а' }, { key:'F', code:'KeyF' }]) {
    assert.equal(isLyricsFullscreenShortcut(event), true);
    for (const key of ['ctrlKey', 'altKey', 'shiftKey', 'metaKey', 'repeat', 'isComposing', 'defaultPrevented']) {
      assert.equal(isLyricsFullscreenShortcut({ ...event, [key]:true }), false);
    }
    assert.equal(isLyricsFullscreenShortcut({ ...event, target:{ closest:selector => selector.includes('input') } }), false);
  }
  assert.equal(isLyricsFullscreenShortcut({ key:'s' }), false);
});

test('SoundCloud titles retain full names and add variants for credits, Unicode and artist prefixes', () => {
  const { trackQueries, lyricsMatch } = lyricsLookup();
  const pairs = trackQueries('archive channel', 'sekairotten + @седьмоенебо - туман (prod. x) #2001', true);
  assert.ok(lyricsMatch(pairs, 'Туман', '@sedmoenebo')?.artistMatch);
  assert.equal(lyricsMatch(pairs, 'Туман', 'Different Artist'), null);

  assert.ok(trackQueries('lux aeterna', '☆☩𝖆𝖋𝖙𝖊𝖗 𝖈𝖍𝖚𝖗𝖈𝖍...☩☆ #333', true)
    .some(pair => pair.title === 'after church'));
  assert.ok(trackQueries('Artist', '1979', false).some(pair => pair.title === '1979'));
  assert.ok(trackQueries('Artist', 'Song - Live Forever', false)
    .some(pair => pair.title === 'Song - Live Forever'));
  assert.ok(!trackQueries('Artist', 'Other - Title', false).some(pair => pair.artist === 'Other'));
});

test('LRCLIB filters by identity before duration and continues past a plain hit', async () => {
  const { trackQueries, fetchLrclib } = lyricsLookup(url => {
    if (url.pathname.endsWith('/get')) return json({
      trackName: 'carnival', artistName: '@sedmoenebo', duration: 128, plainLyrics: 'Plain fallback',
    });
    assert.equal(url.searchParams.has('duration'), false);
    return json([
      { trackName: 'carnival', artistName: 'Playboi Carti', duration: 128, syncedLyrics: '[00:00.00] Wrong artist' },
      { trackName: 'another song', artistName: '@sedmoenebo', duration: 128, syncedLyrics: '[00:00.00] Wrong title' },
      { trackName: 'carnival', artistName: '@sedmoenebo', duration: 129, syncedLyrics: '[00:01.00] Correct song' },
    ]);
  });
  const found = await fetchLrclib(trackQueries('@седьмоенебо', 'carnival * prod. @x', true), 128, deadline());
  assert.equal(found.synced, true);
  assert.equal(found.lines[0].text, 'Correct song');
});

test('LRCLIB can search by title alone and gives plain lyrics when timing is unsuitable', async () => {
  const { trackQueries, fetchLrclib } = lyricsLookup(url => {
    assert.equal(url.pathname, '/api/search');
    assert.equal(url.searchParams.has('artist_name'), false);
    return json([{ trackName: 'A longer title', artistName: 'Artist', duration: 200, syncedLyrics: '[00:01.00] A line' }]);
  });
  const found = await fetchLrclib(trackQueries('', 'A longer title', false), 150, deadline());
  assert.equal(found.synced, false);
  assert.equal(found.lines[0].text, 'A line');
  assert.equal(found.lines[0].t, null);
});

test('a provider with an incomplete search reports failure instead of a miss', async () => {
  const { trackQueries, fetchLrclib } = lyricsLookup(url => {
    if (url.pathname.endsWith('/get')) return json({}, 404);
    return json({}, 503);
  });
  await assert.rejects(fetchLrclib(trackQueries('Artist', 'Title', false), 140, deadline()), /503/);
});

function sourceSearch(fetchLrclib, fetchGenius) {
  const start = app.indexOf('async function fetchLyrics(');
  const end = app.indexOf('/* ── live accent', start);
  return runInNewContext(app.slice(start, end) + '\n({ fetchLyrics, lyricsSourceStatus })', {
    LYRICS_BUDGET_MS:500, setTimeout, clearTimeout, fetchLrclib, fetchGenius,
    trackQueries:() => [{ artist:'Artist', title:'Title' }],
  });
}

test('an alternate source keeps its own progress and cannot replace the chosen text', async () => {
  let answer;
  const primary = { lines:[{ text:'Primary lyrics', t:0 }], synced:true };
  const secondary = { lines:[{ text:'Alternate lyrics' }], synced:false };
  const search = sourceSearch(async () => primary, () => new Promise(resolve => { answer = resolve; }));
  const reports = [];
  const state = await search.fetchLyrics({}, ['lrclib', 'genius'], {}, false, report => reports.push(report));
  assert.equal(state.source, 'lrclib');
  assert.equal(search.lyricsSourceStatus(state, 'lrclib'), 'active');
  assert.equal(search.lyricsSourceStatus(state, 'genius'), 'searching');
  answer(secondary);
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reports.at(-1).variant.source, 'genius');
  assert.equal(search.lyricsSourceStatus({ ...state, alts:[...state.alts, reports.at(-1).variant] }, 'genius'), 'available');
  assert.equal(search.lyricsSourceStatus({ ...state, pending:[] }, 'genius'), 'unchecked');
});

test('failure and no matching lyrics remain distinct after the search finishes', async () => {
  const search = sourceSearch(async () => null, async () => { throw new Error('budget'); });
  const state = await search.fetchLyrics({}, ['lrclib', 'genius'], {}, false);
  assert.equal(state.status, 'empty');
  assert.equal(search.lyricsSourceStatus(state, 'lrclib'), 'miss');
  assert.equal(search.lyricsSourceStatus(state, 'genius'), 'timeout');
});

test('a faster lower-priority source reports its result while the preferred match is still pending', async () => {
  let answer;
  const found = { lines:[{ text:'Lyrics' }], synced:false };
  const search = sourceSearch(() => new Promise(resolve => { answer = resolve; }), async () => found);
  const reports = [];
  const lookup = search.fetchLyrics({}, ['lrclib', 'genius'], {}, false, report => reports.push(report));
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(reports[0].id, 'genius');
  assert.equal(search.lyricsSourceStatus({ tried:reports, pending:['lrclib'] }, 'genius'), 'found');
  answer(found);
  const result = await lookup;
  assert.equal(result.source, 'lrclib');
  assert.equal(result.alts[1].source, 'genius');
});

test('LRCLIB does not attach original timestamps to a slowed version of the same length', async () => {
  const { trackQueries, fetchLrclib } = lyricsLookup(url => url.pathname.endsWith('/get')
    ? json({}, 404)
    : json([{ trackName: 'Song', artistName: 'Artist', duration: 130, syncedLyrics: '[00:01.00] A line' }]));
  const found = await fetchLrclib(trackQueries('Artist', 'Song (Slowed + Reverb) prod. x', true), 130, deadline());
  assert.equal(found.synced, false);
  assert.equal(found.lines[0].text, 'A line');
});

test('Genius reads the matching song when an unrelated one is first in the response', async () => {
  const { trackQueries, fetchGenius } = lyricsLookup(url => {
    if (url.pathname.endsWith('/multi')) return json({ response: { sections: [{
      type: 'song',
      hits: [
        { result: { id: 1, title: 'туман', primary_artist_names: 'Different Artist' } },
        { result: { id: 2, title: 'туман', primary_artist_names: '@sedmoenebo' } },
      ],
    }] } });
    assert.equal(url.pathname, '/songs/2');
    return { status: 200, body: '<div data-lyrics-container="true">Correct song<br>Second line</div>' };
  });
  const found = await fetchGenius(trackQueries('archive', '@седьмоенебо - туман (prod. x)', true), deadline());
  assert.equal(found.synced, false);
  assert.equal(found.lines[0].text, 'Correct song');
  assert.equal(found.lines.length, 2);
});
