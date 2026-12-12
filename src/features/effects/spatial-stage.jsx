import { useLayoutEffect, useRef } from 'react';
import { FEEDBACK_EASE } from '../../shared/motion/motion-lifecycle.js';
import { spatialPosition, spatialPositionAt } from '../../playback/spatial-audio.js';

const WIDTH = 260;
const HEIGHT = 170;
const CENTER_X = WIDTH / 2;
const CENTER_Y = HEIGHT / 2;
const RADIUS_X = 109;
const RADIUS_Y = 64;
const ARROWS = {
  ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0],
};

export function SpatialStage({ settings, active, reduced, feedback, label, front, back, onPreview, onCommit }) {
  const marker = useRef(null);
  const orbit = useRef(null);
  const ripple = useRef(null);
  const wave = useRef(null);
  const lastFeedback = useRef(feedback);
  const drag = useRef(null);
  const pending = useRef(null);
  const props = useRef({ settings, onPreview });
  const draw = ({ x, z }) => {
    marker.current?.setAttribute('transform', `translate(${CENTER_X + x * RADIUS_X} ${CENTER_Y + z * RADIUS_Y})`);
    const radius = Math.hypot(x, z);
    if (orbit.current) {
      orbit.current.rx.baseVal.value = RADIUS_X * radius;
      orbit.current.ry.baseVal.value = RADIUS_Y * radius;
    }
  };
  useLayoutEffect(() => {
    const previous = lastFeedback.current;
    lastFeedback.current = feedback;
    if (!active || reduced || previous === feedback || !ripple.current?.animate) return;
    const prior = wave.current?.playState === 'running' ? getComputedStyle(ripple.current) : null;
    const from = prior
      ? { opacity: prior.opacity, transform: prior.transform }
      : { opacity: 0.9, transform: 'scale(0.92)' };
    wave.current?.cancel();
    wave.current = ripple.current.animate([
      { ...from, easing: FEEDBACK_EASE },
      { opacity: 0.72, offset: 0.38, easing: FEEDBACK_EASE },
      { opacity: 0, transform: 'scale(1.72)' },
    ], { duration: 720 });
  }, [active, feedback, reduced]);
  useLayoutEffect(() => () => wave.current?.cancel(), [active, reduced]);
  useLayoutEffect(() => {
    const previous = props.current.settings;
    if (previous.since !== settings.since || previous.x !== settings.x || previous.z !== settings.z) {
      pending.current = null;
    }
    props.current = { settings, onPreview };
    draw(drag.current?.position ?? pending.current ?? spatialPositionAt(settings, reduced ? settings.since : undefined));
  });
  useLayoutEffect(() => {
    if (!active || reduced || !settings.enabled || settings.mode !== 'orbit') return;
    let frame;
    const advance = () => {
      if (!drag.current && !pending.current) draw(spatialPositionAt(props.current.settings));
      frame = requestAnimationFrame(advance);
    };
    frame = requestAnimationFrame(advance);
    return () => cancelAnimationFrame(frame);
  }, [active, reduced, settings.enabled, settings.mode]);
  useLayoutEffect(() => {
    if (!active) return;
    return () => {
      if (drag.current) {
        drag.current = null;
        props.current.onPreview(null);
      }
    };
  }, [active]);

  const fromPointer = (surface, event) => {
    const rect = surface.getBoundingClientRect();
    return spatialPosition(
      ((event.clientX - rect.left) / rect.width * WIDTH - CENTER_X) / RADIUS_X,
      ((event.clientY - rect.top) / rect.height * HEIGHT - CENTER_Y) / RADIUS_Y,
    );
  };
  const move = event => {
    if (drag.current?.id !== event.pointerId) return;
    const position = fromPointer(event.currentTarget, event);
    drag.current.position = position;
    draw(position);
    onPreview(position);
  };
  const commit = position => {
    pending.current = position;
    draw(position);
    onCommit(position);
  };
  const release = event => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    commit(fromPointer(event.currentTarget, event));
  };
  const cancel = event => {
    if (drag.current?.id !== event.pointerId) return;
    drag.current = null;
    onPreview(null);
    draw(spatialPositionAt(settings, reduced ? settings.since : undefined));
  };

  return (
    <figure className="spatial-stage" data-enabled={settings.enabled}>
      <span className="spatial-direction spatial-direction-front" aria-hidden="true">{front}</span>
      <button type="button" className="spatial-field" aria-label={label}
        onPointerDown={event => {
          if (!event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId };
          move(event);
        }}
        onPointerMove={move} onPointerUp={release} onPointerCancel={cancel} onLostPointerCapture={cancel}
        onKeyDown={event => {
          const direction = Object.hasOwn(ARROWS, event.key) ? ARROWS[event.key] : null;
          if (!direction && event.key !== 'Home') return;
          event.preventDefault();
          event.stopPropagation();
          const { x, z } = pending.current ?? spatialPositionAt(settings, reduced ? settings.since : undefined);
          const step = event.shiftKey ? 0.02 : 0.07;
          commit(direction ? spatialPosition(x + direction[0] * step, z + direction[1] * step) : { x: 0, z: 0 });
        }}>
        <svg viewBox={`0 0 ${WIDTH} ${HEIGHT}`} aria-hidden="true">
          {[1, 0.83, 0.66, 0.49].map(scale =>
            <ellipse key={scale} className={scale === 1 ? 'spatial-edge' : 'spatial-groove'}
              cx={CENTER_X} cy={CENTER_Y} rx={RADIUS_X * scale} ry={RADIUS_Y * scale}/>)}
          <path className="spatial-cue" d="M13 85h13m208 0h13M130 17v8m0 120v8"/>
          {settings.mode === 'orbit' && <ellipse ref={orbit} className="spatial-orbit" cx={CENTER_X} cy={CENTER_Y}/>}
          <g ref={ripple} className="spatial-ripple">
            {[36, 49, 63].map(radius => <ellipse key={radius} cx={CENTER_X} cy={CENTER_Y} rx={radius} ry={radius * 0.6}/>)}
          </g>
          <image href="/assets/sewer-stage-logo.png" x={CENTER_X - 34} y={CENTER_Y - 17} width="68" height="34"/>
          <g ref={marker} className="spatial-source">
            <circle className="spatial-halo" r="12"/>
            <path className="spatial-source-dot" d="M0-6 6 0 0 6-6 0Z"/>
          </g>
        </svg>
      </button>
      <span className="spatial-direction spatial-direction-back" aria-hidden="true">{back}</span>
    </figure>
  );
}
