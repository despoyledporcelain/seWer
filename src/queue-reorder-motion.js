import { animate } from 'framer-motion';

const SPRING = { type: 'spring', stiffness: 440, damping: 30, mass: 0.7 };
export const ROW_REST = { x: 0, y: 0, tilt: 0, lift: 0 };

function paint(row, pose) {
  row.pose = pose;
  const { style } = row.element;
  style.translate = `${pose.x}px ${pose.y}px`;
  style.rotate = `${pose.tilt}deg`;
  style.scale = `${1 + pose.lift * 0.022} ${1 - pose.lift * 0.013}`;
}

export function stopQueueRow(row) {
  row.flight?.stop();
  row.flight = null;
}

export function resetQueueRow(row) {
  stopQueueRow(row);
  row.pose = row.target = ROW_REST;
  row.element.removeAttribute('data-dragging');
  for (const property of ['translate', 'rotate', 'scale']) row.element.style.removeProperty(property);
}

export function moveQueueRow(row, target, immediate) {
  stopQueueRow(row);
  row.target = target;
  if (immediate) {
    paint(row, target);
    if (target === ROW_REST) resetQueueRow(row);
    return;
  }
  const from = row.pose;
  row.flight = animate(0, 1, {
    ...SPRING,
    onUpdate: progress => {
      const mix = key => from[key] + (target[key] - from[key]) * progress;
      paint(row, { x: mix('x'), y: mix('y'), tilt: mix('tilt'), lift: mix('lift') });
    },
    onComplete: () => {
      row.flight = null;
      if (target === ROW_REST) resetQueueRow(row);
    },
  });
}

export function queueDropIndex(slots, from, draggedTop) {
  const center = draggedTop + slots[from].height / 2;
  let to = from;
  const midpoint = slot => slot.top + slot.height / 2;
  const boundary = (first, second) => (midpoint(slots[first]) + midpoint(slots[second])) / 2;
  while (to > 0 && center < boundary(to - 1, to)) to--;
  while (to < slots.length - 1 && center > boundary(to, to + 1)) to++;
  return to;
}
