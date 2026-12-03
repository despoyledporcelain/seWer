import { playIconHoverMotion } from './icon-hover-motion.js';
import { isFineHover } from './motion-lifecycle.js';

const gestures = {
  playlists: {
    duration: 250,
    frames: [
      { transform: 'perspective(48px) translate(1px, -2px) rotate(-10deg) rotateY(-46deg)', offset: 0.36 },
      { transform: 'perspective(48px) translate(0, -0.5px) rotate(4deg) rotateY(12deg)', offset: 0.72 },
    ],
  },
  home: {
    duration: 230,
    frames: [
      { transform: 'translate(-2px, 0) skewX(-11deg)', offset: 0.19 },
      { transform: 'translate(2px, -2px) skewX(8deg) scale(1.09)', offset: 0.49 },
      { transform: 'translate(-0.5px, 0) skewX(-3deg)', offset: 0.76 },
    ],
  },
  library: {
    duration: 260,
    frames: [
      { transform: 'translateY(1px) scale(1.13, 0.85)', offset: 0.15 },
      { transform: 'translateY(-4px) rotate(-11deg) scale(0.96, 1.16)', offset: 0.43 },
      { transform: 'translateY(1px) rotate(4deg) scale(1.1, 0.89)', offset: 0.73 },
    ],
  },
  search: {
    duration: 290,
    frames: [
      { transform: 'translate(-3.5px, 1px) rotate(-21deg)', offset: 0.23 },
      { transform: 'translate(0, -3.2px) rotate(-8deg) scale(1.08)', offset: 0.40, easing: 'linear' },
      { transform: 'translate(3.2px, -1px) rotate(15deg) scale(1.15)', offset: 0.57 },
      { transform: 'translate(2.4px, -0.4px) rotate(11deg) scale(1.08)', offset: 0.71 },
    ],
  },
  history: {
    duration: 280,
    frames: [
      { transform: 'rotate(-17deg) scale(1.09)', offset: 0.36 },
      { transform: 'rotate(4deg)', offset: 0.74 },
    ],
    hands: [
      { transform: 'rotate(0turn)' },
      { transform: 'rotate(-1.06turn)', offset: 0.69 },
      { transform: 'rotate(-1turn)' },
    ],
  },
  source: {
    duration: 250,
    frames: [
      { transform: 'perspective(40px) translateY(-2px) rotateX(-52deg) scale(1.1)', offset: 0.4 },
      { transform: 'perspective(40px) rotateX(13deg)', offset: 0.74 },
    ],
  },
  party: {
    duration: 270,
    frames: [
      { transform: 'translateY(-2px) scale(1.16)', offset: 0.26 },
      { transform: 'scale(0.94)', offset: 0.46 },
      { transform: 'translateY(-1px) scale(1.1)', offset: 0.68 },
    ],
  },
  sidebar: {
    duration: 210,
    frames: [
      { transform: 'translateX(-2.5px) scale(1.13, 0.95)', offset: 0.34 },
      { transform: 'translateX(1px)', offset: 0.68 },
    ],
  },
  minimize: {
    duration: 200,
    frames: [
      { transform: 'translateY(3px) scaleX(0.65)', offset: 0.4 },
      { transform: 'translateY(-0.75px) scaleX(1.09)', offset: 0.74 },
    ],
  },
  close: {
    duration: 180,
    frames: [
      { transform: 'rotate(17deg) scale(0.79)', offset: 0.36 },
      { transform: 'rotate(-5deg) scale(1.08)', offset: 0.72 },
    ],
  },
  previous: {
    duration: 190,
    frames: [
      { transform: 'translateX(-3px) scaleX(0.92)', offset: 0.38 },
      { transform: 'translateX(0.8px)', offset: 0.73 },
    ],
  },
  next: {
    duration: 190,
    frames: [
      { transform: 'translateX(3px) scaleX(0.92)', offset: 0.38 },
      { transform: 'translateX(-0.8px)', offset: 0.73 },
    ],
  },
  playback: {
    duration: 200,
    frames: [
      { transform: 'scale(0.88)', offset: 0.2 },
      { transform: 'scale(1.2)', offset: 0.51 },
      { transform: 'scale(0.98)', offset: 0.8 },
    ],
  },
};

export function bindTopbarIconHover(titlebar) {
  const onPointerOver = event => {
    const button = event.target.closest('button[data-topbar-motion]');
    if (!button || button.disabled || button.contains(event.relatedTarget) || !isFineHover(event)) return;
    playTopbarIconMotion(button.firstElementChild, button.dataset.topbarMotion, { speed: 1 / 3.5 });
  };
  titlebar?.addEventListener('pointerover', onPointerOver);
  return () => titlebar?.removeEventListener('pointerover', onPointerOver);
}

export function playTopbarIconMotion(icon, tab, { speed = 1 } = {}) {
  const gesture = gestures[tab];
  const companion = gesture?.hands && {
    element: icon?.querySelector('.history-icon-hands'),
    frames: gesture.hands,
  };
  playIconHoverMotion(icon, gesture, { speed, companion });
}
