import React, { useEffect, useRef } from 'react';
import logo from '../../../src-tauri/icons/128x128@2x.png';
import { createFeedbackMotion } from '../../shared/motion/motion-lifecycle.js';

export function AboutEmblem({ label, reduced }) {
  const objectRef = useRef(null);
  const imageRef = useRef(null);
  const feedbackRef = useRef(null);
  const drag = useRef(null);
  const dragged = useRef(false);

  useEffect(() => {
    const feedback = createFeedbackMotion(imageRef.current);
    feedbackRef.current = feedback;
    return () => feedback.cancel();
  }, [reduced]);

  const start = event => {
    if (!event.isPrimary || event.button !== 0 || drag.current) return;
    const button = event.currentTarget;
    feedbackRef.current?.cancel();
    button.setPointerCapture(event.pointerId);
    drag.current = { id:event.pointerId, x:event.clientX, y:event.clientY, size:button.offsetWidth };
    dragged.current = false;
    button.dataset.held = '';
  };
  const move = event => {
    const startPoint = drag.current;
    if (startPoint?.id !== event.pointerId) return;
    const dx = event.clientX - startPoint.x;
    const dy = event.clientY - startPoint.y;
    if (Math.hypot(dx, dy) > 5) dragged.current = true;
    if (reduced) return;
    const limit = startPoint.size / 2;
    const x = Math.max(-1, Math.min(1, dx / limit));
    const y = Math.max(-1, Math.min(1, dy / limit));
    objectRef.current.style.transform = `translate(${x * 10}px, ${y * 7}px) rotate(${x * 9}deg)`;
  };
  const release = (button, id) => {
    if (!drag.current || drag.current.id !== id) return;
    drag.current = null;
    objectRef.current.style.transform = '';
    delete button.dataset.held;
    if (button.hasPointerCapture(id)) button.releasePointerCapture(id);
  };
  const finish = event => release(event.currentTarget, event.pointerId);
  const pulse = event => {
    if (event.detail !== 0 && dragged.current) return;
    if (reduced) feedbackRef.current?.acknowledge(150);
    else feedbackRef.current?.pulse();
  };

  return (
    <button type="button" className="about-emblem" aria-label={label}
      onPointerDown={start} onPointerMove={move} onPointerUp={finish}
      onPointerCancel={finish} onLostPointerCapture={finish}
      onBlur={event => release(event.currentTarget, drag.current?.id)} onClick={pulse}>
      <span className="about-emblem-object" ref={objectRef} aria-hidden="true">
        <img className="about-emblem-image" ref={imageRef} src={logo} alt="" width={256} height={256} draggable={false}/>
      </span>
    </button>
  );
}
