import React, { useRef, useLayoutEffect } from 'react'
import { motion } from 'framer-motion'
import { useReducedMotion } from '../../shared/motion/use-motion-preference.js'
import { createFeedbackMotion } from '../../shared/motion/motion-lifecycle.js'
import { useLang } from '../../shared/i18n/language.js'
import MotionIcon from '../../shared/ui/motion-icon.jsx'

function TransportButton({ onClick, children, active, kind, size = 52, disabled = false, concealed = false, title }) {
  const reduced = useReducedMotion();
  return (
    <button type="button" className="player-transport-button" data-control={kind}
      data-party-motion="control"
      onClick={onClick} disabled={disabled} aria-label={title} aria-pressed={active} aria-hidden={concealed || undefined}
      data-reduced-motion={reduced} style={{ width:size, height:size }}>
      <span className="player-transport-icon">{children}</span>
    </button>
  );
}

/* ── PlayBtn ─────────────────────────────────────────────────────────────── */
function PlayBtn({ isPlaying, onToggle, trackKey = null, disabled = false, title }) {
  const reduced = useReducedMotion();
  const pulseRef = useRef(null);
  const pulseMotionRef = useRef(null);
  const lastTrack = useRef(trackKey);
  // Both silhouettes use the same curve sequence so a second click can reverse the morph in place.
  const playShape = 'M 12 6.8 Q 9 5 9 8.4 L 9 23.6 Q 9 27 12 25.2 L 17.5 22 Q 17.5 22 17.5 21.5 L 17.5 10.5 Q 17.5 10 17.5 10 Z M 16.5 9.4 Q 16.5 9.4 16.5 10 L 16.5 22 Q 16.5 22.6 16.5 22.6 L 25.3 17.5 Q 28 16 25.3 14.5 L 17 9.7 Q 16.5 9.4 16.5 9.4 Z';
  const pauseShape = 'M 10.5 6.5 Q 8.5 6.5 8.5 8.5 L 8.5 23.5 Q 8.5 25.5 10.5 25.5 L 12.5 25.5 Q 14.5 25.5 14.5 23.5 L 14.5 8.5 Q 14.5 6.5 12.5 6.5 Z M 19.5 6.5 Q 17.5 6.5 17.5 8.5 L 17.5 23.5 Q 17.5 25.5 19.5 25.5 L 21.5 25.5 Q 23.5 25.5 23.5 23.5 L 23.5 8.5 Q 23.5 6.5 21.5 6.5 Z';
  const shape = isPlaying ? pauseShape : playShape;

  useLayoutEffect(() => {
    pulseMotionRef.current = createFeedbackMotion(pulseRef.current);
    return () => pulseMotionRef.current.cancel();
  }, []);

  useLayoutEffect(() => {
    if (reduced || disabled) pulseMotionRef.current.cancel();
    if (lastTrack.current === trackKey) return;
    lastTrack.current = trackKey;
    if (trackKey != null && !disabled) pulseMotionRef.current.pulse(reduced);
  }, [trackKey, reduced, disabled]);

  return (
    <motion.button
      type="button"
      className="player-play-button"
      data-party-motion="control"
      data-playing={isPlaying}
      data-reduced-motion={reduced}
      data-motion-spatial=""
      aria-label={title}
      disabled={disabled}
      onClick={onToggle}
      whileTap={disabled || reduced ? undefined : { scale: 0.95 }}
      animate={reduced ? { scale: 1 } : undefined}
      transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
    >
      <span ref={pulseRef} className="player-play-surface" aria-hidden="true">
        <svg className="player-play-icon" viewBox="0 0 32 32" fill="currentColor" focusable="false">
          <motion.path
            initial={false}
            animate={{ d: shape }}
            transition={{ duration: reduced ? 0 : 0.24, ease: [0.23, 1, 0.32, 1] }}
          />
        </svg>
      </span>
    </motion.button>
  );
}

/* Кнопка/плашка «случайно». две формы одного:
     icon — квадратная, в ряд чипов (плейлист) и рядом с поиском в плеере
     pill — широкая, с подписью: главный экран и шапка плеера
   Обе формы используют ту же иконку, что и основной транспорт. */
function ShuffleBtn({ on, onClick, variant='icon', label, disabled, h=26, field=false, style }) {
  const t = useLang();
  const body = (
    <MotionIcon name="player/shuffle" size={variant === 'pill' || field ? 13 : 12} style={{
      color:'var(--text)',
      opacity: disabled ? 0.25 : on ? 0.8 : (field ? 0.4 : 0.5),
      transition:'opacity 0.18s ease',
    }}/>
  );
  /* вкл/выкл — ТОЛЬКО заливкой и яркостью иконки. рамка выглядела
     чужеродно: в приложении ни одно поле не обведено, состояние везде
     обозначают фоном. актив заливкой accent читается и без обводки.
     заливка намеренно слабая (.10): на .20 живой акцент от обложки светил,
     и кнопка выглядела включённой лампой и била по глазам */
  const onBg = disabled ? 'transparent' : 'rgba(var(--accent-rgb), 0.10)';
  if (variant === 'icon') {
    /* field=true — рядом с поиском в плеере: та же высота, радиус и фон поля,
       иначе кнопка выглядит мелкой заплатой на одной линии с инпутом */
    const r = Math.round(h * 0.32);
    const idleBg = field ? 'rgba(255,255,255,0.04)' : 'transparent';
    const hovBg  = field ? 'rgba(255,255,255,0.065)' : 'rgba(255,255,255,0.07)';
    return (
      <div role="button" aria-disabled={disabled || undefined}
        aria-label={label || t('shuffle_all')} onClick={disabled ? undefined : onClick}
        style={{
          width:h, height:h, borderRadius:r, flexShrink:0,
          display:'flex', alignItems:'center', justifyContent:'center',
          cursor: disabled ? 'default' : 'pointer',
          background: on ? onBg : idleBg,
          transition:'background 0.18s',
          ...style,
        }}
        onMouseEnter={e => { if (!disabled) e.currentTarget.style.background = on ? onBg : hovBg; }}
        onMouseLeave={e => { e.currentTarget.style.background = on ? onBg : idleBg; }}>
        {body}
      </div>
    );
  }
  return (
    <div role="button" aria-disabled={disabled || undefined} aria-label={label || t('shuffle_all')} onClick={disabled ? undefined : onClick}
      style={{
        display:'flex', alignItems:'center', gap:8, flexShrink:0,
        height:h, padding:'0 16px', borderRadius:Math.round(h * 0.32),
        cursor: disabled ? 'default' : 'pointer', userSelect:'none',
        background: on ? onBg : 'rgba(255,255,255,0.05)',
        transition:'background 0.2s ease',
        ...style,
      }}
      onMouseEnter={e => {
        if (disabled) return;
        e.currentTarget.style.background = on ? onBg : 'rgba(255,255,255,0.085)';
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = on ? onBg : 'rgba(255,255,255,0.05)';
      }}>
      {body}
      <span style={{
        fontSize:'var(--fs-xs)', fontWeight:500, letterSpacing:'0.03em', whiteSpace:'nowrap',
        color: disabled ? 'rgba(255,255,255,0.18)' : on ? 'var(--accent)' : 'rgba(255,255,255,0.42)',
        transition:'color 0.2s ease',
      }}>{t('shuffle_all')}</span>
    </div>
  );
}

export { TransportButton, PlayBtn, ShuffleBtn }
