import React, { useState, useEffect, useCallback, useRef, useMemo, useLayoutEffect } from 'react'
import { useLang } from '../../shared/i18n/language.js'
import { openTrackContext } from '../../shared/tracks/open-track-context.js'
import { formatArtistDisplay, fmt } from '../../shared/tracks/format.js'
import { useTrackCover } from '../../shared/tracks/track-artwork.js'
import { stopSmoothScroll, bindScrollInterrupt, smoothScroll } from '../../shared/motion/scroll.js'
import { useReducedMotion } from '../../shared/motion/use-motion-preference.js'
import { PARTY_PLAYER_EASE } from '../../shared/motion/party-player-motion.js'

/* ── TrackRow ────────────────────────────────────────────────────────────── */
const TrackRow = React.memo(function TrackRow({ track, isActive, isLoading, isError, onClick, onContextMenu }) {
  const t = useLang();
  const cover = useTrackCover(track);
  const [showSpinner, setShowSpinner] = useState(false);
  useEffect(() => {
    if (!isLoading) { setShowSpinner(false); return; }
    const id = setTimeout(() => setShowSpinner(true), 300);
    return () => clearTimeout(id);
  }, [isLoading]);
  const handleClick = useCallback(() => onClick(track), [onClick, track]);
  return (
    <button type="button" className="player-library-row" onClick={handleClick}
      aria-current={isActive || undefined} aria-busy={isLoading || undefined}
      onContextMenu={event => openTrackContext(event, track, onContextMenu)}>
      <span className="player-library-cover" aria-hidden="true">
        <img className="player-library-cover-note" src="/assets/note.png" alt=""/>
        {cover && <span className="cover-art-layer">
          <img data-cover-image="" key={cover} src={cover} className="player-library-cover-image"
            alt="" loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }}/>
        </span>}
      </span>
      <span className="player-library-copy">
        <span className="player-library-title">{track.title || t('track_untitled')}</span>
        <span className="player-library-artist">{formatArtistDisplay(track.artist)}</span>
      </span>
      {showSpinner && !isError ? <span className="player-library-spinner" aria-hidden="true"/> :
        <span className="player-library-time" data-error={isError}>{isError ? t('unavailable') : fmt(track.duration)}</span>}
    </button>
  );
});

function VirtualTrackList({ items, pinned, revealKey, activeId, loadingId, errorId, onClickItem, onContextMenuItem, scrollToActive, scrollTargetId, horizontal = false }) {
  const t = useLang();
  const reduced = useReducedMotion();
  const ROW_H = 50;
  const BUFFER = 5;
  const step = horizontal ? 208 : ROW_H;
  const axis = horizontal ? 'scrollLeft' : 'scrollTop';
  const viewport = horizontal ? 'clientWidth' : 'clientHeight';
  const ref = useRef(null);
  const scrollRafRef = useRef(null);
  const stopWheelRef = useRef(null);
  const offsetRef = useRef(0);
  const axisRef = useRef(axis);
  const [range, setRange] = useState({ start: 0, end: 30 });
  const highlightRef = useRef(null);
  const highlightFlight = useRef(null);
  const activeIndex = useMemo(() => activeId == null ? -1 : items.findIndex(track => track.id === activeId), [items, activeId]);
  const showHighlight = activeIndex >= range.start && activeIndex < range.end;

  useLayoutEffect(() => {
    const highlight = highlightRef.current;
    const flight = highlightFlight.current;
    if (!highlight) {
      flight?.cancel();
      highlightFlight.current = null;
      return;
    }
    const previous = highlight.style.transform;
    const from = flight?.playState === 'running' ? getComputedStyle(highlight).transform : previous;
    const to = `translate${horizontal ? 'X' : 'Y'}(${activeIndex * step}px)`;
    flight?.cancel();
    highlightFlight.current = null;
    highlight.style.transform = to;
    if (!reduced && from && previous !== to && previous.startsWith(horizontal ? 'translateX' : 'translateY')) {
      highlightFlight.current = highlight.animate?.([{ transform:from }, { transform:to }], {
        duration:240, easing:PARTY_PLAYER_EASE,
      });
    }
  }, [activeIndex, showHighlight, horizontal, step, reduced, revealKey]);

  useLayoutEffect(() => () => highlightFlight.current?.cancel(), []);

  const updateRange = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (!el[viewport]) return;
    const scroll = el[axis];
    offsetRef.current = scroll / step;
    const visibleStart = Math.floor(offsetRef.current);
    const visibleEnd = Math.ceil((scroll + el[viewport]) / step);
    const start = Math.max(0, visibleStart - BUFFER);
    const end = Math.min(items.length, visibleEnd + BUFFER);
    setRange(prev => (prev.start === start && prev.end === end) ? prev : { start, end });
  }, [items.length, axis, viewport, step]);

  const updateRangeRef = useRef(updateRange);
  updateRangeRef.current = updateRange;

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && axisRef.current !== axis) {
      stopSmoothScroll(el);
      stopWheelRef.current?.();
      axisRef.current = axis;
      el[axis] = offsetRef.current * step;
    }
    updateRange();
  }, [updateRange, axis, step]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      if (scrollRafRef.current) return;
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        updateRangeRef.current?.();
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    const unbind = bindScrollInterrupt(el);   /* колесо прерывает автоскролл */
    const ro = new ResizeObserver(() => updateRangeRef.current?.());
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      unbind();
      ro.disconnect();
      cancelAnimationFrame(scrollRafRef.current);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = null;
    let target;
    let position;
    let lastTime;
    const extent = horizontal ? 'scrollWidth' : 'scrollHeight';
    const limit = () => Math.max(0, el[extent] - el[viewport]);
    const stop = () => {
      if (frame != null) cancelAnimationFrame(frame);
      frame = null;
      lastTime = undefined;
    };
    const tick = now => {
      target = Math.min(limit(), target);
      const elapsed = lastTime == null ? 16 : Math.min(40, now - lastTime);
      lastTime = now;
      position += (target - position) * (1 - Math.exp(-elapsed / 44));
      const settled = Math.abs(target - position) < .75;
      el[axis] = settled ? target : position;
      frame = settled ? null : requestAnimationFrame(tick);
      if (settled) lastTime = undefined;
    };
    const onWheel = event => {
      if (event.ctrlKey || event.shiftKey) { stop(); return; }
      const delta = horizontal ? event.deltaX || event.deltaY : event.deltaY;
      const max = limit();
      if (!delta || !max) return;
      const pixels = delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el[viewport] : 1);
      event.preventDefault();
      const current = el[axis];
      if (frame == null) position = target = current;
      else if ((pixels > 0 && target < current) || (pixels < 0 && target > current)) target = current;
      target = Math.max(0, Math.min(max, target + pixels));
      if (reduced) { stop(); el[axis] = target; return; }
      if (frame == null) frame = requestAnimationFrame(tick);
    };
    stopWheelRef.current = stop;
    el.addEventListener('wheel', onWheel, { passive:false });
    el.addEventListener('pointerdown', stop);
    el.addEventListener('touchstart', stop, { passive:true });
    return () => {
      stop();
      stopWheelRef.current = null;
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', stop);
      el.removeEventListener('touchstart', stop);
    };
  }, [horizontal, axis, viewport, reduced]);

  useEffect(() => {
    if (!scrollToActive || !ref.current) return;
    const targetId = scrollTargetId ?? activeId;
    const index = items.findIndex(track => track.id === targetId);
    if (index < 0) return;
    const el = ref.current;
    stopWheelRef.current?.();
    smoothScroll(el, Math.max(0, index * step - el[viewport] / 2 + step / 2), 420, undefined, axis);
  }, [scrollToActive]);

  const visibleItems = items.slice(range.start, range.end);
  return (
    <div className="player-track-list" data-horizontal={horizontal || undefined} role="region" aria-label={t('nav_tracks')}
      style={{'--player-library-row-height': `${ROW_H}px`, '--player-track-step': `${step}px`}}>
      {/* A track from outside this list stays visible while the library scrolls. */}
      {pinned && (
        <div className="player-pinned-track">
          <TrackRow track={pinned} isActive
            isLoading={pinned.id === loadingId} isError={pinned.id === errorId}
            onClick={onClickItem} onContextMenu={onContextMenuItem}/>
        </div>
      )}
      <div ref={ref} className="player-track-scroll scroll-thin">
        {!items.length && !pinned && (
          <p className="player-list-empty">{t(revealKey ? 'not_found' : 'player_library_empty')}</p>
        )}
        <div className="player-track-results" style={{ [horizontal ? 'width' : 'height']:items.length * step }}>
          {showHighlight && <div ref={highlightRef} className="player-track-highlight" aria-hidden="true"/>}
          <div className="player-track-window" style={{transform:`translate${horizontal ? 'X' : 'Y'}(${range.start * step}px)`}}>
            {visibleItems.map(track => (
              <TrackRow key={track.id} track={track} isActive={track.id === activeId}
                isLoading={track.id === loadingId} isError={track.id === errorId}
                onClick={onClickItem} onContextMenu={onContextMenuItem}/>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export { VirtualTrackList }
