(() => {
  const splash = document.getElementById('startup-splash');
  if (/^#panel-(equalizer|lyrics|party)$/.test(location.hash)) {
    splash.remove();
    return;
  }

  const shell = document.getElementById('app-shell');
  const video = splash.querySelector('video');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const playback = new AbortController();
  const { signal } = playback;
  let stallTimer;
  let videoSource;

  function finish() {
    if (signal.aborted) return;
    playback.abort();
    clearTimeout(stallTimer);
    video.pause();
    if (videoSource) URL.revokeObjectURL(videoSource);
    shell.inert = false;
    splash.classList.add('is-hidden');
  }

  function watchProgress() {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(finish, 4500);
  }

  async function play() {
    if (reducedMotion.matches) {
      finish();
      return;
    }
    splash.classList.add('is-playing');
    video.addEventListener('ended', finish, { signal });
    video.addEventListener('error', finish, { signal });
    video.addEventListener('timeupdate', watchProgress, { signal });
    reducedMotion.addEventListener('change', event => { if (event.matches) finish(); }, { signal });
    watchProgress();

    try {
      const themed = Boolean(getComputedStyle(splash).getPropertyValue('--startup-surface').trim());
      const useAlpha = themed && video.canPlayType('video/webm; codecs="vp9"');
      if (themed && !useAlpha) splash.classList.add('is-opaque');
      const src = useAlpha ? video.dataset.transparentSrc : video.dataset.src;
      // Tauri serves bundled assets whole, so use a blob for media playback without range requests.
      const response = await fetch(src, { signal });
      if (!response.ok) throw new Error('Could not load startup video');
      const blob = await response.blob();
      if (signal.aborted) return;
      videoSource = URL.createObjectURL(blob);
      video.src = videoSource;
      await video.play();
    } catch {
      finish();
    }
  }

  window.addEventListener('sewer:startup-ready', play, { once: true });
  window.addEventListener('keydown', event => {
    if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.code !== 'KeyR') return;
    event.preventDefault();
    if (!event.repeat && window.dispatchEvent(new Event('sewer:reload-request', { cancelable: true }))) {
      location.reload();
    }
  });
})();
