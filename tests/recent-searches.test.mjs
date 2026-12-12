import assert from 'node:assert/strict';
import test from 'node:test';
import { RECENT_MAX, loadRecent, saveRecent } from '../src/features/search/recent-searches.js';

const key = 'sewer.search.recent';

function withStorage(t, storage) {
  const descriptor = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: storage });
  t.after(() => {
    if (descriptor) Object.defineProperty(globalThis, 'localStorage', descriptor);
    else delete globalThis.localStorage;
  });
}

test('recent searches ignore malformed data, blank strings and non-string entries', t => {
  const data = new Map();
  withStorage(t, { getItem: name => data.get(name) });
  for (const raw of [null, '{', '{}', 'true', 'null']) {
    data.set(key, raw);
    assert.deepEqual(loadRecent(), []);
  }
  data.set(key, JSON.stringify(['  ', 1, 'a', null, 'b', 'c', 'd', 'e', 'f', 'g']));
  assert.deepEqual(loadRecent(), ['a', 'b', 'c', 'd', 'e', 'f']);
});

test('recent searches retain the first six items under the existing key and support clearing', t => {
  const data = new Map();
  withStorage(t, { setItem: (name, value) => data.set(name, value) });
  assert.equal(RECENT_MAX, 6);
  saveRecent(['a', 'b', 'c', 'd', 'e', 'f', 'g']);
  assert.deepEqual(JSON.parse(data.get(key)), ['a', 'b', 'c', 'd', 'e', 'f']);
  saveRecent([]);
  assert.equal(data.get(key), '[]');
});

test('denied storage access does not prevent searching', t => {
  const denied = () => { throw new Error('Storage unavailable'); };
  withStorage(t, { getItem: denied, setItem: denied });
  assert.deepEqual(loadRecent(), []);
  assert.doesNotThrow(() => saveRecent(['track']));
});
