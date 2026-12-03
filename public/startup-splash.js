(() => {
  const splash = document.getElementById('startup-splash');
  if (/^#panel-(equalizer|lyrics|party)$/.test(location.hash)) {
    splash.remove();
    return;
  }

  const shell = document.getElementById('app-shell');
  const video = splash.querySelector('video');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  let ready = false;
  let playing = false;
  let stallTimer;
  let videoSource;

  function revealWhenReady() {
    if (!ready || playing) return;
    shell.inert = false;
    splash.classList.add('is-hidden');
  }

  function finish() {
    if (!playing) return;
    playing = false;
    clearTimeout(stallTimer);
    video.pause();
    if (videoSource) URL.revokeObjectURL(videoSource);
    revealWhenReady();
  }

  // Only time out if the local video stops making progress.
  function watchProgress() {
    if (!playing) return;
    clearTimeout(stallTimer);
    stallTimer = setTimeout(finish, 8000);
  }

  async function loadVideo() {
    // Tauri serves bundled files whole. A blob makes seeking independent of HTTP ranges.
    const response = await fetch(video.dataset.src);
    if (!response.ok) throw new Error('Could not load startup video');
    return URL.createObjectURL(await response.blob());
  }

  async function play() {
    if (reducedMotion.matches) return;
    playing = true;
    shell.inert = true;
    splash.classList.remove('is-hidden');
    watchProgress();
    try {
      const source = await loadVideo();
      if (!playing) {
        URL.revokeObjectURL(source);
        return;
      }
      videoSource = source;
      video.src = source;
      await video.play();
    } catch {
      finish();
    }
  }

  window.addEventListener('sewer:startup-ready', () => {
    ready = true;
    revealWhenReady();
  }, { once: true });
  video.addEventListener('ended', () => { if (video.ended) finish(); });
  video.addEventListener('error', finish);
  video.addEventListener('timeupdate', watchProgress);
  reducedMotion.addEventListener('change', event => { if (event.matches) finish(); });

  window.addEventListener('keydown', event => {
    if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.code !== 'KeyR') return;
    event.preventDefault();
    if (!event.repeat && window.dispatchEvent(new Event('sewer:reload-request', { cancelable: true }))) {
      location.reload();
    }
  });

  play();
})();
