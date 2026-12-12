import React, { useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useLang } from '../../shared/i18n/language.js'
import { CoverTint } from '../../shared/tracks/album-art.jsx'
import { useReducedMotion } from '../../shared/motion/use-motion-preference.js'
import { isFineHover } from '../../shared/motion/motion-lifecycle.js'
import { stackRoot } from '../../shared/ui/stack-root.js'
import { SoundCloudIcon } from '../../soundcloud/icons.jsx'
import { HomeGridSkeleton } from '../../shared/tracks/skeletons.jsx'

/* ── PlaylistCard ─────────────────────────────────────────────────────────── */
/* карточка плейлиста — скелет как у HomeCard: полоска-заголовок (владелец /
   название) + квадратная обложка + hover-оверлей с play. ✎ — только на своих
   плейлистах (SC не даёт редактировать чужие), трек-каунт — бейдж на обложке */
function PlaylistCard({ playlist, onOpen, onEdit }) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const t = useLang();
  const pl_edit_title = t('pl_edit');
  const cover = (
    <>
      <div className="cover-art-layer">
        {playlist.coverUrl
          ? <img data-cover-image="" src={playlist.coverUrl} loading="lazy" decoding="async"
              style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover',
                clipPath:'inset(0 round 0 0 16px 16px)', display:'block'}}
              onError={e => { e.currentTarget.hidden = true; }}/>
          : <img src="../assets/note.png" style={{width:24, height:24, filter:'brightness(0) invert(1)', opacity:0.13}}/>}
        <CoverTint/>
      </div>
      {/* трек-каунт бейдж */}
      <div style={{
        position:'absolute', left:7, bottom:7,
        display:'flex', alignItems:'center', gap:4,
        padding:'3px 8px', borderRadius:999,
        background:'rgba(0,0,0,0.45)', backdropFilter:'blur(4px)', WebkitBackdropFilter:'blur(4px)',
        fontSize: 'var(--fs-eyebrow)', fontWeight:600, color:'rgba(255,255,255,0.8)',
        fontVariantNumeric:'tabular-nums', pointerEvents:'none',
      }}>{playlist.trackCount}</div>
      {/* hover: затемнение + play (оверлей абсолютный на всю обложку, как HomeCard) */}
      <div className="home-card-overlay" style={{
        position:'absolute', inset:0, background:'rgba(0,0,0,0.32)',
        display:'flex', alignItems:'center', justifyContent:'center',
      }}>
        <div className="home-card-play" style={{
          width:46, height:46, borderRadius:'50%',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <svg width="26" height="26" fill="#fff" viewBox="0 0 24 24" style={{marginLeft:2}}><polygon points="6,4 20,12 6,20"/></svg>
        </div>
      </div>
      {playlist.isOwn && (
        <div className="home-card-like" style={{position:'absolute', right:6, bottom:6,
          width:26, height:26, display:'flex', alignItems:'center', justifyContent:'center'}}
          role="button" aria-label={pl_edit_title}
          onClick={e => { e.stopPropagation(); onEdit(playlist); }}>
          {/* ассет чёрный на прозрачном → инвертим в белый, как note.png.
              100x100 → 14px, object-fit:contain чтобы не обрезало наконечник */}
          <img src="../assets/edit.png" alt="" draggable="false"
            style={{width:14, height:14, objectFit:'contain', opacity:0.75,
              filter:'brightness(0) invert(1)', transition:'opacity 0.15s'}}
            onMouseEnter={e => e.currentTarget.style.opacity = '0.95'}
            onMouseLeave={e => e.currentTarget.style.opacity = '0.75'}/>
        </div>
      )}
    </>
  );
  return (
    <motion.div className="home-card" data-motion-spatial=""
      onClick={() => onOpen(playlist)}
      initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: !reduced && hovered ? 1.03 : 1 }}
      onPointerEnter={event => { if (isFineHover(event)) setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      exit={{ opacity: 0, scale: 0.88 }}
      transition={{ type:'spring', stiffness: 380, damping: 32, mass: 0.6 }}
      style={{borderRadius:16, cursor:'pointer'}}>
      <div style={{padding:'8px 8px 7px', background:'rgba(255,255,255,0.05)', borderRadius:'16px 16px 0 0'}}>
        <div style={{fontSize: 'var(--fs-xs)', opacity:0.3, overflow:'hidden', textOverflow:'ellipsis',
          whiteSpace:'nowrap', marginBottom:2}}>{playlist.ownerName}</div>
        <div style={{fontSize: 'var(--fs-sm)', fontWeight:500, opacity:0.88, overflow:'hidden',
          textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{playlist.title}</div>
      </div>
      <div style={{width:'100%', aspectRatio:'1', position:'relative', background:'#111116',
        borderRadius:'0 0 16px 16px', display:'flex', alignItems:'center', justifyContent:'center',
        overflow:'hidden'}}>
        {cover}
      </div>
    </motion.div>
  );
}

/* ── PlaylistsView ────────────────────────────────────────────────────────── */
/* вкладка плейлистов: лайкнутые + свои SC-плейлисты, сетка как в home.
   ✎ на карточке / «✎» в чипе сайдбара → редактор; клик → плеер с плейлистом */
function PlaylistsView({ visible, scAuth, playlists, loading, error, creating,
                         onOpen, onEdit, onCreate, onRetry, onLogin }) {
  const t = useLang();
  return (
    <div style={{
      ...stackRoot(visible),
    }}>
      <div className="scroll-thin scroll-home" style={{
        position:'absolute', top:0, left:0, right:10, bottom:0,
        overflowY:'auto', padding:'32px 4px 32px 36px',
      }}>
        {!scAuth ? (
          /* не залогинен — подсказка со входом */
          <div style={{
            display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
            minHeight:'calc(100vh - 180px)', gap:22, textAlign:'center',
          }}>
            <div style={{
              width:72, height:72, borderRadius:20,
              background:'rgba(255,255,255,0.035)',
              display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0,
            }}>
              <img src="../assets/playlists.png" style={{width:32, height:32, display:'block',
                filter:'brightness(0) invert(1)', opacity:0.4}}/>
            </div>
            <div style={{fontSize: 'var(--fs-md)', color:'rgba(255,255,255,0.32)', lineHeight:1.6, maxWidth:340}}>
              {t('pl_login_hint').split('\n').map((l,i) => <span key={i}>{l}{i===0 && <br/>}</span>)}
            </div>
            <button onClick={onLogin} style={{
              display:'flex', alignItems:'center', gap:8,
              background:'rgba(255,85,0,0.1)', border:'none', borderRadius:10,
              padding:'9px 18px', fontSize: 'var(--fs-md)', fontWeight:500,
              color:'rgba(255,130,60,0.85)', cursor:'pointer', fontFamily:'inherit',
              transition:'background 0.15s',
            }}
              onMouseEnter={e => { e.currentTarget.style.background='rgba(255,85,0,0.17)'; }}
              onMouseLeave={e => { e.currentTarget.style.background='rgba(255,85,0,0.1)'; }}>
              <SoundCloudIcon size={14} fill="rgba(255,130,60,0.9)"/>
              {t('login_sc')}
            </button>
          </div>
        ) : (
          <>
            <div style={{display:'flex', alignItems:'center', gap:16, marginBottom:24}}>
              <div style={{fontSize: 'var(--fs-sm)', fontWeight:500, color:'rgba(255,255,255,0.22)',
                letterSpacing:'0.06em', textTransform:'uppercase', flexShrink:0}}>
                {t('nav_playlists')}
              </div>
              {loading && <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.32)'}}>{t('loading_dots')}</div>}
              {!loading && playlists && playlists.length > 0 && (
                <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.16)'}}>{playlists.length}</div>
              )}
              {error && (
                <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,80,60,0.75)', maxWidth:320, lineHeight:1.5, wordBreak:'break-all'}}>
                  {t('load_failed')} — <span style={{cursor:'pointer', textDecoration:'underline'}}
                    onClick={onRetry}>{t('retry')}</span>
                </div>
              )}
              {/* создать плейлист */}
              <div onClick={() => !creating && onCreate()} role="button" aria-label={t('pl_new_title')} style={{
                marginLeft:'auto', width:28, height:28, borderRadius:9, flexShrink:0,
                display:'flex', alignItems:'center', justifyContent:'center',
                color:'rgba(255,255,255,0.35)', cursor:creating ? 'default' : 'pointer',
                background:'rgba(255,255,255,0.045)', transition:'background 0.15s, color 0.15s',
                opacity: creating ? 0.5 : 1,
              }}
                onMouseEnter={e => { if (!creating) { e.currentTarget.style.background='rgba(255,255,255,0.08)'; e.currentTarget.style.color='rgba(255,255,255,0.8)'; } }}
                onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.045)'; e.currentTarget.style.color='rgba(255,255,255,0.35)'; }}>
                {creating
                  ? <div style={{width:11, height:11, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                  : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>}
              </div>
            </div>
            {loading && (!playlists || playlists.length === 0) ? (
              <HomeGridSkeleton/>
            ) : playlists && playlists.length === 0 && !error ? (
              <div style={{
                display:'flex', alignItems:'center', justifyContent:'center',
                padding:'80px 20px', fontSize: 'var(--fs-md)', color:'rgba(255,255,255,0.32)', textAlign:'center',
              }}>{t('playlists_empty')}</div>
            ) : (
              <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(128px, 1fr))', gap:18}}>
                <AnimatePresence initial={false}>
                  {playlists && playlists.map(pl => (
                    <PlaylistCard key={pl.id} playlist={pl} onOpen={onOpen} onEdit={onEdit}/>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

export { PlaylistsView }
