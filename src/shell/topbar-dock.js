import { isFineHover } from '../shared/motion/motion-lifecycle.js';
import { subscribeReducedMotion } from '../shared/motion/motion-preference.js';

const REVEAL_EDGE = 10;
const NEAR_CONTROL_MARGIN = 14;
const HIDE_DELAY = 800;
const REVEAL_TIMING = { duration:360, easing:'ease-in-out' };
const MAGNIFY_RADIUS = 88;
const DOCK_BUTTONS = '.topbar-nav-button, .party-trigger, .topbar-sidebar-toggle';
const CONTENT_CONTROLS = 'button, a[href], input, select, textarea, label, [role="button"], [role="tab"], [contenteditable="true"]';
const PANEL_GESTURE = '[data-player-library-dragging], .player-sidebar-resizer[data-resizing]';

export function bindTopbarDock(bar, { autoHide = true } = {}) {
  if (!bar) return;
  const document = bar.ownerDocument;
  const window = document.defaultView;
  const listeners = new AbortController();
  const options = { passive:true, capture:true, signal:listeners.signal };
  let hideTimer = null;
  let pointerKeepsOpen = false;
  let scaledButtons = [];
  let animations = [];
  const visual = bar.firstElementChild;
  const marker = bar.querySelector?.('#topbar-reveal-marker');
  const content = bar.nextElementSibling;
  const finePointer = window.matchMedia('(hover: hover) and (pointer: fine)');
  const panelMoving = () => !!content?.querySelector(PANEL_GESTURE);

  function cancelTransition() {
    for (const animation of animations) animation.cancel();
    animations = [];
  }

  function setHidden(hidden) {
    const attribute = 'data-topbar-hidden';
    if (bar.hasAttribute(attribute) === hidden) return;
    if (!visual?.animate || !content?.animate || !finePointer.matches ||
      document.documentElement.hasAttribute('data-reduced-motion')) {
      cancelTransition();
      if (hidden) bar.setAttribute(attribute, '');
      else bar.removeAttribute(attribute);
      return;
    }

    const barStyle = window.getComputedStyle(visual);
    const from = { opacity:barStyle.opacity, transform:barStyle.transform };
    const before = content.getBoundingClientRect();
    const cover = content.querySelector('[data-player-active="true"] :is(#player-full-cover, #player-album-art)');
    const coverBefore = cover?.getBoundingClientRect();
    cancelTransition();
    if (hidden) bar.setAttribute(attribute, '');
    else bar.removeAttribute(attribute);
    // Commit the layout once. Animate the visual difference on the compositor.
    const after = content.getBoundingClientRect();
    const translate = before.top - after.top;
    const scale = before.height > 0 && after.height > 0 ? before.height / after.height : 1;
    const coverAfter = cover?.getBoundingClientRect();
    animations = [
      visual.animate([from, {
        opacity:hidden ? 0 : 1,
        transform:window.getComputedStyle(visual).transform,
      }], REVEAL_TIMING),
      content.animate([
        { transformOrigin:'top left', transform:`translateY(${translate}px) scaleY(${scale})` },
        { transformOrigin:'top left', transform:'translateY(0px) scaleY(1)' },
      ], REVEAL_TIMING),
    ];
    if (coverBefore?.width > 0 && coverBefore.height > 0 && coverAfter.width > 0 && coverAfter.height > 0) {
      // Express the old cover rectangle in the new root's coordinates, undoing the root's initial scale.
      const x = coverBefore.left - coverAfter.left;
      const y = (coverBefore.top - before.top) / scale - (coverAfter.top - after.top);
      const scaleX = coverBefore.width / coverAfter.width;
      const scaleY = coverBefore.height / coverAfter.height / scale;
      animations.push(cover.animate([
        { transformOrigin:'top left', transform:`translate(${x}px, ${y}px) scale(${scaleX}, ${scaleY})` },
        { transformOrigin:'top left', transform:'translate(0px, 0px) scale(1, 1)' },
      ], REVEAL_TIMING));
    }
  }

  function resetMagnification() {
    for (const button of scaledButtons) button.style.removeProperty('--topbar-icon-scale');
    scaledButtons = [];
  }

  function hideSoon() {
    if (!autoHide || pointerKeepsOpen || hideTimer !== null || bar.hasAttribute('data-topbar-hidden')) return;
    hideTimer = window.setTimeout(() => {
      hideTimer = null;
      if (panelMoving()) { hideSoon(); return; }
      if (!bar.querySelector?.(':focus-visible')) setHidden(true);
    }, HIDE_DELAY);
  }

  function cancelHide() {
    window.clearTimeout(hideTimer);
    hideTimer = null;
  }

  function reveal() {
    cancelHide();
    setHidden(false);
  }

  function updatePointer(event) {
    const insideBar = bar.contains(event.target);
    const overControl = !insideBar && !!event.target?.closest?.(CONTENT_CONTROLS);
    const hidden = bar.hasAttribute('data-topbar-hidden');
    const overBarArea = !hidden && (insideBar || event.clientY <= bar.offsetHeight);
    const closeControl = !hidden && overControl && event.clientY <= bar.offsetHeight + NEAR_CONTROL_MARGIN;
    pointerKeepsOpen = overBarArea || closeControl || !!event.buttons;
    if (pointerKeepsOpen || panelMoving()) cancelHide();
    else if (hidden && event.clientY <= REVEAL_EDGE && !overControl) reveal();
    else hideSoon();

    if (!insideBar || !isFineHover(event, window.matchMedia.bind(window)) ||
      document.documentElement.hasAttribute('data-reduced-motion')) {
      resetMagnification();
      return;
    }

    const buttons = Array.from(bar.querySelectorAll(DOCK_BUTTONS));
    const scales = buttons.map(button => {
      const { left, top, width, height } = button.getBoundingClientRect();
      const distance = Math.hypot(event.clientX - left - width / 2, event.clientY - top - height / 2);
      const proximity = Math.max(0, 1 - distance / MAGNIFY_RADIUS);
      return (1 + .14 * proximity ** 2).toFixed(3);
    });
    buttons.forEach((button, index) => {
      if (!button.disabled) button.style.setProperty('--topbar-icon-scale', scales[index]);
    });
    scaledButtons = buttons;
  }

  function leave() {
    pointerKeepsOpen = false;
    resetMagnification();
    hideSoon();
  }

  function showAfterStartup() {
    reveal();
    hideSoon();
  }

  document.addEventListener('pointermove', updatePointer, options);
  document.addEventListener('pointerover', updatePointer, options);
  document.addEventListener('pointerdown', updatePointer, options);
  document.addEventListener('pointerup', updatePointer, options);
  document.addEventListener('pointerout', event => {
    if (event.relatedTarget) return;
    // The WebView can report a null target when entering the native drag region.
    if (event.clientX > 0 && event.clientX < window.innerWidth && event.clientY > 0 &&
      event.clientY <= bar.offsetHeight && !bar.hasAttribute('data-topbar-hidden')) {
      updatePointer(event);
    } else leave();
  }, options);
  marker?.addEventListener('pointerenter', reveal, options);
  window.addEventListener('blur', leave, options);
  window.addEventListener('sewer:startup-finished', showAfterStartup, options);
  bar.addEventListener?.('focusin', event => { if (event.target.matches(':focus-visible')) reveal(); }, options);
  bar.addEventListener?.('focusout', event => { if (!bar.contains(event.relatedTarget)) hideSoon(); }, options);
  const unsubscribe = subscribeReducedMotion(({ matches }) => { if (matches) cancelTransition(); });
  hideSoon();

  return () => {
    listeners.abort();
    unsubscribe();
    window.clearTimeout(hideTimer);
    cancelTransition();
    bar.removeAttribute('data-topbar-hidden');
    resetMagnification();
  };
}
