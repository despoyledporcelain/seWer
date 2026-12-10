(() => {
  const splash = document.getElementById('startup-splash');
  if (/^#panel-(equalizer|lyrics|party)$/.test(location.hash)) {
    splash.remove();
    return;
  }

  const shell = document.getElementById('app-shell');
  const background = document.getElementById('bg-fx');
  const video = splash.querySelector('video');
  const reducedMotion = matchMedia('(prefers-reduced-motion: reduce)');
  const playback = new AbortController();
  const { signal } = playback;
  let stallTimer;
  let videoSource;
  let ready = false;
  let reloading = false;

  function reduceStartupMotion() {
    if (reducedMotion.matches) return true;
    try {
      return localStorage.getItem('sewer:reduce-motion') === 'true';
    } catch {
      return false;
    }
  }

  function takeReloadAppearance() {
    try {
      const saved = sessionStorage.getItem('sewer:reload-appearance');
      sessionStorage.removeItem('sewer:reload-appearance');
      return JSON.parse(saved);
    } catch {
      return null;
    }
  }

  const reloadAppearance = takeReloadAppearance();
  if (reloadAppearance) {
    shell.style.backgroundColor = reloadAppearance.color;
    shell.style.borderRadius = reloadAppearance.radius;
    shell.style.transition = 'none';
    background.style.backgroundImage = reloadAppearance.image;
    splash.style.setProperty('--accent', reloadAppearance.accent);
    splash.style.setProperty('--accent2', reloadAppearance.accent2);
    splash.toggleAttribute('data-glow-off', reloadAppearance.glowOff);
  }

  function reload() {
    if (reloading) return;
    reloading = true;
    if (ready) {
      const shellStyle = getComputedStyle(shell);
      const splashStyle = getComputedStyle(splash);
      try {
        sessionStorage.setItem('sewer:reload-appearance', JSON.stringify({
          color: shellStyle.backgroundColor,
          radius: shellStyle.borderRadius,
          image: getComputedStyle(background).backgroundImage,
          accent: splashStyle.getPropertyValue('--accent').trim(),
          accent2: splashStyle.getPropertyValue('--accent2').trim(),
          glowOff: document.body.classList.contains('glow-off'),
          surface: splashStyle.getPropertyValue('--startup-surface').trim(),
        }));
      } catch {
        // A disabled session store only affects the warm startup appearance.
      }
    }
    location.reload();
  }

  async function reveal() {
    if (!ready || !signal.aborted || !shell.inert) return;
    shell.inert = false;
    splash.classList.add('is-hidden');
    const transitions = splash.getAnimations();
    if (transitions.length) await Promise.allSettled(transitions.map(animation => animation.finished));
    splash.dataset.finished = 'true';
    window.dispatchEvent(new Event('sewer:startup-finished'));
  }

  function finish() {
    if (signal.aborted) return;
    playback.abort();
    clearTimeout(stallTimer);
    video.pause();
    if (videoSource) URL.revokeObjectURL(videoSource);
    void reveal();
  }

  function watchProgress() {
    clearTimeout(stallTimer);
    stallTimer = setTimeout(finish, 4500);
  }

  async function play(surface) {
    if (reduceStartupMotion()) {
      finish();
      return;
    }
    video.addEventListener('ended', finish, { signal });
    video.addEventListener('error', finish, { signal });
    video.addEventListener('timeupdate', watchProgress, { signal });
    reducedMotion.addEventListener('change', event => { if (event.matches) finish(); }, { signal });
    watchProgress();

    try {
      const useAlpha = surface && video.canPlayType('video/webm; codecs="vp9"');
      const src = useAlpha ? video.dataset.transparentSrc : video.dataset.src;
      // Tauri serves bundled assets whole, so use a blob for media playback without range requests.
      const response = await fetch(src, { signal });
      if (!response.ok) throw new Error('Could not load startup video');
      const blob = await response.blob();
      if (signal.aborted) return;
      videoSource = URL.createObjectURL(blob);
      video.src = videoSource;
      await video.play();
      if (signal.aborted) return;
      if (!useAlpha) splash.classList.add('is-opaque');
      splash.classList.add('is-playing');
    } catch {
      finish();
    }
  }

  window.addEventListener('sewer:startup-ready', () => {
    ready = true;
    if (reloadAppearance) {
      shell.style.removeProperty('background-color');
      shell.style.removeProperty('border-radius');
      shell.style.removeProperty('transition');
      background.style.removeProperty('background-image');
      splash.style.removeProperty('--accent');
      splash.style.removeProperty('--accent2');
      splash.style.removeProperty('--startup-surface');
      splash.removeAttribute('data-glow-off');
      void reveal();
    } else {
      void play(getComputedStyle(splash).getPropertyValue('--startup-surface').trim());
    }
  }, { once: true });
  if (reloadAppearance) {
    splash.style.setProperty('--startup-surface', reloadAppearance.surface);
    void play(reloadAppearance.surface);
  }

  window.addEventListener('keydown', event => {
    if (!event.ctrlKey || event.altKey || event.shiftKey || event.metaKey || event.isComposing
      || (event.code !== 'KeyR' && !/^[rк]$/i.test(event.key))) return;
    event.preventDefault();
    if (!event.repeat && !reloading && window.dispatchEvent(new CustomEvent('sewer:reload-request', { cancelable: true, detail: reload }))) {
      reload();
    }
  });
})();
