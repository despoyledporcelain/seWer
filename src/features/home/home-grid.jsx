import React, { useCallback, useState, useRef, useEffect } from 'react'
import { openTrackContext } from '../../shared/tracks/open-track-context.js'
import { formatArtistDisplay } from '../../shared/tracks/format.js'
import { CoverTint } from '../../shared/tracks/album-art.jsx'
import { LikeHeart } from '../../shared/tracks/like-heart.jsx'
import { useTrackCover } from '../../shared/tracks/track-artwork.js'

/* ── HomeCard ────────────────────────────────────────────────────────────── */
// Загружаем обложки немного заранее с обеих сторон области прокрутки.
// За пределами этого запаса браузер может освободить изображения.
const homeArtworkListeners = new WeakMap();
const homeArtworkObservers = new WeakMap();

const HomeCard = React.memo(function HomeCard({ track, onSelect, onContextMenu, artHidden, showArtwork, isLiked, onLike, coverRadius = '3%' }) {
  const handleClick = useCallback(() => onSelect(track), [onSelect, track]);
  const [popKey, setPopKey] = useState(0);
  const [artNearViewport, setArtNearViewport] = useState(false);
  const artworkNode = useRef(null);
  const cover = useTrackCover(track, showArtwork && artNearViewport);
  const hasArtwork = !!cover;
  useEffect(() => {
    const node = artworkNode.current;
    const root = node?.closest('.scroll-home');
    if (!root) return;
    let observer = homeArtworkObservers.get(root);
    if (!observer) {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) homeArtworkListeners.get(entry.target)?.(entry.isIntersecting);
      }, { root, rootMargin: '350px 0px' });
      homeArtworkObservers.set(root, observer);
    }
    homeArtworkListeners.set(node, setArtNearViewport);
    observer.observe(node);
    return () => {
      observer.unobserve(node);
      homeArtworkListeners.delete(node);
    };
  }, []);
  const showDetails = showArtwork && artNearViewport;
  return (
    /* Появление — css-анимацией, а не framer: в библиотеке сотни карточек, и
       при поиске список пересобирается на каждую букву. `initial/animate/exit`
       на каждой карточке означали сотни одновременных пружин (а exit ещё и
       держал удалённые карточки в DOM) — именно это и лагало.
       css-анимация считается один раз и не тянет js на кадр; появляются только
       реально новые карточки, оставшиеся не перезапускаются. Задержка каскада
       живёт в css по nth-child — так проп index не нужен, и memo не ломается
       на каждом изменении фильтра. Возврат из плеера переключает отдельный
       opacity-keyframe, чтобы сетка проявлялась волной без сдвига слота обложки. */
    <div className="home-card home-card-anim" onClick={handleClick}
      onContextMenu={event => openTrackContext(event, track, onContextMenu)}
      style={{ borderRadius:16, cursor:'pointer' }}>
      <div style={{
        padding:'8px 8px 7px', textAlign:'center',
        background:'rgba(255,255,255,0.05)',
        borderRadius:'16px 16px 0 0',
      }}>
        <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.3)', marginBottom:2,
          whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'}}>{formatArtistDisplay(track.artist)}</div>
        <div style={{fontSize: 'var(--fs-sm)', fontWeight:500, color:'rgba(255,255,255,0.88)',
          whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'}}>{track.title}</div>
      </div>
      <div ref={artworkNode} data-sewer-art={track.id} style={{
        opacity: artHidden ? 0 : 1,
        width:'100%', aspectRatio:'1', position:'relative',
        background:'#111116',
        borderRadius:`0 0 ${coverRadius} ${coverRadius}`, overflow:'hidden',
        display:'flex', alignItems:'center', justifyContent:'center',
      }}>
        <div className="cover-art-layer">
          {hasArtwork ? (showDetails &&
            <img data-cover-image="" key={cover} src={cover} decoding="async" style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',clipPath:`inset(0 round 0 0 ${coverRadius} ${coverRadius})`,display:'block'}}
              onError={e=>{e.currentTarget.hidden = true}}/>
          ) : showDetails && (
            <img src="../assets/note.png" style={{width:24,height:24,filter:'brightness(0) invert(1)',opacity:0.13}}/>
          )}
          {showDetails && <CoverTint/>}
        </div>
        {showDetails && <>
        <div className="home-card-overlay" style={{
          position:'absolute', inset:0, background:'rgba(0,0,0,0.32)',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <div className="home-card-play" style={{
            width:46, height:46, borderRadius:'50%',
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>
            <svg width="26" height="26" fill="#fff" viewBox="0 0 24 24" style={{marginLeft:3}}><polygon points="6,4 20,12 6,20"/></svg>
          </div>
        </div></>}
        {onLike && showDetails && (
          <div className="home-card-like" onClick={e=>{ e.stopPropagation(); if (!isLiked) setPopKey(k=>k+1); onLike(track); }} style={{
            position:'absolute', right:7, bottom:7, zIndex:2,
            background:'rgba(0,0,0,0.60)', borderRadius:'50%',
            width:26, height:26, display:'flex', alignItems:'center', justifyContent:'center',
            color: isLiked ? 'var(--accent)' : 'rgba(255,255,255,0.75)',
          }}>
            <LikeHeart key={popKey} liked={isLiked} size={13}
              className={popKey ? 'like-pop like-glow' : undefined}/>
          </div>
        )}
      </div>
    </div>
  );
});

/* Сетка главного экрана — ОТДЕЛЬНЫЙ мемоизированный компонент.
   🚨 инлайн она была причиной ~150ms блокировки на КАЖДЫЙ клик (INP 264ms).
   список лайков — это сотни карточек, и каждое состояние App (клик по треку,
   смена тома, открытие меню) пересоздавало их элементы заново: React
   проходил по всем, плюс `AnimatePresence` со `PresenceChild` на каждой
   карточке (хук на карточку) — всё это заново на каждый рендер App.
   теперь список/лайки/коллбеки стабильны (useMemo/useCallback), а
   artHidden приходит ПРИМИТИВАМИ (heroId/reverseId), а не выражением с
   замыканием — иначе React.memo сравнивал бы по ссылке на новый объект
   и пропускал бы всегда. Мемоизация работает только когда ВСЕ пропы
   стабильны: список, Set лайков, три коллбека и два примитива. */
const HomeGrid = React.memo(function HomeGrid({ list, visible, likedIds, onLike, onSelect, onContextMenu, heroId, reverseId, returnKey = 0, coverRadius = '3%' }) {
  const [keepArtwork, setKeepArtwork] = useState(visible);
  useEffect(() => {
    if (visible) {
      setKeepArtwork(true);
      return;
    }
    // Обложки остаются на месте до конца затухания главной страницы.
    const timer = setTimeout(() => setKeepArtwork(false), 320);
    return () => clearTimeout(timer);
  }, [visible]);
  return (
    <div className={returnKey ? `home-grid-return-${returnKey % 2 ? 'a' : 'b'}` : undefined}
      style={{display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(128px, 1fr))', gap:18}}>
      {list.map(t => (
        <HomeCard key={t.id} track={t}
          onSelect={onSelect} onContextMenu={onContextMenu}
          coverRadius={coverRadius}
          showArtwork={visible || keepArtwork}
          artHidden={(reverseId != null && t.id === reverseId) || (heroId != null && t.id === heroId)}
          isLiked={likedIds ? likedIds.has(t.id) : false}
          onLike={onLike}/>
      ))}
    </div>
  );
});

export { HomeGrid }
