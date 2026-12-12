import MotionIcon from '../../shared/ui/motion-icon.jsx';
import React, { useLayoutEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { queueTrackKey } from '../../playback/playback-queue.js';
import { moveQueueRow, queueDropIndex, resetQueueRow, ROW_REST, stopQueueRow } from './queue-reorder-motion.js';
import { QueueTrackMotion } from './queue-track-motion.jsx';
import { useTrackCover } from '../../shared/tracks/track-artwork.js';
import './playback-queue.css';

const iconPaths = {
  add: 'M3 5h14M3 10h14M3 15h7m7-4v10m-5-5h10',
  next: 'M3 5h18M3 10h10M3 15h7m8-3v9m-4-5 4-4 4 4',
  note: 'M9 18V6l11-2v12M9 18a3 2 0 1 1-6 0 3 2 0 0 1 6 0Zm11-2a3 2 0 1 1-6 0 3 2 0 0 1 6 0Z',
  close: 'm6 6 12 12M18 6 6 18',
  play: 'm8 5 12 7-12 7z',
  pause: 'M9 5v14m6-14v14',
  grip: 'M9 5h.1M15 5h.1M9 12h.1M15 12h.1M9 19h.1M15 19h.1',
};

export function QueueIcon({ name, size = 16 }) {
  if (['add', 'next', 'grip', 'close'].includes(name)) return <MotionIcon name={'queue/queue-' + name} size={size}/>;
  return <svg aria-hidden="true" width={size} height={size} viewBox="0 0 24 24"
    fill="none" stroke="currentColor" strokeWidth={name === 'grip' ? 2.8 : 1.65} strokeLinecap="round" strokeLinejoin="round">
    <path d={iconPaths[name]}/>
  </svg>;
}

function TrackDetails({ track, t }) {
  const [failedCover, setFailedCover] = useState(null);
  const cover = useTrackCover(track);
  const title = track.title || t('track_untitled');
  return <>
    <span className="queue-cover" aria-hidden="true">
      <QueueIcon name="note" size={15}/>
      {cover && failedCover !== cover && <span className="cover-art-layer">
        <img data-cover-image="" src={cover} alt="" loading="lazy" decoding="async"
          onError={() => setFailedCover(cover)}/>
        <span className="queue-cover-tint"/>
      </span>}
    </span>
    <span className="queue-track-text">
      <strong>{title}</strong>
      {track.artist && <span>{track.artist}</span>}
    </span>
  </>;
}

function QueueRows({ items, limit, t, locked, onPlay, onMove, onRemove, canEdit, group, active = true, reduced = false }) {
  const listRef = useRef(null);
  const drag = useRef(null);
  const settling = useRef([]);
  const occurrences = new Map();
  const rows = items.slice(0, limit).map(item => {
    const id = item.id ?? item.track.path ?? item.track.id;
    const occurrence = occurrences.get(id) || 0;
    occurrences.set(id, occurrence + 1);
    return { key: `${group}:${id}:${occurrence}`, item };
  });
  const reorderable = !!onMove && items.length > 1;
  const rowOrder = JSON.stringify(rows.map(row => row.key));

  function clearMotion() {
    const pointer = drag.current;
    drag.current = null;
    if (pointer?.frame) cancelAnimationFrame(pointer.frame);
    if (pointer?.grip.hasPointerCapture(pointer.id)) pointer.grip.releasePointerCapture(pointer.id);
    pointer?.slots.forEach(resetQueueRow);
    settling.current.forEach(resetQueueRow);
    settling.current = [];
  }

  useLayoutEffect(() => clearMotion, [active, reduced, rowOrder]);

  function startDrag(event, index) {
    if (event.button !== 0 || drag.current || !active) return;
    const list = listRef.current;
    const grip = event.currentTarget;
    clearMotion();
    const slots = Array.from(list.children, element => ({
      element, top: element.offsetTop, height: element.offsetHeight, pose: ROW_REST, target: ROW_REST,
    }));
    grip.setPointerCapture(event.pointerId);
    drag.current = {
      id: event.pointerId, grip, slots, from: index, to: index, frame: 0, moved: false,
      x: event.clientX, y: event.clientY, startX: event.clientX, startY: event.clientY,
      grabOffset: event.clientY - list.getBoundingClientRect().top - slots[index].top,
      scroll: list.closest('.queue-body'),
    };
  }

  function updateDrag(pointer, autoScroll = true) {
    const { slots, from, scroll, x, y } = pointer;
    const listBox = listRef.current.getBoundingClientRect();
    const box = scroll?.getBoundingClientRect() ?? listBox;
    const inside = x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
    const picked = slots[from];
    const rawTop = y - listBox.top - pointer.grabOffset;
    const clampedTop = Math.max(slots[0].top, Math.min(slots.at(-1).top, rawTop));
    const overshoot = rawTop - clampedTop;
    const lateral = x - pointer.startX;
    const loosen = distance => 12 * distance / (12 + Math.abs(distance));
    const lean = loosen(rawTop - picked.top) * 0.045;
    moveQueueRow(picked, {
      x: reduced ? 0 : loosen(lateral),
      y: clampedTop - picked.top + (reduced ? 0 : loosen(overshoot)),
      tilt: reduced ? 0 : loosen(lateral) * 0.14 + lean,
      lift: reduced ? 0 : 1,
    }, true);

    const overList = inside && y >= listBox.top && y <= listBox.bottom;
    pointer.to = overList ? queueDropIndex(slots, from, rawTop) : from;
    for (const [index, slot] of slots.entries()) {
      if (index === from) continue;
      const direction = index > from && index <= pointer.to ? -1 : index < from && index >= pointer.to ? 1 : 0;
      const shift = slots[index + direction].top - slot.top;
      if (shift !== slot.target.y) moveQueueRow(slot, shift ? { ...ROW_REST, y: shift } : ROW_REST, reduced);
    }

    if (!autoScroll || pointer.frame || !scroll || !inside) return;
    const step = y < box.top + 24 ? -7 : y > box.bottom - 24 ? 7 : 0;
    if (!step || (step < 0 ? scroll.scrollTop <= 0 : scroll.scrollTop + scroll.clientHeight >= scroll.scrollHeight - 1)) return;
    pointer.frame = requestAnimationFrame(() => {
      pointer.frame = 0;
      scroll.scrollTop += step;
      updateDrag(pointer);
    });
  }

  function finishDrag(event, commit) {
    const pointer = drag.current;
    if (!pointer || pointer.id !== event.pointerId) return;
    if (pointer.frame) cancelAnimationFrame(pointer.frame);
    if (commit && pointer.moved) {
      pointer.x = event.clientX;
      pointer.y = event.clientY;
      updateDrag(pointer, false);
    }
    drag.current = null;
    if (!pointer.moved) return;
    const { from, to, slots } = pointer;
    const moving = slots.filter(row => row.pose !== ROW_REST || row.flight);
    moving.forEach(stopQueueRow);
    const before = listRef.current.getBoundingClientRect().top;
    if (commit && from !== to) flushSync(() => onMove(rows[from].item, rows[to].item, to - from));
    const after = listRef.current.getBoundingClientRect().top;
    settling.current = moving;
    for (const row of moving) {
      // Rebase the painted position against the new DOM slot before it springs to rest.
      const y = row.pose.y + row.top - row.element.offsetTop + before - after;
      if (!reduced) moveQueueRow(row, { ...row.pose, y }, true);
      moveQueueRow(row, ROW_REST, reduced);
    }
  }

  return <ol className="queue-list" ref={listRef}>
    {rows.map(({ key, item }, index) => {
      const title = item.track.title || t('track_untitled');
      const playLabel = `${t('playback_play')} · ${title}`;
      return <li key={key} className="queue-row" data-queue-row-key={key}
        data-queue-track-key={queueTrackKey(item.track)}>
        <button type="button" className="queue-track-button" aria-label={playLabel}
          disabled={locked} onClick={() => onPlay(item, index)}>
          <TrackDetails track={item.track} t={t}/>
        </button>
        {reorderable && (!canEdit || canEdit(item)) && <button type="button" className="queue-icon-button queue-grip"
          aria-label={`${t('queue_reorder')} · ${title}`} aria-keyshortcuts="ArrowUp ArrowDown"
          onPointerDown={event => startDrag(event, index)}
          onPointerMove={event => {
            const pointer = drag.current;
            if (!pointer || pointer.id !== event.pointerId) return;
            if (!pointer.moved) {
              if (Math.abs(event.clientY - pointer.startY) < 4) return;
              pointer.moved = true;
              pointer.slots[pointer.from].element.setAttribute('data-dragging', '');
            }
            pointer.x = event.clientX;
            pointer.y = event.clientY;
            updateDrag(pointer);
          }}
          onPointerUp={event => finishDrag(event, true)}
          onPointerCancel={event => finishDrag(event, false)}
          onLostPointerCapture={event => finishDrag(event, false)}
          onKeyDown={event => {
            if (event.key !== 'ArrowUp' && event.key !== 'ArrowDown') return;
            event.preventDefault();
            const offset = event.key === 'ArrowUp' ? -1 : 1;
            const target = rows[index + offset]?.item;
            if (!target) return;
            const grip = event.currentTarget;
            onMove(item, target, offset);
            requestAnimationFrame(() => {
              if (grip.isConnected && document.activeElement === document.body) grip.focus({ preventScroll: true });
            });
          }}><QueueIcon name="grip" size={15}/></button>}
        {onRemove && (!canEdit || canEdit(item)) && <button type="button" className="queue-icon-button queue-remove"
          aria-label={`${t('queue_remove')} · ${title}`}
          onClick={() => onRemove(item, index)}><QueueIcon name="close" size={13}/></button>}
      </li>;
    })}
  </ol>;
}

export function QueueToggle({ open = false, hasEntries, onClick, buttonRef, t, compact = false }) {
  const label = t(open ? 'queue_back' : 'queue_title');
  return <button type="button" className="queue-trigger" ref={buttonRef} aria-label={label}
    aria-expanded={open} aria-controls="playback-queue"
    data-has-entries={!open && hasEntries} data-compact={compact} onClick={onClick}>
    {open ? <MotionIcon name="lyrics/fullscreen-back" size={15} className="queue-toggle-back"/>
      : <MotionIcon name="queue/toggle" size={compact ? 13 : 14} className="queue-toggle-glyph"/>}
  </button>;
}

const QUEUE_PAGE_SIZE = 50;

export function PlaybackQueue({ active, entries, upcoming, current, isPlaying, isLoading, currentMeter,
  roomQueue, repeatOne, onPlay, onPlaySource, onMove, onMoveSource, onRemove, onClear, onBack, backRef, t, instant,
  motionEnabled, reduced, autoplay, onToggleAutoplay }) {
  const [limit, setLimit] = useState(QUEUE_PAGE_SIZE);
  const headingRef = useRef(null);
  const panelRef = useRef(null);

  function restoreRowFocus(action, index) {
    const focusWasInside = panelRef.current?.contains(document.activeElement);
    action();
    if (!focusWasInside) return;
    requestAnimationFrame(() => {
      if (!panelRef.current || document.activeElement !== document.body) return;
      const rows = panelRef.current.querySelectorAll('.queue-track-button:not(:disabled)');
      (rows[Math.min(index, rows.length - 1)] || headingRef.current)?.focus({ preventScroll: true });
    });
  }

  return <section id="playback-queue" className="queue-panel" ref={panelRef} aria-labelledby="queue-heading"
    aria-hidden={!active || undefined} inert={!active ? '' : undefined}
    data-queue-active={active} data-queue-instant={instant}
    onKeyDown={event => {
      if (event.key !== 'Escape') return;
      event.preventDefault();
      event.stopPropagation();
      onBack(event);
    }}>
      <header className="queue-header">
        <h2 id="queue-heading" ref={headingRef} tabIndex={-1}>{t('queue_title')}</h2>
        <div className="queue-header-actions">
          {!roomQueue && onClear && (entries.length > 0 || upcoming.length > 0) &&
            <button type="button" className="queue-clear" disabled={isLoading}
              onClick={() => restoreRowFocus(onClear, 0)}>{t('queue_clear')}</button>}
          <QueueToggle open compact buttonRef={backRef} onClick={onBack} t={t}/>
        </div>
      </header>
      <QueueTrackMotion enabled={active && motionEnabled} reduced={reduced} trackKey={queueTrackKey(current)}>
        {current && <div className="queue-current-slot">
          <div className="queue-row queue-current" aria-current="true">
            <TrackDetails track={current} t={t}/>
            <span className="queue-current-state" role="img" data-playing={isPlaying}
              aria-label={t(isPlaying ? 'queue_playing_status' : 'queue_paused_status')}>
              {currentMeter}
            </span>
          </div>
          <div className="queue-current-exit" aria-hidden="true"/>
        </div>}
        {roomQueue && !entries.length && <p className="queue-note">{t('queue_room_empty')}</p>}
        {entries.length > 0 && <>
          <div className="queue-section-header">
            <h3>{t(roomQueue ? 'queue_room' : 'queue_manual')}</h3>
            {roomQueue && onClear && <button type="button" className="queue-clear"
              onClick={() => restoreRowFocus(onClear, 0)}>{t('queue_clear')}</button>}
          </div>
          <QueueRows items={entries} limit={entries.length} group={roomQueue ? 'room' : 'manual'} t={t} locked={roomQueue?.locked || isLoading}
            canEdit={roomQueue?.canEdit}
            active={active} reduced={reduced}
            onPlay={(item, index) => restoreRowFocus(() => onPlay(item), index)}
            onMove={onMove}
            onRemove={onRemove && ((item, index) => restoreRowFocus(() => onRemove(item), index))}/>
        </>}
        {!roomQueue && <>
          {(current || upcoming.length > 0) && <div className="queue-section-header">
            <h3>{t('queue_upcoming')}</h3>
          </div>}
          {repeatOne && current ? <p className="queue-note">{t('queue_repeat_one')}</p>
            : upcoming.length > 0 ? (
              <QueueRows items={upcoming} limit={limit} group="source" t={t} locked={isLoading}
                active={active} reduced={reduced}
                onMove={onMoveSource} onPlay={(item, index) => restoreRowFocus(() => onPlaySource(item), entries.length + index)}/>
            ) : current ? <p className="queue-note">{t('queue_end')}</p>
              : entries.length === 0 && <p className="queue-note">{t('queue_empty')}</p>}
          {upcoming.length > limit && <button type="button" className="queue-clear queue-more"
            onClick={() => setLimit(limit + QUEUE_PAGE_SIZE)}>{t('queue_more')}</button>}
        </>}
      </QueueTrackMotion>
      {autoplay !== undefined && <footer className="queue-footer">
        <span>{t('queue_autoplay')}</span>
        <button type="button" className="queue-autoplay" role="switch" aria-checked={autoplay}
          aria-label={t('queue_autoplay')}
          onClick={onToggleAutoplay}><span aria-hidden="true"/></button>
      </footer>}
    </section>;
}
