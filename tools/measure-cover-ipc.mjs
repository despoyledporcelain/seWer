import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { createTrackArtwork } from '../src/shared/tracks/track-artwork.js';

// Exercise the old and new loaders with the same fixture and mock IPC wire.
// The asset protocol transfers the original picture separately from the invoke.
const baseline = execFileSync('git', ['show', 'a5c26e5:src/app.jsx'], {
  cwd: fileURLToPath(new URL('../', import.meta.url)), encoding: 'utf8',
});
const start = baseline.indexOf('  async function loadCovers(');
const end = baseline.indexOf('  const handleScanTracks', start);
assert.ok(start > 0 && end > start);
const image = readFileSync(new URL('../src-tauri/icons/128x128@2x.png', import.meta.url));
const inline = 'data:image/png;base64,' + image.toString('base64');
const tracks = Array.from({ length: 160 }, (_, index) => ({ path: `C:\\music\\track-${index}.mp3` }));
const measure = () => ({ calls: 0, requestBytes: 0, responseBytes: 0 });
const add = (stats, request, response) => {
  stats.calls++;
  stats.requestBytes += Buffer.byteLength(JSON.stringify(request));
  stats.responseBytes += Buffer.byteLength(JSON.stringify(response));
  return response;
};
const before = measure();
const legacy = vm.runInNewContext(baseline.slice(start, end) + '\nloadCovers;', {
  performance, libraryScanRef: { current: 1 }, setTracks: () => {},
  window: { electronAPI: { getCoverArt: async filePath => add(before, { filePath }, inline) } },
});
await legacy(tracks, 1);
async function after(visible) {
  const stats = measure();
  const artwork = createTrackArtwork(async paths => add(stats, { paths },
    Object.fromEntries(paths.map((path) => {
      const index = tracks.findIndex(track => track.path === path);
      return [path, `C:\\Users\\bench\\AppData\\Roaming\\sewer-tauri\\local_covers\\${index.toString(16).padStart(16, '0')}.png`];
    }))));
  artwork.replaceLibrary(tracks);
  let published = 0;
  for (const { path } of tracks.slice(0, visible)) {
    artwork.subscribe(path, () => published++);
    artwork.requestLocal(path);
  }
  await new Promise(resolve => setImmediate(resolve));
  assert.equal(published, visible);
  return { ...stats, imageBytesIfAllRequested: visible * image.length };
}
console.log(JSON.stringify({ artworkBytes: image.length, before, same160: await after(160), visible48: await after(48) }, null, 2));
