export const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';
const MOTION_STORAGE_KEY = 'sewer:reduce-motion';
const overrideListeners = new Set();
let appReducedMotion = false;

try {
  appReducedMotion = globalThis.localStorage?.getItem(MOTION_STORAGE_KEY) === 'true';
} catch {}

export function appReducedMotionNow() {
  return appReducedMotion;
}

function updateAppReducedMotion(enabled) {
  if (appReducedMotion === enabled) return;
  appReducedMotion = enabled;
  for (const listener of overrideListeners) listener();
}

export function setAppReducedMotion(enabled) {
  try {
    if (enabled) globalThis.localStorage?.setItem(MOTION_STORAGE_KEY, 'true');
    else globalThis.localStorage?.removeItem(MOTION_STORAGE_KEY);
  } catch {}
  updateAppReducedMotion(enabled);
}

globalThis.addEventListener?.('storage', event => {
  if (event.key === MOTION_STORAGE_KEY || event.key === null) {
    updateAppReducedMotion(event.newValue === 'true');
  }
});

export function reducedMotionNow() {
  return appReducedMotion || !!globalThis.matchMedia?.(REDUCED_MOTION_QUERY)?.matches;
}
export function subscribeReducedMotion(callback, media = globalThis.matchMedia?.(REDUCED_MOTION_QUERY)) {
  const notify = () => callback({ matches: appReducedMotion || !!media?.matches });
  overrideListeners.add(notify);
  if (media?.addEventListener) media.addEventListener('change', notify);
  else media?.addListener?.(notify);
  return () => {
    overrideListeners.delete(notify);
    if (media?.removeEventListener) media.removeEventListener('change', notify);
    else media?.removeListener?.(notify);
  };
}

// Settle the known cover-only layers; never reset a positioning ancestor.
export function animateHeroFlight(element, clip, from, to, options, reduced = reducedMotionNow(), subscribe = subscribeReducedMotion) {
  const transform = point => `translate3d(${point.x}px, ${point.y}px, 0) scale(${point.scale})`;
  let alive = true, move, morph;
  const settle = () => {
    if (!alive) return;
    element.style.transform = transform(to);
    clip.style.borderRadius = to.br;
    move?.cancel(); morph?.cancel();
  };
  if (reduced || !element.animate || !clip.animate) settle();
  else {
    move = element.animate([{ transform: transform(from) }, { transform: transform(to) }], options);
    morph = clip.animate([{ borderRadius: from.br }, { borderRadius: to.br }], { ...options, duration: options.duration * 0.55 });
  }
  const unsubscribe = subscribe(event => { if (event.matches) settle(); });
  return () => { alive = false; unsubscribe(); move?.cancel(); morph?.cancel(); };
}

export function heroMayReveal(ready, elapsed, limit) {
  return ready || elapsed >= limit;
}
