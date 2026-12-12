import React, { useEffect, useMemo, useState } from 'react';
import { groupListeningHistory, historyDay, recentListeningTracks } from './listening-history.js';
import { useHistoryCovers } from './use-history-covers.js';
import { useTrackCover } from '../../shared/tracks/track-artwork.js';

export function HistoryIcon({ size = 17 }) {
  return <span className="history-icon" style={{ width:size, height:size }} aria-hidden="true">
    <span className="history-icon-hands"/>
  </span>;
}

function HistoryCoverImage({ track, fallback }) {
  const cover = useTrackCover(track) || fallback;
  return cover ? <span className="cover-art-layer">
    <img data-cover-image="" key={cover} src={cover} alt="" loading="lazy" draggable={false}
      onError={event => { event.currentTarget.hidden = true; }}/>
    <span className="history-cover-tint"/>
  </span> : null;
}

function HistoryCoverflow({ entries, getCover, canPlay, loadingId, errorId, labels, onPlay }) {
  const [selectedKey, setSelectedKey] = useState(null);
  const index = Math.max(0, entries.findIndex(entry => entry.key === selectedKey));
  const selected = entries[index];
  if (!selected) return null;
  const loading = selected.id === loadingId;
  const available = canPlay(selected);

  function move(event) {
    if (!event.target.classList.contains('history-coverflow-card')) return;
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    event.stopPropagation();
    const next = index + (event.key === 'ArrowLeft' ? -1 : 1);
    if (!entries[next]) return;
    setSelectedKey(entries[next].key);
    event.target.parentElement.children[next]?.focus({ preventScroll:true });
  }

  return <section className="history-coverflow" aria-label={labels.recent} onKeyDown={move}>
    <div className="history-coverflow-deck">
      {entries.map((entry, position) => {
        const offset = position - index;
        const { track, fallback } = getCover(entry);
        const title = entry.track.title || labels.untitled;
        return <button type="button" className="history-cover history-coverflow-card" key={entry.key}
          aria-label={title} aria-pressed={offset === 0} onClick={() => setSelectedKey(entry.key)}
          style={{ '--cover-step':offset, '--cover-angle':-Math.sign(offset) * 28 + 'deg',
            '--cover-scale':1 - Math.abs(offset) * .13, zIndex:entries.length - Math.abs(offset) }}>
          <span aria-hidden="true">♫</span>
          <HistoryCoverImage track={track} fallback={fallback}/>
        </button>;
      })}
    </div>
    <div className="history-coverflow-details">
      <div className="history-track-meta" aria-live="polite">
        <span className="history-track-title">{selected.track.title || labels.untitled}</span>
        <span className="history-track-artist">{selected.id === errorId ? labels.playError
          : available ? selected.track.artist : labels.unavailable}</span>
      </div>
      <button type="button" className="history-coverflow-play" disabled={!available || loading}
        aria-busy={loading} onClick={() => onPlay(selected)}>
        {loading ? <span className="history-spinner" aria-hidden="true"/>
          : <svg aria-hidden="true" width="17" height="17" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5a1 1 0 0 0-1 1v12a1 1 0 0 0 1.53.85l9.5-6a1 1 0 0 0 0-1.7l-9.5-6A1 1 0 0 0 8 5Z"/>
          </svg>}
        {labels.play}
      </button>
    </div>
  </section>;
}

export function ListeningHistory({ visible, entries, currentKey, isPlaying, localTracks, cloudTracks = [], auth, coverRevision,
  loadingId, errorId, onPlay, onClear, locale = 'ru-RU', labels }) {
  const [confirmClear, setConfirmClear] = useState(false);
  const covers = useHistoryCovers({ visible, entries, auth, revision: coverRevision });
  useEffect(() => { if (!visible || !entries.length) setConfirmClear(false); }, [visible, entries.length]);
  const groups = useMemo(() => groupListeningHistory(entries), [entries]);
  const localByPath = useMemo(() => new Map(localTracks.map(track => [track.path?.toLowerCase(), track])), [localTracks]);
  const cloudById = useMemo(() => new Map(cloudTracks.map(track => [String(track.id), track])), [cloudTracks]);
  const recent = useMemo(() => recentListeningTracks(entries, 5), [entries]);
  // Other pages can update at animation frequency; don't render a hidden list.
  if (!visible) return null;
  const activeId = entries.find(entry => entry.key === currentKey)?.id;
  const today = new Date();
  const yesterday = new Date(today);
  yesterday.setDate(yesterday.getDate() - 1);
  const dateFormat = new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'long', year: 'numeric' });
  const timeFormat = new Intl.DateTimeFormat(locale, { hour: '2-digit', minute: '2-digit' });
  const dayLabel = group => group.day === historyDay(today.getTime()) ? labels.today
    : group.day === historyDay(yesterday.getTime()) ? labels.yesterday : dateFormat.format(group.timestamp);
  const findLocal = entry => entry.source === 'local' ? localByPath.get(entry.track.path.toLowerCase()) : null;
  const getCover = entry => ({
    track: findLocal(entry) || (entry.source === 'sc' && !covers[entry.key] ? cloudById.get(String(entry.track.id)) : null),
    fallback: covers[entry.key] || entry.track.coverUrl,
  });

  return <section className="listening-history scroll-thin" data-visible="true" aria-label={labels.title}>
    <div className="history-content">
      <header className="history-heading">
        <div><h1>{labels.title}</h1><p>{labels.subtitle}</p></div>
        {!!entries.length && <div className="history-actions">
          <span className="history-count" aria-label={labels.count.replace('{n}', entries.length)}>{entries.length}</span>
          {confirmClear ? <>
            <span className="history-confirm-label">{labels.confirmClear}</span>
            <button type="button" className="history-text-button history-clear" onClick={() => { onClear(); setConfirmClear(false); }}>{labels.clear}</button>
            <button type="button" className="history-text-button" onClick={() => setConfirmClear(false)}>{labels.cancel}</button>
          </> : <button type="button" className="history-text-button" onClick={() => setConfirmClear(true)}>{labels.clear}</button>}
        </div>}
      </header>
      {recent.length > 1 && <HistoryCoverflow entries={recent} getCover={getCover}
        canPlay={entry => entry.source !== 'local' || !!findLocal(entry)}
        loadingId={loadingId} errorId={errorId} labels={labels} onPlay={onPlay}/>}
      {!entries.length ? <div className="history-empty" role="status">
        <HistoryIcon size={32}/>
        <h2>{labels.empty}</h2><p>{labels.emptyHint}</p>
      </div> : groups.map(group => <section className="history-day" key={group.day}>
        <h2>{dayLabel(group)}</h2>
        <ol className="history-list">{group.entries.map(entry => {
          const local = findLocal(entry);
          const track = local || entry.track;
          const unavailable = entry.source === 'local' && !local;
          const active = entry.id === activeId;
          const loading = entry.id === loadingId;
          const failed = entry.id === errorId;
          const { track:coverTrack, fallback } = getCover(entry);
          const title = track.title || labels.untitled;
          const artist = unavailable ? labels.unavailable : failed ? labels.playError : track.artist;
          const duration = Number.isFinite(track.duration) && track.duration > 0 ? Math.floor(track.duration) : 0;
          return <li key={entry.id}>
            <button type="button" className="history-row" data-active={active ? 'true' : 'false'}
              aria-label={`${labels.play}: ${title}`} aria-current={active ? 'true' : undefined}
              aria-busy={loading} disabled={unavailable || loading} onClick={() => onPlay(entry)}>
              <span className="history-cover" aria-hidden="true">
                <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6">
                  <path d="M9 18V5l11-2v13M9 8l11-2"/><ellipse cx="6" cy="18" rx="3" ry="2.5"/><ellipse cx="17" cy="16" rx="3" ry="2.5"/>
                </svg>
                <HistoryCoverImage track={coverTrack} fallback={fallback}/>
                <span className="history-cover-action" data-on={loading || (active && isPlaying) ? 'true' : 'false'}>
                  {loading ? <span className="history-spinner"/> : active && isPlaying
                    ? <span className="history-playing"><i/><i/><i/></span>
                    : <svg width="17" height="17" viewBox="0 0 24 24" fill="currentColor"><path d="M8 5v14l12-7z"/></svg>}
                </span>
              </span>
              <span className="history-track-meta"><span className="history-track-title">{title}</span>
                {!!artist && <span className="history-track-artist" data-error={unavailable || failed ? 'true' : 'false'}>{artist}</span>}
              </span>
              <span className="history-source">{entry.source === 'sc' ? 'soundcloud' : labels.local}</span>
              <span className="history-duration" aria-hidden="true">{duration ? `${Math.floor(duration / 60)}:${String(duration % 60).padStart(2, '0')}` : ''}</span>
              <time className="history-listen-time" dateTime={new Date(entry.playedAt).toISOString()}>
                {timeFormat.format(entry.playedAt)}
              </time>
            </button>
          </li>;
        })}</ol>
      </section>)}
    </div>
  </section>;
}
