function fmt(s) {
  const m = Math.floor(s/60), sec = Math.floor(s%60);
  return `${m}:${sec.toString().padStart(2,'0')}`;
}

/* суммарная длительность в H:MM:SS — для чипа плейлиста. `fmt` тут не
   годится: у него минуты без разряда часов, и «135:07» читается как
   полтора часа только если помнить, что это минуты. часы всегда на
   месте, даже когда их ноль («0:04:12») — колонка не прыгает по ширине */
function fmtHMS(s) {
  const t = Math.max(0, Math.floor(s) || 0);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return `${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
}

function fmtCount(n) {
  if (!n) return null;
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

/* Год выхода трека для колонки в строке: «2019», а не полная дата.
   Ровно год, потому что колонка узкая, а месяц и день в списке из сотни
   треков — шум: разница между соседними релизами всё равно не читается.
   Разбираем UTC, не локальное время: `new Date('2019-01-01')` без часового
   пояса — это полночь UTC, и на машине к востоку от Гринвича getFullYear()
   отдавала бы 2018-й год на бóльшую часть суток */
function fmtYear(ms) {
  if (!ms) return null;
  return String(new Date(ms).getUTCFullYear());
}

/* Разделитель артистов в SoundCloud часто без пробелов: «a,b», «a&b».
   Раньше это уезжало в интерфейс как есть, и подряд стоящие имена
   читались как одно («@emo3ater2000,@nowagz»). Разбирать строку заново
   НЕЛЬЗЯ: `splitArtists` считает точку и амперсанд разделителями
   (на проверенных примерах «R&B» → R + B, «Dr. Dre» → Dr + Dre, «A.B» → A
   + B), то есть он годится для разбора кредитов, а не для показа имени.
   Поэтому здесь только КОСМЕТИКА: ставим пробел вокруг запятой и ничего
   больше не трогаем.

   ⚠️ `&` и `.` намеренно НЕ трогаем. «R&B» — это одно название, и любая
   попытка вставить пробел вокруг амперсанда разорвёт его надвое; в точке
   сразу «Dr. Dre», «A.B.», номера вроде «S1.E2». Только запятая: в
   отличие от них, перед запятой артист всегда заканчивается. */
function formatArtistDisplay(str) {
  return String(str || '')
    /* серия запятых (пустой сегмент между ними) схлопывается в одну:
       иначе «A,,B» превратилось бы в «A, , B» — висячая запятая посреди
       строки выглядит хуже, чем было изначально */
    .replace(/(?:\s*,\s*){2,}/g, ', ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    /* запятая в конце строки — просто мусор, её убираем */
    .replace(/,\s*$/, '');
}

function splitArtists(str) {
  if (!str) return [{ name: '', sep: null }];
  const re = /(\s*[&×,.]\s*|\s+(?:ft\.?|feat\.?|with|vs\.?)\s+)/gi;
  const raw = str.split(re);
  const result = [];
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i]?.trim();
    const sep  = raw[i + 1] || null;
    if (name) result.push({ name, sep });
  }
  return result.length ? result : [{ name: str, sep: null }];
}

export { fmt, fmtHMS, fmtCount, fmtYear, formatArtistDisplay, splitArtists }
