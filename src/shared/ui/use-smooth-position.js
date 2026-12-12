import { useMotionValue, useSpring } from 'framer-motion'
import { useLayoutEffect } from 'react'
import { useReducedMotion } from '../motion/use-motion-preference.js'
import { sliderFraction } from './slider.js'

/* Позиция непрерывна даже при дискретном шаге значения. Один критически
   затухающий spring для настроек, эквалайзера и скорости. Двигается DOM,
   а не React, поэтому анимация не пересобирает плеер каждым кадром. */
function useSmoothPosition(value, min, max, dragging) {
  const reduced = useReducedMotion();
  const target = useMotionValue(sliderFraction(value, min, max));
  const spring = useSpring(target, { stiffness: 700, damping: 38, mass: 0.45 });
  useLayoutEffect(() => {
    if (!dragging.current) target.set(sliderFraction(value, min, max));
  }, [value, min, max, target, dragging]);
  useLayoutEffect(() => { if (reduced) spring.jump(target.get()); }, [reduced, spring, target]);
  return { target, position: reduced ? target : spring };
}

export { useSmoothPosition }
