import React, { useState, useRef, useMemo, useEffect, useCallback } from 'react'
import { motion, Reorder, LayoutGroup, AnimatePresence } from 'framer-motion'
import { CoverTint } from '../../shared/tracks/album-art.jsx'
import { fmt } from '../../shared/tracks/format.js'
import { useLang } from '../../shared/i18n/language.js'
import { prepareArtwork, fetchPlaylistTracks, plRecsUrl } from '../../soundcloud/playlists.js'
import { mapScTrack } from '../../soundcloud/track-mapping.js'
import { scQueryFor } from '../../soundcloud/track-titles.js'
import { stackRoot } from '../../shared/ui/stack-root.js'
import { PlEditorRowSkeleton } from '../../shared/tracks/skeletons.jsx'
import { SelectionFill } from '../../shared/ui/choice-controls.jsx'
import { useSuccessFeedback } from '../../shared/motion/use-motion-feedback.js'

/* ── PlaylistAddRow ───────────────────────────────────────────────────────── */
/* строка-кандидат добавления (поиск/рекомендации редактора): обложка кликабельна —
   превью-прослушивание через основной плеер (как обложки в поиске), справа + / ✓ */
function PlaylistAddRow({ tr, added, onAdd, onPlay, isLoading, isError }) {
  const [hov, setHov] = useState(false);
  return (
    <div style={{
      display:'flex', alignItems:'center', gap:12, padding:'7px 0',
      borderBottom:'1px solid rgba(255,255,255,0.032)',
    }}>
      <div onClick={e => { e.stopPropagation(); if (!isLoading) onPlay(tr); }}
        onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
        style={{width:36, height:36, borderRadius:8, flexShrink:0, background:'#111116',
          overflow:'hidden', position:'relative',
          cursor: isLoading ? 'default' : 'pointer',
          outline: isError ? '1px solid rgba(255,80,60,0.55)' : 'none'}}>
        <div className="cover-art-layer">
          {tr.coverUrl
            ? <img data-cover-image="" src={tr.coverUrl} loading="lazy" style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', clipPath:'inset(0 round 8px)', display:'block'}}
                onError={e => { e.currentTarget.hidden = true; }}/>
            : <img src="../assets/note.png" style={{width:10, height:10, filter:'brightness(0) invert(1)', opacity:0.2, position:'absolute', inset:0, margin:'auto'}}/>}
          <CoverTint/>
        </div>
        {isLoading
          ? <div style={{position:'absolute', inset:0, background:'rgba(0,0,0,0.55)', display:'flex', alignItems:'center', justifyContent:'center'}}>
              <div style={{width:12, height:12, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
            </div>
          : <div style={{
              position:'absolute', inset:0,
              background: isError ? 'rgba(120,20,20,0.45)' : 'rgba(0,0,0,0.5)',
              display:'flex', alignItems:'center', justifyContent:'center',
              opacity: (hov || isError) ? 1 : 0, transition:'opacity 0.15s',
            }}>
              {isError
                ? <svg width="11" height="11" fill="none" stroke="rgba(255,120,110,0.95)" strokeWidth="2.4" strokeLinecap="round" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                : <svg width="11" height="11" fill="white" viewBox="0 0 24 24" style={{marginLeft:1}}><polygon points="6,4 20,12 6,20"/></svg>}
            </div>}
      </div>
      <div style={{flex:1, minWidth:0}}>
        <div style={{fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.85)', fontWeight:500,
          overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{tr.title}</div>
        <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.32)',
          overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{tr.artist}</div>
      </div>
      <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.28)', fontVariantNumeric:'tabular-nums', flexShrink:0}}>
        {fmt(tr.duration)}
      </div>
      <div onClick={() => !added && onAdd(tr)} style={{
        width:26, height:26, borderRadius:8, flexShrink:0,
        display:'flex', alignItems:'center', justifyContent:'center',
        cursor: added ? 'default' : 'pointer',
        color: added ? 'var(--accent)' : 'rgba(255,255,255,0.55)',
        background: added ? 'rgba(255,255,255,0.05)' : 'transparent',
        border: added ? '1px solid rgba(255,255,255,0.06)' : '1px solid rgba(255,255,255,0.08)',
        transition:'background 0.15s, color 0.15s',
      }}
        onMouseEnter={e => { if (!added) e.currentTarget.style.background='rgba(255,255,255,0.08)'; }}
        onMouseLeave={e => { if (!added) e.currentTarget.style.background='transparent'; }}>
        {added
          ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          : <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>}
      </div>
    </div>
  );
}

/* ── PlaylistEditor ───────────────────────────────────────────────────────── */
/* полноэкранный редактор своего плейлиста: Reorder-лист треков (drag, delete),
   панель добавления (Поиск / Рекомендации), автосейв в SC через ~1с */
const PlaylistEditor = React.forwardRef(function PlaylistEditor({ visible, playlist, scAuth, onClose, onUpdated, onDelete, fallbackTracks,
                         onPlayTrack, playingTrackId, loadingTrackId, errorTrackId }, ref) {
  const t = useLang();
  const [tracks, setTracks] = useState([]);
  const [loaded, setLoaded]   = useState(false);
  const [status, setStatus]   = useState('idle');   /* idle | saving | saved | error */
  const savedFeedbackRef = useSuccessFeedback(status, 180);
  const [tab, setTab]         = useState('recs');   /* recs | search */
  const addSearchRef          = useRef(null);       /* для focusSearch() сверху */
  const [query, setQuery]     = useState('');
  const [results, setResults] = useState([]);
  const [recs, setRecs]       = useState(null);
  const [recsLoading, setRecsLoading] = useState(false);
  const [searching, setSearching]     = useState(false);
  const debounceRef = useRef(null);
  const queryRef    = useRef('');
  const dirtyRef    = useRef(false);
  const tracksRef   = useRef([]);
  const plObjRef    = useRef(null); /* кэш сырого объекта плейлиста для PUT —
                                       GET один раз за сессию, меньше запросов
                                       (DataDome не любит частые) */
  tracksRef.current = tracks;
  const inList = useMemo(() => new Set(tracks.map(x => x.id)), [tracks]);
  /* название: инлайн-правка в шапке; коммит по Enter/blur → dirty */
  const [titleVal, setTitleVal]       = useState('');
  const [titleEditing, setTitleEditing] = useState(false);
  const titleRef = useRef('');
  titleRef.current = titleVal;
  const commitTitle = () => {
    setTitleEditing(false);
    const v = titleVal.trim().slice(0, 100);
    if (!v || v === (playlist?.title ?? '')) { setTitleVal(playlist?.title ?? ''); return; }
    setTitleVal(v); touch();
  };
  /* выбранная обложка: превью сразу, отправка — при «Сохранить».
     dataUrl — для превью, b64/mime/filename — для multipart PUT */
  const [pendingArt, setPendingArt] = useState(null);
  const [artErr, setArtErr]         = useState(false);
  const pendingArtRef = useRef(null);
  pendingArtRef.current = pendingArt;
  const pickArtwork = async () => {
    const picked = await window.electronAPI.selectImage?.();
    if (!picked?.dataUrl) return;
    const art = await prepareArtwork(picked); /* квадратный jpeg ≤1600px */
    if (!art) return;
    setPendingArt(art);
    touch();
  };

  /* сброс + загрузка полного списка треков при открытии */
  useEffect(() => {
    if (!visible || !playlist || !scAuth) return;
    let cancelled = false;
    setLoaded(false); setStatus('idle'); dirtyRef.current = false;
    setConfirmDel(false); setDeleting(false);
    setExitGuard(false); setGuardSaving(false);
    plObjRef.current = null;
    setTitleVal(playlist?.title ?? ''); setTitleEditing(false);
    setPendingArt(null); setArtErr(false);
    setQuery(''); queryRef.current = ''; setResults([]);
    setRecs(null); setTab('recs');
    (async () => {
      let list = playlist.tracks || [];
      if (list.length < (playlist.trackCount || 0)) {
        const full = await fetchPlaylistTracks(playlist.id, scAuth, t('no_title'));
        if (!cancelled && full.length) list = full;
      }
      if (cancelled) return;
      setTracks(list);
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [visible, playlist?.id, scAuth]);

  /* автосейв: debounce 1с после правки → PUT /playlists/{id}. формат — как у
     сайта (HAR): ПОЛНЫЙ объект плейлиста с tracks = голые id. сырой объект
     берём из кэша (GET один раз за сессию — беречь лимиты DataDome), запасной
     формат — только tracks. после PUT одна сверка порядка, без ретраев */
  /* сохранение вручную (автосейва НЕТ — беречь лимиты DataDome). порядок:
     1) если выбрана обложка — multipart PUT (фолбэк POST) с artwork_data;
        в тело дублируем title+tracks, чтобы ничего не потерялось
     2) JSON PUT как у веб-клиента (HAR): полный объект с tracks = голые id,
        + обновлённый title. после — одна сверка порядка, без ретраев */
  const saveNow = useCallback(async () => {
    if (!scAuth || !playlist) return;
    const snapshot = tracksRef.current;
    setStatus('saving'); setArtErr(false);
    const ids = snapshot.map(x => x.id);
    let newCover;
    let artFailed = false;
    const art = pendingArtRef.current;
    if (art) {
      /* обложка — ОТДЕЛЬНЫЙ json-PUT на .../artwork с base64-строкой
         (формат взят из HAR веб-клиента). не multipart: SC на этом пути
         всегда пытается json.parse и на multipart отвечает 400
         «Unable to parse JSON». urn плейлиста — soundcloud:playlists:{id},
         а не голый id. POST на /playlists/{id} не существует (404) */
      const res = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/playlists/soundcloud:playlists:${playlist.id}/artwork`,
        scAuth.token, scAuth.clientId, 'PUT',
        { image_data: art.b64 }
      );
      if (res.error) {
        console.error('[seWer] playlist artwork (PUT)', res);
        artFailed = true;
        setArtErr(true);          /* обложка не залилась — но треки/название ещё уйдут */
      } else {
        if (res.data?.id) plObjRef.current = res.data;
        const au = res.data?.artwork_url || res.data?.playlist?.artwork_url;
        if (au) newCover = au.replace('-large', '-t500x500');
        setPendingArt(null);
      }
    }
    if (!plObjRef.current) {
      const cur = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/playlists/${playlist.id}`, scAuth.token, scAuth.clientId);
      if (!cur.error && cur.data?.id) plObjRef.current = cur.data;
    }
    const newTitle = (titleRef.current && titleRef.current !== playlist.title) ? titleRef.current : null;
    const attempts = [];
    if (plObjRef.current) {
      attempts.push({ playlist: { ...plObjRef.current,
        ...(newTitle ? { title: newTitle } : {}),
        tracks: ids, track_count: ids.length } });
    }
    attempts.push({ playlist: { ...(newTitle ? { title: newTitle } : {}), tracks: ids } });
    const verify = async () => {
      /* Проверять надо GET /playlists/{id}: он отдаёт плейлист сразу со всеми
         треками. Эндпоинт /playlists/{id}/tracks у soundcloud на этот
         playlist отвечает 404 (проверено curl'ом на живой учётке), и раньше
         проверка на нём всегда падала. Хуже: при ошибке она возвращала
         true, то есть «не смогли проверить» выдавалось за «сохранено» —
         редактор радостно закрывался, ничего не изменив. */
      const check = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/playlists/${playlist.id}`,
        scAuth.token, scAuth.clientId);
      if (check.error) return false;
      const col = check.data?.tracks;
      if (!Array.isArray(col)) return false;
      return col.length === snapshot.length && snapshot.every((x, k) => col[k]?.id === x.id);
    };
    for (let i = 0; i < attempts.length; i++) {
      const res = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/playlists/${playlist.id}`,
        scAuth.token, scAuth.clientId, 'PUT', attempts[i]
      );
      if (res.error) {
        console.error(`[seWer] playlist PUT (формат ${i + 1})`, res);
        continue;
      }
      if (!(await verify())) {
        console.error(`[seWer] playlist PUT: 200, но порядок не применился (формат ${i + 1})`);
        if (i < attempts.length - 1) continue;
        setStatus('error');
        return;
      }
      dirtyRef.current = false;
      /* треки/название сохранены даже если обложка не залилась: показываем
         ошибку обложки с retry, но из редактора выпускаем (dirty снят) */
      setStatus(artFailed ? 'error' : 'saved');
      onUpdated?.(playlist.id, snapshot, { title: newTitle || undefined, coverUrl: newCover });
      return;
    }
    setStatus('error');
  }, [playlist, scAuth, onUpdated]);

  /* правка помечает несохранённость; сохранение — вручную (кнопка в шапке
     или при выходе), никакого автосейва — беречь лимиты анти-бота */
  const touch = () => {
    dirtyRef.current = true;
    setStatus('dirty');
  };

  /* рекомендации: station-эндпоинт по плейлисту → фолбэк station случайного
     трека из плейлиста (⟳ крутит выборку) → фолбэк последние лайкнутые
     (единственный вариант для пустого нового плейлиста) */
  const loadRecs = useCallback(async () => {
    if (!scAuth || !playlist || recsLoading) return;
    setRecsLoading(true);
    const noTitle = t('no_title');
    const mapped = arr => (arr || []).map(x => mapScTrack(x, noTitle));
    let items = [];
    const plRes = await window.electronAPI.scFetch(plRecsUrl(playlist.id), scAuth.token, scAuth.clientId);
    if (!plRes.error) items = mapped(plRes.data?.collection);
    if (items.length === 0 && tracksRef.current.length > 0) {
      const seed = tracksRef.current[Math.floor(Math.random() * tracksRef.current.length)];
      const trRes = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/stations/soundcloud:track-stations:${seed.id}/tracks?limit=50`,
        scAuth.token, scAuth.clientId
      );
      if (!trRes.error) items = mapped(trRes.data?.collection);
    }
    if (items.length === 0 && fallbackTracks && fallbackTracks.length > 0) {
      items = fallbackTracks.slice(0, 30); /* уже в mapScTrack-формате */
    }
    setRecs(items);
    setRecsLoading(false);
  }, [playlist, scAuth, recsLoading, fallbackTracks]);
  useEffect(() => {
    if (visible && tab === 'recs' && recs === null && !recsLoading && playlist && scAuth) loadRecs();
  }, [visible, tab, recs, playlist, scAuth]);

  /* поиск треков для добавления */
  const doSearch = useCallback(async (q) => {
    if (!q.trim() || !scAuth) { setResults([]); setSearching(false); return; }
    setSearching(true);
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(scQueryFor(q))}&limit=20`,
      scAuth.token, scAuth.clientId
    );
    if (queryRef.current !== q) return;
    setResults((res.data?.collection || []).map(x => mapScTrack(x, t('no_title'))));
    setSearching(false);
  }, [scAuth]);
  const handleInput = e => {
    const q = e.target.value;
    setQuery(q); queryRef.current = q;
    clearTimeout(debounceRef.current);
    if (!q.trim()) { setResults([]); return; }
    debounceRef.current = setTimeout(() => doSearch(q), 380);
  };

  const addTrack = tr => {
    if (inList.has(tr.id)) return;
    setTracks(prev => [...prev, tr]);
    touch();
  };
  const removeTrack = id => {
    setTracks(prev => prev.filter(x => x.id !== id));
    touch();
  };
  const close = () => {
    if (dirtyRef.current) { setExitGuard(true); return; } /* предупреждение */
    onClose();
  };
  /* выход с несохранёнными изменениями: сохранить и выйти / не сохранять */
  const [exitGuard, setExitGuard] = useState(false);
  const [guardSaving, setGuardSaving] = useState(false);
  const guardSaveExit = async () => {
    if (guardSaving) return;
    setGuardSaving(true);
    await saveNow();
    setGuardSaving(false);
    if (!dirtyRef.current) { onClose(); return; } /* сохранилось — выходим */
    setExitGuard(false); /* ошибка — остаёмся, статус-пилюля покажет retry */
  };
  React.useImperativeHandle(ref, () => ({
    /* App зовёт это при выходе мышиной кнопкой «назад» / через вкладки */
    requestClose: () => { if (dirtyRef.current) setExitGuard(true); else onClose(); },
    /* ctrl+f должен приезжать сюда: редактор — полноэкранный оверлей, и без
       этого хоткей уводил фокус в невидимый поиск под ним. вкладку
       переключаем явно: иначе фокус уедет в поле, которого ещё нет в dom */
    focusSearch: () => {
      setTab('search');
      requestAnimationFrame(() => addSearchRef.current?.focus());
    },
  }), []);
  /* удаление плейлиста: подтверждение инлайном (🗑 → «удалить? ✓ ✕») */
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting]   = useState(false);
  const doDelete = async () => {
    if (!playlist || deleting) return;
    setDeleting(true);
    const ok = await onDelete?.(playlist);
    setDeleting(false);
    setConfirmDel(false); /* при неудаче App покажет тост, редактор остаётся */
  };
  /* плюрализация: 1 трек / 2 трека / 5 треков (en — track/tracks) */
  const countLabel = n =>
    (n % 10 === 1 && n % 100 !== 11) ? t('pl_count_1')
    : ([2,3,4].includes(n % 10) && ![12,13,14].includes(n % 100)) ? t('pl_count_2')
    : t('pl_count_5');

  const STATUS = {
    idle:   null,
    dirty:  { text: t('ed_dirty'), color: 'rgba(255,185,90,0.8)' },
    saving: { text: t('ed_saving'), color: 'rgba(255,255,255,0.4)' },
    saved:  { text: t('ed_saved'),  color: 'rgba(255,255,255,0.5)' },
    error:  { text: artErr ? t('ed_art_err') : t('ed_save_err'), color: 'rgba(255,80,60,0.85)', retry: true },
  }[status];

  return (
    <div style={{
      ...stackRoot(visible, 0.18),
      zIndex:60,
      background:'var(--bg)',
    }}>
      <div className="scroll-thin" style={{
        width:'100%', height:'100%', overflowY:'auto',
        padding:'28px 24px 48px',
        display:'flex', justifyContent:'center',
      }}>
        <div style={{width:'100%', maxWidth:560}}>
          {/* шапка — ОДНА строка: [выход] [обложка] [название / N ТРЕКА] [сохранить].
              раньше это были две строки (название отдельно, обложка+счётчик ниже),
              а до того — три зоны в шапке и ~200px до контента. иконка выхода —
              тот же ассет back.png, что в ArtistView; круглый оверлей с blur оттуда
              намеренно не перенесён — он сделан для поверхности-героя, на фоне
              страницы только шумит, здесь тихая иконка без подложки */}
          <div style={{display:'flex', alignItems:'center', gap:14, marginBottom:24}}>
            <div onClick={close} role="button" aria-label={t('back')} style={{
              width:28, height:28, borderRadius:9, flexShrink:0,
              display:'flex', alignItems:'center', justifyContent:'center',
              background:'transparent', cursor:'pointer', transition:'background 0.15s',
            }}
              onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.06)'; }}
              onMouseLeave={e => { e.currentTarget.style.background='transparent'; }}>
              <img src="../assets/back.png" alt="" draggable="false"
                style={{width:15, height:15, objectFit:'contain', opacity:0.55,
                  filter:'brightness(0) invert(1)', transition:'opacity 0.15s'}}
                onMouseEnter={e => e.currentTarget.style.opacity='0.95'}
                onMouseLeave={e => e.currentTarget.style.opacity='0.55'}/>
            </div>
            {/* обложка (клик → выбор файла) — 112px, по схеме пользователя:
                одна строка [выход][обложка][название/счётчик][сохранить].
                высотой строка всё равно меряется по обложке, так что размер
                не съедает контент, а identity-блок читается увереннее */}
            <div onClick={pickArtwork} role="button" aria-label={t('ed_art_pick')} style={{
              width:112, height:112, borderRadius:12, flexShrink:0, position:'relative',
              overflow:'hidden', cursor:'pointer', background:'#111116',
              boxShadow:'0 0 0 1px rgba(255,255,255,0.055)',
            }}>
              <div className="cover-art-layer">
                {pendingArt ? (
                  <img data-cover-image="" src={pendingArt.dataUrl} style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', display:'block'}}/>
                ) : playlist?.coverUrl ? (
                  <img data-cover-image="" src={playlist.coverUrl} style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', display:'block'}}/>
                ) : (
                  <img src="../assets/note.png" style={{position:'absolute', inset:0, margin:'auto', width:22, height:22, filter:'brightness(0) invert(1)', opacity:0.16}}/>
                )}
                <CoverTint/>
              </div>
              <div className="pl-art-hover" style={{
                position:'absolute', inset:0, display:'flex',
                alignItems:'center', justifyContent:'center',
                background:'rgba(8,8,12,0.6)',
                opacity:0, transition:'opacity 0.16s ease',
              }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)"
                  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                  <circle cx="12" cy="13" r="4"/>
                </svg>
              </div>
            </div>
            <div style={{flex:1, minWidth:0}}>
              {titleEditing ? (
                <input
                  autoFocus
                  onFocus={e => e.target.select()}
                  value={titleVal}
                  onChange={e => setTitleVal(e.target.value)}
                  onBlur={commitTitle}
                  onKeyDown={e => {
                    if (e.key === 'Enter') commitTitle();
                    if (e.key === 'Escape') { setTitleVal(playlist?.title ?? ''); setTitleEditing(false); }
                  }}
                  maxLength={100}
                  placeholder={t('ed_title_ph')}
                  style={{
                    width:'100%', background:'none', outline:'none',
                    border:'none', borderBottom:'1.5px solid var(--accent)',
                    padding:'2px 0 6px', color:'rgba(255,255,255,0.92)',
                    fontSize: 'var(--fs-display)', fontWeight:700, letterSpacing:'-0.02em',
                    fontFamily:'inherit',
                  }}/>
              ) : (
                <div className="pl-title-edit" onClick={() => { setTitleVal(playlist?.title ?? ''); setTitleEditing(true); }}
                  style={{display:'flex', alignItems:'center', gap:8, cursor:'text', padding:'2px 0 4px'}}>
                  <span style={{
                    fontSize: 'var(--fs-display)', fontWeight:700, letterSpacing:'-0.02em', color:'rgba(255,255,255,0.92)',
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', minWidth:0}}>
                    {titleVal || playlist?.title || ''}
                  </span>
                  <svg className="pl-title-pencil" width="13" height="13" viewBox="0 0 24 24" fill="none"
                    stroke="rgba(255,255,255,0.35)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                    style={{flexShrink:0, opacity:0, transition:'opacity 0.15s'}}>
                    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
                  </svg>
                </div>
              )}
              {/* счётчик треков под названием, обычным регистром через
                  countLabel (1 трек / 2 трека / 5 треков) — не капсом */}
              <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.32)', marginTop:2, fontVariantNumeric:'tabular-nums'}}>
                {tracks.length} {countLabel(tracks.length)}
                {!loaded && ' · …'}
              </div>
            </div>
            {/* сохранить вручную — появляется только когда есть изменения.
                заливка акцентом, а не рамка: рамка + серая заливка на ховере
                давали грязь, и при accentMode='cover' рамка вообще кричала */}
            {status === 'dirty' && (
              <motion.div data-motion-spatial="" onClick={saveNow}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  display:'flex', alignItems:'center', gap:6, flexShrink:0,
                  height:28, padding:'0 13px', borderRadius:8,
                  cursor:'pointer', userSelect:'none',
                  background:'rgba(var(--accent-rgb),0.9)', color:'#0a0a0c',
                  fontSize: 'var(--fs-xs)', fontWeight:600, letterSpacing:'0.01em',
                  transition:'background 0.15s',
                }}
                onMouseEnter={e => e.currentTarget.style.background='var(--accent)'}
                onMouseLeave={e => e.currentTarget.style.background='rgba(var(--accent-rgb),0.9)'}>
                {t('ed_save_btn')}
              </motion.div>
            )}
            {/* при dirty плашку не показываем — состояние уже читается по кнопке */}
            {STATUS && status !== 'dirty' && (
              <div onClick={STATUS.retry ? saveNow : undefined} style={{
                display:'flex', alignItems:'center', gap:6, flexShrink:0,
                fontSize: 'var(--fs-xs)', fontWeight:500, color: STATUS.color,
                cursor: STATUS.retry ? 'pointer' : 'default',
                userSelect:'none',
              }}>
                {status === 'saving' && <div style={{width:9, height:9, border:'1.5px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>}
                <span ref={savedFeedbackRef} role="status">{STATUS.text}</span>
              </div>
            )}
          </div>

          {/* треки: Reorder-лист (drag за строку, ✕ удалить).
              ПОКА loaded=false — скелет на реальную высоту строки, причём
              число строк берётся из trackCount. раньше здесь был просто ноль
              высоты, и когда список наконец приезжал, панель добавления под ним
              прыгала вниз на всю его высоту. рекомендации приходят быстрее
              треков, из-за этого скачок и был таким резким */}
          {!loaded ? (
            <div>
              {Array.from({ length: Math.min(Math.max(playlist?.trackCount ?? 0, 3), 10) })
                .map((_, i) => <PlEditorRowSkeleton key={i} i={i}/>)}
            </div>
          ) : (
          <>
          {tracks.length === 0 && (
            /* empty-state с рамкой и иконкой: раньше был серый текст по центру
               на всю ширину контента — на 500px это выглядело потерянным.
               правило: либо рамка, либо иконка, либо ничего */
            <div style={{
              padding:'32px 24px', borderRadius:14, textAlign:'center',
              border:'1px dashed rgba(255,255,255,0.08)', background:'rgba(255,255,255,0.015)',
            }}>
              <img src="../assets/note.png" alt=""
                style={{width:22, height:22, filter:'brightness(0) invert(1)', opacity:0.18, marginBottom:10}}/>
              <div style={{fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.34)'}}>{t('ed_empty')}</div>
            </div>
          )}
          <Reorder.Group axis="y" values={tracks} onReorder={val => { setTracks(val); touch(); }}
            style={{listStyle:'none', margin:0, padding:0}}>
            {tracks.map(tr => {
              /* активная строка = то, что сейчас играет. это редактор
                 существующего плейлиста, а не абстрактный список: подсветка
                 даёт точку опоры и отличает «играет» от «просто есть» */
              const isPlaying = playingTrackId != null && tr.id === playingTrackId;
              return (
              <Reorder.Item key={tr.id} value={tr}
                whileDrag={{ scale: 1.015, boxShadow: '0 8px 28px rgba(0,0,0,0.45)', background: 'rgba(255,255,255,0.045)', zIndex: 2, borderRadius: 10 }}
                transition={{ type:'spring', stiffness: 500, damping: 40 }}
                style={{
                  display:'flex', alignItems:'center', gap:12, padding:'6px 8px',
                  borderRadius:10, cursor:'grab', userSelect:'none', position:'relative',
                  touchAction:'none',
                  background: isPlaying ? 'rgba(var(--accent-rgb),0.07)' : 'transparent',
                }}>
                {/* drag-хендл */}
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"
                  style={{flexShrink:0, color: isPlaying ? 'var(--accent)' : 'rgba(255,255,255,0.22)'}}>
                  <circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/>
                  <circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/>
                  <circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/>
                </svg>
                <div style={{width:36, height:36, borderRadius:8, flexShrink:0, background:'#111116',
                  overflow:'hidden', position:'relative', pointerEvents:'none',
                  /* играющий трек обведён акцентом, обложка чуть ярче */
                  boxShadow: isPlaying ? '0 0 0 1.5px rgba(var(--accent-rgb),0.75)' : 'none'}}>
                  <div className="cover-art-layer">
                    {tr.coverUrl
                      ? <img data-cover-image="" src={tr.coverUrl} loading="lazy" style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', clipPath:'inset(0 round 8px)', display:'block', opacity: isPlaying ? 1 : 0.88}}
                          onError={e => { e.currentTarget.hidden = true; }}/>
                      : <img src="../assets/note.png" style={{width:10, height:10, filter:'brightness(0) invert(1)', opacity:0.2, position:'absolute', inset:0, margin:'auto'}}/>}
                    <CoverTint/>
                  </div>
                </div>
                <div style={{flex:1, minWidth:0}}>
                  <div style={{fontSize: 'var(--fs-sm)', color: isPlaying ? 'var(--accent)' : 'rgba(255,255,255,0.85)',
                    fontWeight: isPlaying ? 600 : 500,
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{tr.title}</div>
                  <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.32)',
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{tr.artist}</div>
                </div>
                <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.28)', fontVariantNumeric:'tabular-nums', flexShrink:0}}>
                  {fmt(tr.duration)}
                </div>
                <div onClick={() => removeTrack(tr.id)} role="button" aria-label={t('ed_track_del')} style={{
                  width:26, height:26, borderRadius:8, flexShrink:0,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  color:'rgba(255,255,255,0.25)', cursor:'pointer',
                  transition:'color 0.15s, background 0.15s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.color='rgba(255,255,255,0.7)'; e.currentTarget.style.background='rgba(255,255,255,0.06)'; }}
                  onMouseLeave={e => { e.currentTarget.style.color='rgba(255,255,255,0.25)'; e.currentTarget.style.background='transparent'; }}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/>
                  </svg>
                </div>
              </Reorder.Item>
              );
            })}
          </Reorder.Group>
          </>
          )}

          {/* панель добавления — ОТДЕЛЬНЫЙ ВИЗУАЛЬНЫЙ СЛОЙ.
              раньше: marginTop 26, та же полупрозрачность и хайрлайн, что у
              строк списка → читалась как продолжение списка, и два фокуса на
              экране конкурировали (перетаскиваемый список vs поиск). теперь
              отступ 32 (ритм 8/12/16/24/32), плотная поверхность, своя тень —
              это «инструмент», а не контент */}
          <div style={{
            marginTop:32, borderRadius:16,
            background:'rgba(255,255,255,0.04)',
            border:'1px solid rgba(255,255,255,0.08)',
            padding:16,
            boxShadow:'0 8px 24px rgba(0,0,0,0.24)',
          }}>
            <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12}}>
              <div style={{fontSize: 'var(--fs-xs)', fontWeight:600, letterSpacing:'0.05em', textTransform:'uppercase',
                color:'rgba(255,255,255,0.35)'}}>
                {t('ed_add')}
              </div>
              <LayoutGroup>
                <div style={{display:'flex', gap:3, padding:3, borderRadius:10, background:'rgba(255,255,255,0.035)'}}>
                  {[['recs', t('ed_add_recs')], ['search', t('ed_add_search')]].map(([id, label]) => {
                    const active = tab === id;
                    return (
                      <div key={id} onClick={() => setTab(id)} style={{
                        position:'relative', padding:'5px 13px', borderRadius:8, cursor:'pointer', userSelect:'none',
                        fontSize: 'var(--fs-xs)', fontWeight: active ? 600 : 500,
                        color: active ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.38)',
                        transition:'color 0.18s ease',
                      }}>
                        <SelectionFill active={active}
                          style={{position:'absolute', inset:0, borderRadius:8, background:'rgba(255,255,255,0.07)'}}/>
                        <span style={{position:'relative'}}>{label}</span>
                      </div>
                    );
                  })}
                </div>
              </LayoutGroup>
            </div>

            {tab === 'search' ? (
              <>
                <div style={{
                  position:'relative',
                  background:'rgba(255,255,255,0.04)', borderRadius:10,
                }}>
                  <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2"
                    viewBox="0 0 24 24" style={{position:'absolute', left:12, top:'50%', translate:'0 -50%', pointerEvents:'none', color:'rgba(255,255,255,0.22)'}}>
                    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                  </svg>
                  <input ref={addSearchRef} value={query} onChange={handleInput}
                    placeholder={t('search_hinted')}
                    style={{width:'100%', background:'none', border:'none', outline:'none',
                      padding:'8px 14px 8px 32px', color:'rgba(255,255,255,0.78)',
                      fontSize: 'var(--fs-sm)', fontFamily:'inherit'}}/>
                </div>
                <div style={{minHeight:40, maxHeight:320, overflowY:'auto', marginTop:6}} className="scroll-thin">
                  {searching && results.length === 0 && (
                    <div style={{display:'flex', justifyContent:'center', padding:'12px 0'}}>
                      <div style={{width:14, height:14, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                    </div>
                  )}
                  {!searching && query.trim() && results.length === 0 && (
                    <div style={{padding:'12px 0', fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.3)', textAlign:'center'}}>{t('not_found')}</div>
                  )}
                  {results.map(tr => (
                    <PlaylistAddRow key={tr.id} tr={tr} added={inList.has(tr.id)} onAdd={addTrack}
                      onPlay={() => onPlayTrack(tr, results)}
                      isLoading={loadingTrackId === tr.id} isError={errorTrackId === tr.id}/>
                  ))}
                </div>
              </>
            ) : (
              /* maxHeight+скролл: список рекомендаций не должен расти без
                 границ — иначе приезд станции снова раздвигает страницу */
              <div style={{minHeight:40, maxHeight:280, overflowY:'auto'}} className="scroll-thin">
                {recsLoading && (
                  <div style={{padding:'12px 0', fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.32)', textAlign:'center', display:'flex', alignItems:'center', justifyContent:'center', gap:8}}>
                    <div style={{width:12, height:12, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                    {t('ed_rec_loading')}
                  </div>
                )}
                {!recsLoading && recs !== null && recs.length === 0 && (
                  <div style={{padding:'12px 0', fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.3)', textAlign:'center'}}>{t('ed_recs_empty')}</div>
                )}
                {!recsLoading && recs !== null && recs.length > 0 && (
                  <>
                    <div style={{display:'flex', justifyContent:'flex-end', marginBottom:2}}>
                      <div onClick={loadRecs} style={{
                        fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.3)', cursor:'pointer',
                        padding:'3px 10px', borderRadius:999, userSelect:'none',
                        border:'1px solid rgba(255,255,255,0.05)', transition:'color 0.15s, border-color 0.15s',
                      }}
                        onMouseEnter={e => { e.currentTarget.style.color='rgba(255,255,255,0.6)'; e.currentTarget.style.borderColor='rgba(255,255,255,0.12)'; }}
                        onMouseLeave={e => { e.currentTarget.style.color='rgba(255,255,255,0.3)'; e.currentTarget.style.borderColor='rgba(255,255,255,0.05)'; }}>
                        ⟳ {t('retry')}
                      </div>
                    </div>
                    {recs.map(tr => (
                      <PlaylistAddRow key={tr.id} tr={tr} added={inList.has(tr.id)} onAdd={addTrack}
                        onPlay={() => onPlayTrack(tr, recs)}
                        isLoading={loadingTrackId === tr.id} isError={errorTrackId === tr.id}/>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          {/* удаление плейлиста — внизу, под списком, тихой текстовой кнопкой.
              было в правом верхнем углу в 30px от «Сохранить»: два
              несовместимых намерения рядом, и постоянный розовый hover.
              здесь до него надо дочитать, и он не спорит с сохранением */}
          <div style={{
            marginTop:32, paddingTop:16, display:'flex', justifyContent:'center',
            borderTop:'1px solid rgba(255,255,255,0.055)',
          }}>
            {confirmDel ? (
              <div style={{display:'flex', alignItems:'center', gap:8}}>
                <span style={{fontSize: 'var(--fs-xs)', color:'rgba(255,80,60,0.8)'}}>{t('pl_del_sure')}</span>
                <div onClick={doDelete} role="button" aria-label={t('pl_del')} style={{
                  width:24, height:24, borderRadius:8,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  background:'rgba(255,80,60,0.14)', color:'rgba(255,105,90,0.95)',
                  cursor:deleting ? 'default' : 'pointer',
                }}>
                  {deleting
                    ? <div style={{width:10, height:10, border:'1.5px solid rgba(255,105,90,0.3)', borderTopColor:'rgba(255,105,90,0.9)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                    : <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
                </div>
                <div onClick={() => setConfirmDel(false)} style={{
                  width:24, height:24, borderRadius:8,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  background:'rgba(255,255,255,0.05)', color:'rgba(255,255,255,0.5)', cursor:'pointer',
                }}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </div>
              </div>
            ) : (
              <div onClick={() => setConfirmDel(true)} style={{
                display:'flex', alignItems:'center', gap:6, padding:'6px 10px', borderRadius:8,
                cursor:'pointer', userSelect:'none',
                color:'rgba(255,255,255,0.28)', fontSize: 'var(--fs-xs)',
                transition:'color 0.15s, background 0.15s',
              }}
                onMouseEnter={e => { e.currentTarget.style.color='rgba(255,105,90,0.9)'; e.currentTarget.style.background='rgba(255,80,60,0.07)'; }}
                onMouseLeave={e => { e.currentTarget.style.color='rgba(255,255,255,0.28)'; e.currentTarget.style.background='transparent'; }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                </svg>
                {t('pl_del')}
              </div>
            )}
          </div>

          {/* запас снизу: панель добавления не должна упираться в край —
              спейсер внутри колонки скроллится гарантированно */}
          <div style={{height:48}}/>
        </div>
      </div>

      {/* выход с несохранёнными изменениями: карточка с вертикальными
          полноразмерными кнопками — русские подписи влезают всегда */}
      <AnimatePresence>
        {exitGuard && visible && (
          <motion.div key="plExitGuard" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            transition={{duration:0.16}}
            style={{position:'absolute', inset:0, zIndex:10, background:'rgba(4,4,8,0.55)',
              display:'flex', alignItems:'center', justifyContent:'center'}}>
            <motion.div
              initial={{scale:0.97, y:10, opacity:0}}
              animate={{scale:1, y:0, opacity:1}}
              data-motion-spatial=""
              exit={{scale:0.98, y:6, opacity:0, transition:{duration:0.13, ease:[0.22,1,0.36,1]}}}
              transition={{type:'spring', stiffness:420, damping:32, mass:0.7}}
              style={{width:272,
                background:'var(--popup-background)',
                border:'1px solid var(--popup-border, rgba(255,255,255,0.055))', borderRadius:11,
                padding:'16px 12px 12px', transformOrigin:'center',
                boxShadow:'0 16px 44px rgba(0,0,0,0.6), 0 2px 8px rgba(0,0,0,0.32)'}}>
              <div style={{padding:'0 4px'}}>
                <div style={{fontSize: 'var(--fs-eyebrow)', letterSpacing:'0.13em', textTransform:'uppercase',
                  fontWeight:600, color:'rgba(255,255,255,0.26)', marginBottom:7}}>
                  {t('ed_dirty')}
                </div>
                <div style={{fontSize: 'var(--fs-md)', fontWeight:500, letterSpacing:'-0.01em',
                  lineHeight:1.36, color:'rgba(255,255,255,0.84)'}}>
                  {t('ed_unsaved')}
                </div>
                {playlist?.title && (
                  <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.25)',
                    marginTop:4, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                    {playlist.title}
                  </div>
                )}
              </div>
              {/* три ОДИНАКОВЫЕ кнопки: без акцента, без заливок, только хайрлайн.
                  единственный цвет — красный на hover у деструктивного */}
              <div style={{display:'flex', flexDirection:'column', gap:6, marginTop:14}}>
                <div onClick={guardSaveExit} style={{
                  display:'flex', alignItems:'center', justifyContent:'center', gap:7,
                  height:32, borderRadius:9, cursor:guardSaving ? 'default' : 'pointer',
                  background:'transparent', border:'1px solid rgba(255,255,255,0.075)',
                  color:'rgba(255,255,255,0.62)', fontSize: 'var(--fs-sm)', fontWeight:500,
                  userSelect:'none', transition:'background 0.14s, color 0.14s, border-color 0.14s',
                  opacity: guardSaving ? 0.55 : 1,
                }}
                  onMouseEnter={e => { if (!guardSaving) {
                    e.currentTarget.style.background='rgba(255,255,255,0.045)';
                    e.currentTarget.style.borderColor='rgba(255,255,255,0.13)';
                    e.currentTarget.style.color='rgba(255,255,255,0.92)'; } }}
                  onMouseLeave={e => { if (!guardSaving) {
                    e.currentTarget.style.background='transparent';
                    e.currentTarget.style.borderColor='rgba(255,255,255,0.075)';
                    e.currentTarget.style.color='rgba(255,255,255,0.62)'; } }}>
                  {guardSaving
                    ? <div style={{width:11, height:11, border:'1.5px solid rgba(255,255,255,0.6)', borderTopColor:'transparent', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                    : null}
                  {t('ed_save_exit')}
                </div>
                <div onClick={() => { setExitGuard(false); onClose(); }} style={{
                  display:'flex', alignItems:'center', justifyContent:'center',
                  height:32, borderRadius:9, cursor:'pointer',
                  background:'transparent', border:'1px solid rgba(255,255,255,0.075)',
                  color:'rgba(255,255,255,0.45)', fontSize: 'var(--fs-sm)', fontWeight:500,
                  userSelect:'none', transition:'background 0.14s, color 0.14s, border-color 0.14s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.background='rgba(255,80,60,0.07)';
                                       e.currentTarget.style.borderColor='rgba(255,80,60,0.2)';
                                       e.currentTarget.style.color='rgba(255,130,115,0.95)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background='transparent';
                                       e.currentTarget.style.borderColor='rgba(255,255,255,0.075)';
                                       e.currentTarget.style.color='rgba(255,255,255,0.45)'; }}>
                  {t('ed_discard')}
                </div>
                <div onClick={() => setExitGuard(false)} style={{
                  display:'flex', alignItems:'center', justifyContent:'center',
                  height:32, borderRadius:9, cursor:'pointer',
                  background:'transparent', border:'1px solid rgba(255,255,255,0.075)',
                  color:'rgba(255,255,255,0.32)', fontSize: 'var(--fs-sm)', fontWeight:500,
                  userSelect:'none', transition:'background 0.14s, color 0.14s, border-color 0.14s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.045)';
                                       e.currentTarget.style.borderColor='rgba(255,255,255,0.13)';
                                       e.currentTarget.style.color='rgba(255,255,255,0.8)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background='transparent';
                                       e.currentTarget.style.borderColor='rgba(255,255,255,0.075)';
                                       e.currentTarget.style.color='rgba(255,255,255,0.32)'; }}>
                  {t('cancel')}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

export { PlaylistEditor }
