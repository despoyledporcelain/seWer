import { playIconHoverMotion } from './icon-hover-motion.js';
import { isFineHover } from './motion-lifecycle.js';

const discordGesture = {
  duration: 260,
  frames: [
    { transform: 'translate(-1px, 0.5px) rotate(-13deg) scale(1.02, 0.89)', offset: 0.24 },
    { transform: 'translate(1px, -2.5px) rotate(10deg) scale(1.12)', offset: 0.51 },
    { transform: 'rotate(-4deg) scale(1.02, 0.94)', offset: 0.79 },
  ],
};

export function playDiscordIconHover(event) {
  if (!isFineHover(event)) return;
  playIconHoverMotion(event.currentTarget.firstElementChild, discordGesture, { speed: 1 / 3.5 });
}
