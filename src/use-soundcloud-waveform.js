import { useEffect, useState } from 'react';

const paths = new Map();
const BAR_COUNT = 144;

export function makeSoundCloudWaveformPath(samples) {
  if (!samples?.length) return null;
  const bars = Math.min(BAR_COUNT, samples.length);
  const spacing = 576 / bars;
  const levels = Array.from({ length: bars }, (_, index) => {
    const start = Math.floor(index * samples.length / bars);
    const end = Math.floor((index + 1) * samples.length / bars);
    let energy = 0;
    for (let sample = start; sample < end; sample++) energy += samples[sample] ** 2;
    return Math.sqrt(energy / (end - start));
  });

  // Keep the track's envelope, but give a compressed master room to show its small differences.
  const sorted = [...levels].sort((a, b) => a - b);
  const percentile = fraction => sorted[Math.round(fraction * (bars - 1))];
  const quiet = percentile(.15);
  const peak = Math.max(32, percentile(.98));
  const floor = Math.max(0, quiet - Math.max(10, (peak - quiet) * .35));
  const span = Math.max(28, peak - floor);
  const contrast = .84 * quiet / peak;

  return levels.map((level, index) => {
    const x = ((index + 0.5) * spacing).toFixed(2);
    const relative = (level - floor) / span;
    const amplitude = Math.min(1, Math.max(0, (1 - contrast) * level / peak + contrast * relative));
    return `M${x} ${(15 - 14 * amplitude).toFixed(2)}V${(16 + 7 * amplitude).toFixed(2)}`;
  }).join('');
}

export async function loadSoundCloudWaveform(api, { id, url, token, clientId }, cancelled) {
  const read = async source => {
    if (cancelled() || typeof source !== 'string' || !source) return null;
    try { return makeSoundCloudWaveformPath(await api.scWaveform(source)); }
    catch { return null; }
  };

  const direct = await read(url);
  if (direct || cancelled()) return direct;
  if (token && /^\d+$/.test(String(id)) && api.scFetch) {
    try {
      const response = await api.scFetch(`https://api-v2.soundcloud.com/tracks/${id}`, token, clientId);
      const fresh = response?.data?.waveform_url;
      if (fresh !== url) return read(fresh);
    } catch {}
  }
  return null;
}

export function useSoundCloudWaveform(track, auth, visible) {
  const id = track?.id;
  const url = track?.waveformUrl;
  const token = auth?.token;
  const clientId = auth?.clientId;
  const key = id == null ? url : `track:${id}`;
  const [wave, setWave] = useState(null);

  useEffect(() => {
    const api = window.electronAPI;
    if (!visible || !key || !api?.scWaveform) return;
    const cached = paths.get(key);
    if (cached) {
      setWave({ key, path: cached });
      return;
    }
    let pending = true;
    let retry;
    async function load() {
      const path = await loadSoundCloudWaveform(api, { id, url, token, clientId }, () => !pending);
      if (!pending) return;
      if (!path) {
        if (retry === undefined && (url || token)) retry = setTimeout(load, 1000);
        return;
      }
      paths.set(key, path);
      if (paths.size > 24) paths.delete(paths.keys().next().value);
      setWave({ key, path });
    }
    load();
    return () => { pending = false; clearTimeout(retry); };
  }, [visible, key, id, url, token, clientId]);

  if (!key) return null;
  return wave && wave.key === key ? wave.path : paths.get(key) ?? null;
}
