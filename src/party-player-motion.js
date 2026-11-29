export const PARTY_PLAYER_EASE = 'cubic-bezier(0.22, 1, 0.36, 1)';
const cleanups = new WeakMap();

function readPanel(root, element) {
  const rect = element?.getBoundingClientRect();
  if (!rect?.width || !rect.height) return null;
  const opacity = root.ownerDocument?.defaultView?.getComputedStyle(element).opacity;
  return { rect, opacity:opacity == null ? 1 : Number(opacity) };
}

// Capture the rendered frame before React switches the grid. This also captures
// an interrupted flight, so a quick second click reverses without a jump.
export function snapshotPartyPlayer(root) {
  const motionElements = [...root.querySelectorAll('[data-party-motion]')]
    .filter(element => element.getAttribute('data-party-motion') !== 'art');
  const elements = new Map(motionElements.map(element => [element, {
    rect: element.getBoundingClientRect(),
  }]));
  const library = root.querySelector('.player-library-shell');
  const libraryPanel = library?.parentElement;
  const artwork = root.querySelector('[data-party-shared-art]');
  const artworkRect = artwork?.getBoundingClientRect();
  return {
    elements, artwork, artworkRect,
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
export function animatePartyPlayer(snapshot, root, { open, instant, reduced, roomChanged = true, libraryChanged = false, libraryCollapsed, dockChanged }, animations) {
  cancelPartyPlayerMotion(animations);
  const sharedArt = root.querySelector('[data-party-shared-art]');
  const artSlot = root.querySelector('#player-album-art');
  const artRect = artSlot?.getBoundingClientRect();
  if (!snapshot || instant || reduced) return;

  const play = (element, frames, options, cleanup = () => {}) => {
    if (!element.animate) { cleanup(); return; }
    const animation = element.animate(frames, { easing: PARTY_PLAYER_EASE, ...options });
    animations.add(animation);
    let released = false;
    const release = () => {
      if (released) return;
      released = true;
      animations.delete(animation);
      cleanups.delete(animation);
      cleanup();
    };
    cleanups.set(animation, release);
    animation.onfinish = animation.oncancel = release;
  };

  // Read all final boxes together before starting compositor animations.
  const after = new Map([...snapshot.elements.keys()].filter(element => root.contains(element))
    .map(element => [element, element.getBoundingClientRect()]));
  const oldArt = snapshot.artworkRect;
  if (sharedArt && sharedArt === snapshot.artwork && oldArt?.width && oldArt.height && artRect?.width && artRect.height) {
    const dx = oldArt.left - artRect.left;
    const dy = oldArt.top - artRect.top;
    const scale = oldArt.width / artRect.width;
    if (Math.abs(dx) >= 0.5 || Math.abs(dy) >= 0.5 || Math.abs(scale - 1) >= 0.001) {
      play(sharedArt, [
        { translate: `${dx}px ${dy}px`, scale: String(scale) },
        { translate: '0px 0px', scale: '1' },
      ], { duration: open ? 280 : 240, fill:'backwards' });
    }
  }
  for (const [element, rect] of after) {
    const { rect: old } = snapshot.elements.get(element);
    if (!rect.width || !rect.height || !old.width || !old.height) continue;
    const kind = element.getAttribute('data-party-motion');
    const topLeft = kind === 'surface' || kind === 'seek';
    const isControl = kind === 'control';
    const anchor = kind === 'remaining' ? 1 : topLeft || kind === 'elapsed' ? 0 : .5;
    const dx = old.left - rect.left + (old.width - rect.width) * anchor;
    const dy = old.top - rect.top + (isControl ? (old.height - rect.height) / 2 : 0);
    const sx = topLeft || isControl ? old.width / rect.width : 1;
    const sy = kind === 'surface' || isControl ? old.height / rect.height : 1;
    if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5 && Math.abs(sx - 1) < 0.001 && Math.abs(sy - 1) < 0.001) continue;
    play(element, [
      { translate:`${dx}px ${dy}px`, scale:`${sx} ${sy}` },
      { translate:'0px 0px', scale:'1 1' },
    ], { duration: open ? 280 : 240 });
  }

  function animatePanel(panel, previous, visible, clipped = false) {
    if (!panel?.animate) return;
    const parent = panel.parentElement;
    const bottom = parent.dataset?.side === 'bottom';
    const slide = parent.dataset?.side === 'right' ? 16 : bottom ? 0 : -16;
    if (visible) {
      const rect = panel.getBoundingClientRect();
      const dx = previous ? previous.rect.left - rect.left + (dockChanged && clipped ? (previous.rect.width - rect.width) / 2 : 0) : slide;
      const dy = previous ? previous.rect.top - rect.top + (dockChanged && clipped ? (previous.rect.height - rect.height) / 2 : 0) : bottom ? 16 : 0;
      play(panel, [
        { opacity:dockChanged && clipped ? .72 : previous?.opacity ?? 0, transform:`translate(${dx}px, ${dy}px)` },
        { opacity:1, transform:'translate(0, 0)' },
      ], { duration:dockChanged && clipped ? 240 : 200, delay:previous || clipped ? 0 : 40, fill:'backwards' });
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
