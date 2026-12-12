import React, { useState } from 'react'
import { fmtCount, fmtYear, formatArtistDisplay, fmt } from '../../shared/tracks/format.js'
import { openTrackContext } from '../../shared/tracks/open-track-context.js'
import { CoverTint } from '../../shared/tracks/album-art.jsx'
import { squeezeScTitle, tidyScArtist } from '../../soundcloud/track-titles.js'
import { LikeHeart } from '../../shared/tracks/like-heart.jsx'
import { isFineHover } from '../../shared/motion/motion-lifecycle.js'

function SearchTrackRow({ track, isLiked, onLike, onClick, onCoverClick, onContextMenu, isLoading, isError, hideDividers, artHidden }) {
  const [hov, setHov] = useState(false);
  const [popKey, setPopKey] = useState(0);
  const lc = fmtCount(track.likesCount);
  const pc = fmtCount(track.playCount);
  const yr = fmtYear(track.releasedAt);
  return (
    <div onPointerEnter={e => { if (isFineHover(e)) setHov(true); }} onPointerLeave={()=>setHov(false)}
      onContextMenu={event => openTrackContext(event, track, onContextMenu)}
      /* Строка ничего не анимирует при появлении: список меняется целиком,
         и плавность делает один общий фейд контейнера (см. ArtistView /
         SearchView). Здесь только дешёвое приглушение недоступного трека —
         opacity, без пересчёта раскладки. */
      style={{
        display:'flex', alignItems:'center', gap:12, padding:'7px 0',
        borderBottom: hideDividers ? 'none' : '1px solid rgba(255,255,255,0.032)',
        overflow:'hidden',
        opacity: isError ? 0.55 : 1,
        transition: 'opacity 0.18s ease',
      }}>
      {/* data-sewer-art — точка старта общего AlbumArt, когда трек
          открывают в плеере из этой строки. */}
      <div data-sewer-art={track.id} onClick={e=>{e.stopPropagation(); if(!isLoading) onCoverClick();}} style={{
        width:44, height:44, borderRadius:8, flexShrink:0,
        background:'#111116', overflow:'hidden', position:'relative',
        cursor: isLoading ? 'default' : 'pointer',
        /* Пока общий AlbumArt летит к плееру, прячем исходную миниатюру,
           чтобы на экране оставалось только одно изображение. */
        opacity: artHidden ? 0 : 1, transition:'opacity 0.14s ease',
      }}>
        <div className="cover-art-layer">
          {track.coverUrl && <img data-cover-image="" src={track.coverUrl} loading="lazy" decoding="async" style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',clipPath:'inset(0 round 8px)',display:'block'}}
            onError={e=>{e.currentTarget.hidden = true}}/>}
          <CoverTint/>
        </div>
        {isLoading
          ? <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.55)',display:'flex',alignItems:'center',justifyContent:'center'}}>
              <div style={{width:14,height:14,border:'2px solid rgba(255,255,255,0.15)',borderTopColor:'rgba(255,255,255,0.6)',borderRadius:'50%',animation:'spin 0.75s linear infinite'}}/>
            </div>
          : <div style={{
              position:'absolute', inset:0, background:'rgba(0,0,0,0.5)',
              display:'flex', alignItems:'center', justifyContent:'center',
              opacity: hov ? 1 : 0, transition:'opacity 0.15s',
            }}>
              <svg width="13" height="13" fill="white" viewBox="0 0 24 24" style={{marginLeft:2}}><polygon points="5,3 19,12 5,21"/></svg>
            </div>
        }
      </div>
      {/* title + artist. строки чистим той же чисткой, что и запрос: в
          списке артиста треки приходят сырыми из api-v2, и «(archive)»,
          эмодзи-простыни и #хэштеги читались там как есть */}
      <div style={{flex:1, minWidth:0, cursor:'pointer'}} onClick={onClick}>
        <div style={{fontSize: 'var(--fs-md)', color:'rgba(255,255,255,0.86)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{squeezeScTitle(track.title) || track.title}</div>
        <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.3)', marginTop:2, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{formatArtistDisplay(tidyScArtist(track.artist))}</div>
      </div>
      {/* ── числа ─────────────────────────────────────────────────────────────
          Четыре колонки фиксированной ширины, дальше — сердце со счётчиком.

          Раньше лайк был пилюлей с заливкой и рамкой, а рядом стояли голые
          цифры. Пилюля была единственным элементом строки с обводкой, и на
          тёмном фоне читалась как кнопка в интерфейсе — при том, что
          лайкнуть трек можно и в самом плеере, и по правому клику. Убрали
          и рамку, и заливку: сердце теперь просто тише проступает при
          наведении, а состояние «лайкнуто» держит цвет акцента.

          Ширины фиксированные не для красоты: без них «1.2K» и «61.2K»
          давали колонке разную длину, и при вертикальной прокрутке счётчики
          прыгали влево-вправо друг относительно друга. Пустые ячейки
          держат заглушку той же ширины — иначе трек без прослушиваний
          сдвинул бы всё, что правее. */}
      <div style={{
        display:'flex', alignItems:'center', gap:15, flexShrink:0,
        opacity: hov ? 1 : 0.82, transition:'opacity 0.18s ease',
      }}>
        {/* прослушивания. при нуле fmtCount отдаёт null, и раньше ячейка
            просто исчезала — теперь иконка и тире остаются на месте,
            приглушённые, чтобы колонка не схлопывалась */}
        <div style={{
          display:'flex', alignItems:'center', justifyContent:'flex-end', gap:5,
          width:48, color:'rgba(255,255,255,0.34)',
        }}>
          <img src="../assets/vosproizvedenie.png" width="9" height="9"
            style={{display:'block', filter:'brightness(0) invert(1)',
              opacity: pc ? 0.55 : 0.22, flexShrink:0}}/>
          <span style={{
            fontSize: 'var(--fs-xs)', fontVariantNumeric:'tabular-nums',
            opacity: pc ? 1 : 0.28,
          }}>{pc || '—'}</span>
        </div>
        {/* год выхода. при отсутствии даты — пусто, а не тире: тире
            читалось бы как «нет данных» о треке, который тут может и не
            быть вовсе (акустика с чужого канала) */}
        <div style={{
          width:32, textAlign:'right', flexShrink:0,
          fontSize: 'var(--fs-xs)', fontVariantNumeric:'tabular-nums',
          color:'rgba(255,255,255,0.3)',
        }}>{yr || ''}</div>
        {/* длительность / недоступен. само слово «недоступен» убрано — в
            колонке шириной 34px оно не влезало */}
        <div style={{
          width:34, textAlign:'right', flexShrink:0,
          fontSize: 'var(--fs-xs)', fontVariantNumeric:'tabular-nums',
          color: isError ? 'rgba(255,80,80,0.7)' : 'rgba(255,255,255,0.34)',
        }}>{isError ? '—' : fmt(track.duration)}</div>
      </div>

      {/* like — сердце и число, без рамки. число прижато вправо, поэтому
          колонка лайков тоже не дёргается при смене разрядности */}
      {onLike && (
        <div onClick={e=>{e.stopPropagation(); if (!isLiked) setPopKey(k=>k+1); onLike();}}
          /* отступы по вертикали — минимальная зона нажатия: сердце 13px
             на тач-экране мелкая цель. по горизонтали место не растёт,
             ширина зафиксирована */
          style={{
            marginLeft:4, flexShrink:0,
            display:'flex', alignItems:'center', gap:6,
            width:58, justifyContent:'flex-end',
            padding:'6px 0', cursor:'pointer',
          }}>
          <div data-motion-spatial="" style={{
            display:'flex', alignItems:'center', justifyContent:'flex-end',
            width: lc ? 38 : 12, flexShrink:0,
            color: isLiked ? 'var(--accent)' : 'rgba(255,255,255,0.3)',
            transform: hov ? 'scale(1.12)' : 'scale(1)',
            transition:'transform 0.16s cubic-bezier(0.34,1.56,0.64,1), color 0.18s ease',
          }}>
            <LikeHeart key={popKey} liked={isLiked} size={13}
              className={popKey ? 'like-pop like-glow' : undefined}/>
          </div>
          <span style={{
            fontSize: 'var(--fs-xs)', fontVariantNumeric:'tabular-nums',
            color: isLiked ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.28)',
            transition:'color 0.18s ease',
          }}>{lc || '—'}</span>
        </div>
      )}
    </div>
  );
}

export { SearchTrackRow }
