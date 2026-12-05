import { useEffect, useRef, useState } from 'react';
import { loadHistoryCovers } from './history-covers.js';
import { historyTrackKey } from './listening-history.js';

export function useHistoryCovers({ visible, entries, auth, revision = 0 }) {
  const [covers, setCovers] = useState({});
  const resolved = useRef({ revision, covers: {} });
  const token = auth?.token;
  const clientId = auth?.clientId;
  useEffect(() => {
    const keys = new Set(entries.filter(entry => entry.source === 'sc').map(entry => historyTrackKey(entry.track, 'sc')));
    const invalidated = revision !== resolved.current.revision;
    const retained = invalidated ? [] : Object.entries(resolved.current.covers).filter(([key]) => keys.has(key));
    if (invalidated || retained.length !== Object.keys(resolved.current.covers).length) {
      resolved.current = { revision, covers: Object.fromEntries(retained) };
      setCovers(resolved.current.covers);
    }
    if (!visible || !entries.length) return;
    let disposed = false;
    const pending = entries.filter(entry => !Object.hasOwn(resolved.current.covers, entry.key));
    let batch = {};
    loadHistoryCovers(pending, {
      api: window.electronAPI, auth: { token, clientId }, cancelled: () => disposed,
      onCover: (key, url) => {
        if (disposed || !keys.has(key)) return;
        if (Object.keys(batch).length === 0) queueMicrotask(() => {
          if (!disposed) {
            resolved.current.covers = { ...resolved.current.covers, ...batch };
            setCovers(resolved.current.covers);
          }
          batch = {};
        });
        batch[key] = url;
      },
    });
    return () => { disposed = true; };
  }, [visible, entries, token, clientId, revision]);
  return covers;
}
