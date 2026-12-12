import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import MotionIcon from '../../shared/ui/motion-icon.jsx';
import './discovery.css';

const MOODS = ['calm', 'flow', 'energy'];
const STRANDS = 18;
const SAMPLES = 92;
const OPACITY = [0.15, 0.27, 0.42, 0.62, 0.84];
const TAU = Math.PI * 2;

function waveShape(u, time) {
  const sweep = TAU * u;
  const swell = -0.5 * sweep + 0.64 * time + 0.7;
  const turn = 1.12 * sweep - 0.88 * time - 0.6;
  const peaks = 2.15 * sweep - 1.72 * time - 0.8;
  return [
    0.16 * Math.sin(swell),
    0.21 * Math.sin(turn) + 0.045 * Math.sin(turn * 2 + 0.7),
    0.20 * Math.sin(peaks) + 0.075 * Math.sin(peaks * 2 + 0.6),
  ];
}

export function DiscoveryIcon({ size } = {}) {
  return <span aria-hidden="true" className="discovery-icon" style={size ? { '--discovery-icon-size': `${size}px` } : undefined}/>;
}

function ParticleWave({ mood, familiarity, animated, accent, pointer }) {
  const canvasRef = useRef(null);
  const inputs = useRef({ mood, familiarity, animated, accent });
  const refresh = useRef(null);

  useLayoutEffect(() => {
    inputs.current = { mood, familiarity, animated, accent };
    refresh.current?.();
  }, [mood, familiarity, animated, accent]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const brushes = OPACITY.map(alpha => ({ alpha, points: [] }));
    const weights = MOODS.map(value => Number(value === inputs.current.mood));
    let mix = inputs.current.familiarity / 100;
    let width = 0, height = 0, frame = 0, last = null, inView = false, time = 0;
    let cursor = { x:0, y:0, strength:0 };
    let lastAccent;

    const paint = (elapsed = 0) => {
      if (!width || !height) return;
      const { mood, familiarity, animated, accent } = inputs.current;
      const response = animated ? 1 - Math.exp(-elapsed / 85) : 1;
      for (let i = 0; i < weights.length; i++) {
        weights[i] += (Number(mood === MOODS[i]) - weights[i]) * response;
      }
      mix += (familiarity / 100 - mix) * response;
      time += (elapsed / 1000) * (weights[0] + weights[1] * 0.82 + weights[2] * 0.75);
      const target = animated && pointer.current;
      const follow = 1 - Math.exp(-elapsed / 115);
      if (target) {
        if (cursor.strength < 0.01) cursor = { ...target, strength:0 };
        cursor.x += (target.x - cursor.x) * follow;
        cursor.y += (target.y - cursor.y) * follow;
      }
      cursor.strength = animated ? cursor.strength + (Number(Boolean(target)) - cursor.strength) * follow : 0;
      if (lastAccent !== accent) {
        // Keep the particles silver, with a little of the current app accent.
        const tint = [accent.r, accent.g, accent.b].map(channel => Math.round(220 * 0.76 + channel * 0.24));
        for (const brush of brushes) brush.fill = `rgba(${tint.join(',')}, ${brush.alpha})`;
        lastAccent = accent;
      }
      ctx.clearRect(0, 0, width, height);
      for (const brush of brushes) brush.points.length = 0;
      const scale = Math.min(1.12, Math.max(0.75, width / 460));
      const spread = 0.067 + 0.23 * mix;
      const cursorX = cursor.x * width, cursorY = cursor.y * height;
      const influence = Math.min(105, height * 0.48);
      const nudging = cursor.strength > 0.008;
      for (let j = 0; j < SAMPLES; j++) {
        const u = (j / SAMPLES + time * 0.075) % 1;
        const [calm, flow, energy] = waveShape(u, time);
        const center = 0.5 + calm * weights[0] + flow * weights[1] + energy * weights[2];
        const fade = Math.min(1, u * 7, (1 - u) * 8);
        const twist = u * 7.5 - time * 1.28;
        const face = Math.sin(twist);
        const edge = Math.cos(twist);
        const pulse = Math.sin(u * 22 - time * 3);
        for (let i = 0; i < STRANDS; i++) {
          const lane = 2 * i / (STRANDS - 1) - 1;
          const scatter = ((i * 31 + j * 17) % 43) / 42;
          const depth = lane * edge;
          const drift = (scatter - 0.5) * mix * Math.abs(lane);
          const x = width * (0.024 + 0.952 * u + fade * (depth * spread * 0.17 + drift * 0.055));
          const y = height * (center + fade * (lane * spread * (0.28 + 0.62 * face) +
            drift * 0.31 + pulse * depth * 0.029));
          const light = fade * (2.1 + depth + scatter * 1.25 + pulse * 0.43);
          if (light < 0.4) continue;
          const radius = scale * (0.96 + scatter * 0.96 + Math.max(0, depth) * 0.47);
          const dx = x - cursorX, dy = y - cursorY;
          const proximity = nudging ? Math.max(0, 1 - (dx * dx + dy * dy) / (influence * influence)) : 0;
          const nudge = cursor.strength * proximity * proximity * 0.34;
          brushes[Math.min(OPACITY.length - 1, Math.floor(light))].points.push(x + dx * nudge, y + dy * nudge, radius);
        }
      }
      for (const { fill, points } of brushes) {
        ctx.fillStyle = fill;
        ctx.beginPath();
        for (let point = 0; point < points.length; point += 3) {
          const x = points[point], y = points[point + 1], radius = points[point + 2];
          ctx.moveTo(x + radius, y);
          ctx.arc(x, y, radius, 0, Math.PI * 2);
        }
        ctx.fill();
      }
    };

    const tick = now => {
      if (last == null || now - last >= 15) {
        paint(last == null ? 16 : Math.min(now - last, 48));
        last = now;
      }
      frame = requestAnimationFrame(tick);
    };
    const sync = () => {
      const moving = inputs.current.animated && inView && !document.hidden;
      if (moving && !frame) frame = requestAnimationFrame(tick);
      if (!moving && frame) {
        cancelAnimationFrame(frame);
        frame = 0;
        last = null;
      }
      if (!moving) paint();
    };
    const resize = () => {
      width = canvas.clientWidth;
      height = canvas.clientHeight;
      const dpr = Math.min(window.devicePixelRatio || 1, 1.6);
      const pixelWidth = Math.round(width * dpr);
      const pixelHeight = Math.round(height * dpr);
      if (canvas.width !== pixelWidth) canvas.width = pixelWidth;
      if (canvas.height !== pixelHeight) canvas.height = pixelHeight;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      paint();
    };
    const size = new ResizeObserver(resize);
    const visibility = new IntersectionObserver(([entry]) => {
      inView = entry.isIntersecting;
      sync();
    });
    resize();
    size.observe(canvas);
    visibility.observe(canvas);
    refresh.current = sync;
    document.addEventListener('visibilitychange', sync);
    return () => {
      size.disconnect();
      visibility.disconnect();
      document.removeEventListener('visibilitychange', sync);
      cancelAnimationFrame(frame);
      refresh.current = null;
    };
  }, [pointer]);

  return <canvas className="discovery-wave" ref={canvasRef} aria-hidden="true"/>;
}

export function Discovery({ visible, reduced, t, Segment, Artwork, accent, wave, track, loading,
  connected, roomLocked, liked, trackPending, onLike, onHide, onStart, onConnect, onArtist }) {
  const [mood, setMood] = useState('flow');
  const [familiarity, setFamiliarity] = useState(50);
  const [paused, setPaused] = useState(false);
  const pointer = useRef(null);
  if (!visible) return null;
  const newShare = t('wave_new_share')(familiarity);
  const active = Boolean(wave && track);
  const changed = active && (wave.mood !== mood || wave.familiarity !== familiarity);
  const start = () => connected ? onStart({ mood, familiarity }) : onConnect();
  const artist = track?.artist || track?.uploaderUsername;
  const trackTitle = track?.title || t('track_untitled');
  const waveAction = loading ? 'wave_loading' : roomLocked ? 'wave_room' : !connected
    ? 'wave_connect' : active ? 'wave_update' : 'wave_start';
  const animated = !reduced && !paused;
  const movePointer = event => {
    if (!animated || event.pointerType !== 'mouse') return;
    const box = event.currentTarget.getBoundingClientRect();
    if (!box.width || !box.height) return;
    pointer.current = { x:(event.clientX - box.left) / box.width, y:(event.clientY - box.top) / box.height };
  };

  return (
    <main className="discovery" aria-labelledby="discovery-wave-title" data-reduced={reduced}>
      <div className="discovery-content">
        <div className="discovery-hero">
          <div className="discovery-stage">
            <div className="discovery-track-card" data-active={active}>
              <h1 id="discovery-wave-title" className="discovery-wave-title">{t('nav_discovery')}</h1>
              {active ? (
                <div className="discovery-now-playing">
                  <div className="discovery-cover"><Artwork track={track} radius="var(--radius)" instant={reduced}/></div>
                  <div className="discovery-track">
                    <p aria-live="polite" title={trackTitle}>{trackTitle}</p>
                    {artist && <button type="button" className="discovery-artist" onClick={() => onArtist(artist)}>{artist}</button>}
                  </div>
                  <div className="discovery-track-actions">
                    <button type="button" className="discovery-track-action" aria-pressed={liked}
                      aria-label={t(liked ? 'player_unlike' : 'player_like')} title={t(liked ? 'player_unlike' : 'player_like')}
                      onClick={() => onLike(track)} disabled={!connected || trackPending}>
                      <MotionIcon name="player/diamond-heart" size={18}/>
                    </button>
                    <button type="button" className="discovery-track-action sw-motion-trigger" aria-label={t('wave_hide_track')}
                      title={t('wave_hide_track')} onClick={() => onHide(track)} disabled={loading || roomLocked || trackPending}>
                      <MotionIcon name="topbar/window-close" size={17}/>
                    </button>
                  </div>
                </div>
              ) : (
                <div className="discovery-launch">
                  <button type="button" className="discovery-wave-action" onClick={start} disabled={loading || roomLocked}
                    aria-busy={loading}>
                    {!loading && connected && !roomLocked && <MotionIcon name="examples/mini-player-play" size={16}/>}
                    {t(waveAction)}
                  </button>
                </div>
              )}
            </div>
            <div className="discovery-scene"
              onPointerMove={movePointer} onPointerLeave={() => { pointer.current = null; }}>
              <ParticleWave mood={mood} familiarity={familiarity} animated={animated} accent={accent} pointer={pointer}/>
              {active && (changed || loading) && <button type="button" className="discovery-wave-action discovery-update"
                onClick={start} disabled={loading || roomLocked} aria-busy={loading}>{t(waveAction)}</button>}
              {!reduced && <button type="button" className="discovery-motion"
                onClick={() => { pointer.current = null; setPaused(value => !value); }}
                aria-label={t(paused ? 'wave_resume_motion' : 'wave_pause_motion')}>
                <MotionIcon name={paused ? 'examples/mini-player-play' : 'examples/mini-player-pause'} size={18}/>
              </button>}
            </div>
          </div>
          <div className="discovery-controls">
            <div className="discovery-mood">
              <p>{t('wave_mood')}</p>
              <Segment label={t('wave_mood')} value={mood} onChange={setMood} stretch
                options={MOODS.map(v => ({ v, label: t(`wave_mood_${v}`) }))}/>
            </div>
            <div className="discovery-familiarity">
              <div className="discovery-control-title">
                <label htmlFor="discovery-familiarity">{t('wave_familiarity')}</label>
                <span aria-hidden="true">{newShare}</span>
              </div>
              <input id="discovery-familiarity" type="range" min="0" max="100" step="5"
                value={familiarity} aria-valuetext={newShare}
                style={{ '--wave-mix': `${familiarity}%` }}
                onChange={event => setFamiliarity(event.currentTarget.valueAsNumber)}/>
              <div className="discovery-range-ends" aria-hidden="true">
                <span>{t('wave_familiar')}</span><span>{t('wave_new')}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}
