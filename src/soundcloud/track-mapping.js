/* Локальные переименования sc-треков. мусор из старого/битого settings.json
   (не-объект, пустые значения, не-строки) выкидываем: иначе в SC_TITLES
   попадёт id → undefined и трек останется без названия */
function cleanScTitles(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k in raw) {
    const v = raw[k];
    if (typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  return out;
}

function scHashColor(id) {
  let h = 0; const s = String(id);
  for (const c of s) h = ((h << 5) - h + c.charCodeAt(0)) | 0;
  return `hsl(${Math.abs(h) % 360},48%,38%)`;
}

/* Локальные переименования sc-треков: id → title.
   Живёт на уровне модуля (приём `LIVE_ACCENT`), потому что `mapScTrack` —
   единственная точка, где создаются треки soundcloud: лайки, поиск,
   плейлисты, станции. Она не видит `settings`, а переименование должно
   выживать и после перезагрузки кэша лайков, и после нового поиска.
   В КЭШ НА ДИСК НЕ ПИШЕМ: кэш хранит то, что отдал soundcloud, иначе
   следующая загрузка вернула бы переименованное как «настоящее» и отмена
   правки стала бы невозможной. Это чисто локальная подмена поверх ответа. */
const SC_TITLES = new Map();

/* ⚠️ КЛЮЧ ВСЕГДА СТРОКА. id у sc-трека — ЧИСЛО (`t.id` из ответа soundcloud),
   а в settings.json ключ объекта — строка, и `for...in` тоже даёт строки.
   `Map` сравнивает ключи по типу: `has(2300654447)` против `'2300654447'` —
   всегда false. Симптом был обманчив: переименование жило до перезапуска
   (там ключ ещё число), а после — откатывалось, потому что ключ стал строкой.
   Поэтому `String(...)` на каждом обращении, а не «где-то». */
const scTitleKey = (id) => String(id);
function scTitleOf(id) {
  return SC_TITLES.get(scTitleKey(id));
}

/* Подставить переименования в готовые sc-треки.
   Нужна там, где треки приходят МИМО mapScTrack — а это дисковый кэш
   лайков: initScLikes кладёт его в state как есть, и без этой функции
   переименование после перезапуска просто исчезало. */
function applyScTitles(list) {
  if (!SC_TITLES.size || !Array.isArray(list)) return list;
  return list.map(t => {
    if (!t) return t;
    const title = scTitleOf(t.id);
    return title ? { ...t, title } : t;
  });
}

/* ISO-дата с необязательным временем. Проверка формы нужна ДО Date.parse,
   потому что парсер слишком снисходителен: он разбирает «2 years ago»
   (которое soundcloud реально присылает в display_date у части треков)
   в 1997 год — не NaN, а вполне правдоподобное число, которое молча
   уехало бы в колонку даты как настоящий год выхода */
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?/;

/* дата выхода трека. soundcloud отдаёт несколько почти одинаковых полей:
     created_at     — когда залили (у перезаливов это может быть позже
                      настоящего выхода),
     display_date   — то же самое, но в своём формате,
     release_date /
     published_at   — встречаются у треков, оформленных как релиз альбома.
   берём по убыванию «свежести» */
function scReleaseDate(t) {
  const raw = t.display_date || t.release_date || t.published_at || t.created_at;
  if (!raw || typeof raw !== 'string') return null;
  if (!ISO_DATE_RE.test(raw.trim())) return null;
  const ms = Date.parse(raw.trim());
  if (Number.isNaN(ms)) return null;
  const y = new Date(ms).getUTCFullYear();
  /* 1990 — раньше soundcloud не существовал; сверху — текущий год +1.
     без верхней границы трек с датой «31.12.2031» показал бы в колонке
     год из будущего: такие значения SC отдаёт у перезаливов с
     неправленной меткой, и проверить их иначе нечем */
  if (y < 1990 || y > new Date().getUTCFullYear() + 1) return null;
  return ms;
}

function mapScTrack(t, noTitle) {
  const progressive = t.media?.transcodings?.find(tc => tc.format?.protocol === 'progressive');
  const hls = t.media?.transcodings?.find(tc => tc.format?.protocol === 'hls');
  return {
    id: t.id,
    title: scTitleOf(t.id) || t.title || noTitle || '—',
    artist: t.publisher_metadata?.artist || t.user?.username || '',
    /* publisher_metadata.artist = настоящий исполнитель, uploader — часто
       канал/лейбл. различаем, иначе разбор «X - Y» лезет в имя трека */
    artistReal: t.publisher_metadata?.artist || null,
    artistId: t.user?.id || null,
    artistAvatarUrl: t.user?.avatar_url || null,
    uploaderUsername: t.user?.username || null,
    duration: Math.floor((t.duration || 0) / 1000),
    color: scHashColor(t.id),
    coverUrl: t.artwork_url ? t.artwork_url.replace('-large', '-t500x500') : null,
    likesCount: t.likes_count || 0,
    playCount: t.playback_count || 0,
    releasedAt: scReleaseDate(t),
    streamUrl: progressive?.url || null,
    hlsUrl: hls?.url || null,
    permalinkUrl: t.permalink_url || null,
    waveformUrl: t.waveform_url || null,
    waveTags: [t.genre, t.tag_list].filter(Boolean).join(' '),
  };
}

/* playlist-объект SC (из users/{id}/playlists / лайков).
   ВАЖНО: во встроенном p.tracks SC отдаёт первые ~4 трека полными,
   остальные — заглушки {id} без title/media — фильтруем их, чтобы
   сработала ленивая догрузка /playlists/{id}/tracks */
function mapScPlaylist(p, auth) {
  const noTitle = null;
  return {
    id: p.id,
    title: p.title || '—',
    ownerName: p.user?.username || '',
    ownerAvatarUrl: p.user?.avatar_url || null,
    coverUrl: p.artwork_url ? p.artwork_url.replace('-large', '-t500x500') : null,
    trackCount: p.track_count ?? (p.tracks ? p.tracks.length : 0),
    isOwn: auth ? p.user_id === auth.userId : false,
    permalinkUrl: p.permalink_url || null,
    tracks: (p.tracks || []).filter(t => t && t.title && t.media).map(t => mapScTrack(t, noTitle)),
  };
}

/* SC в /users/{id}/playlists отдаёт вперемешку плейлисты и альбомы.
   признаки albums, найденные в реальном ответе (проба в консоли):
     playlist_kind — ОТСУТСТВУЕТ, type — ОТСУТСТВУЕТ, kind у всех "playlist"
     → различают is_album (bool) и set_type ("playlist"|"album")
   плюс альбомы видно по album-only полям: purchase_title, label_name,
   release_date, published_at, display_date.
   неизвестное значение НЕ режем, чтобы не потерять реальные плейлисты,
   если SC поменяет разметку */
function isScPlaylist(p) {
  if (!p) return true;
  if (p.is_album === true) return false;
  if (typeof p.set_type === 'string') return p.set_type !== 'album';
  return true;
}

export { cleanScTitles, SC_TITLES, scTitleKey, applyScTitles, mapScTrack, mapScPlaylist, isScPlaylist }
