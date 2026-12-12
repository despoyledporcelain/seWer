import test from 'node:test';
import assert from 'node:assert/strict';
import { spatialPosition, spatialPositionAt, spatialPresetOf, spatialSettings, updateSpatialSettings } from '../src/playback/spatial-audio.js';

function assertPosition(actual, x, z) {
  assert.ok(Math.abs(actual.x - x) < 1e-10);
  assert.ok(Math.abs(actual.z - z) < 1e-10);
}

test('spatial audio stays off for old settings and keeps dragged coordinates inside the scene', () => {
  assert.equal(spatialSettings().enabled, false);
  assert.equal(spatialSettings({ period: 0 }).period, 4);
  assertPosition(spatialPosition(0.3, -0.5), 0.3, -0.5);
  assertPosition(spatialPosition(3, -4), 0.6, -0.8);
});

test('orbit starts at the dropped position and keeps its radius and phase when speed changes', () => {
  const start = 1000;
  const initial = spatialSettings({ enabled: true, mode: 'orbit', period: 20 });
  const dropped = updateSpatialSettings(initial, { control: 'position', x: 0, z: -0.5 }, start);
  assertPosition(spatialPositionAt(dropped, start), 0, -0.5);
  assertPosition(spatialPositionAt(dropped, start + 5000), 0.5, 0);

  const faster = updateSpatialSettings(dropped, { control: 'period', value: 8 }, start + 5000);
  assertPosition(spatialPositionAt(faster, start + 5000), 0.5, 0);
  assertPosition(spatialPositionAt(faster, start + 7000), 0, 0.5);
  const point = updateSpatialSettings(faster, { control: 'mode', value: 'point' }, start + 7000);
  assertPosition(spatialPositionAt(point, start + 12000), 0, 0.5);
});

test('turning off a moving effect freezes the last position until it is enabled again', () => {
  const orbit = spatialSettings({ enabled: true, mode: 'orbit', x: 1, z: 0, period: 20, since: 1000 });
  const off = updateSpatialSettings(orbit, { control: 'enabled', value: false }, 11000);
  assertPosition(spatialPositionAt(off, 30000), -1, 0);
  const on = updateSpatialSettings(off, { control: 'enabled', value: true }, 30000);
  assertPosition(spatialPositionAt(on, 35000), 0, -1);
});

test('stage presets enable sound, recall distinct profiles and preserve the listening device', () => {
  const saved = spatialSettings({ output: 'speakers', period: 27 });
  const near = updateSpatialSettings(saved, { control: 'preset', value: 'near' }, 1000);
  const hall = updateSpatialSettings(near, { control: 'preset', value: 'hall' }, 2000);
  const swirl = updateSpatialSettings(hall, { control: 'preset', value: 'swirl' }, 3000);
  assert.deepEqual([near, hall, swirl].map(spatialPresetOf), ['near', 'hall', 'swirl']);
  assert.ok(hall.width > near.width && hall.room > near.room);
  assert.equal(near.period, 27);
  assert.equal(swirl.output, 'speakers');
  assert.equal(swirl.mode, 'orbit');
  assert.notDeepEqual(spatialPositionAt(swirl, 6000), spatialPositionAt(swirl, 3000));
  assert.equal(spatialPresetOf({ ...swirl, room: 0 }), undefined);
  assert.equal(updateSpatialSettings(swirl, { control: 'preset', value: 'unknown' }), swirl);
});
