import { reducedMotionNow, subscribeReducedMotion } from './motion-preference.js';

const animationId = 'icon-hover';

export function playIconHoverMotion(icon, gesture, { speed = 1, companion } = {}) {
  if (!icon?.animate || !gesture || reducedMotionNow()) return;
  if (icon.getAnimations().some(animation => animation.id === animationId)) return;

  const easing = getComputedStyle(icon).getPropertyValue('--ease-out').trim();
  const duration = gesture.duration / speed;
  const animate = (element, frames, options) => element.animate(
    frames.map(frame => ({ easing, ...frame })),
    { duration, ...options },
  );
  const animation = animate(icon, [
    { transform: 'none' },
    ...gesture.frames,
    { transform: 'none' },
  ], { id: animationId });
  const companionAnimation = companion?.element && animate(companion.element, companion.frames);
  const unsubscribe = subscribeReducedMotion(event => {
    if (event.matches) {
      animation.cancel();
      companionAnimation?.cancel();
    }
  });
  animation.onfinish = animation.oncancel = unsubscribe;
}
