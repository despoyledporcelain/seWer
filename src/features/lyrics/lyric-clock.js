// Sort once per source. Later rows win when timestamps are equal.
export function lyricTimeline(lines) {
  const timed = lines.flatMap(({ t }, index) => Number.isFinite(t) ? [{ t, index }] : []);
  timed.sort((a, b) => a.t - b.t || a.index - b.index);
  return time => {
    let low = 0, high = timed.length;
    while (low < high) {
      const mid = (low + high) >>> 1;
      if (timed[mid].t <= time) low = mid + 1;
      else high = mid;
    }
    return { line: low ? timed[low - 1].index : -1, nextTime: timed[low]?.t };
  };
}

// Recheck near the deadline against the media clock. Media events reschedule
// after buffering, seeking, or changing the speed.
export function watchLyricPosition({ audio, duration, getProgress, findLine, setLine, doc = document,
  requestFrame = requestAnimationFrame, cancelFrame = cancelAnimationFrame,
  startTimer = setTimeout, stopTimer = clearTimeout, publishClock }) {
  let frame, timer;
  const clear = () => {
    if (frame !== undefined) cancelFrame(frame);
    if (timer !== undefined) stopTimer(timer);
    frame = timer = undefined;
  };
  const sync = () => {
    clear();
    const time = audio && audio.duration > 0 ? audio.currentTime : duration > 0 ? getProgress() * duration : -1;
    const { line, nextTime } = findLine(time);
    setLine(time >= 0 ? line : -1);
    if (!audio || doc.hidden || audio.paused || audio.ended || audio.seeking || audio.readyState < 2
        || time < 0 || nextTime === undefined) return;
    const delay = 1000 * (nextTime - time) / (audio.playbackRate || 1);
    if (delay <= 36) frame = requestFrame(sync);
    else timer = startTimer(sync, Math.min(2147483647, delay - 36));
  };
  const syncMedia = event => {
    if (publishClock) {
      const time = audio && audio.duration > 0 ? audio.currentTime : duration > 0 ? getProgress() * duration : 0;
      const playing = audio && !audio.paused && !audio.ended && !audio.seeking && audio.readyState >= 2 && event?.type !== 'waiting';
      publishClock({ time, rate:playing ? audio.playbackRate || 1 : 0, at:Date.now() });
    }
    sync();
  };
  const events = ['playing', 'pause', 'ended', 'emptied', 'waiting', 'timeupdate',
    'seeking', 'seeked', 'loadedmetadata', 'ratechange'];
  for (const event of events) audio?.addEventListener(event, syncMedia);
  doc.addEventListener('visibilitychange', syncMedia);
  syncMedia();
  return () => {
    clear();
    for (const event of events) audio?.removeEventListener(event, syncMedia);
    doc.removeEventListener('visibilitychange', syncMedia);
  };
}

export function createLyricLine() {
  let line = -1;
  const listeners = new Set();
  return {
    getSnapshot: () => line,
    subscribe(listener) {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    set(next) {
      if (line === next) return;
      line = next;
      for (const listener of listeners) listener();
    },
  };
}
