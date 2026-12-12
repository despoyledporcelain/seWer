import assert from 'node:assert/strict';
import test from 'node:test';
import { applyFxChange, EQ_FLAT, EQ_PRESETS } from '../src/playback/effect-settings.js';

test('room playback ignores speed changes and solo playback clamps speed', () => {
  const settings = { speed: 1, volume: 0.5 };
  const change = value => ({ type: 'speed', value });
  assert.equal(applyFxChange(settings, change(1.2), true), settings);
  assert.equal(applyFxChange(settings, change(NaN), false), settings);
  assert.deepEqual(applyFxChange(settings, change(2), false), { speed: 1.25, volume: 0.5 });
  assert.equal(applyFxChange(settings, change(0), false).speed, 0.75);
});

test('EQ edits keep preset values intact and invalid edits preserve the existing settings', () => {
  const rock = applyFxChange({}, { type: 'preset', preset: 'rock' }, true);
  assert.deepEqual(rock.eqGains, EQ_PRESETS.rock);
  assert.notEqual(rock.eqGains, EQ_PRESETS.rock);
  const updated = applyFxChange(rock, { type: 'gain', band: 0, value: 100 }, true);
  assert.equal(updated.eqGains[0], 12);
  assert.equal(applyFxChange(rock, { type: 'gain', band: 0, value: -100 }).eqGains[0], -12);
  assert.deepEqual(rock.eqGains, EQ_PRESETS.rock);
  assert.equal(applyFxChange(rock, { type: 'gain', band: -1, value: 1 }), rock);
  assert.equal(applyFxChange(rock, { type: 'preset', preset: 'unknown' }), rock);
  assert.deepEqual(applyFxChange(rock, { type: 'preset', preset: 'flat' }), { eqOn: false, eqGains: EQ_FLAT });
});
