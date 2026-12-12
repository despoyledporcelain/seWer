import React, { useLayoutEffect, useRef } from 'react';
import { animate } from 'framer-motion';

const DRAG_THRESHOLD = 5;
const VERTICAL_DOCK_THRESHOLD = 128;
const CONTROL = 'button, a, input, textarea, select, label, [contenteditable], [role="button"], [role="slider"], [role="switch"], [data-no-sidebar-drag], .player-library-search';
const DOCK_SPRING = { type:'spring', stiffness:440, damping:30, mass:0.7 };
const REST = { x:0, y:0, angle:0, scaleX:1, scaleY:1, mainX:0 };

const soften = (distance, limit) => limit * distance / (limit + Math.abs(distance));
const mix = (from, to, progress) => from + (to - from) * progress;

function paint(preview, pose) {
  preview.pose = pose;
  const { x, y, angle, scaleX, scaleY, mainX } = pose;
  const { style } = preview.panel;
  style.setProperty('translate', `${x}px ${y}px`);
  style.setProperty('rotate', `${angle}deg`);
  style.setProperty('scale', `${scaleX} ${scaleY}`);
  if (preview.room) preview.room.style.translate = `${-x * preview.roomTravel / preview.travel}px`;
  if (mainX !== 0 || preview.main.style.translate) {
    preview.main.style.translate = `${mainX}px`;
  }
}

function stopFlight(preview) {
  preview.flight?.stop();
  preview.flight = null;
}

function measureDock(shell, party) {
  const panel = shell.closest(party ? '.player-party-panel' : '[data-player-library-panel]');
  const layout = panel.parentElement;
  const other = layout.querySelector(party ? '[data-player-library-panel]' : '.player-party-panel[data-open="true"]');
  const roomShell = other?.dataset?.side === 'bottom' || (party && !other?.offsetWidth)
    ? null : other?.querySelector(party ? '.player-library-shell' : '.party-sidebar');
  const room = roomShell ? other : null;
  return {
    panel, room, main:layout.querySelector('.player-main'),
    mainTravel:panel.offsetWidth - (room?.offsetWidth ?? 0),
    travel:layout.clientWidth - 2 * panel.offsetWidth + shell.offsetWidth,
    roomTravel:roomShell ? layout.clientWidth - 2 * room.offsetWidth + roomShell.offsetWidth : 0,
  };
}

export function PlayerLibraryShell({ side, onSideChange, bottom, onBottomChange, label, enabled, partyOpen, party = false, reduced = false, children }) {
  const dragRef = useRef(null);
  const previewRef = useRef(null);

  function clearPreview() {
    const preview = previewRef.current;
    if (!preview) return;
    previewRef.current = null;
    stopFlight(preview);
    preview.panel.removeAttribute('data-player-library-dragging');
    for (const property of ['translate', 'rotate', 'scale']) preview.panel.style.removeProperty(property);
    preview.main.style.removeProperty('translate');
    preview.room?.style.removeProperty('translate');
  }

  useLayoutEffect(() => clearPreview, []);
  useLayoutEffect(() => {
    const drag = dragRef.current;
    dragRef.current = null;
    if (drag?.shell.hasPointerCapture(drag.id)) drag.shell.releasePointerCapture(drag.id);
    clearPreview();
  }, [enabled, partyOpen, bottom]);
  useLayoutEffect(() => { if (reduced) clearPreview(); }, [reduced]);

  function springTo(preview, target, onComplete) {
    stopFlight(preview);
    preview.target = target;
    const start = preview.pose;
    preview.flight = animate(0, 1, {
      ...DOCK_SPRING,
      onUpdate: progress => {
        const goal = preview.target;
        paint(preview, {
          x:mix(start.x, goal.x, progress), y:mix(start.y, goal.y, progress),
          angle:mix(start.angle, goal.angle, progress),
          scaleX:mix(start.scaleX, goal.scaleX, progress), scaleY:mix(start.scaleY, goal.scaleY, progress),
          mainX:mix(start.mainX, goal.mainX, progress),
        });
      },
      onComplete: () => {
        preview.flight = null;
        onComplete?.();
      },
    });
  }

  function settle(preview, movedSide) {
    preview.panel.setAttribute('data-player-library-dragging', movedSide ? 'side-settling' : 'settling');
    springTo(preview, REST, clearPreview);
  }

  function changeSide(dock, preview) {
    const direction = side === 'left' ? 1 : -1;
    if (preview && !reduced) {
      preview.panel.setAttribute('data-player-library-dragging', 'side-settling');
      // Rebase both transforms when flexbox swaps sides, keeping the painted positions continuous.
      paint(preview, { ...preview.pose,
        x:preview.pose.x - direction * dock.travel,
        mainX:preview.pose.mainX + direction * dock.mainTravel,
      });
    }
    onSideChange(side === 'left' ? 'right' : 'left');
  }

  function startDrag(event) {
    const shell = event.currentTarget;
    if (!enabled || event.button !== 0 || dragRef.current || !shell.contains(event.target) || event.target.closest(CONTROL)) return;
    const dock = measureDock(shell, party);
    if (dock.panel.parentElement.querySelector('.player-sidebar-resizer[data-resizing]')) return;
    const { travel } = dock;
    if (travel <= 0 && !onBottomChange) return;
    const direction = side === 'left' ? 1 : -1;
    const threshold = Math.max(1, Math.min(228, travel * 0.43));
    const preview = previewRef.current;
    if (preview) stopFlight(preview);
    shell.focus({ preventScroll:true });
    shell.setPointerCapture(event.pointerId);
    dragRef.current = {
      ...dock, shell, id:event.pointerId, startX:event.clientX, startY:event.clientY,
      direction, threshold, docked:false, verticalReady:false, moved:false, interrupted:!!preview,
      carryX:preview ? soften(direction * preview.pose.x, threshold) : 0,
      carryY:preview?.pose.y ?? 0,
    };
  }

  function moveDrag(event) {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    const dx = event.clientX - drag.startX;
    const dy = event.clientY - drag.startY;
    if (!drag.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
    const firstMove = !drag.moved;
    drag.moved = true;

    const pull = dx * drag.direction + drag.carryX;
    const returnThreshold = drag.threshold - Math.min(48, drag.threshold / 4);
    const verticalPull = bottom ? -dy : dy;
    const vertical = !!onBottomChange && (bottom || (verticalPull > 0 && verticalPull > Math.abs(dx) * 1.25));
    const verticalReady = vertical && verticalPull >= VERTICAL_DOCK_THRESHOLD - (drag.verticalReady ? 24 : 0);
    const docked = !vertical && !bottom && drag.travel > 0 && pull >= (drag.docked ? returnThreshold : drag.threshold);
    const changed = docked !== drag.docked || verticalReady !== drag.verticalReady;
    drag.docked = docked;
    drag.verticalReady = verticalReady;

    const preview = previewRef.current ??= { panel:drag.panel, room:drag.travel > 0 ? drag.room : null, main:drag.main,
      travel:drag.travel, roomTravel:drag.roomTravel, pose:REST, flight:null };
    if (firstMove || changed) drag.panel.setAttribute('data-player-library-dragging',
      verticalReady ? 'vertical-ready' : docked ? 'dock' : 'pull');
    if (vertical || drag.travel <= 0) {
      const y = soften(dy + drag.carryY, verticalReady ? 56 : 26);
      const target = { ...REST, y, scaleY:reduced ? 1 : 1 + Math.abs(y) / 900 };
      if (reduced) paint(preview, target);
      else if (changed || (firstMove && drag.interrupted)) springTo(preview, target);
      else if (preview.flight) preview.target = target;
      else paint(preview, target);
      return;
    }
    if (reduced) {
      paint(preview, { ...REST, x:drag.direction * Math.max(0, Math.min(drag.travel, pull)) });
      return;
    }

    const dockSlack = Math.min(24, drag.travel * 0.12);
    const x = docked
      ? drag.travel - dockSlack + soften(Math.max(0, pull - drag.threshold), dockSlack)
      : soften(pull, pull < 0 ? 14 : drag.travel * 0.52);
    const y = soften(dy * 0.62 + drag.carryY, 18);
    const tension = Math.min(1, Math.abs(pull) / drag.threshold) * (docked ? 0.45 : 1);
    const target = {
      x:x * drag.direction, y,
      angle:drag.direction * tension * 1.1 + y * 0.027,
      scaleX:1 + tension * 0.036 - Math.abs(y) * 0.0007,
      scaleY:1 - tension * 0.023 + Math.abs(y) * 0.0012,
      mainX:-drag.direction * drag.mainTravel * Math.max(0, x / drag.travel),
    };
    if (changed || (firstMove && drag.interrupted)) springTo(preview, target);
    else if (preview.flight) preview.target = target;
    else paint(preview, target);
  }

  function finishDrag(event, commit) {
    const drag = dragRef.current;
    if (!drag || drag.id !== event.pointerId) return;
    if (commit) moveDrag(event);
    dragRef.current = null;

    const preview = previewRef.current;
    if (commit && drag.verticalReady) {
      onBottomChange(!bottom, false);
      return;
    }
    const movedSide = commit && drag.moved && drag.docked;
    if (movedSide) changeSide(drag, preview);
    if (!preview || reduced) { clearPreview(); return; }
    settle(preview, movedSide);
  }

  const dockProps = {
    'data-dockable':enabled || undefined,
    role:enabled ? 'group' : undefined,
    tabIndex:enabled ? 0 : undefined,
    'aria-label':enabled ? label : undefined,
    'aria-keyshortcuts':enabled ? 'ArrowLeft ArrowRight ArrowDown ArrowUp Enter Space' : undefined,
    onPointerDown:startDrag,
    onPointerMove:moveDrag,
    onPointerUp:event => finishDrag(event, true),
    onPointerCancel:event => finishDrag(event, false),
    onLostPointerCapture:event => finishDrag(event, false),
    onDragStart:event => { if (dragRef.current) event.preventDefault(); },
    onKeyDown:event => {
      if (!enabled || event.target !== event.currentTarget) return;
      if (event.key === 'Escape' && dragRef.current) {
        event.preventDefault();
        event.stopPropagation();
        const pointerId = dragRef.current.id;
        finishDrag({ pointerId }, false);
        if (event.currentTarget.hasPointerCapture(pointerId)) event.currentTarget.releasePointerCapture(pointerId);
      }
      if (dragRef.current) return;
      const { key } = event;
      if (onBottomChange && (key === (bottom ? 'ArrowUp' : 'ArrowDown') || (bottom && (key === 'Enter' || key === ' ')))) {
        event.preventDefault();
        event.stopPropagation();
        if (!event.repeat) { clearPreview(); onBottomChange(!bottom, true); }
        return;
      }
      if (key !== 'ArrowLeft' && key !== 'ArrowRight' && key !== 'Enter' && key !== ' ') return;
      event.preventDefault();
      event.stopPropagation();
      clearPreview();
      if (key === 'Enter' || key === ' ') { if (!event.repeat) changeSide(); }
      else {
        onSideChange(key === 'ArrowLeft' ? 'left' : 'right');
        if (bottom) onBottomChange(false, true);
      }
    },
  };
  if (party) return children(enabled ? dockProps : undefined);
  return <div className="player-library-shell" {...dockProps}>{children}</div>;
}
