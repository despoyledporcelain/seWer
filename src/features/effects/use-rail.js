import { useRef, useCallback, useEffect } from 'react'
import { useSmoothPosition } from '../../shared/ui/use-smooth-position.js'
import { sliderValue, sliderFraction, pointerFraction } from '../../shared/ui/slider.js'

/* Звук получает округлённое значение раз в кадр; ручка следует всем
   событиям указателя, не прыгая по ступенькам 0.5 дБ. */
function useRail({ value, min, max, step, vertical, onChange }) {
  const ref = useRef(null);
  const dragging = useRef(false);
  const { target, position } = useSmoothPosition(value, min, max, dragging);
  const live = useRef(onChange);
  live.current = onChange;
  const pending = useRef(null);
  const frame = useRef(0);
  const committed = useRef(value);
  if (!dragging.current && pending.current === null) committed.current = value;
  const flush = useCallback(() => {
    frame.current = 0;
    if (pending.current !== null) {
      const v = pending.current;
      pending.current = null;
      committed.current = v;
      live.current(v);
    }
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  /* от чего считать шаг стрелками: от ещё не применённого значения, иначе
     быстрые нажатия считались бы от одного и того же props.value */
  const base = () => (pending.current !== null ? pending.current : committed.current);
  /* округление через *100: шаг 0.05 — это 0.05000000000000001 в двоичной
     дроби, и без него ползунок выдаёт значения вида 1.3000000000000003,
     которые потом не сравниваются ни с пресетом, ни с дефолтом */
  const apply = v => {
    pending.current = sliderValue(sliderFraction(v, min, max), min, max, step);
    if (!frame.current) frame.current = requestAnimationFrame(flush);
  };
  const pick = e => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || !r.height || !r.width) return;
    const fraction = pointerFraction(e, r, vertical);
    target.set(fraction);
    apply(min + fraction * (max - min));
  };
  const finish = () => {
    cancelAnimationFrame(frame.current);
    const final = pending.current ?? committed.current;
    flush();
    dragging.current = false;
    target.set(sliderFraction(final, min, max));
  };
  return {
    ref, position,
    onPointerDown: e => {
      if (e.button) return;                     /* правый клик — не наше дело */
      e.currentTarget.setPointerCapture(e.pointerId);
      dragging.current = true;
      pick(e);
    },
    onPointerMove: e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e); },
    onPointerUp: e => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      finish();
    },
    onPointerCancel: finish,
    onLostPointerCapture: () => { if (dragging.current) finish(); },
    /* мгновенный сброс (двойной клик по полосе). отменяем ещё не применённое
       значение от клика: иначе кадр после сброса вернул бы его обратно */
    reset: v => {
      pending.current = null;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      committed.current = v;
      target.set(sliderFraction(v, min, max));
      live.current(v);
    },
    onKeyDown: e => {
      const dir = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1
                : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();                       /* иначе стрелка крутит панель */
      apply(base() + dir * step * (e.shiftKey ? 5 : 1));
      target.set(sliderFraction(pending.current, min, max));
    },
  };
}

export { useRail }
