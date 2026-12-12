import { cleanLyricsSources } from './lyrics-sources.js'

/* Один вариант текста: сам текст + источник, которым он найден. Источников
   два, и оба могут дать текст на один трек — тогда в кеше лежат оба, чтобы
   переключаться между ними можно было и после перезапуска, а не только пока
   они оба в памяти. Валидатор общий с чтением настроек: settings.json
   возвращается в программу и правится руками не реже, чем пишется. */
function cleanLyricsVariant(v) {
  if (!v || !Array.isArray(v.lines)) return null;
  const lines = v.lines.filter(l => l && typeof l.text === 'string');
  if (!lines.length) return null;
  return {
    lines,
    synced: !!v.synced,
    source: typeof v.source === 'string' ? v.source : '',
  };
}

/* Кеш найденного текста и ручные пары из карандаша — та же история, что у
   scTitles: битый или очень старый settings.json не должен приносить ни
   падений в рендере, ни записей, по которым нечего искать.
   Запись кеша без единой строки бесполезна — её выбрасываем. */
function cleanLyricsCache(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k in raw) {
    const e = raw[k];
    if (!e || typeof e !== 'object') continue;
    /* старая запись писалась «плоско» (lines/synced/source без alts) —
       заворачиваем её в единственный вариант, чтобы форма в файле была
       одна и читающий код не разбирал два случая */
    const list = Array.isArray(e.alts) ? e.alts : [e];
    const alts = list.map(cleanLyricsVariant).filter(Boolean);
    if (!alts.length) continue;
    out[k] = { alts, at: Number(e.at) || 0, misses: Array.isArray(e.misses) ? cleanLyricsSources(e.misses) : [] };
  }
  return out;
}
function cleanLyricsQueries(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k in raw) {
    const e = raw[k];
    const title = typeof e?.title === 'string' ? e.title.trim() : '';
    if (!title) continue;                 /* без названия искать нечего */
    out[k] = { artist: typeof e.artist === 'string' ? e.artist.trim() : '', title };
  }
  return out;
}

/* ── кеш текста и ручной поиск ────────────────────────────────────────────── */
/* Текст ищется по сети — от 0.3 до 9 секунд, — а трек в это время уже играет.
   Поэтому найденный текст сразу ложится в settings.lyricsCache, и в
   следующий раз панель открывается с текстом без единого запроса и без
   «ищем текст…». Кеш живёт в settings.json, то есть переживает перезапуск.

   Ключа два, и они разные намеренно:
   · Ключ кеша включает запрос и длительность записи для синхронизации.
   · lyricsTrackKey — по ТРЕКУ, для ручной пары из карандаша. У локального
     трека id — это индекс скана, он съезжает при удалении любого файла,
     поэтому в ключ идёт пара artist+title, а не id. */
const normKeyPart = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
function lyricsQueryKey(artist, title) {
  return normKeyPart(artist) + '\u0001' + normKeyPart(title);
}
function lyricsTrackKey(track) {
  return lyricsQueryKey(track?.artist, track?.title);
}
/* Что реально уходит в источники: ручная пара, если она закреплена за
   треком, иначе метаданные. Эти же поля предзаполняют форму поиска. */
function lyricsQueryFor(track, pinned) {
  if (pinned && normKeyPart(pinned.title)) {
    return {
      artist: String(pinned.artist || '').trim(),
      title:  String(pinned.title || '').trim(),
    };
  }
  return {
    artist: String(track?.artistReal || track?.artist || track?.uploaderUsername || '').trim(),
    title:  String(track?.title || '').trim(),
  };
}
/* Сколько текстов держим. Строка песни в объектах — это 3–5 КБ, то есть
   три сотни записей ≈ 1 МБ в settings.json. Дальше вытесняются самые
   старые: слушают всё-таки последнее, а не то, что было полгода назад. */
const LYRICS_CACHE_MAX = 300;
function putLyricsCache(cache, key, entry) {
  const next = { ...(cache || {}), [key]: entry };
  const keys = Object.keys(next);
  if (keys.length > LYRICS_CACHE_MAX) {
    keys.sort((a, b) => (next[a]?.at || 0) - (next[b]?.at || 0));
    for (const k of keys.slice(0, keys.length - LYRICS_CACHE_MAX)) delete next[k];
  }
  return next;
}

export {
  cleanLyricsCache, cleanLyricsQueries, lyricsQueryKey, lyricsTrackKey, lyricsQueryFor,
  putLyricsCache,
}
