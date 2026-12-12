// Serialize native writes and coalesce edits made during an in-flight write.
export function createSettingsWriter(save) {
  let latest;
  let saved;
  let pending;

  function flush() {
    if (pending) return pending.then(flush);
    if (latest === saved) return Promise.resolve();
    pending = Promise.resolve().then(async () => {
      try {
        while (latest !== saved) {
          const snapshot = latest;
          await save(snapshot);
          saved = snapshot;
        }
      } finally {
        pending = undefined;
      }
    });
    return pending;
  }

  return { update(snapshot) { latest = snapshot; }, flush };
}
