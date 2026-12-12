import assert from 'node:assert/strict';
import test from 'node:test';
import { extractAccentColor } from '../src/shared/theme/cover-accent.js';

test('a failed artwork request can recover and its successful color is cached', async t => {
  let loads = 0;
  const pixels = new Uint8ClampedArray(32 * 32 * 4).fill(128);
  const context = { drawImage() {}, getImageData: () => ({ data: pixels }) };
  const image = Object.getOwnPropertyDescriptor(globalThis, 'Image');
  const document = Object.getOwnPropertyDescriptor(globalThis, 'document');
  t.after(() => {
    if (image) Object.defineProperty(globalThis, 'Image', image);
    else delete globalThis.Image;
    if (document) Object.defineProperty(globalThis, 'document', document);
    else delete globalThis.document;
  });
  globalThis.document = { createElement: () => ({ getContext: () => context }) };
  globalThis.Image = class {
    set src(url) {
      if (++loads === 1) this.onerror();
      else this.onload();
    }
  };

  const url = 'https://example.invalid/retry.jpg';
  assert.equal(await extractAccentColor(url), null);
  const expected = { r: 128, g: 128, b: 128 };
  assert.deepEqual(await extractAccentColor(url), expected);
  assert.deepEqual(await extractAccentColor(url), expected);
  assert.equal(loads, 2);
});
