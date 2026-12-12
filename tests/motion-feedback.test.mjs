import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import * as lifecycle from '../src/shared/motion/motion-lifecycle.js';
import { queueTrackKey } from '../src/playback/playback-queue.js';
import * as queueReorder from '../src/features/queue/queue-reorder-motion.js';
import { hookHarness, animationElement, findNode } from './motion-harness.mjs';

const playlists = readFileSync(new URL('../src/features/playlists/playlists-view.jsx', import.meta.url), 'utf8');
const editor = readFileSync(new URL('../src/features/playlists/playlist-editor.jsx', import.meta.url), 'utf8');
const artist = readFileSync(new URL('../src/features/search/artist-view.jsx', import.meta.url), 'utf8');
const settingsView = readFileSync(new URL('../src/features/settings/settings-view.jsx', import.meta.url), 'utf8');
const feedbackHook = readFileSync(new URL('../src/shared/motion/use-motion-feedback.js', import.meta.url), 'utf8');

test('the About emblem tracks a captured drag and resets it on release, cancellation or blur', () => {
  const source = readFileSync(new URL('../src/features/settings/about-emblem.jsx', import.meta.url), 'utf8');
  const logo = '../../../src-tauri/icons/128x128@2x.png';
  const harness = hookHarness(source, { '../../shared/motion/motion-lifecycle.js':lifecycle, [logo]:logo });
  let captured;
  const button = {
    dataset:{}, offsetWidth:112,
    setPointerCapture:id => { captured = id; },
    hasPointerCapture:id => captured === id,
    releasePointerCapture:() => { captured = undefined; },
  };
  const event = { isPrimary:true, button:0, pointerId:7, clientX:60, clientY:60, currentTarget:button };
  const render = reduced => harness.render(harness.exports.AboutEmblem, { label:'seWer', reduced });
  let tree = render(false);
  const control = () => findNode(tree, node => node.type === 'button').props;
  const object = () => findNode(tree, node => node.props?.className === 'about-emblem-object').ref.current;
  const artwork = () => findNode(tree, node => node.type === 'img');
  assert.equal(artwork().props.src, logo);

  control().onPointerDown(event);
  assert.equal(captured, 7);
  control().onPointerMove({ ...event, clientX:220, clientY:-80 });
  assert.equal(object().style.transform, 'translate(10px, -7px) rotate(9deg)');
  control().onPointerUp(event);
  assert.equal(captured, undefined);
  assert.equal(button.dataset.held, undefined);
  assert.equal(object().style.transform, '');
  control().onClick({ detail:1 });
  const image = artwork().ref.current;
  assert.equal(image.calls.length, 0);

  control().onPointerDown(event);
  control().onPointerCancel(event);
  control().onPointerDown(event);
  control().onBlur(event);
  assert.equal(button.dataset.held, undefined);
  control().onClick({ detail:0 });
  assert.equal(image.calls.length, 1);
  const pulse = image.calls[0];
  assert.equal(pulse.frames[1].transform, 'scale(0.97)');
  image.visibleTransform = 'matrix(0.98, 0, 0, 0.98, 0, 0)';
  control().onClick({ detail:0 });
  assert.equal(pulse.cancelled, true);
  const secondPulse = image.calls.at(-1);
  assert.equal(secondPulse.frames[0].transform, image.visibleTransform);

  tree = render(true);
  assert.equal(secondPulse.cancelled, true);
  control().onPointerDown(event);
  control().onPointerMove({ ...event, clientX:80 });
  assert.equal(object().style.transform, '');
  control().onLostPointerCapture(event);
  control().onClick({ detail:0 });
  const reducedFeedback = image.calls.at(-1);
  assert.ok(reducedFeedback.frames.every(frame => frame.transform === undefined));
  assert.equal(reducedFeedback.frames.at(-1).opacity, 1);
  harness.unmount();
  assert.equal(reducedFeedback.cancelled, true);
});

test('queue pointer capture opens the destination gap, commits on release and clears a cancelled drag', () => {
  const source = readFileSync(new URL('../src/features/queue/playback-queue.jsx', import.meta.url), 'utf8');
  let captured;
  const harness = hookHarness(source + '\nexport { QueueRows };', {
    '../../playback/playback-queue.js': { queueTrackKey }, './playback-queue.css': {}, './queue-track-motion.jsx': {}, '../../shared/ui/motion-icon.jsx': () => null,
    './queue-reorder-motion.js': queueReorder, 'react-dom': { flushSync: commit => commit() }, '../../shared/tracks/track-artwork.js': {},
  });
  const items = [1, 2, 3].map(id => ({ track: { id } }));
  const moves = [];
  const tree = harness.render(harness.exports.QueueRows, { items, limit: 3, group: 'source', t: key => key,
    reduced: true,
    onMove: (...args) => moves.push(args) });
  const list = tree.ref.current;
  list.closest = () => null;
  list.getBoundingClientRect = () => ({ top: 0, bottom: 126, left: 0, right: 200 });
  list.children = items.map((_, index) => {
    const row = animationElement();
    row.offsetTop = 42 * index;
    row.offsetHeight = 42;
    row.style.removeProperty = property => { delete row.style[property]; };
    row.setAttribute = (name, value) => { row[name] = value; };
    row.removeAttribute = name => { delete row[name]; };
    return row;
  });
  const grip = () => findNode(tree, node => node.props?.className === 'queue-icon-button queue-grip').props;
  const event = { pointerId: 7, button: 0, clientX: 10, clientY: 25,
    currentTarget: { setPointerCapture: id => { captured = id; } } };

  grip().onPointerDown(event);
  assert.equal(captured, 7);
  grip().onPointerMove({ ...event, clientY: 110 });
  assert.equal(list.children[0]['data-dragging'], '');
  assert.equal(list.children[0].style.translate, '0px 84px');
  assert.equal(list.children[1].style.translate, '0px -42px');
  assert.equal(list.children[2].style.translate, '0px -42px');
  assert.deepEqual(moves, []);
  grip().onPointerUp({ ...event, clientY: 110 });
  assert.deepEqual(moves, [[items[0], items[2], 2]]);
  assert.ok(list.children.every(row => row.style.translate === undefined));

  grip().onPointerDown(event);
  grip().onPointerMove({ ...event, clientY: 110 });
  grip().onPointerMove({ ...event, clientY: 31 });
  assert.equal(list.children[1].style.translate, undefined);
  assert.equal(list.children[2].style.translate, undefined);
  grip().onPointerCancel(event);
  grip().onPointerUp({ ...event, clientY: 110 });
  assert.ok(list.children.every(row => row['data-dragging'] === undefined && row.style.translate === undefined));
  assert.equal(moves.length, 1);

  grip().onPointerDown(event);
  grip().onPointerMove({ ...event, clientY: 110 });
  grip().onPointerUp({ ...event, clientY: 110, clientX: 220 });
  assert.equal(moves.length, 1);
});

test('queue release springs from the painted positions after the DOM order changes', () => {
  const motionSource = readFileSync(new URL('../src/features/queue/queue-reorder-motion.js', import.meta.url), 'utf8');
  const flights = [];
  const motion = hookHarness(motionSource, {
    'framer-motion': { animate: (_, __, options) => {
      const flight = { ...options, stop() { this.stopped = true; } };
      flights.push(flight);
      return flight;
    } },
  }).exports;
  const source = readFileSync(new URL('../src/features/queue/playback-queue.jsx', import.meta.url), 'utf8');
  const harness = hookHarness(source + '\nexport { QueueRows };', {
    '../../playback/playback-queue.js': { queueTrackKey }, './playback-queue.css': {}, './queue-track-motion.jsx': {}, '../../shared/ui/motion-icon.jsx': () => null,
    './queue-reorder-motion.js': motion, 'react-dom': { flushSync: commit => commit() }, '../../shared/tracks/track-artwork.js': {},
  });
  let items = [1, 2, 3].map(id => ({ track: { id } }));
  const render = () => harness.render(harness.exports.QueueRows, { items, limit: 3, group: 'source', t: key => key,
    onMove: (from, to, offset) => {
      assert.equal(from, items[0]);
      assert.equal(to, items[1]);
      assert.equal(offset, 1);
      list.children = [neighbor, picked, last];
      neighbor.offsetTop = 0;
      picked.offsetTop = 42;
      items = [to, from, items[2]];
      render();
    },
  });
  const tree = render();
  const list = tree.ref.current;
  list.closest = () => null;
  list.getBoundingClientRect = () => ({ top: 0, bottom: 126, left: 0, right: 200 });
  const [picked, neighbor, last] = list.children = items.map((_, index) => {
    const row = animationElement();
    row.offsetTop = index * 42;
    row.offsetHeight = 42;
    row.style.removeProperty = property => { delete row.style[property]; };
    row.setAttribute = (name, value) => { row[name] = value; };
    row.removeAttribute = name => { delete row[name]; };
    return row;
  });
  const grip = findNode(tree, node => node.props?.className === 'queue-icon-button queue-grip').props;
  const event = { pointerId: 7, button: 0, clientX: 10, clientY: 20,
    currentTarget: { setPointerCapture() {} } };
  grip.onPointerDown(event);
  grip.onPointerMove({ ...event, clientY: 50 });
  const push = flights[0];
  assert.equal(push.type, 'spring');
  push.onUpdate(0.5);
  assert.equal(neighbor.style.translate, '0px -21px');
  assert.equal(picked.style.translate, '0px 30px');

  grip.onPointerUp({ ...event, clientY: 50 });
  assert.equal(push.stopped, true);
  assert.deepEqual(items.map(item => item.track.id), [2, 1, 3]);
  assert.equal(picked.style.translate, '0px -12px');
  assert.equal(neighbor.style.translate, '0px 21px');
  for (const flight of flights.slice(1)) flight.onComplete();
  assert.ok(list.children.every(row => row.style.translate === undefined));
});

test('queue promotes the actual upcoming row and cancels the handoff when reduced motion turns on', () => {
  const source = readFileSync(new URL('../src/features/queue/queue-track-motion.jsx', import.meta.url), 'utf8');
  const harness = hookHarness(source, { '../../shared/motion/motion-lifecycle.js': lifecycle }, { getComputedStyle: () => ({ opacity: '1' }) });
  const { QueueTrackMotion } = harness.exports;
  const rect = top => ({ top, bottom: top + 42, height: 42 });
  const oldProps = { enabled: true, reduced: false, trackKey: 'sc:1' };
  const motion = new QueueTrackMotion(oldProps);
  const current = animationElement();
  current.getBoundingClientRect = () => rect(10);
  const ghost = animationElement();
  ghost.removeAttribute = () => {};
  ghost.remove = () => { ghost.removed = true; };
  current.cloneNode = () => ghost;
  const next = { dataset: { queueRowKey: 'source:2:0', queueTrackKey: 'sc:2' }, getBoundingClientRect: () => rect(72) };
  const following = animationElement();
  following.dataset = { queueRowKey: 'source:3:0', queueTrackKey: 'sc:3' };
  let followingTop = 114;
  following.getBoundingClientRect = () => rect(followingTop);
  let rows = [next, following];
  const exit = { append: node => assert.equal(node, ghost) };
  motion.body.current = { getBoundingClientRect: () => ({ top: 0, bottom: 200, height: 200 }),
    querySelector: selector => selector === '.queue-current' ? current : exit,
    querySelectorAll: () => rows };

  motion.props = { ...oldProps, trackKey: 'sc:2' };
  const snapshot = motion.getSnapshotBeforeUpdate(oldProps);
  rows = [following];
  followingTop = 72;
  motion.componentDidUpdate(oldProps, null, snapshot);
  assert.equal(current.calls[0].frames[0].transform, 'translateY(62px)');
  assert.equal(ghost.calls[0].frames.at(-1).opacity, 0);
  assert.equal(following.calls[0].frames[0].transform, 'translateY(42px)');

  motion.props = { ...motion.props, reduced: true, trackKey: 'sc:3' };
  assert.equal(motion.getSnapshotBeforeUpdate(oldProps), null);
  motion.componentDidUpdate(oldProps, null, null);
  assert.equal(current.calls[0].cancelled, true);
  assert.equal(ghost.removed, true);
});

test('track feedback is a two-phase 160ms transform pulse with no pinned inline style', () => {
  const el = animationElement(), owner = lifecycle.createFeedbackMotion(el);
  owner.pulse(); const animation = el.calls[0];
  assert.deepEqual(animation.frames, [{ transform: 'scale(1)' }, { transform: 'scale(0.97)', offset: 0.5 }, { transform: 'scale(1)' }]);
  assert.deepEqual(animation.options, { duration: 160, easing: lifecycle.FEEDBACK_EASE });
  animation.onfinish(); assert.equal(animation.cancelled, true); assert.deepEqual(el.style, {});
});

test('rapid pulse starts from rendered geometry and a stale completion cannot cancel its successor', () => {
  const el = animationElement(), owner = lifecycle.createFeedbackMotion(el);
  owner.pulse(); const first = el.calls[0]; el.visibleTransform = 'matrix(0.985, 0, 0, 0.985, 0, 0)';
  owner.pulse(); const second = el.calls[1];
  assert.equal(first.cancelled, true); assert.equal(second.frames[0].transform, el.visibleTransform);
  first.onfinish(); assert.equal(second.cancelled, false);
  owner.cancel(); assert.equal(second.cancelled, true); assert.deepEqual(el.style, {});
  owner.pulse(true); assert.equal(el.calls.length, 2);
  assert.doesNotThrow(() => lifecycle.createFeedbackMotion({ style: {} }).pulse());
});

test('actual PlayBtn does not pulse on mount, repeats on tracks and keeps its transport button/press layer', () => {
  let reduced = false;
  const buttons = readFileSync(new URL('../src/features/player/transport-buttons.jsx', import.meta.url), 'utf8');
  const begin = buttons.indexOf('function PlayBtn('), end = buttons.indexOf('function ShuffleBtn(', begin);
  assert.ok(begin > 0 && end > begin);
  const harness = hookHarness(`${buttons.slice(begin, end)}\nexport { PlayBtn };`, {}, {
    motion: { button: 'button', path: 'path' }, useReducedMotion: () => reduced,
    createFeedbackMotion: lifecycle.createFeedbackMotion, isFineHover: event => event.pointerType === 'mouse',
  });
  let toggles = 0;
  const props = { isPlaying: true, trackKey: 'one', onToggle: () => toggles++, title: 'pause' };
  const render = () => harness.render(harness.exports.PlayBtn, props);
  let tree = render(); const layer = findNode(tree, node => node.ref && node.type === 'span').ref.current;
  assert.equal(tree.type, 'button'); assert.equal(tree.key, null); assert.equal(layer.calls.length, 0);
  assert.equal(tree.props.whileTap.scale, 0.95); tree.props.onClick(); assert.equal(toggles, 1);
  assert.equal(tree.props['data-playing'], true);
  const pause = findNode(tree, node => node.type === 'path');
  assert.equal(pause.props.initial, false);
  assert.equal(pause.props.transition.duration, 0.24);
  props.isPlaying = false; tree = render();
  assert.equal(tree.props['data-playing'], false);
  const play = findNode(tree, node => node.type === 'path');
  assert.notEqual(play.props.animate.d, pause.props.animate.d);
  assert.deepEqual(play.props.animate.d.match(/[MLQZ]/g), pause.props.animate.d.match(/[MLQZ]/g));
  assert.equal(layer.calls.length, 0, 'playback state uses the icon morph only');
  props.trackKey = 'two'; tree = render(); assert.equal(layer.calls.length, 1);
  props.trackKey = 'three'; tree = render(); assert.equal(layer.calls.length, 2); assert.equal(layer.calls[0].cancelled, true);
  assert.equal(tree.ref, null); assert.equal(tree.props.animate, undefined);
  reduced = true; tree = render(); assert.equal(layer.calls[1].cancelled, true); assert.equal(tree.props.whileTap, undefined);
  assert.equal(tree.props['data-reduced-motion'], true);
  assert.equal(findNode(tree, node => node.type === 'path').props.transition.duration, 0);
  props.trackKey = 'four'; render(); assert.equal(layer.calls.length, 2);
  reduced = false; render(); assert.equal(layer.calls.length, 2, 'preference alone does not add a pulse');
  props.disabled = true; props.trackKey = 'five'; tree = render(); assert.equal(layer.calls.length, 2); assert.equal(tree.props.disabled, true);
  props.disabled = false; props.trackKey = 'six'; render(); harness.unmount(); assert.equal(layer.calls.at(-1).cancelled, true);
});

test('opacity acknowledgment retargets only its local layer and missing WAAPI stays fully visible', () => {
  const el = animationElement(), owner = lifecycle.createFeedbackMotion(el);
  owner.acknowledge(160); const first = el.calls[0];
  assert.deepEqual(first.frames, [{ opacity: 0.45 }, { opacity: 1 }]);
  el.visibleOpacity = '0.7'; owner.acknowledge(160);
  assert.equal(first.cancelled, true); assert.equal(el.calls[1].frames[0].opacity, '0.7');
  assert.equal(el.calls[1].options.duration, 160); assert.equal(el.calls[1].options.easing, lifecycle.FEEDBACK_EASE);
  owner.acknowledge(180, true); assert.equal(el.calls[1].cancelled, true); assert.equal(el.calls.length, 2);
  const unsupported = { style: {} }; lifecycle.createFeedbackMotion(unsupported).acknowledge(180);
  assert.deepEqual(unsupported.style, {});
});

test('real success hook excludes initial saved/errors, cancels on preference updates and cleans unmount', () => {
  let reduced = false;
  const harness = hookHarness(feedbackHook, {
    './use-motion-preference.js': { useReducedMotion: () => reduced }, './motion-lifecycle.js': lifecycle,
  });
  const render = status => harness.render(harness.exports.useSuccessFeedback, status, 180);
  const ref = render('saved'); assert.equal(ref.current.calls.length, 0);
  render('dirty'); render('error'); assert.equal(ref.current.calls.length, 0);
  render('saving'); render('error'); assert.equal(ref.current.calls.length, 0);
  render('saving'); render('saved'); assert.equal(ref.current.calls.length, 1);
  assert.equal(ref.current.calls[0].options.duration, 180);
  reduced = true; render('saved'); assert.equal(ref.current.calls[0].cancelled, true);
  render('saving'); render('saved'); assert.equal(ref.current.calls.length, 1);
  reduced = false; render('saving'); render('saved'); assert.equal(ref.current.calls.length, 2);
  harness.unmount(); assert.equal(ref.current.calls[1].cancelled, true);
});

test('room-copy uses the real clipboard result, fixed icon slot and immediate accessible status', async () => {
  const source = readFileSync(new URL('../src/features/party/listening-party.jsx', import.meta.url), 'utf8');
  const begin = source.indexOf('  const copy = async () => {'), end = source.indexOf('\n  return <section', begin);
  assert.ok(begin > 0 && end > begin);
  const body = source.slice(begin, end);
  const results = [];
  let reject = true;
  const harness = hookHarness(`${body}\nexport { copy };`, {}, {
    state: { room: { code: 'ABC234' } }, dispatch: result => results.push(result),
    navigator: { clipboard: { writeText: async code => { assert.equal(code, 'ABC234'); if (reject) throw new Error('denied'); } } },
  });
  await harness.exports.copy(); assert.equal(results[0].ok, false);
  reject = false; await harness.exports.copy(); assert.equal(results[1].ok, true);
  assert.match(source, /useSuccessFeedback\(state\.copied \? 'saved' : 'saving', 160\)/);
  assert.match(source, /ref=\{copiedFeedbackRef\} className="party-copy-icon"/);
  assert.match(source, /party-copy-status" role="status">\{copyStatus\}/);
  const css = readFileSync(new URL('../src/features/party/listening-party.css', import.meta.url), 'utf8');
  assert.match(css, /\.party-copy-icon \{[^}]*width:14px; height:14px;/);
});

test('artist play-all press is pointer-only, disabled is real and transport executes immediately', () => {
  const begin = artist.indexOf('<button type="button" className="artist-play-all"');
  const end = artist.indexOf('</button>', begin) + '</button>'.length;
  assert.ok(begin > 0 && end > begin);
  const tracks = [{ id: 1 }, { id: 2 }], calls = [];
  const playbackOrigin = { kind:'artist', key:'1:popular' };
  const harness = hookHarness(`export function Button({ canPlay }) { return (${artist.slice(begin, end)}); }`, {}, {
    artistTracks: tracks, playbackOrigin, onPlayTrack: (...args) => calls.push(args), t: key => key,
  });
  let tree = harness.render(harness.exports.Button, { canPlay: false });
  const target = { dataset: {}, style: {} }, event = { currentTarget: target, button: 0, pointerType: 'mouse' };
  tree.props.onPointerDown(event); tree.props.onClick(); assert.equal(tree.props.disabled, true);
  assert.deepEqual(calls, []); assert.deepEqual(target.dataset, {});
  tree = harness.render(harness.exports.Button, { canPlay: true }); tree.props.onPointerDown(event);
  assert.equal(target.dataset.pointerPressed, 'true'); tree.props.onClick(); assert.deepEqual(calls, [[tracks[0], tracks, playbackOrigin]]);
  tree.props.onPointerUp(event); assert.deepEqual(target.dataset, {});
  tree.props.onPointerDown(event); tree.props.onKeyDown({ ...event, key: 'Enter' }); assert.deepEqual(target.dataset, {});
  tree.props.onClick(); assert.equal(calls.length, 2);
  for (const cleanup of ['onPointerCancel', 'onPointerLeave', 'onBlur']) {
    tree.props.onPointerDown(event); tree.props[cleanup](event); assert.deepEqual(target.dataset, {});
  }
  const css = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  assert.match(css, /\.artist-play-all, \.artist-follow \{[^}]*transition:[^;]*transform 120ms var\(--ease-out\);/);
  assert.match(css, /\.artist-play-all\[data-pointer-pressed="true"\]:not\(:disabled\) \{ transform:scale\(0\.97\); \}/);
  assert.doesNotMatch(css, /\.artist-play-all:active/);
});

test('saved and Discord feedback remain local and do not modify saving/RPC/playback logic', () => {
  assert.match(editor, /useSuccessFeedback\(status, 180\)/);
  assert.match(editor, /setStatus\(artFailed \? 'error' : 'saved'\)/);
  assert.match(editor, /if \(!\(await verify\(\)\)\)[\s\S]*?setStatus\('error'\)/);
  assert.match(editor, /<span ref=\{savedFeedbackRef\} role="status">\{STATUS\.text\}<\/span>/);
  const begin = settingsView.indexOf('width:6, height:6, borderRadius:\'50%\', background:map.c');
  assert.ok(begin > 0);
  const dot = settingsView.slice(begin, settingsView.indexOf('/>', begin));
  assert.match(dot, /transition:'background-color 160ms ease, box-shadow 160ms ease'/);
  assert.doesNotMatch(dot, /animation|setSettings|onClick|scale/);
});

test('playlist card keeps its normal spring but requires actual fine-mouse hover, including after a preference update', () => {
  const begin = playlists.indexOf('function PlaylistCard('), end = playlists.indexOf('function PlaylistsView(', begin);
  assert.ok(begin > 0 && end > begin);
  let fine = true, reduced = false;
  const harness = hookHarness(`${playlists.slice(begin, end)}\nexport { PlaylistCard };`, {}, {
    useReducedMotion: () => reduced, useLang: () => key => key, CoverTint: 'tint', motion: { div: 'div' },
    isFineHover: event => lifecycle.isFineHover(event, () => ({ matches: fine })),
  });
  const props = { playlist: {}, onOpen: () => {}, onEdit: () => {} }, render = () => harness.render(harness.exports.PlaylistCard, props);
  let tree = render(); assert.equal(tree.props.animate.scale, 1);
  for (const pointerType of ['touch', 'pen']) { tree.props.onPointerEnter({ pointerType }); tree = render(); assert.equal(tree.props.animate.scale, 1); }
  fine = false; tree.props.onPointerEnter({ pointerType: 'mouse' }); tree = render(); assert.equal(tree.props.animate.scale, 1);
  fine = true; tree.props.onPointerEnter({ pointerType: 'mouse' }); tree = render(); assert.equal(tree.props.animate.scale, 1.03);
  assert.equal(tree.props.transition.stiffness, 380); assert.equal(tree.props.initial.scale, 0.92);
  reduced = true; tree = render(); assert.equal(tree.props.animate.scale, 1);
  tree.props.onPointerLeave(); reduced = false; tree = render(); assert.equal(tree.props.animate.scale, 1);
  harness.unmount();
});
