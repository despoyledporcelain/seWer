import { reducedMotionNow, subscribeReducedMotion } from './motion-preference.js'

/* Плавный скролл с перехватом пользователем. ⚠️ раньше анимацию было
   невозможно прервать: колесо мыши во время автоскролла (переход к треку
   из библиотеки, ведение по тексту песни) — список 420-480мс «убегал»
   из-под руки, потому что rAF продолжал перезаписывать `scrollTop`.
   плюс два вызова подряд (быстрое next/prev) писали в один scrollTop
   ДВУМЯ циклами, и порог был `if (!delta)` — только на точное равенство
   нулю, то есть при delta 0.4px анимация 420мс рисовала нулевое изменение. */
const _smoothScrolls = new WeakMap();
function smoothScroll(el, targetTop, duration, onComplete, axis = 'scrollTop',
                      ease = x => x < 0.5 ? 2*x*x : 1 - Math.pow(-2*x + 2, 2)/2) {
  stopSmoothScroll(el);
  if (reducedMotionNow()) { el[axis] = targetTop; onComplete?.(); return; }
  const startTop = el[axis];
  const delta    = targetTop - startTop;
  if (Math.abs(delta) < 1) { onComplete?.(); return; }
  const t0 = performance.now();
  const unsubscribe = subscribeReducedMotion(event => {
    if (!event.matches) return;
    el[axis] = targetTop;
    owner.onComplete = null;
    stopSmoothScroll(el);
    onComplete?.();
  });
  const owner = { frame: 0, unsubscribe, cancelled: false, onComplete };
  const tick = now => {
    if (owner.cancelled) return;
    const p = Math.min((now - t0) / duration, 1);
    el[axis] = startTop + delta * ease(p);
    if (p < 1) owner.frame = requestAnimationFrame(tick);
    else { unsubscribe(); _smoothScrolls.delete(el); onComplete?.(); }
  };
  owner.frame = requestAnimationFrame(tick);
  _smoothScrolls.set(el, owner);
}
function stopSmoothScroll(el) {
  const h = _smoothScrolls.get(el);
  if (h) {
    h.cancelled = true;
    cancelAnimationFrame(h.frame);
    h.unsubscribe();
    _smoothScrolls.delete(el);
    h.onComplete?.();
  }
}
/* пользователь перехватывает автоскролл. вешается на сам скроллер */
function bindScrollInterrupt(el) {
  const stop = () => stopSmoothScroll(el);
  el.addEventListener('wheel', stop, { passive: true });
  el.addEventListener('touchstart', stop, { passive: true });
  el.addEventListener('pointerdown', stop);
  return () => {
    el.removeEventListener('wheel', stop);
    el.removeEventListener('touchstart', stop);
    el.removeEventListener('pointerdown', stop);
    stopSmoothScroll(el);
  };
}

function followLyricRow(list, row, reduced) {
  const top = Math.max(0, row.offsetTop + (row.offsetHeight - list.clientHeight) / 2);
  if (reduced) list.scrollTop = top;
  else smoothScroll(list, top, 460, undefined, 'scrollTop', progress => 1 - (1 - progress) ** 3);
}

export { smoothScroll, stopSmoothScroll, bindScrollInterrupt, followLyricRow }
