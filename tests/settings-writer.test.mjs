import assert from 'node:assert/strict';
import test from 'node:test';
import { createSettingsWriter } from '../src/shell/settings-writer.js';

test('shutdown flush waits for the newest snapshot behind an in-flight save', async () => {
  const writes = [];
  let releaseFirst;
  const blocked = new Promise(resolve => { releaseFirst = resolve; });
  const writer = createSettingsWriter(async snapshot => {
    writes.push(snapshot);
    if (writes.length === 1) await blocked;
  });
  const first = { volume: 0.3, legacyKey: true };
  const last = { volume: 0.6, legacyKey: true };
  writer.update(first);
  const debounce = writer.flush();
  await Promise.resolve();
  writer.update({ volume: 0.5, legacyKey: true });
  writer.update(last);
  const shutdown = writer.flush();
  assert.deepEqual(writes, [first]);
  releaseFirst();
  await Promise.all([debounce, shutdown]);
  await writer.flush();
  assert.deepEqual(writes, [first, last]);
});

test('a failed write remains dirty and can be retried on close', async () => {
  const writes = [];
  const writer = createSettingsWriter(async snapshot => {
    writes.push(snapshot);
    if (writes.length === 1) throw new Error('disk');
  });
  await writer.flush();
  assert.deepEqual(writes, []);
  const snapshot = { volume: 0.7 };
  writer.update(snapshot);
  await assert.rejects(writer.flush(), /disk/);
  await writer.flush();
  assert.deepEqual(writes, [snapshot, snapshot]);
});
