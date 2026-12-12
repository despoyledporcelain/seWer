import { mapScTrack } from './track-mapping.js'

/* полный список треков плейлиста. /playlists/{id}/tracks отдаёт голый массив
   ИЛИ {collection, next_href}, и там бывают заглушки {id} без title/media —
   гидратируем их пачками /tracks?ids= (порядок сохраняем как в плейлисте).
   фолбэк если пусто: полный объект /playlists/{id} → .tracks */
async function fetchPlaylistTracks(id, auth, noTitle) {
  let raw = [];
  let url = `https://api-v2.soundcloud.com/playlists/${id}/tracks?limit=200`;
  let pages = 0;
  while (url && pages < 10) {
    const res = await window.electronAPI.scFetch(url, auth.token, auth.clientId);
    if (res.error) break;
    const col = Array.isArray(res.data) ? res.data : res.data?.collection;
    if (!col) break;
    raw.push(...col.filter(x => x?.id));
    url = Array.isArray(res.data) ? null : (res.data?.next_href || null);
    pages++;
  }
  if (raw.length === 0) {
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/playlists/${id}`, auth.token, auth.clientId);
    raw = (res.data?.tracks || []).filter(x => x?.id);
  }
  const need = raw.filter(x => !(x.title && x.media)).map(x => x.id);
  const hydrated = new Map();
  for (let i = 0; i < need.length; i += 25) {
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/tracks?ids=${need.slice(i, i + 25).join(',')}`,
      auth.token, auth.clientId
    );
    if (res.error) continue;
    const arr = Array.isArray(res.data) ? res.data : res.data?.collection;
    for (const tr of (arr || [])) if (tr?.id) hydrated.set(tr.id, tr);
  }
  const out = [];
  for (const x of raw) {
    const tr = (x.title && x.media) ? x : hydrated.get(x.id);
    if (tr?.title && tr?.media) out.push(mapScTrack(tr, noTitle));
  }
  return out;
}

/* состав плейлиста для чекбокса в контекст-меню: только id, без гидратации
   и маппинга (fetchPlaylistTracks тут слишком тяжёлый). отдаёт null при ошибке,
   чтобы вызывающий мог отличить «пусто» от «не знаю» */
async function fetchPlaylistTrackIds(id, auth, expected) {
  const ids = new Set();
  let url = `https://api-v2.soundcloud.com/playlists/${id}/tracks?limit=200`;
  let pages = 0;
  while (url && pages < 10) {
    const res = await window.electronAPI.scFetch(url, auth.token, auth.clientId);
    if (res.error) return null;
    const col = Array.isArray(res.data) ? res.data : res.data?.collection;
    if (!col) break;
    for (const x of col) if (x?.id != null) ids.add(x.id);
    pages++;
    if (expected != null && ids.size >= expected) break; /* всё нашли — пагинация не нужна */
    url = Array.isArray(res.data) ? null : (res.data?.next_href || null);
  }
  return ids;
}

/* рекомендации для плейлиста — station-эндпоинт SC (как radio плейлиста).
   URL изолирован тут: если SC поменяет — правится одно место */
const plRecsUrl = id =>
  `https://api-v2.soundcloud.com/stations/soundcloud:playlist-stations:${id}/tracks?limit=50`;

/* картинка → обложка плейлиста: центр-кроп в квадрат, сторона ≤1600,
   jpeg 0.9 (многовато байтов SC не любит, а альфа не нужна). возвращает
   { dataUrl — превью, b64 — голый base64 без data:-префикса, ровно то,
   что SC ждёт в image_data } */
function prepareArtwork({ dataUrl, name }) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const crop = Math.min(img.width, img.height);
        const side = Math.min(1600, crop);
        const cv = document.createElement('canvas');
        cv.width = cv.height = side;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#101014';
        ctx.fillRect(0, 0, side, side);
        ctx.drawImage(img, (img.width - crop) / 2, (img.height - crop) / 2, crop, crop, 0, 0, side, side);
        const out = cv.toDataURL('image/jpeg', 0.9);
        resolve({ dataUrl: out, b64: out.split(',')[1], mime: 'image/jpeg', filename: 'cover.jpg' });
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

export { fetchPlaylistTracks, fetchPlaylistTrackIds, plRecsUrl, prepareArtwork }
