import React, { useLayoutEffect, useRef } from 'react';
import { animate } from 'framer-motion';
import { PARTY_PLAYER_EASE } from '../../shared/motion/party-player-motion.js';

const PANEL_WIDTH = '--player-panel-width';
const COLLAPSE_DISTANCE = 44;
const MAX_COMPRESSION = COLLAPSE_DISTANCE + 30;
const COLLAPSE_HOLD_MS = 800;
const RESIZE_THRESHOLD = 3;
const SPRING = { type:'spring', stiffness:440, damping:30, mass:0.7 };
const clamp = (value, min, max) => Math.max(min, Math.min(max, value));
const transportFlights = new WeakMap();

function panelBounds(panel) {
  const style = getComputedStyle(panel);
  return {
    min:Number.parseFloat(style.getPropertyValue('--player-sidebar-min-width')),
    max:Number.parseFloat(style.getPropertyValue('--player-sidebar-max-width')),
  };
}

function primaryControls(layout, reduced) {
  const group = reduced ? null : layout.querySelector('.player-transport-main');
  if (!group) return [];
  // Classic uses display:contents for this group.
  return layout.dataset?.playerLayout === 'v1' ? [...group.children] : [group];
}

function moveTransport(transport, from) {
  if (!from?.width || !from.height) return;
  const moved = transport.getBoundingClientRect();
  const centerX = rect => rect.left + rect.width / 2;
  const centerY = rect => rect.top + rect.height / 2;
  if (Math.hypot(centerX(from) - centerX(moved), centerY(from) - centerY(moved)) < 0.75) return;

  transportFlights.get(transport)?.cancel();
  const target = transport.getBoundingClientRect();
  const offset = `${centerX(from) - centerX(target)}px ${centerY(from) - centerY(target)}px`;
  const flight = transport.animate([{ translate:offset }, { translate:'0px 0px' }], {
    duration:160, easing:PARTY_PLAYER_EASE, composite:'add',
  });
  transportFlights.set(transport, flight);
  flight.onfinish = flight.oncancel = () => {
    if (transportFlights.get(transport) === flight) transportFlights.delete(transport);
  };
}

function showWidth(gesture, width) {
  if (gesture.width === width) return;
  const areas = gesture.deck && getComputedStyle(gesture.deck).gridTemplateAreas;
  const frames = gesture.transport.map(element => element.animate ? element.getBoundingClientRect() : null);
  gesture.width = width;
  gesture.panel.style.setProperty(PANEL_WIDTH, `${width}px`);
  // Follow the pointer within a layout. Smooth only the jump when the grid changes rows.
  if (!gesture.deck || areas === getComputedStyle(gesture.deck).gridTemplateAreas) return;
  gesture.transport.forEach((element, index) => moveTransport(element, frames[index]));
}

function clearHold(gesture) {
  if (gesture.holdTimer != null) clearTimeout(gesture.holdTimer);
  gesture.holdTimer = null;
}

function stopDragging(gesture) {
  gesture.dragging = false;
  if (gesture.frame != null) cancelAnimationFrame(gesture.frame);
  gesture.frame = null;
  clearHold(gesture);
  if (gesture.handle.hasPointerCapture(gesture.id)) gesture.handle.releasePointerCapture(gesture.id);
}

function clearResize(gesture) {
  if (!gesture) return;
  stopDragging(gesture);
  gesture.flight?.stop();
  gesture.panel.style.removeProperty(PANEL_WIDTH);
  gesture.handle.removeAttribute('data-resizing');
  gesture.handle.removeAttribute('data-collapse-ready');
}

export function PlayerSidebarResizer({ side, enabled, compact, reduced, label, onResize, onCollapse, onReset }) {
  const handleRef = useRef(null);
  const gestureRef = useRef(null);

  useLayoutEffect(() => {
    const handle = handleRef.current;
    if (!enabled || !handle) return;
    const panel = handle.parentElement;
    const transport = primaryControls(panel.parentElement, reduced);
    const sync = () => {
      const { max } = panelBounds(panel);
      handle.setAttribute('aria-valuenow', String(panel.offsetWidth));
      handle.setAttribute('aria-valuemax', String(Math.round(max)));
    };
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(panel);
    return () => {
      observer.disconnect();
      const gesture = gestureRef.current;
      gestureRef.current = null;
      clearResize(gesture);
      for (const element of transport) transportFlights.get(element)?.cancel();
    };
  }, [enabled, compact, side, reduced]);

  const direction = side === 'left' ? 1 : -1;

  function update(gesture) {
    const { raw, min, max, handle } = gesture;
    const excess = Math.max(0, min - raw);
    const distance = gesture.collapse ? COLLAPSE_DISTANCE - 12 : COLLAPSE_DISTANCE;
    gesture.collapse = excess >= distance;
    handle.toggleAttribute('data-collapse-ready', gesture.collapse);
    const compression = Math.min(excess, MAX_COMPRESSION);
    const flex = reduced ? 0 : 22 * compression / (22 + compression);
    showWidth(gesture, clamp(raw, min, max) - flex);
  }

  function updateHold(gesture) {
    if (gesture.raw > gesture.min - MAX_COMPRESSION) { clearHold(gesture); return; }
    if (gesture.holdTimer != null) return;
    gesture.holdTimer = setTimeout(() => {
      if (gestureRef.current !== gesture || !gesture.dragging) return;
      update(gesture);
      stopDragging(gesture);
      // The layout snapshot still needs the compressed width when closing starts.
      onCollapse(false);
    }, COLLAPSE_HOLD_MS);
  }

  function finish(event, commit) {
    const gesture = gestureRef.current;
    if (!gesture?.dragging || event.pointerId !== gesture.id) return;
    stopDragging(gesture);
    if (commit) {
      if (!gesture.moved && Math.abs(event.clientX - gesture.startX) < RESIZE_THRESHOLD && onReset) {
        gestureRef.current = null;
        clearResize(gesture);
        onReset();
        return;
      }
      gesture.raw = gesture.startWidth + (event.clientX - gesture.startX) * direction;
      update(gesture);
    }
    if (commit && gesture.collapse) {
      // Keep the preview until the layout has sampled it for the closing transition.
      onCollapse(false);
      return;
    }
    const width = commit ? Math.round(clamp(gesture.raw, gesture.min, gesture.max)) : gesture.startWidth;
    const complete = () => {
      gestureRef.current = null;
      clearResize(gesture);
      if (commit && Math.abs(width - gesture.startWidth) >= 1) onResize(width);
    };
    gesture.handle.removeAttribute('data-collapse-ready');
    if (reduced || Math.abs(gesture.width - width) < 1) { complete(); return; }
    gesture.flight = animate(gesture.width, width, {
      ...SPRING, onUpdate:value => showWidth(gesture, value), onComplete:complete,
    });
  }

  return <div ref={handleRef} className="player-sidebar-resizer" hidden={!enabled}
    role="separator" aria-label={label} aria-orientation="vertical" aria-valuemin={0}
    aria-keyshortcuts="ArrowLeft ArrowRight Home End Delete" tabIndex={enabled ? 0 : -1}
    onPointerDown={event => {
      if (!enabled || event.button !== 0 || gestureRef.current?.dragging) return;
      const handle = event.currentTarget;
      const panel = handle.parentElement;
      const active = panel.parentElement.querySelector('[data-player-library-dragging], .player-sidebar-resizer[data-resizing]');
      if (active && active !== handle) return;
      const oldGesture = gestureRef.current;
      const startWidth = oldGesture?.width ?? panel.offsetWidth;
      gestureRef.current = null;
      clearResize(oldGesture);
      handle.focus({ preventScroll:true });
      handle.setPointerCapture(event.pointerId);
      handle.setAttribute('data-resizing', '');
      const transport = primaryControls(panel.parentElement, reduced);
      const deck = transport.length ? panel.parentElement.querySelector('.player-transport-deck') : null;
      gestureRef.current = { ...panelBounds(panel), handle, panel, startWidth, transport, deck,
        id:event.pointerId, startX:event.clientX, raw:startWidth, width:null, dragging:true };
      showWidth(gestureRef.current, startWidth);
    }}
    onPointerMove={event => {
      const gesture = gestureRef.current;
      if (!gesture?.dragging || event.pointerId !== gesture.id) return;
      if (!gesture.moved && Math.abs(event.clientX - gesture.startX) < RESIZE_THRESHOLD) return;
      gesture.moved = true;
      gesture.raw = gesture.startWidth + (event.clientX - gesture.startX) * direction;
      updateHold(gesture);
      if (gesture.frame == null) gesture.frame = requestAnimationFrame(() => {
        gesture.frame = null;
        update(gesture);
      });
    }}
    onPointerUp={event => finish(event, true)}
    onPointerCancel={event => finish(event, false)}
    onLostPointerCapture={event => finish(event, false)}
    onKeyDown={event => {
      if (!enabled) return;
      const { key } = event;
      const gesture = gestureRef.current;
      if (key === 'Escape' && gesture?.dragging) {
        event.preventDefault();
        event.stopPropagation();
        finish({ pointerId:gesture.id }, false);
        return;
      }
      if (gesture?.dragging || !['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Delete'].includes(key)) return;
      event.preventDefault();
      event.stopPropagation();
      gestureRef.current = null;
      clearResize(gesture);
      if (key === 'Delete') { onCollapse(true); return; }
      const panel = event.currentTarget.parentElement;
      const { min, max } = panelBounds(panel);
      const delta = (key === 'ArrowRight' ? 1 : -1) * direction * (event.shiftKey ? 32 : 8);
      const width = key === 'Home' ? min : key === 'End' ? max : clamp(panel.offsetWidth + delta, min, max);
      onResize(Math.round(width));
    }}/>;
}
