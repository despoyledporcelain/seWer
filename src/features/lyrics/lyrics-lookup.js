/* ── lyrics fetching ──────────────────────────────────────────────────────── */
function cleanTrackName(value) {
  return String(value || '').normalize('NFKC')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]/gu, '')
    .replace(/\p{Cf}/gu, '')
    .replace(/\s+(?:#[\p{L}\p{N}_]+)+(?=\s|$)/gu, ' ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}@([]+|[^\p{L}\p{N}\p{M})\]!?'’]+$/gu, '')
    .trim();
}

/* [00:12.34] / [01:02.5] → секунды */
function parseLrcStamp(mm) {
  const m = /^(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?$/.exec(mm);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0);
}

/* LRC → строки. на строке бывает несколько тегов ([00:10][01:20] chorus).
   меты вида [ar:…] выкидываем, метки секций ([Verse], [Chorus 2]) — идут
   без времени и рендерятся разделителями.
   порядок строк НЕ сортируем: в LRC он уже правильный, а сортировка
   закинула бы все метки секций в конец */
function parseLrc(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const stamps = [];
    let rest = raw;
    for (;;) {
      const m = /^\s*\[([^\]]*)\]/.exec(rest);
      if (!m) break;
      const t = parseLrcStamp(m[1]);
      /* не таймкод — значит это сама метка секции ([Chorus], [Verse 2]).
         её нельзя срезать: строка останется пустой и потеряется.
         срезаем только то, что действительно распарсилось как время */
      if (t === null) break;
      stamps.push(t);
      rest = rest.slice(m[0].length);
    }
    const line = rest.trim();
    if (!line) continue;
    if (/^\[(ar|ti|al|au|by|length|offset|re|ve|tool|id|encoding):/i.test(line)) continue;
    if (!stamps.length) { out.push({ t: null, text: line, section: true }); continue; }
    for (const t of stamps) out.push({ t, text: line, section: false });
  }
  return out;
}

function parsePlainLyrics(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => ({ t: null, text: l, section: /^\[.+\]$/.test(l) }));
}

const LYRICS_TRACK_SEPARATOR = /\s+[-–—]\s+/;
const LYRICS_CREDIT = /\s+(?:[([]\s*@|[([]?\s*(?:feat(?:uring)?|ft|prod(?:uced)?(?:\s+by)?|prodby|pr)(?:[.\s]+)|w\/\s*|\+\s*@?|\*\s+)/i;
const LYRICS_VERSION = /(?:\b(?:remix|rmx|rework|edit|vip|bootleg|mash[\s-]?up|nightcore|cover|mix)\s*$|^(?:sped[\s-]*up|slowed|nightcore|live(?:\s+(?:at|in|from)\b|$)|acoustic|instrumental|karaoke|demo|radio edit|extended(?: mix)?|remaster(?:ed)?)\b)/i;

function lyricsVersionTail(title) {
  const suffix = title.match(/\s*[([][^\])]*[)\]]$/)?.[0]
    || title.match(/\s+[-–—]\s+[^-–—]+$/)?.[0] || '';
  const label = suffix.replace(/^[\s[(–—-]+|[\s)\]]+$/g, '');
  return LYRICS_VERSION.test(label) ? suffix : '';
}

function lyricsTitleWithoutCredits(title) {
  for (const credit of title.matchAll(new RegExp(LYRICS_CREDIT, 'gi'))) {
    const prefix = title.slice(0, credit.index).trim();
    if (!/[([][^)\]]*$/.test(prefix)) return prefix;
  }
  return title;
}

function lyricsBaseTitle(title) {
  const base = lyricsTitleWithoutCredits(title);
  return base.slice(0, base.length - lyricsVersionTail(base).length).trim();
}

function lyricsVersion(title) {
  return geniusNorm(lyricsVersionTail(lyricsTitleWithoutCredits(title)));
}

function lyricsArtists(value) {
  const name = cleanTrackName(value);
  return [...new Set([
    name,
    name.replace(/\s*\((?:unofficial(?: \d+)?|archive)\)$/i, ''),
    ...name.split(/\s+(?:[&+×x]|feat\.?|ft\.?|with)\s+|\s*,\s*/i),
  ].filter(Boolean))];
}

function trackQueries(artist, rawTitle, allowTitleArtist, allowUploaderFallback = allowTitleArtist) {
  const title = cleanTrackName(rawTitle);
  const artists = lyricsArtists(artist);
  const pairs = [];
  const seen = new Set();
  const add = (name, trackTitle, allowOtherArtist = false) => {
    const t = cleanTrackName(trackTitle);
    const key = JSON.stringify([geniusNorm(name), geniusNorm(t)]);
    if (!geniusNorm(t) || seen.has(key)) return;
    seen.add(key);
    pairs.push({ artist: name, title: t, version: lyricsVersion(t), allowOtherArtist });
  };

  const [prefix, ...rest] = title.split(LYRICS_TRACK_SEPARATOR);
  const suffix = rest.join(' - ');
  const base = lyricsBaseTitle(title);
  if (allowTitleArtist && suffix && base !== prefix && prefix.length <= 60 && LYRICS_CREDIT.exec(' ' + suffix)?.index !== 0) {
    const artistIsSuffix = artists.some(name => geniusNorm(name) === geniusNorm(suffix));
    const [titleArtist, embeddedTitle] = artistIsSuffix ? [suffix, prefix] : [prefix, suffix];
    for (const name of lyricsArtists(titleArtist)) {
      add(name, embeddedTitle);
      add(name, lyricsBaseTitle(embeddedTitle));
    }
  }

  for (const name of artists.length ? artists : ['']) {
    add(name, title, allowUploaderFallback);
    add(name, base, allowUploaderFallback);
    if (allowTitleArtist && suffix && geniusNorm(name) === geniusNorm(prefix) + ' archive') {
      add(name, prefix);
    }
  }
  return pairs;
}

function lyricsSearchPairs(pairs) {
  const variants = [];
  const seen = new Set();
  for (const { artist, title } of pairs) {
    const [artistLatin = artist, alternateArtist = artistLatin] = latinVariants(artist);
    const [titleLatin = title, alternateTitle = titleLatin] = latinVariants(title);
    for (const pair of [
      [artist, title], [artistLatin, titleLatin], [alternateArtist, alternateTitle],
      [artistLatin, title], [artist, titleLatin],
    ]) {
      const query = pair.join(' ').trim();
      if (seen.has(query)) continue;
      seen.add(query);
      variants.push(pair);
    }
  }
  return variants;
}

const CYR_LATIN = {
  'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'e','ж':'zh','з':'z',
  'и':'i','й':'i','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r',
  'с':'s','т':'t','у':'u','ф':'f','х':'kh','ц':'ts','ч':'ch','ш':'sh',
  'щ':'shch','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya',
};
/* Вторая схема отличается РОВНО ОДНИМ символом: «х» → h вместо kh.
   В официальной транслитерации — kh, но в вокале/на обложках/в базах
   LRCLib «х» пишут как h. Одной схемы на всё не хватает, а различает их
   ровно одна буква, поэтому вторая схема почти ничего не стоит.
   Проверено: «седьмоенебо» → sedmoenebo (совпадает с написанием на сайте),
   «Королевский XVII» → korolevskii XVII, «Щедрик» → shchedrik,
   «Съезд» → sezd (твёрдый знак схлопывается, как и на сайте). */
const CYR_LATIN_H = { ...CYR_LATIN, 'х':'h' };
/* ДВЕ регулярки, намеренно, а не одна с `g`:
   • `CYR_RE_G` — с `g`, только для `replace` (иначе заменяется ПЕРВЫЙ
     символ, а не все: «седьмоенебо» выходило «sедьмоенебо»);
   • `CYR_RE` — БЕЗ `g`, только для `.test()`.
   ⚠️ ровно поэтому их нельзя объединять: у регулярки с `g` состояние
   `lastIndex` переживает вызов, и `.test()` начинает через раз возвращать
   false на одной и той же строке — транслитерация молча включалась бы и
   выключалась сама. */
const CYR_RE_G = /[Ѐ-ӿ]/g;
const CYR_RE   = /[Ѐ-ӿ]/;

function translitCyr(s, map) {
  return String(s || '').replace(CYR_RE_G, ch => {
    const m = map[ch.toLowerCase()];
    return m === undefined ? ch : m;
  });
}
/* Латинские варианты строки. Пусто, если кириллицы нет — тогда строка уже
   в том виде, в каком она на сайте, и трактовка ничего не добавит. */
function latinVariants(s) {
  const src = String(s || '');
  if (!CYR_RE.test(src)) return [];
  const out = [];
  for (const v of [translitCyr(src, CYR_LATIN), translitCyr(src, CYR_LATIN_H)]) {
    if (v && v !== src && !out.includes(v)) out.push(v);
  }
  return out;
}
/* числовые сущности: genius отдаёт `&#x27;` (hex), не только `&#39;` */
const safeChar = n => (Number.isFinite(n) && n > 0 && n < 0x110000) ? String.fromCodePoint(n) : '';
function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g,       (_, d) => safeChar(parseInt(d, 10)))
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'").replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');   /* &amp; строго последним, иначе раскроет уже раскрытое */
}

/* Содержимое div начиная с позиции ПОСЛЕ его открывающего тега, конец — по
   СЧЁТЧИКУ вложенности, а не ленивым /<\/div>/.
   Именно на этом Genius и ломался: в контейнере текста лежат ВЛОЖЕННЫЕ div'ы
   (шапка «Contributors / Translations» со своей разметкой), и не-greedy
   вариант обрывался на ПЕРВОМ внутреннем </div> — и вместе с шапкой уносил
   куплет, идущий после неё. На проверенном треке это давало 11 строк вместо
   41: оставался только последний припев. */
function divInnerAt(html, openEnd) {
  const tags = /<\/?div\b[^>]*>/gi;
  tags.lastIndex = openEnd;
  let depth = 1;
  for (let t; (t = tags.exec(html)) !== null; ) {
    if (t[0][1] === '/') { if (--depth === 0) return html.slice(openEnd, t.index); }
    else depth++;
  }
  return html.slice(openEnd);
}

/* все контейнеры текста песни со страницы genius, по порядку */
function geniusLyricChunks(html) {
  const open = /<div[^>]+data-lyrics-container="true"[^>]*>/gi;
  const out = [];
  let m;
  while ((m = open.exec(html)) !== null) {
    const start = m.index + m[0].length;
    const inner = divInnerAt(html, start);
    /* прыгаем за весь матченный блок, иначе open повторно найдёт вложенный
       контейнер (или тот же самый) и зациклится */
    open.lastIndex = start + inner.length;
    out.push(inner);
  }
  return out;
}

/* вырезает блоки, помеченные data-exclude-from-selection — в Genius это
   шапка «Contributors / Translations». она лежит В ТОМ ЖЕ контейнере, что и
   текст песни, поэтому считаем вложенность, а не режем по первому </div> */
function stripExcluded(html) {
  let out = html;
  for (let guard = 0; guard < 50; guard++) {
    const m = /<div[^>]*\sdata-exclude-from-selection="true"[^>]*>/i.exec(out);
    if (!m) return out;
    const start = m.index + m[0].length;
    const inner = divInnerAt(out, start);
    out = out.slice(0, m.index) + out.slice(start + inner.length + 6);
  }
  return out;
}

function geniusNorm(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/ё/g, 'е').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
}

function lyricsNameForms(value) {
  return new Set([value, ...latinVariants(value)].map(geniusNorm).filter(Boolean));
}

function lyricsMatch(pairs, title, artist) {
  const candidateTitle = cleanTrackName(title);
  const candidateBase = lyricsBaseTitle(candidateTitle);
  const candidateForms = lyricsNameForms(candidateTitle);
  const candidateBaseForms = lyricsNameForms(candidateBase);
  const candidateArtists = new Set(lyricsArtists(artist).flatMap(name => [...lyricsNameForms(name)]));
  const version = lyricsVersion(candidateTitle);
  let best = null;
  for (const [index, pair] of pairs.entries()) {
    const titleForms = [...lyricsNameForms(pair.title)];
    const exactTitle = titleForms.some(form => candidateForms.has(form));
    const artistMatch = [...lyricsNameForms(pair.artist)].some(form => candidateArtists.has(form));
    if (!exactTitle && !(artistMatch && titleForms.some(form => candidateBaseForms.has(form)))) continue;
    if (pair.artist && !artistMatch &&
        (!pair.allowOtherArtist || !exactTitle || !geniusNorm(pair.title).includes(' '))) continue;
    const score = (artistMatch ? 60 : 0) + (exactTitle ? 35 : 20) - Math.min(index, 14);
    const sameVersion = pair.version === version;
    if (!best || score > best.score) best = { score, artistMatch, sameVersion, version };
  }
  return best;
}

const LYRICS_BUDGET_MS = 9000;

async function netGet(url, headers, deadline) {
  if (Date.now() >= deadline) throw new Error('budget');
  let timer;
  try {
    const res = await Promise.race([
      window.electronAPI.netFetch(url, headers),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('budget')), Math.max(0, deadline - Date.now()));
      }),
    ]);
    if (!res || res.error) throw new Error(res?.error || 'net_error');
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLrclib(pairs, duration, deadline) {
  const headers = { 'Lrclib-Client': 'seWer Tauri (https://github.com/despoyledporcelain/sewer-tauri)' };
  const variants = lyricsSearchPairs(pairs);
  const [artist, title] = variants[0];
  const searches = variants.filter(([name]) => name)
    .map(([name, trackTitle]) => ({ track_name: trackTitle, artist_name: name }));
  for (const trackTitle of new Set(pairs.flatMap(pair => [pair.title, ...latinVariants(pair.title)]))) {
    searches.push({ track_name: trackTitle });
  }
  // Keep a title-only search in reach when the SoundCloud artist is an uploader.
  const broad = searches.findIndex(params => !params.artist_name);
  if (broad > 3) searches.splice(3, 0, ...searches.splice(broad, 2));
  const requests = searches.slice(0, 7)
    .map(params => 'search?' + new URLSearchParams(params));
  if (artist && duration >= 1 && duration <= 3600) {
    requests.unshift('get?' + new URLSearchParams({
      artist_name: artist, track_name: title, duration: String(Math.round(duration)),
    }));
  }

  const expectedVersion = pairs[0].version;
  let best = null;
  let failure = null;
  for (const request of requests) {
    if (Date.now() >= deadline) { failure = new Error('budget'); break; }
    let records;
    try {
      const response = await netGet('https://lrclib.net/api/' + request, headers, Math.min(deadline, Date.now() + 2200));
      if (response.status === 429 || response.status === 503) {
        failure = new Error('HTTP ' + response.status);
        break;
      }
      if (response.status === 404) continue;
      if (response.status !== 200) throw new Error('HTTP ' + response.status);
      records = JSON.parse(response.body);
    } catch (error) {
      failure = error;
      continue;
    }

    for (const record of Array.isArray(records) ? records : [records]) {
      if (!record || record.instrumental) continue;
      const match = lyricsMatch(pairs, record.trackName || record.name, record.artistName);
      if (!match) continue;
      const delta = duration > 0 && Number(record.duration) > 0
        ? Math.abs(Number(record.duration) - duration) : Infinity;
      if (artist && !match.artistMatch && delta > Math.max(8, duration * 0.08)) continue;
      const timed = parseLrc(record.syncedLyrics);
      const synced = match.sameVersion && expectedVersion === match.version &&
        (match.artistMatch || !artist) && delta <= 2.5 && timed.some(line => line.t !== null);
      const lines = synced ? timed : typeof record.plainLyrics === 'string' && record.plainLyrics.trim() ? parsePlainLyrics(record.plainLyrics)
        : timed.filter(line => line.t !== null || /^\[.+\]$/.test(line.text))
          .map(line => ({ ...line, t: null }));
      if (!lines.length) continue;
      const rank = match.score + (synced ? 18 : 0) + Math.max(0, 5 - delta);
      if (!best || rank > best.rank) best = { rank, result: { lines, synced } };
    }
    if (best?.result.synced && best.rank >= 107) break;
  }
  if (best) return best.result;
  if (failure) throw failure;
  return null;
}

async function fetchGenius(pairs, deadline) {
  const queries = [...new Set(lyricsSearchPairs(pairs).map(pair => pair.join(' ').trim()))];
  const titleOnly = [...new Set(pairs.flatMap(({ title }) => [title, ...latinVariants(title)]))];
  queries.splice(3, 0, ...titleOnly.slice(0, 2));
  const candidates = new Map();
  const tried = new Set();
  let failure = null;
  const readCandidate = async (id) => {
    tried.add(id);
    try { return await fetchGeniusLyrics(id, deadline); }
    catch (error) { failure = error; return null; }
  };
  for (const query of [...new Set([...queries, ...titleOnly])].slice(0, 9)) {
    if (Date.now() >= deadline - 2000) { failure = new Error('budget'); break; }
    try {
      const response = await netGet('https://genius.com/api/search/multi?q=' + encodeURIComponent(query), undefined, deadline - 2000);
      if (response.status !== 200) throw new Error('HTTP ' + response.status);
      const sections = JSON.parse(response.body)?.response?.sections || [];
      for (const hit of sections.find(section => section.type === 'song')?.hits || []) {
        const song = hit.result;
        if (!song?.id || tried.has(song.id)) continue;
        const match = lyricsMatch(pairs, song.title, song.primary_artist_names || song.primary_artist?.name);
        if (match) candidates.set(song.id, match.score);
      }
      const top = [...candidates].sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] >= 90) {
        candidates.delete(top[0]);
        const result = await readCandidate(top[0]);
        if (result) return result;
      }
    } catch (error) {
      failure = error;
      break;
    }
  }
  for (const [id] of [...candidates].sort((a, b) => b[1] - a[1]).slice(0, 3)) {
    if (Date.now() >= deadline) { failure = new Error('budget'); break; }
    const result = await readCandidate(id);
    if (result) return result;
  }
  if (failure) throw failure;
  return null;
}

async function fetchGeniusLyrics(id, deadline) {
  let failure = null;
  /* 2. страница трека — рабочий путь. genius режет текст на НЕСКОЛЬКО
     контейнеров (по секциям: [Verse] / [Chorus] / [Bridge]), между ними
     лежат пустые плейсхолдеры для мобильной вёрстки. поэтому склеиваем
     все непустые по порядку: взять первый непустой = оставить только
     первую секцию песни.
     границы контейнеров — по счётчику вложенности (divInnerAt), ленивый
     /<\/div>/ тут обрезал песню до последнего припева */
  try {
    const r = await netGet(`https://genius.com/songs/${id}`, { Accept: 'text/html,application/xhtml+xml' }, deadline);
    if (r.status === 200) {
      let txt = '';
      for (const inner of geniusLyricChunks(r.body)) {
        const chunk = decodeEntities(
          stripExcluded(inner).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
        ).trim();
        if (chunk) txt += chunk + '\n';
      }
      if (txt.trim()) return { lines: parsePlainLyrics(txt), synced: false };
    } else if (r.status !== 404) throw new Error('HTTP ' + r.status);
  } catch (error) { failure = error; }

  /* 3. json — на случай если Genius вернёт lyrics в api без токена */
  try {
    const r = await netGet(`https://genius.com/api/songs/${id}`, undefined, deadline);
    if (r.status === 200) {
      const txt = JSON.parse(r.body)?.response?.song?.lyrics;
      if (txt?.trim()) return { lines: parsePlainLyrics(txt), synced: false };
    } else if (r.status !== 404) throw new Error('HTTP ' + r.status);
  } catch (error) { failure = error; }
  if (failure) throw failure;
  return null;
}

async function fetchLyrics(track, order, query, allowTitleArtist, onReport) {
  const pairs = trackQueries(query.artist, query.title, allowTitleArtist, allowTitleArtist && !track.artistReal);
  if (!pairs.length || !order.length) return { status:'empty', tried:[], pending:[] };

  const deadline = Date.now() + LYRICS_BUDGET_MS;
  const reports = new Map();
  const inflight = order.map(async id => {
    let timer;
    let report;
    try {
      const lookup = id === 'lrclib'
        ? fetchLrclib(pairs, track.duration, deadline - 100)
        : fetchGenius(pairs, deadline - 100);
      const value = await Promise.race([
        lookup,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('budget')), Math.max(0, deadline - Date.now()));
        }),
      ]);
      report = value?.lines?.length
        ? { id, result:'ok', variant:{ source:id, lines:value.lines, synced:!!value.synced } }
        : { id, result:'miss' };
    } catch (error) {
      report = { id, result:'error', why:String(error?.message || error) };
    } finally {
      clearTimeout(timer);
    }
    reports.set(id, report);
    onReport?.(report);
    return report;
  });

  // Search concurrently, then use the first successful source in preference order.
  for (const request of inflight) {
    const { variant } = await request;
    if (variant) {
      const alts = order.map(id => reports.get(id)?.variant).filter(value => value && value.source !== variant.source);
      return { status:'ready', ...variant, alts:[variant, ...alts],
        tried:[...reports.values()], pending:order.filter(id => !reports.has(id)) };
    }
  }
  const tried = [...reports.values()];
  return { status:tried.every(report => report.result === 'error') ? 'error' : 'empty', tried, pending:[] };
}

function lyricsSourceStatus(state, id) {
  if (state?.status === 'ready' && state.source === id) return 'active';
  if (state?.alts?.some(alt => alt.source === id)) return 'available';
  if (state?.pending?.includes(id)) return 'searching';
  const report = state?.tried?.find(entry => entry.id === id);
  if (report?.result === 'ok') return 'found';
  if (report?.result === 'error' && report.why === 'budget') return 'timeout';
  return report?.result ?? 'unchecked';
}

export { fetchLyrics, lyricsSourceStatus }
