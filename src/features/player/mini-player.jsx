import React from 'react';
import MotionIcon from '../../shared/ui/motion-icon.jsx';

/* One transport, two surfaces. App owns both playback and navigation. */
export function MiniPlayer({ visible, track, isPlaying, onPrev, onToggle, onNext, onOpen, labels, transportLocked = false }) {
  const title = track?.title || labels.untitled;
  const artist = track?.artist || '';
  const button = (action, label, className, iconMotion, children) => (
    <button type="button" className={`mini-player-button ${className}`}
      data-topbar-motion={iconMotion}
      aria-label={label} disabled={!visible || transportLocked} tabIndex={visible && !transportLocked ? 0 : -1}
      onClick={visible && !transportLocked ? action : undefined}>{children}</button>
  );

  return (
    <div className="mini-player-slot">
      <div className="mini-player" data-visible={visible ? 'true' : 'false'}
        data-playing={isPlaying ? 'true' : 'false'} role="group" aria-label={labels.player}
        aria-hidden={!visible} inert={visible ? undefined : ''}>
        <button type="button" className="mini-player-track" disabled={!visible} tabIndex={visible ? 0 : -1}
          onClick={visible ? onOpen : undefined} aria-label={`${labels.openPlayer}: ${title}`}>
          <span className="mini-player-cover" aria-hidden="true">
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18V5l11-2v13M9 8l11-2"/>
              <ellipse cx="6" cy="18" rx="3" ry="2.5"/>
              <ellipse cx="17" cy="16" rx="3" ry="2.5"/>
            </svg>
            {track?.coverUrl && <span className="cover-art-layer">
              <img data-cover-image="" key={track.coverUrl} src={track.coverUrl} alt="" draggable={false}
                onError={e => { e.currentTarget.hidden = true; }}/>
              <span className="mini-player-cover-tint"/>
            </span>}
          </span>
          <span className="mini-player-meta">
            <span className="mini-player-title">{title}</span>
            {artist && <span className="mini-player-artist">{artist}</span>}
          </span>
        </button>
        <div className="mini-player-transport">
          {button(onPrev, labels.previous, 'mini-player-skip', undefined,
            <MotionIcon name="player/previous" size="var(--player-skip-icon-size)"/>)}
          {button(onToggle, isPlaying ? labels.pause : labels.play, 'mini-player-toggle', 'playback',
            <span className="mini-player-toggle-icons" aria-hidden="true">
              <span className="player-toggle-icon mini-player-play-icon"/>
              <span className="player-toggle-icon mini-player-pause-icon"/>
            </span>)}
          {button(onNext, labels.next, 'mini-player-skip', undefined,
            <MotionIcon name="player/next" size="var(--player-skip-icon-size)"/>)}
        </div>
      </div>
    </div>
  );
}
