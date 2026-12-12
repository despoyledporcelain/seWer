/* ── lyrics sources ───────────────────────────────────────────────────────── */
/* порядок в settings.lyricsSources — это порядок поиска, сверху вниз.
   synced: true — источник умеет отдавать текст с таймкодами (строка
   подсвечивается по позиции воспроизведения).
   musixmatch сюда не внесён намеренно: поиск у него требует apikey или
   сессионный токен, без них он молча вернул бы 401 на каждый трек */
const LYRICS_SOURCES = [
  { id: 'lrclib', label: 'LRCLib', synced: true  },
  { id: 'genius', label: 'Genius', synced: false },
];
const LYRICS_SOURCE_IDS = LYRICS_SOURCES.map(s => s.id);
/* массив в настройках = включённые источники в порядке приоритета.
   не-массив (поле ещё не было в файле настроек) → все включены по умолчанию;
   массив остаётся как есть, иначе выключенный источник снова «включался» бы */
function cleanLyricsSources(arr) {
  if (!Array.isArray(arr)) return LYRICS_SOURCE_IDS.slice();
  return [...new Set(arr.filter(id => LYRICS_SOURCE_IDS.includes(id)))];
}

export { LYRICS_SOURCES, LYRICS_SOURCE_IDS, cleanLyricsSources }
