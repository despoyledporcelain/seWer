import { playIconHoverMotion } from './icon-hover-motion.js';
import { isFineHover } from './motion-lifecycle.js';
import { playTopbarIconMotion } from './topbar-icon-motion.js';

const gestures = {
  pulse: { duration: 230, frames: [
    { transform: 'scale(1.16)', offset: 0.32 },
    { transform: 'scale(0.96)', offset: 0.66 },
  ] },
  shuffle: { duration: 220, frames: [
    { transform: 'translateX(-1px) skewX(-10deg)', offset: 0.28 },
    { transform: 'translateX(1.5px) skewX(8deg)', offset: 0.60 },
  ] },
  repeat: { duration: 240, frames: [
    { transform: 'rotate(15deg) scale(1.08)', offset: 0.40 },
    { transform: 'rotate(-4deg)', offset: 0.72 },
  ] },
  lyrics: { duration: 210, frames: [
    { transform: 'translateY(-2px) scaleY(1.1)', offset: 0.40 },
  ] },
  effects: { duration: 230, frames: [
    { transform: 'scaleY(0.83)', offset: 0.22 },
    { transform: 'scaleY(1.14)', offset: 0.53 },
  ] },
  queue: { duration: 220, frames: [
    { transform: 'translate(1px, -2px) rotate(8deg)', offset: 0.42 },
  ] },
  expand: { duration: 200, frames: [
    { transform: 'scale(1.19)', offset: 0.45 },
  ] },
  refresh: { duration: 240, frames: [
    { transform: 'rotate(32deg)', offset: 0.46 },
  ] },
  edit: { duration: 230, frames: [
    { transform: 'translate(1px, -1.5px) rotate(-13deg)', offset: 0.44 },
  ] },
  nudge: { duration: 190, frames: [
    { transform: 'translateX(2px)', offset: 0.42 },
  ] },
  back: { duration: 190, frames: [
    { transform: 'translateX(-2px)', offset: 0.42 },
  ] },
};

export function bindControlIconHover(root) {
  const onPointerOver = event => {
    const control = event.target.closest?.('[data-icon-motion]');
    if (!control || control.matches(':disabled, [aria-disabled="true"]') || control.contains(event.relatedTarget) || !isFineHover(event)) return;
    const icon = control.querySelector('[data-hover-glyph]') ?? control.firstElementChild;
    const name = control.dataset.iconMotion;
    if (gestures[name]) playIconHoverMotion(icon, gestures[name]);
    else playTopbarIconMotion(icon, name);
  };
  root.addEventListener('pointerover', onPointerOver);
  return () => root.removeEventListener('pointerover', onPointerOver);
}
