import React, { useRef, useState, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { useLang } from '../shared/i18n/language.js'
import MotionIcon from '../shared/ui/motion-icon.jsx'
import { SettingsNavIcon } from '../features/settings/settings-nav-icon.jsx'
import { DiscoveryIcon } from '../features/discovery/discovery.jsx'
import { MiniPlayer } from '../features/player/mini-player.jsx'

/* ── NavIcon ─────────────────────────────────────────────────────────────── */
function NavIcon({ icon, label, active, onClick, noActiveBg=false }) {
  return (
    <button type="button" className="topbar-nav-button" onClick={onClick} aria-label={label} aria-current={active ? 'page' : undefined}
      data-active={active} data-active-fill={active && !noActiveBg}>
      <span className="topbar-nav-icon" aria-hidden="true">{icon}</span>
    </button>
  );
}

/* ── TopBar ──────────────────────────────────────────────────────────────── */
/* навигация в тайтлбаре: слева настройки→главная→миниплеер, по центру
   (абсолютно на окно) сегмент Плейлисты|Треки|Плеер|Поиск с горизонтальным
   пиллом, справа комнаты и collapse библиотеки (только в плеере). рендерится порталами в
   #topbar-slot и #titlebar (тайтлбар — статический html вне react-root) */
function TopBar({ navActive, onNav, libCollapsed, librarySide, onToggleLib, inPlayer, hideMiniPlayer,
  hideHistory, hidePlaylists, hideParty,
  track, hasTrack, isPlaying, onPrev, onTogglePlayback, onNext, partyOpen, partyActive, onToggleParty, partyTriggerRef, partyLocked }) {
  const t = useLang();
  const showMiniPlayer = hasTrack && !inPlayer && !hideMiniPlayer;
  const navIcon = name => <MotionIcon name={`topbar/${name}`} size="var(--topbar-icon-size)"/>;
  const NAV = [
    { id:"playlists", label:t('nav_playlists'), icon: navIcon('playlists') },
    { id:"home",    label:t('nav_tracks'),  icon: navIcon('tracks')  },
    { id:"library", label:t('nav_player'),  icon: navIcon('player') },
    { id:"search",  label:t('nav_search'),  icon: navIcon('search')  },
    { id:"history", label:t('nav_history'), icon:navIcon('history') },
  ];

  const navRefs = useRef({});
  const navWrapRef = useRef(null);
  const [pillRect, setPillRect] = useState({ left: 0, width: 0, visible: false });
   /* вкладка «Плеер» стоит ровно по центру окна: сегмент смещается так,
      чтобы центр library-кнопки попал на 50% ширины (по две вкладки с краёв) */
  const [navShift, setNavShift] = useState(0);

  useLayoutEffect(() => {
    const el = navRefs.current[navActive];
    if (!el) {
      setPillRect(p => ({ ...p, visible: false }));
      return;
    }
    setPillRect({ left: el.offsetLeft, width: el.offsetWidth, visible: true });
  }, [navActive, hideHistory, hidePlaylists]);

  useLayoutEffect(() => {
    const bar = document.getElementById('titlebar');
    const measure = () => {
      const wrap = navWrapRef.current, el = navRefs.current['library'];
      if (!wrap || !el || !bar) return;
      const playerCenter = el.offsetLeft + el.offsetWidth / 2;
      setNavShift(wrap.offsetWidth / 2 - playerCenter);
      /* Reserve the actual space BEFORE navigation. Covers and text collapse
         inside this lane, so playback controls cannot push the middle tabs. */
      bar.style.setProperty('--topbar-left-width', `${Math.max(0, bar.clientWidth / 2 - playerCenter - 10)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (bar) observer.observe(bar);
    if (navWrapRef.current) observer.observe(navWrapRef.current);
    return () => { observer.disconnect(); bar?.style.removeProperty('--topbar-left-width'); };
  }, []);

  const slot = document.getElementById('topbar-slot');
  const visual = document.getElementById('topbar-visual');
  if (!slot || !visual) return null;

  /* Центрированный сегмент движется вместе с визуальным слоем шапки. */
  const nav = (
    <div className="topbar-tabs" ref={navWrapRef} style={{transform:`translateX(${navShift}px)`}}>
      <div className="topbar-selection" aria-hidden="true" data-motion-position="" style={{
        position:'absolute', top:0, bottom:0, left:0,
        width: pillRect.width,
        transform:`translateX(${pillRect.left}px)`,
        opacity: pillRect.visible ? 1 : 0,
        transition:'transform 0.34s cubic-bezier(0.45,0,0.55,1), opacity 0.18s ease',
        pointerEvents:'none', zIndex:0,
      }}/>
      {NAV.filter(n => !(n.id === 'history' && hideHistory) && !(n.id === 'playlists' && hidePlaylists)).map(n => (
        <div className="topbar-box" key={n.id} ref={el => navRefs.current[n.id] = el} style={{position:'relative', zIndex:1}}>
          <NavIcon icon={n.icon} label={n.label} active={navActive===n.id} onClick={()=>onNav(n.id)} noActiveBg={true}/>
        </div>
      ))}
    </div>
  );

  return (
    <>
      {createPortal(
        <div style={{display:'flex', alignItems:'center', width:'100%', height:'100%'}}>
          {/* миниплеер остаётся на месте и при паузе; навигация не смещается */}
          <div className="topbar-left">
            <div className="topbar-box">
              <NavIcon label={t('nav_settings')} active={navActive==='settings'} onClick={()=>onNav('settings')}
                icon={<SettingsNavIcon name="system"/>}/>
            </div>
            <div className="topbar-box">
              <NavIcon label={t('nav_discovery')} active={navActive==='discovery'} onClick={()=>onNav('discovery')}
                icon={<DiscoveryIcon/>}/>
            </div>
            <MiniPlayer visible={showMiniPlayer} track={track} isPlaying={isPlaying} transportLocked={partyLocked}
              onPrev={onPrev} onToggle={onTogglePlayback} onNext={onNext} onOpen={()=>onNav('library')}
              labels={{ player:t('mini_player'), previous:t('playback_previous'), next:t('playback_next'),
                play:t('playback_play'), pause:t('playback_pause'), untitled:t('track_untitled'),
                openPlayer:t('mini_player_open') }}/>
          </div>

          {/* комнаты перед collapse списка и системными кнопками, во всех разделах */}
          <div className="topbar-right" data-in-player={inPlayer}>
            {!hideParty && <div className="topbar-box topbar-party-slot">
              <button type="button" className="party-trigger" ref={partyTriggerRef} onClick={onToggleParty}
                aria-label={t('nav_party')} aria-expanded={!!partyOpen}
                aria-controls="listening-party-stage" data-room={partyActive ? 'true' : 'false'}>
                <MotionIcon name="topbar/party" size="var(--topbar-icon-size)"/>
              </button>
            </div>}
            <div className="topbar-box topbar-sidebar-slot" data-visible={inPlayer}>
              <button type="button" className="topbar-sidebar-toggle"
                onClick={onToggleLib} disabled={!inPlayer}
                aria-label={t(libCollapsed ? 'show_player_sidebar' : 'hide_player_sidebar')}
                id="player-library-toggle" aria-controls="player-library-panel" aria-expanded={!libCollapsed} data-side={librarySide}>
                <MotionIcon name="topbar/sidebar-toggle" size={16}/>
              </button>
            </div>
          </div>
        </div>, slot)}
      {createPortal(nav, visual)}
    </>
  );
}

export { TopBar }
