import { motion, AnimatePresence } from 'framer-motion'
import React, { useRef, useState, useLayoutEffect, useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { useLang } from '../../shared/i18n/language.js'
import { CoverTint } from '../../shared/tracks/album-art.jsx'
import { QueueIcon } from '../queue/playback-queue.jsx'
import { reducedMotionNow } from '../../shared/motion/motion-preference.js'

/* варианты меню — В МОДУЛЬНОЙ ОБЛАСТИ, не внутри компонента.
   пересоздание объекта variants на каждом рендере заставляло Motion
   пере-резолвить варианты, и пункты заново проигрывали hidden→show:
   меню дёргалось всеми тремя кнопками при ЛЮБОМ обновлении state
   (setPlMembers сыплет по записи на каждый плейлист, пока едут чекбоксы) */
const MENU_VARIANTS = {
  hidden: { opacity: 0, scale: 0.92, y: -7 },
  show:   { opacity: 1, scale: 1, y: 0,
            transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1],
                          staggerChildren: 0.03, delayChildren: 0.06 } },
};
const itemVars = {
  hidden: { opacity: 0, y: -5 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] } },
};
const itemStyle = {
  display:'flex', alignItems:'center', gap:10,
  padding:'7px 11px', borderRadius:7,
  fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.86)',
  cursor:'pointer', transition:'background 0.12s', userSelect:'none',
};
const itemHover = {
  onMouseEnter: e => e.currentTarget.style.background='rgba(255,255,255,0.07)',
  onMouseLeave: e => e.currentTarget.style.background='transparent',
};

/* Item и PlCheck — ТОЖЕ в модульной области. объявленные внутри
   TrackContextMenu они получали новый тип на каждом рендере, и React
   пересоздавал их поддеревья: Motion проигрывал hidden→show заново, и при
   любом обновлении state (setPlMembers едет по плейлистам) первые две
   кнопки меню дёргались. третья кнопка инлайном — не дёргалась, по этому
   и вычислили причину */
function Item({ label, icon, disabled, onClick, onClose, keyboard }) {
  const Element = keyboard ? motion.button : motion.div;
  return (
    <Element variants={itemVars} data-motion-spatial="" onClick={disabled ? null : () => { onClick?.(); onClose(); }}
      style={{ ...itemStyle, color: disabled ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.86)', cursor: disabled ? 'default' : 'pointer' }}
      {...(keyboard ? { type:'button', className:'queue-menu-item', disabled } : {})}
      {...(disabled ? {} : itemHover)}>
      <span style={{display:'flex', alignItems:'center', justifyContent:'center', width:14, opacity:0.7}}>{icon}</span>
      <span>{label}</span>
    </Element>
  );
}

/* чекбокс строки пикера: state = true | false | 'loading' (спиннер, пока едет
   состав), busy = по этой строке идёт запись */
function PlCheck({ state, busy }) {
  if (busy)
    return <div style={{width:13, height:13, flexShrink:0, border:'1.5px solid rgba(255,255,255,0.2)',
      borderTopColor:'rgba(255,255,255,0.65)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>;
  if (state === 'loading')
    return <div style={{width:14, height:14, flexShrink:0, border:'1.5px solid rgba(255,255,255,0.12)',
      borderTopColor:'rgba(255,255,255,0.34)', borderRadius:'50%', animation:'spin 0.9s linear infinite'}}/>;
  const on = state === true;
  return (
    <motion.span
      animate={{
        backgroundColor: on ? 'rgba(var(--accent-rgb), 0.9)' : 'rgba(255,255,255,0)',
        borderColor:     on ? 'rgba(var(--accent-rgb), 0.9)' : 'rgba(255,255,255,0.22)',
      }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      style={{
        width:14, height:14, flexShrink:0, borderRadius:4, border:'1.5px solid',
        display:'flex', alignItems:'center', justifyContent:'center',
      }}>
      <motion.svg data-motion-spatial="" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#0a0a0c"
        strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"
        initial={false}
        animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0 }}
        transition={{ type:'spring', stiffness: 620, damping: 26, mass: 0.5 }}>
        <polyline points="20 6 9 17 4 12"/>
      </motion.svg>
    </motion.span>
  );
}

/* ── TrackContextMenu ────────────────────────────────────────────────────── */
/* меню ПКМ по треку: копировать ссылку / станция / добавить в плейлист.
   вход — spring + каскад пунктов (лёгкий mac-стиль), «добавить» раскрывает
   сабменю-пикер со своими плейлистами, где чекбокс = трек внутри плейлиста
   (клик снимает/кладёт, повторно добавить нельзя) */
function TrackContextMenu({ menu, onClose, onCopyLink, onStartStation, canAddPl, onDownload, onQueueTrack,
  playlists, playlistsLoading, onEnsurePlaylists, plMembers, onEnsureMembers,
  onToggleInPlaylist, onCreateWithTrack }) {
  const SUB_W = 262; /* ширины хватает чекбоксу + обложке + названию + счётчику */

  const ref = useRef(null);
  const subRef = useRef(null);
  const [pos, setPos] = useState({ x: menu.x, y: menu.y });
  const [plOpen, setPlOpen]   = useState(false);
  const [subPos, setSubPos]   = useState(null); /* {x, y, dir} — dir: 1 справа / -1 слева */
  const [busyId, setBusyId]   = useState(null); /* id плейлиста | 'new' */
  const [doneNew, setDoneNew] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const PAD = 8;
    let x = menu.x;
    let y = menu.y;
    if (x + w > window.innerWidth - PAD)  x = window.innerWidth  - w - PAD;
    if (y + h > window.innerHeight - PAD) y = window.innerHeight - h - PAD;
    if (x < PAD) x = PAD;
    if (y < PAD) y = PAD;
    setPos({ x, y });
    setPlOpen(false); setSubPos(null); setBusyId(null); setDoneNew(false);
    if (menu.focusFrom) el.querySelector('.queue-menu-item')?.focus({ preventScroll: true });
  }, [menu.x, menu.y, menu.focusFrom]);

  /* позиция сабменю: у правого края меню, при нехватке места — слева.
     сабменю — сосед меню в портале (не потомок): backdrop-filter меню иначе
     сделал бы его containing block для position:fixed */
  const placeSub = useCallback(() => {
    const mEl = ref.current, sEl = subRef.current;
    if (!mEl || !sEl) return;
    const m = mEl.getBoundingClientRect();
    const sH = sEl.offsetHeight; /* без transform — сабменю входит со scale */
    const PAD = 8;
    let dir = 1, x = m.right + 8;
    if (x + SUB_W > window.innerWidth - PAD) { dir = -1; x = m.left - SUB_W - 8; }
    if (x < PAD) { dir = 1; x = Math.min(m.right + 8, window.innerWidth - SUB_W - PAD); }
    let y = Math.min(m.top, window.innerHeight - sH - PAD);
    if (y < PAD) y = PAD;
    setSubPos(prev => (prev && prev.x === x && prev.y === y && prev.dir === dir) ? prev : { x, y, dir });
  }, []);

  useLayoutEffect(() => { if (plOpen) placeSub(); }, [plOpen, playlists, playlistsLoading, placeSub]);

  /* ресайз окна — пересчитать, пока сабменю открыто */
  useEffect(() => {
    if (!plOpen) return;
    window.addEventListener('resize', placeSub);
    return () => window.removeEventListener('resize', placeSub);
  }, [plOpen, placeSub]);

  /* пикер открыт → тянем список плейлистов и состав каждого (для чекбоксов).
     оба запроса ленивые и кешируются в App, повторно не летят */
  useEffect(() => {
    if (!plOpen) return;
    onEnsurePlaylists?.();
    onEnsureMembers?.(playlists);
  }, [plOpen, playlists]);

  useEffect(() => {
    /* сабменю — сосед меню в портале, клик/скролл внутри него тоже «свои» */
    const inside = e => {
      if (ref.current && ref.current.contains(e.target)) return true;
      if (subRef.current && subRef.current.contains(e.target)) return true;
      return false;
    };
    const onDown = (e) => {
      if (inside(e)) return;
      onClose();
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (plOpen) { setPlOpen(false); setSubPos(null); } else onClose();
    };
    const onScroll = (e) => {
      /* скролл внутри самого пикера плейлистов не закрывает меню */
      if (inside(e)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onScroll, { passive: true });
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onScroll);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose, plOpen]);

  const t = useLang();
  const canCopy = !!menu.track.permalinkUrl;
  /* качать можно любой SC-трек со звуком: progressive даёт mp3, hls
     собирается из сегментов в m4a. локальный файл уже на диске — его не качаем.
     раньше здесь стояло только streamUrl, а у большинства треков SC отдаёт
     один hls — и пункт «Скачать» не показывался вообще */
  const canDownload = !!(menu.track.streamUrl || menu.track.hlsUrl);
  const own = (playlists || []).filter(p => p.isOwn);

  /* tri-state чекбокса: 'loading' — состав РЕАЛЬНО в полёте; true/false —
     известно. всё остальное (нет записи, запрос упал) = false: раньше такие
     случаи тоже отдавали 'loading' и строка залипала со спиннером навсегда,
     а клик по loading был заблокирован — добавление становилось невозможно */
  const inState = pl => {
    const e = plMembers?.[pl.id];
    if (!e) return false;
    if (e.pending) return 'loading';
    if (e.ids instanceof Set) return e.ids.has(menu.track.id);
    return false;
  };

  const toggleTrack = async pl => {
    if (busyId) return;
    /* 'loading' НЕ блокирует клик: handleAddToPlaylist и так делает свежий GET
       и вернёт 'exists' без PUT, так что дубль невозможен даже по незнанию */
    const isIn = inState(pl) === true;
    setBusyId(pl.id);
    await onToggleInPlaylist?.(menu.track, pl, isIn);
    setBusyId(null);
    /* меню НЕ закрываем: чекбокс снимается/ставится, можно править сразу
       несколько плейлистов подряд — это и есть смысл чекбоксов */
  };
  const createWith = async () => {
    if (busyId || doneNew) return;
    setBusyId('new');
    const r = await onCreateWithTrack?.(menu.track);
    setBusyId(null);
    if (r === 'created' || r === true) {
      setDoneNew(true);
      setTimeout(onClose, 640);
    }
  };

  return createPortal(
    <>
    <motion.div ref={ref} data-motion-spatial=""
      /* вход и каскад пунктов — на ОДНОМ элементе, на корне, и варианты
         вынесены в MENU_VARIANTS (модуль): инлайновый объект пересоздавался
         каждый рендер и пункты переанимировались на любое обновление state.
         раньше вход был размазан ещё и по двум элементам: у корня
         opacity: pos.ready?1:0 в style (обычный CSS, не Motion — переключался
         мгновенно), а scale/y жили на вложенном контейнере, который ещё и
         масштабировался от центра, а не от курсора */
      variants={MENU_VARIANTS}
      initial="hidden" animate="show"
      /* exit только на корне: у вложенного он заставлял AnimatePresence ждать
         его пружину и держать панель на экране после закрытия ~0.4с */
      exit={{ opacity: 0, scale: 0.96, y: -2, transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] } }}
      style={{
        position:'fixed', left: pos.x, top: pos.y,
        transformOrigin: 'top left',
        minWidth: 208,
        background:'var(--popup-background)',
        border:'1px solid var(--popup-border, rgba(255,255,255,0.035))',
        borderRadius:11, padding:4,
        boxShadow:'0 10px 28px rgba(0,0,0,0.42), 0 1px 4px rgba(0,0,0,0.22)',
        zIndex: 9998,
      }}>
      <div style={{ display:'flex', flexDirection:'column' }}>
      {onQueueTrack && <>
        <Item keyboard label={t('queue_next')} onClose={onClose}
          onClick={() => onQueueTrack(menu.track, true)} icon={<QueueIcon name="next" size={14}/>}/>
        <Item keyboard label={t('queue_add')} onClose={onClose}
          onClick={() => onQueueTrack(menu.track, false)} icon={<QueueIcon name="add" size={14}/>}/>
      </>}
      {/* «Скачать» ВМЕСТО «Скопировать ссылку» — по решению пользователя.
          canDownload=false, когда качать нечем: локальный файл или трек,
          у которого SC отдал только hls. тогда остаётся ссылка, а не
          заведомо мёртвый пункт. */}
      {canDownload ? (
        <Item label={t('dl_save')} onClose={onClose}
          onClick={() => onDownload?.(menu.track)}
          icon={
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
          }/>
      ) : (
        <Item label={t('copy_link')} disabled={!canCopy} onClose={onClose}
          onClick={() => onCopyLink(menu.track)}
          icon={
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
            </svg>
          }/>
      )}
      <Item label={t('start_station')} disabled={!menu.track.id || !onStartStation} onClose={onClose}
        onClick={() => onStartStation(menu.track)}
        icon={
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="2"/>
            <path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M20.49 4a10 10 0 0 1 0 16M3.51 20a10 10 0 0 1 0-16"/>
          </svg>
        }/>
      {canAddPl && (
        <motion.div variants={itemVars} data-motion-spatial=""
          onClick={() => setPlOpen(v => !v)}
          style={itemStyle} {...itemHover}>
          <span style={{display:'flex', alignItems:'center', justifyContent:'center', width:14, opacity:0.7}}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18V5l12-2v13"/>
              <circle cx="6" cy="18.5" r="3"/><circle cx="18" cy="16.5" r="3"/>
            </svg>
          </span>
          <span>{t('add_to_pl')}</span>
          <motion.span data-motion-rotation={plOpen ? 'open' : 'closed'} animate={{ rotate: plOpen ? 90 : 0 }} transition={{ duration: reducedMotionNow() ? 0 : 0.18, ease:'easeOut' }}
            style={{marginLeft:'auto', display:'flex', color:'rgba(255,255,255,0.3)'}}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </motion.span>
        </motion.div>
      )}
      </div>
    </motion.div>

      {/* Пикер плейлистов имеет свои координаты и анимацию в общем портале. */}
      <AnimatePresence>
        {plOpen && (
          <motion.div key="plPicker" ref={subRef}
            initial={{ opacity: 0, x: subPos ? (subPos.dir > 0 ? -6 : 6) : -6 }}
            animate={{ opacity: subPos ? 1 : 0, x: 0 }}
            data-motion-spatial=""
            exit={{ opacity: 0, x: subPos ? (subPos.dir > 0 ? -4 : 4) : -4, transition: { duration: 0.12, ease: [0.22, 1, 0.36, 1] } }}
            transition={{ type:'spring', stiffness: 560, damping: 36, mass: 0.5 }}
            style={{
              position:'fixed', left: subPos?.x ?? -9999, top: subPos?.y ?? -9999,
              width: SUB_W,
              background:'var(--popup-background)',
              border:'1px solid var(--popup-border, rgba(255,255,255,0.035))',
              borderRadius:11, padding:4,
              boxShadow:'0 10px 28px rgba(0,0,0,0.42), 0 1px 4px rgba(0,0,0,0.22)',
              zIndex: 9998,
            }}>
            <div style={{padding:'5px 9px 6px', fontSize: 'var(--fs-eyebrow)', letterSpacing:'0.13em',
              textTransform:'uppercase', color:'rgba(255,255,255,0.34)', fontWeight:600,
              overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
              {t('add_to_pl')}
            </div>
            {/* создать новый с этим треком */}
            <div onClick={doneNew ? undefined : createWith}
              style={{...itemStyle, padding:'7px 9px', color:'rgba(255,255,255,0.72)',
                cursor: (busyId || doneNew) ? 'default' : 'pointer'}} {...((busyId || doneNew) ? {} : itemHover)}>
              <span style={{display:'flex', alignItems:'center', justifyContent:'center', width:14}}>
                {busyId === 'new'
                  ? <div style={{width:11, height:11, border:'1.5px solid rgba(255,255,255,0.2)', borderTopColor:'rgba(255,255,255,0.65)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                  : doneNew
                    ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>}
              </span>
              <span>{t('add_pl_new')}</span>
            </div>
            <div style={{height:1, background:'rgba(255,255,255,0.055)', margin:'3px 6px 4px'}}/>
            {/* список / скелетоны / ошибка */}
            {playlistsLoading && !playlists ? (
              <div style={{padding:'2px 5px 6px'}}>
                {[0,1,2].map(i => (
                  <div key={i} className="skel" style={{height:30, borderRadius:8, marginBottom:5, ['--skel-delay']: `${i * 0.12}s`}}/>
                ))}
              </div>
            ) : playlists === null ? (
              <div style={{padding:'8px 9px 10px', fontSize: 'var(--fs-xs)', color:'rgba(255,80,60,0.75)', display:'flex', alignItems:'center', justifyContent:'space-between', gap:8}}>
                {t('pl_list_err')}
                <div onClick={() => onEnsurePlaylists?.(true)} style={{
                  fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.55)', cursor:'pointer', padding:'2px 9px',
                  borderRadius:999, border:'1px solid rgba(255,255,255,0.08)', userSelect:'none'}}>
                  ⟳ {t('retry')}
                </div>
              </div>
            ) : own.length === 0 ? null : (
              <div className="scroll-thin" style={{maxHeight:246, overflowY:'auto', padding:'1px 1px 3px'}}>
                {own.map(pl => {
                  const on = inState(pl) === true;
                  const busy = busyId === pl.id;
                  const dis = !!busyId;   /* loading не блокирует — см. toggleTrack */
                  return (
                    <div key={pl.id} onClick={dis ? undefined : () => toggleTrack(pl)}
                      role="button" aria-label={`${pl.title} · ${on ? t('pl_in') : t('pl_out')}`}
                      style={{...itemStyle, padding:'6px 8px', gap:8,
                        background: on ? 'rgba(var(--accent-rgb),0.08)' : 'transparent',
                        cursor: dis ? 'default' : 'pointer'}}
                      {...(dis ? {} : itemHover)}>
                      <PlCheck state={inState(pl)} busy={busy}/>
                      <div style={{width:26, height:26, borderRadius:6, flexShrink:0, background:'#111116', overflow:'hidden', position:'relative'}}>
                        <div className="cover-art-layer">
                          {pl.coverUrl
                            ? <img data-cover-image="" src={pl.coverUrl} loading="lazy" style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', clipPath:'inset(0 round 6px)'}}/>
                            : <img src="../assets/note.png" style={{width:9, height:9, filter:'brightness(0) invert(1)', opacity:0.2, position:'absolute', inset:0, margin:'auto'}}/>}
                          <CoverTint/>
                        </div>
                      </div>
                      <div style={{flex:1, minWidth:0, fontSize: 'var(--fs-sm)', fontWeight:500,
                        color: on ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.82)',
                        overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                        {pl.title}
                      </div>
                      <span style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.28)', fontVariantNumeric:'tabular-nums', flexShrink:0}}>
                        {pl.trackCount ?? '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
}

export { TrackContextMenu }
