export const PARTY_PLAYER_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const cleanups = new WeakMap();
const coverCrops = new WeakMap();
const coverFlights = new WeakMap();
const METADATA = '.player-metadata > .player-info';

export function coverShapeFrames(from, to) {
  if (Math.abs(from.width - from.height) < .5 && Math.abs(to.width - to.height) < .5) return null;
  // The cover is an isolated absolute layer. Resizing its frame lets object-fit
  // crop the decoded bitmap as it moves, without stretching it or moving the grid.
  return [from, to].map(({ width, height }) => ({ width:`${width}px`, height:`${height}px` }));
}

export function sharedCoverFlightFrames(from, target) {
  const to = { width:target.size, height:target.height ?? target.size };
  const shape = coverShapeFrames(from, to);
  const dx = from.left - target.left, dy = from.top - target.top;
  return [
    { ...shape?.[0], transform:`translate3d(${dx}px, ${dy}px, 0) scale(${shape ? 1 : from.width / to.width})` },
    { ...shape?.[1], transform:'translate3d(0, 0, 0) scale(1)' },
  ];
}

function getCoverRect(artwork) {
  const rect = artwork?.getBoundingClientRect();
  const crop = coverCrops.get(artwork);
  if (!crop) return rect;
  const progress = crop.animation.effect.getComputedTiming().progress ?? 0;
  const [start, end] = crop.edges;
  const insetX = (start.x + (end.x - start.x) * progress) * rect.width / crop.width;
  const insetY = (start.y + (end.y - start.y) * progress) * rect.height / crop.height;
  return { left:rect.left + insetX, top:rect.top + insetY, width:rect.width - 2 * insetX, height:rect.height - 2 * insetY };
}

export function takePartyCoverMotion(artwork) {
  const rect = getCoverRect(artwork);
  const flight = coverFlights.get(artwork);
  if (flight) {
    flight.cancel();
    cleanups.get(flight)?.();
  }
  return rect;
}

function animateCoverCrop(element, from, to, play, options) {
  if (!element.animate) return;
  const bitmap = element.querySelector('.album-art-image canvas:nth-last-child(1 of [data-cover-ready])');
  const ratio = bitmap?.height ? bitmap.width / bitmap.height : 1;
  const height = Math.max(from.height, to.height, from.width / ratio, to.width / ratio);
  const width = height * ratio;
  const edges = [from, to].map(rect => {
    const scale = Math.max(rect.width / ratio, rect.height) / height;
    return { scale, x:(width - rect.width / scale) / 2, y:(height - rect.height / scale) / 2 };
  });
  const frames = [from, to].map((rect, index) => {
    const { x, y, scale } = edges[index];
    return {
      translate:`${rect.left - to.left - x * scale}px ${rect.top - to.top - y * scale}px`,
      scale:String(scale),
      clipPath:`inset(${y}px ${x}px round ${16 / scale}px)`,
    };
  });
  const { width:oldWidth, height:oldHeight, willChange } = element.style;
  element.style.width = `${width}px`;
  element.style.height = `${height}px`;
  element.style.willChange = 'transform, clip-path';
  const animation = play(element, frames, { ...options, fill:'both' }, () => {
    if (animation.playState === 'finished') animation.cancel();
    element.style.width = oldWidth;
    element.style.height = oldHeight;
    element.style.willChange = willChange;
    coverCrops.delete(element);
  });
  if (animation) coverCrops.set(element, { animation, width, height, edges });
}

function isVisible(root, element) {
  return Boolean(element) && root.ownerDocument?.defaultView?.getComputedStyle(element).visibility !== 'hidden';
}

function readPanel(root, element) {
  const rect = element?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
  const opacity = root.ownerDocument?.defaultView?.getComputedStyle(element).opacity;
  return { rect, opacity:opacity == null ? 1 : Number(opacity) };
}

function readMotionBox(root, element) {
  const rect = element.getBoundingClientRect();
  const kind = element.getAttribute('data-party-motion');
  if (kind !== 'artist' && kind !== 'title') return { rect };
  if (!isVisible(root, element)) return { rect, hidden:true };
  const range = element.ownerDocument.createRange();
  range.selectNodeContents(element);
  const line = Array.from(range.getClientRects()).find(box => box.width && box.height);
  return { rect, line };
}

// Capture the rendered frame before React switches the grid. This also captures
// an interrupted flight, so a quick second click reverses without a jump.
export function snapshotPartyPlayer(root) {
  const motionElements = [...root.querySelectorAll('[data-party-motion]')]
    .filter(element => element.getAttribute('data-party-motion') !== 'art');
  const elements = new Map(motionElements.map(element => [element, readMotionBox(root, element)]));
  const library = root.querySelector('.player-library-shell');
  const libraryPanel = library?.parentElement;
  const artwork = root.querySelector('[data-party-shared-art]');
  const artworkRect = getCoverRect(artwork);
  return {
    elements, artwork, artworkRect, metadataVisible:isVisible(root, root.querySelector(METADATA)),
    sidebar:readPanel(root, root.querySelector('.party-sidebar')),
    library:libraryPanel && (libraryPanel.offsetWidth > 0 || libraryPanel.style.overflow === 'visible')
      ? readPanel(root, library) : null,
  };
}

export function cancelPartyPlayerMotion(animations) {
  for (const animation of [...animations]) {
    animation.cancel();
    // WAAPI queues the cancel event. Restore pinned room geometry now, before
    // measuring the next grid, not when that old event eventually arrives.
    cleanups.get(animation)?.();
  }
  animations.clear();
}

// Use the slot as the endpoint. The artwork inherits its layout from that slot.
export function animatePartyPlayer(snapshot, root, {
  open, instant, reduced, roomChanged = true, libraryChanged = false, libraryCollapsed, dockChanged,
  inlineLyrics, lyricsChanged, lyricsFlight,
}, animations) {
  cancelPartyPlayerMotion(animations);
  const sharedArt = root.querySelector('[data-party-shared-art]');
  const artSlot = root.querySelector('#player-album-art');
  const artRect = artSlot?.getBoundingClientRect();
  if (!snapshot || instant || reduced) return;

  const play = (element, frames, options, cleanup = () => {}) => {
    if (!element.animate) { cleanup(); return; }
    const animation = element.animate(frames, { easing: PARTY_PLAYER_EASE, ...options });
    animations.add(animation);
    if (element === sharedArt) coverFlights.set(element, animation);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      animations.delete(animation);
      cleanups.delete(animation);
      if (coverFlights.get(element) === animation) coverFlights.delete(element);
      cleanup();
    };
    cleanups.set(animation, release);
    animation.onfinish = animation.oncancel = release;
    return animation;
  };

  // Read all final boxes together before starting compositor animations.
  const after = new Map([...snapshot.elements.keys()].filter(element => root.contains(element))
    .map(element => [element, readMotionBox(root, element)]));
  const metadata = root.querySelector(METADATA);
  const metadataVisible = isVisible(root, metadata);
  if (lyricsChanged || (inlineLyrics && metadataVisible !== snapshot.metadataVisible)) {
    const fadeIn = element => play(element, [{ opacity:0 }, { opacity:1 }], { duration:200, delay:40, fill:'backwards' });
    const lyrics = inlineLyrics && root.querySelector('.player-inline-lyrics-slot .player-lyrics-panel');
    if (lyrics && !lyricsFlight) fadeIn(lyrics);
    if (metadataVisible && !snapshot.metadataVisible) fadeIn(metadata);
  }
  const oldArt = snapshot.artworkRect;
  if (sharedArt && sharedArt === snapshot.artwork && oldArt?.width && oldArt.height && artRect?.width && artRect.height) {
    const dx = oldArt.left - artRect.left;
    const dy = oldArt.top - artRect.top;
    if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5
      || Math.abs(oldArt.width - artRect.width) >= .5 || Math.abs(oldArt.height - artRect.height) >= .5) {
      const shape = coverShapeFrames(oldArt, artRect);
      const options = { duration:open ? 280 : 240, fill:'backwards' };
      if (shape) animateCoverCrop(sharedArt, oldArt, artRect, play, options);
      else play(sharedArt, [
        { translate:`${dx}px ${dy}px`, scale:String(oldArt.width / artRect.width) },
        { translate:'0px 0px', scale:'1' },
      ], options);
    }
  }
  for (const [element, { rect, line, hidden }] of after) {
    const { rect: old, line: oldLine, hidden: wasHidden } = snapshot.elements.get(element);
    if (hidden || wasHidden || !rect.width || !rect.height || !old.width || !old.height) continue;
    const kind = element.getAttribute('data-party-motion');
    if (kind === 'full-cover') {
      const dx = old.left - rect.left;
      const dy = old.top - rect.top;
      if ([dx, dy, old.width - rect.width, old.height - rect.height].some(delta => Math.abs(delta) >= .5)) {
        // Resize the absolute crop frame so object-fit preserves the artwork ratio.
        play(element, [
          { translate:`${dx}px ${dy}px`, width:`${old.width}px`, height:`${old.height}px` },
          { translate:'0px 0px', width:`${rect.width}px`, height:`${rect.height}px` },
        ], { duration:open ? 280 : 240 });
      }
      continue;
    }
    if (lyricsChanged && (kind === 'info' || !kind)) continue;
    const topLeft = kind === 'surface' || kind === 'seek';
    const isControl = kind === 'control';
    const anchor = kind === 'remaining' ? 1 : topLeft || kind === 'elapsed' ? 0 : .5;
    const text = line && oldLine;
    const dx = text ? oldLine.left - line.left : old.left - rect.left + (old.width - rect.width) * anchor;
    const dy = text ? oldLine.top - line.top : old.top - rect.top + (isControl ? (old.height - rect.height) / 2 : 0);
    const sx = text ? oldLine.height / line.height : topLeft || isControl ? old.width / rect.width : 1;
    const sy = text ? sx : kind === 'surface' || isControl ? old.height / rect.height : 1;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001) continue;
    const origin = text ? { transformOrigin:`${line.left - rect.left}px ${line.top - rect.top}px` } : {};
    play(element, [
      { ...origin, translate:`${dx}px ${dy}px`, scale:`${sx} ${sy}` },
      { ...origin, translate:'0px 0px', scale:'1 1' },
    ], { duration: open ? 280 : 240 });
  }

  function animatePanel(panel, previous, visible, clipped = false) {
    if (!panel?.animate) return;
    const parent = panel.parentElement;
    const bottom = parent.dataset?.side === 'bottom';
    const slide = parent.dataset?.side === 'right' ? 16 : bottom ? 0 : -16;
    if (visible) {
      const rect = panel.getBoundingClientRect();
      const movedDock = clipped && dockChanged;
      const dx = previous ? previous.rect.left - rect.left + (movedDock ? (previous.rect.width - rect.width) / 2 : 0) : slide;
      const dy = previous ? previous.rect.top - rect.top + (movedDock ? (previous.rect.height - rect.height) / 2 : 0) : bottom ? 16 : 0;
      play(panel, [
        { opacity:previous?.opacity ?? 0, transform:`translate(${dx}px, ${dy}px)` },
        { opacity:1, transform:'translate(0, 0)' },
      ], { duration:movedDock ? 240 : 200, delay:previous || clipped ? 0 : 40, fill:'backwards' });
    } else if (previous) {
      // Release layout space immediately and keep the inert panel visible until it fades out.
      const { rect, opacity } = previous;
      const bounds = parent.getBoundingClientRect();
      const pinned = { position:'absolute', left:`${rect.left - bounds.left}px`,
        top:`${rect.top - bounds.top}px`, width:`${rect.width}px`, height:`${rect.height}px` };
      if (!clipped) pinned.display = 'flex';
      const oldStyle = Object.fromEntries(Object.keys(pinned).map(key => [key, panel.style[key]]));
      const oldOverflow = parent.style.overflow;
      if (clipped) parent.style.overflow = 'visible';
      Object.assign(panel.style, pinned);
      play(panel, [
        { opacity, transform:'translate(0, 0)' },
        { opacity:0, transform:`translate(${slide}px, ${bottom ? 16 : 0}px)` },
      ], { duration:160 }, () => {
        Object.assign(panel.style, oldStyle);
        if (clipped) parent.style.overflow = oldOverflow;
      });
    }
  }

  if (roomChanged || (open && snapshot.sidebar?.opacity < 1)) {
    const sidebar = root.querySelector('.party-sidebar');
    animatePanel(sidebar, snapshot.sidebar, open && !sidebar?.hidden);
  }
  if (libraryChanged) {
    animatePanel(root.querySelector('.player-library-shell'), snapshot.library, !libraryCollapsed, true);
  }
}
