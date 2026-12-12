import { createContext, useCallback, useContext, useEffect, useSyncExternalStore } from 'react';

export const TrackArtworkContext = createContext(null);
const LOCAL_BATCH = 32;
const SC_LIMIT = 4000;

export function createTrackArtwork(loadLocal) {
  let library = new Set();
  let generation = 0;
  const pending = new Set();
  const local = new Map();
  const cloud = new Map();
  const listeners = new Map();
  const inFlight = new Set();
  let scheduled = false;
  let busy = false;
  const notify = key => { for (const listener of listeners.get(key) ?? []) listener(); };

  function enqueue(path) {
    if (!library.has(path) || local.has(path) || inFlight.has(path)) return;
    pending.add(path);
    if (!scheduled && !busy) {
      scheduled = true;
      queueMicrotask(drain);
    }
  }

  async function drain() {
    scheduled = false;
    busy = true;
    try {
      while (pending.size) {
        const batch = [];
        for (const path of pending) {
          pending.delete(path);
          if (!listeners.has(path)) continue;
          batch.push(path);
          if (batch.length === LOCAL_BATCH) break;
        }
        if (!batch.length) break;
        const revision = generation;
        for (const path of batch) inFlight.add(path);
        let covers;
        try { covers = await loadLocal(batch); } catch { /* retry when the path is requested again */ }
        inFlight.clear();
        if (revision !== generation || !covers) continue;
        for (const path of batch) {
          const value = Object.hasOwn(covers, path) ? covers[path] : null;
          local.set(path, value);
          if (value) notify(path);
        }
      }
    } finally {
      busy = false;
    }
  }

  return {
    subscribe(key, listener) {
      if (!listeners.has(key)) listeners.set(key, new Set());
      const subscribed = listeners.get(key);
      subscribed.add(listener);
      return () => {
        subscribed.delete(listener);
        if (!subscribed.size) listeners.delete(key);
      };
    },
    replaceLibrary(tracks) {
      ++generation;
      library = new Set(tracks.map(track => track.path));
      pending.clear();
      inFlight.clear();
      const previousPaths = [...local.keys()];
      local.clear();
      for (const path of previousPaths) if (listeners.has(path)) notify(path);
      for (const path of library) if (listeners.has(path)) enqueue(path);
    },
    requestLocal: enqueue,
    localCover: path => local.get(path),
    cloudCover: (id, remote) => cloud.get(String(id))?.remote === remote ? cloud.get(String(id))?.local : undefined,
    addCloud(tracks, covers) {
      for (const { id, url } of tracks) {
        if (!Object.hasOwn(covers, id)) continue;
        const key = String(id);
        const cached = { remote: url, local: covers[key] };
        if (cloud.get(key)?.remote === cached.remote && cloud.get(key)?.local === cached.local) continue;
        cloud.delete(key);
        cloud.set(key, cached);
        if (cloud.size > SC_LIMIT) {
          const oldest = cloud.keys().next().value;
          cloud.delete(oldest);
          notify('sc:' + oldest);
        }
        notify('sc:' + key);
      }
    },
    clearCloud() {
      const ids = [...cloud.keys()];
      cloud.clear();
      for (const id of ids) notify('sc:' + id);
    },
  };
}

export function useTrackCover(track, enabled = true, explicitArtwork) {
  const context = useContext(TrackArtworkContext);
  const artwork = explicitArtwork ?? context;
  const path = track?.path;
  const id = track?.id;
  const original = track?.coverUrl ?? null;
  const key = path || (id != null && original ? 'sc:' + id : null);
  const subscribe = useCallback(listener => enabled && key && artwork
    ? artwork.subscribe(key, listener) : () => {}, [artwork, enabled, key]);
  const getSnapshot = useCallback(() => enabled && artwork
    ? (path ? artwork.localCover(path) : artwork.cloudCover(id, original)) ?? original
    : original, [artwork, enabled, path, id, original]);
  useEffect(() => {
    if (enabled && path) artwork?.requestLocal(path);
  }, [artwork, enabled, path]);
  return useSyncExternalStore(subscribe, getSnapshot, getSnapshot);
}
