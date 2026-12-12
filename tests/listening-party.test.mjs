import { isPlayerPanelsShortcut } from '../src/shell/panel-protocol.js';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { transformSync } from 'esbuild';
import * as model from '../src/features/party/listening-party.js';
import { snapshotPartyPlayer, animatePartyPlayer, cancelPartyPlayerMotion, sharedCoverFlightFrames, PARTY_PLAYER_EASE } from '../src/shared/motion/party-player-motion.js';

const { initialPartyState, partyReducer, cleanPartyCode, validPartyCode, sharedPartyTrack } = model;
const source = readFileSync(new URL('../src/features/party/listening-party.jsx', import.meta.url), 'utf8');
const css = readFileSync(new URL('../src/features/party/listening-party.css', import.meta.url), 'utf8');
const playerCss = readFileSync(new URL('../src/features/player/player.css', import.meta.url), 'utf8');
const app = readFileSync(new URL('../src/app.jsx', import.meta.url), 'utf8');
const strings = readFileSync(new URL('../src/shared/i18n/strings.js', import.meta.url), 'utf8');
const jsx = transformSync(source, { loader: 'jsx', format: 'cjs' }).code;

function componentContext(react = React, extras = {}) {
  const context = { module: { exports: {} }, require: name => {
    if (name === 'react') return react;
    if (name === '../../shared/ui/motion-icon.jsx') return () => null;
    if (name === './listening-party.js') return model;
    // Pure JSX/SSR checks inspect the ref only; the real hook has its own lifecycle tests.
    if (name === '../../shared/motion/use-motion-feedback.js') return { useSuccessFeedback: () => ({ current: null }) };
    if (name.endsWith('.css')) return {};
    throw new Error(`unexpected import: ${name}`);
  }, ...extras };
  vm.runInNewContext(jsx, context);
  return context.module.exports;
}

const { PartySurface, PartyAvatar, partyLabels } = componentContext();
const l = partyLabels('ru');
const user = { username: 'a listener', avatarUrl: 'https://example.com/avatar.png' };
const roomState = role => {
  const state = partyReducer(initialPartyState, { type: 'session', code: 'SW7K2M', memberId: 'self', role });
  return partyReducer(state, { type: 'snapshot', code: 'SW7K2M', you: { id: 'self', role }, track: null,
    playback: { revision: 0 }, members: [
      ...(role === 'guest' ? [{ id: 'leader', role: 'host', name: 'a host', avatarUrl: null }] : []),
      { id: 'self', role, name: user.username, avatarUrl: user.avatarUrl },
    ] });
};
const host = () => roomState('host');
const guest = () => roomState('guest');
const props = state => ({ state, labels: l, user, dispatch: () => {}, onCreate: () => {},
  onJoin: () => {}, onCopy: () => {}, onClose: () => {}, onLeave: () => {}, onRetry: () => {}, onLogin: () => {} });

function find(tree, predicate) {
  if (Array.isArray(tree)) return tree.flatMap(child => find(child, predicate));
  if (!React.isValidElement(tree)) return [];
  return [...(predicate(tree) ? [tree] : []), ...find(tree.props.children, predicate)];
}
const withClass = (tree, className) => find(tree, node => node.props.className === className)[0];
const markup = state => renderToStaticMarkup(React.createElement(PartySurface, props(state)));

test('rooms omit the personal SoundCloud caption while preserving actionable errors and guest transport guidance', () => {
  for (const locale of ['ru', 'en']) {
    const labels = partyLabels(locale);
    for (const state of [initialPartyState, host()]) {
      const html = renderToStaticMarkup(React.createElement(PartySurface, { ...props(state), labels }));
      assert.doesNotMatch(html, /party-footer|soundcloud/i);
    }
    const guestHtml = renderToStaticMarkup(React.createElement(PartySurface, { ...props(guest()), labels }));
    assert.ok(guestHtml.includes(labels.followsHost));
    const failedHtml = renderToStaticMarkup(React.createElement(PartySurface, { ...props({ ...host(), playbackError: 'track_unavailable' }), labels }));
    assert.ok(failedHtml.includes(labels.error_track_unavailable));
    assert.ok(failedHtml.includes(labels.retry));
  }
  assert.doesNotMatch(source, /ownAccess|soundcloud у каждого участника|each listener uses their soundcloud/);
});

test('room codes accept separated lower-case input and reject malformed invitations', () => {
  assert.equal(cleanPartyCode(' sw7-k2m '), 'SW7K2M');
  for (const code of ['abc234', 'ABC 234', 'AB-C2-34']) assert.equal(validPartyCode(code), true);
  for (const code of ['', 'abc23', 'abc2345', 'ABC201', 'ABC!23', 'https://room.example/ABC234']) {
    assert.equal(validPartyCode(code), false);
  }
});

class MotionElement {
  hidden = false;
  opacity = 1;
  calls = [];
  style = { display: '', position: '', left: '', top: '', width: '', height: '' };
  constructor(rect, kind = null, parent = null) {
    this.rect = rect;
    this.kind = kind;
    this.parentElement = parent;
  }
  getBoundingClientRect() {
    return this.hidden && this.style.display !== 'flex'
      ? { left: 0, top: 0, width: 0, height: 0 } : { ...this.rect };
  }
  getAttribute() { return this.kind; }
  querySelector() { return null; }
  animate(frames, options) {
    // Browser cancel events are queued, not delivered inside cancel().
    const animation = { cancel() { this.cancelled = true; } };
    this.calls.push({ frames, options, animation });
    return animation;
  }
}

function motionScene() {
  const rect = (left, top, width, height) => ({ left, top, width, height });
  const root = new MotionElement(rect(100, 40, 760, 580));
  const info = new MotionElement(rect(100, 60, 760, 40), 'info', root);
  const art = new MotionElement(rect(280, 110, 400, 400));
  const artSlot = new MotionElement({ ...art.rect }, 'art', root);
  const progress = new MotionElement(rect(100, 530, 760, 30), 'progress', root);
  const controls = new MotionElement(rect(100, 580, 760, 60), 'controls', root);
  const sidebar = new MotionElement(rect(110, 60, 224, 490), null, root);
  sidebar.hidden = true;
  root.targets = [info, artSlot, progress, controls];
  root.querySelectorAll = selector => { assert.equal(selector, '[data-party-motion]'); return root.targets; };
  root.querySelector = selector => {
    if (selector === '#player-album-art') return artSlot;
    if (selector === '[data-party-shared-art]') return art;
    if (selector === '.player-metadata > .player-info') return info;
    if (selector === '.player-library-shell') return null;
    assert.equal(selector, '.party-sidebar'); return sidebar;
  };
  root.contains = element => root.targets.includes(element) || element === sidebar;
  const library = { getAnimations: () => [] };
  root.ownerDocument = {
    defaultView: { getComputedStyle: element => ({ opacity: String(element.opacity), visibility:element.visibility ?? 'visible' }) },
    querySelector(selector) {
      assert.equal(selector, '[data-player-library-panel]'); return library;
    },
  };
  const open = () => {
    sidebar.hidden = false;
    artSlot.rect = rect(440, 150, 300, 300);
    art.rect = { ...artSlot.rect };
    info.rect = rect(350, 100, 510, 40);
    progress.rect = rect(350, 470, 510, 30);
    controls.rect.top = 550;
  };
  return { root, info, art, artSlot, progress, controls, sidebar, open };
}

test('the cover flies from its actual previous box while labels, progress and buttons move without scaling text', () => {
  const s = motionScene(), animations = new Set();
  const before = snapshotPartyPlayer(s.root);
  assert.equal(before.sidebar, null);
  assert.equal(before.elements.size, 3);
  s.open();
  animatePartyPlayer(before, s.root, { open: true }, animations);
  assert.deepEqual(s.art.calls[0].frames[0], { translate:'-160px -40px', scale:String(4 / 3) });
  assert.equal(s.art.style.width, '', 'the slot still owns the cover size');
  for (const element of [s.info, s.progress, s.controls]) {
    const { frames, options } = element.calls[0];
    assert.equal(options.duration, 280);
    assert.equal(options.easing, PARTY_PLAYER_EASE);
    for (const frame of frames) assert.equal(frame.scale, '1 1');
  }
  assert.equal(s.sidebar.calls[0].frames[0].opacity, 0);
  assert.equal(s.sidebar.calls[0].options.fill, 'backwards');
  assert.equal(s.sidebar.calls[0].options.delay, 40);
});

test('closing retains only an inert visual of the room and cleans up its pinned box after fading', () => {
  const s = motionScene(), animations = new Set();
  s.open();
  const before = snapshotPartyPlayer(s.root);
  s.sidebar.hidden = true;
  animatePartyPlayer(before, s.root, { open: false }, animations);
  assert.equal(s.sidebar.hidden, true);
  assert.equal(s.sidebar.style.position, 'absolute');
  assert.equal(s.sidebar.style.left, '10px');
  assert.equal(s.sidebar.style.top, '20px');
  const fade = s.sidebar.calls.at(-1);
  assert.equal(fade.frames[1].opacity, 0);
  assert.equal(fade.options.duration, 160);
  fade.animation.onfinish();
  assert.equal(s.sidebar.style.display, '');
  assert.equal(s.sidebar.style.position, '');
  assert.equal(animations.size, 0);
});

test('rapid reversals restart at the currently visible cover size and room opacity, not the old endpoints', () => {
  const s = motionScene(), animations = new Set();
  const before = snapshotPartyPlayer(s.root);
  s.open();
  animatePartyPlayer(before, s.root, { open: true }, animations);
  const previous = s.art.calls[0].animation;
  s.art.rect = { left: 330, top: 125, width: 375, height: 375 };
  s.sidebar.opacity = 0.6;
  const midFlight = snapshotPartyPlayer(s.root);
  s.artSlot.rect = before.artworkRect;
  s.sidebar.hidden = true;
  animatePartyPlayer(midFlight, s.root, { open: false }, animations);
  assert.equal(previous.cancelled, true);
  assert.deepEqual(s.art.calls.at(-1).frames[0], { translate:'50px 15px', scale:'0.9375' });
  assert.equal(s.art.calls.at(-1).options.duration, 240);
  assert.equal(s.sidebar.calls.at(-1).frames[0].opacity, 0.6);
  const oldFade = s.sidebar.calls.at(-1).animation;
  const fading = snapshotPartyPlayer(s.root);
  s.open();
  animatePartyPlayer(fading, s.root, { open: true }, animations);
  assert.equal(oldFade.cancelled, true);
  assert.equal(s.sidebar.style.position, '');
  assert.equal(s.sidebar.calls.at(-1).frames[0].opacity, 0.6);
  assert.equal(s.sidebar.calls.at(-1).options.delay, 0);
  cancelPartyPlayerMotion(animations);
  assert.equal(animations.size, 0);
});

test('queued old cancellation events cannot leave a pinned room or disturb a newer fade during button spam', () => {
  const s = motionScene(), animations = new Set();
  const pending = [];
  let before = snapshotPartyPlayer(s.root);
  for (let i = 0; i < 40; i++) {
    const open = i % 2 === 0;
    if (open) s.open();
    else s.sidebar.hidden = true;
    pending.push(...animations);
    animatePartyPlayer(before, s.root, { open }, animations);
    assert.equal(s.sidebar.style.position, open ? '' : 'absolute');
    const active = [...animations];
    const expectedPosition = s.sidebar.style.position;
    // A browser can deliver previous cancel events only after the next click.
    for (const animation of pending.splice(0)) animation.oncancel?.();
    assert.equal(s.sidebar.style.position, expectedPosition);
    assert.deepEqual([...animations], active);
    s.sidebar.opacity = open ? 0.7 : 0.3;
    before = snapshotPartyPlayer(s.root);
  }
  cancelPartyPlayerMotion(animations);
  assert.equal(s.sidebar.style.display, '');
  assert.equal(s.sidebar.style.position, '');
  assert.equal(animations.size, 0);
});

test('reduced motion, keyboard toggles, missing WAAPI and removed elements skip flights safely', () => {
  for (const preference of [{ reduced: true }, { instant: true }]) {
    const s = motionScene(), animations = new Set();
    s.open();
    const before = snapshotPartyPlayer(s.root);
    s.sidebar.hidden = true;
    animatePartyPlayer(before, s.root, { open: false }, animations);
    assert.equal(s.sidebar.style.display, 'flex');
    animatePartyPlayer(before, s.root, { open: false, ...preference }, animations);
    assert.equal(s.sidebar.calls.length, 1);
    assert.equal(s.sidebar.style.display, '');
    assert.equal(animations.size, 0);
  }
  const s = motionScene(), animations = new Set();
  const before = snapshotPartyPlayer(s.root);
  s.open();
  s.root.targets = s.root.targets.filter(element => element !== s.info);
  s.art.animate = s.sidebar.animate = undefined;
  animatePartyPlayer(before, s.root, { open: true }, animations);
  assert.equal(s.info.calls.length, 0);
  assert.equal(s.art.calls.length, 0);
  assert.equal(s.sidebar.calls.length, 0);
});

test('the pre-commit layout snapshot handles room switches, avoids hero flights and cleans up on unmount', () => {
  const layoutSource = transformSync(readFileSync(new URL('../src/features/player/party-player-layout.jsx', import.meta.url), 'utf8'),
    { loader: 'jsx', format: 'cjs' }).code;
  const context = { module: { exports: {} }, require: name => name === 'react' ? React
    : name === 'framer-motion' ? { useReducedMotion: () => false }
      : { snapshotPartyPlayer, animatePartyPlayer, cancelPartyPlayerMotion } };
  vm.runInNewContext(layoutSource, context);
  const { PartyLayout } = context.module.exports;
  const s = motionScene();
  const previous = { open: false, enabled: true };
  const layout = new PartyLayout({ open: true, enabled: true });
  layout.root.current = s.root;
  const snapshot = layout.getSnapshotBeforeUpdate(previous);
  s.open();
  layout.componentDidUpdate(previous, null, snapshot);
  assert.equal(layout.animations.size, 5);
  assert.equal(layout.getSnapshotBeforeUpdate(layout.props), null);
  assert.equal(layout.getSnapshotBeforeUpdate({ ...previous, enabled: false }), null);
  const docked = new PartyLayout({ ...layout.props, librarySide:'left' });
  docked.root.current = { querySelector:selector => selector.includes('side-settling') ? {} : null };
  const oldDock = { ...docked.props, librarySide:'right' };
  const dockSnapshot = docked.getSnapshotBeforeUpdate(oldDock);
  assert.equal(dockSnapshot.manualDock, true);
  docked.componentDidUpdate(oldDock, null, dockSnapshot);
  assert.equal(docked.animations.size, 0);
  const lyricsScene = motionScene();
  const lyrics = new MotionElement(lyricsScene.info.rect);
  const select = lyricsScene.root.querySelector;
  lyricsScene.root.querySelector = selector => {
    if (selector === '.player-inline-lyrics-slot .player-lyrics-panel') return lyrics;
    return select(selector);
  };
  const withLyrics = new PartyLayout({ open:false, inlineLyrics:true, enabled:true, instant:false });
  withLyrics.root.current = lyricsScene.root;
  const withoutLyrics = { ...withLyrics.props, inlineLyrics:false };
  const beforeLyrics = withLyrics.getSnapshotBeforeUpdate(withoutLyrics);
  lyricsScene.open();
  lyricsScene.info.visibility = 'hidden';
  withLyrics.componentDidUpdate(withoutLyrics, null, beforeLyrics);
  assert.equal(lyricsScene.art.calls.length, 1);
  assert.equal(lyricsScene.info.calls.length, 0);
  assert.deepEqual(lyrics.calls[0].frames, [{ opacity:0 }, { opacity:1 }]);
  assert.equal(lyricsScene.sidebar.calls.length, 0);
  const opened = withLyrics.props;
  withLyrics.props = withoutLyrics;
  const beforeClosing = withLyrics.getSnapshotBeforeUpdate(opened);
  lyricsScene.info.visibility = 'visible';
  withLyrics.componentDidUpdate(opened, null, beforeClosing);
  assert.equal(lyrics.calls[0].animation.cancelled, true);
  assert.deepEqual(lyricsScene.info.calls[0].frames, [{ opacity:0 }, { opacity:1 }]);
  withLyrics.componentWillUnmount();
  for (const open of [true, false]) for (const libraryCollapsed of [true, false]) {
    const state = new PartyLayout({ open, libraryCollapsed, enabled:true });
    state.root.current = s.root;
    assert.equal(state.render().props['data-player-compact'], open && !libraryCollapsed);
    const changedLibrary = { ...state.props, libraryCollapsed:!libraryCollapsed };
    assert.ok(state.getSnapshotBeforeUpdate(changedLibrary));
  }
  const lyricsPosition = { top:320 };
  const lyricsEvents = [];
  const lyricsMotionRef = { current:{
    capture() { lyricsEvents.push('before'); return lyricsPosition; },
    play(snapshot) { lyricsEvents.push(snapshot); },
  } };
  const collapsed = { ...layout.props, libraryCollapsed:true, lyricsMotionRef };
  layout.props = collapsed;
  const collapseSnapshot = layout.getSnapshotBeforeUpdate({ ...collapsed, libraryCollapsed:false });
  assert.deepEqual(lyricsEvents, ['before']);
  layout.componentDidUpdate({ ...collapsed, libraryCollapsed:false }, null, collapseSnapshot);
  assert.deepEqual(lyricsEvents, ['before', lyricsPosition]);
  layout.props = { ...collapsed, libraryCollapsed:false, instant:true };
  layout.componentDidUpdate(collapsed, null, layout.getSnapshotBeforeUpdate(collapsed));
  assert.deepEqual(lyricsEvents, ['before', lyricsPosition, null]);
  layout.componentWillUnmount();
  assert.equal(layout.animations.size, 0);
  assert.equal(s.art.calls[0].animation.cancelled, true);
  assert.match(app, /enabled=\{view === 'player' && playerVisible && !hero && !reverseHero\}/);
  assert.match(app, /data-party-motion=\{!hasTrack \? 'info' : undefined\}[\s\S]*?ref=\{playerInfoRef\}/);
  assert.match(app, /data-party-motion="art"/);
  assert.match(app, /className="player-progress-layout"[\s\S]*?className="player-stage-progress"/);
  assert.match(readFileSync(new URL('../src/features/player/transport-buttons.jsx', import.meta.url), 'utf8'), /data-party-motion="control"/);
});

test('with the track list closed, visible track text moves underneath the cover when lyrics fade in', () => {
  const scene = motionScene();
  const lyrics = new MotionElement(scene.info.rect);
  const title = new MotionElement({ left:470, top:140, width:260, height:38 }, 'title', scene.root);
  title.ownerDocument = {
    createRange: () => ({ selectNodeContents() {}, getClientRects: () => [title.rect] }),
  };
  scene.root.targets.push(title);
  const select = scene.root.querySelector;
  scene.root.querySelector = selector => selector === '.player-inline-lyrics-slot .player-lyrics-panel'
    ? lyrics : select(selector);
  const before = snapshotPartyPlayer(scene.root);
  scene.open();
  title.rect = { left:120, top:434, width:280, height:20 };
  animatePartyPlayer(before, scene.root, { open:false, inlineLyrics:true, lyricsChanged:true }, new Set());
  assert.equal(title.calls[0].frames[0].translate, '350px -294px');
  assert.deepEqual(lyrics.calls[0].frames, [{ opacity:0 }, { opacity:1 }]);
  assert.equal(scene.info.calls.length, 0);
});

test('with an open track list the cover changes crop and reverses from the visible rectangle', () => {
  const scene = motionScene(), animations = new Set();
  const select = scene.root.querySelector;
  scene.root.querySelector = selector => selector === '.player-inline-lyrics-slot .player-lyrics-panel'
    ? null : select(selector);
  const square = { ...scene.artSlot.rect };
  const before = snapshotPartyPlayer(scene.root);
  const portrait = { left:122, top:81, width:270, height:430 };
  scene.artSlot.rect = portrait;
  animatePartyPlayer(before, scene.root, { open:false, inlineLyrics:true, lyricsChanged:true }, animations);
  assert.equal(scene.art.style.width, '430px');
  assert.equal(scene.art.style.height, '430px');
  assert.equal(scene.art.calls[0].frames[0].scale, String(400 / 430));
  assert.equal(scene.art.calls[0].frames[1].clipPath, 'inset(0px 80px round 16px)');
  assert.equal(scene.art.calls[0].frames[1].width, undefined);
  assert.equal(scene.art.calls[0].options.fill, 'both');
  scene.art.calls[0].animation.effect = { getComputedTiming: () => ({ progress:.5 }) };
  scene.art.rect = { left:161, top:95.5, width:415, height:415 };
  const interrupted = snapshotPartyPlayer(scene.root);
  assert.ok(Math.abs(interrupted.artworkRect.width - 337.79) < .02);
  assert.ok(Math.abs(interrupted.artworkRect.left - 199.60) < .02);
  scene.artSlot.rect = square;
  animatePartyPlayer(interrupted, scene.root, { open:false, inlineLyrics:false, lyricsChanged:true }, animations);
  assert.equal(scene.art.calls[0].animation.cancelled, true);
  const squareEnd = scene.art.calls[1].frames[1];
  assert.match(squareEnd.clipPath, /^inset\(0px 0px round [\d.]+px\)$/);
  const radius = Number(squareEnd.clipPath.match(/round ([\d.]+)px/)[1]);
  assert.ok(Math.abs(radius * Number(squareEnd.scale) - 16) < .001);
  scene.art.calls[1].animation.playState = 'finished';
  scene.art.calls[1].animation.onfinish();
  assert.equal(scene.art.calls[1].animation.cancelled, true);
  assert.equal(scene.art.style.width, '');
  assert.equal(scene.art.style.height, '');
});

test('the shared cover can fly between the portrait frame and fullscreen in either direction', () => {
  const portrait = { left:40, top:80, width:280, height:450 };
  const full = { left:110, top:64, width:500, height:500 };
  const fullscreenTarget = { left:full.left, top:full.top, size:full.width };
  const playerTarget = { left:portrait.left, top:portrait.top, size:portrait.width, height:portrait.height };
  assert.deepEqual(sharedCoverFlightFrames(portrait, fullscreenTarget)[0], {
    transform:'translate3d(-70px, 16px, 0) scale(1)', width:'280px', height:'450px',
  });
  assert.deepEqual(sharedCoverFlightFrames(full, playerTarget)[1], {
    transform:'translate3d(0, 0, 0) scale(1)', width:'280px', height:'450px',
  });
});

test('a room transition resizes the card, seek hit area and controls while keeping text unscaled', () => {
  const s = motionScene(), animations = new Set();
  const surface = new MotionElement({ left:100, top:60, width:760, height:600 }, 'surface', s.root);
  const seek = new MotionElement({ left:120, top:535, width:720, height:40 }, 'seek', s.root);
  const control = new MotionElement({ left:460, top:590, width:60, height:60 }, 'control', s.root);
  const elapsed = new MotionElement({ left:120, top:580, width:27, height:14 }, 'elapsed', s.root);
  const remaining = new MotionElement({ left:808, top:580, width:32, height:14 }, 'remaining', s.root);
  s.root.targets.push(surface, seek, control, elapsed, remaining);
  const before = snapshotPartyPlayer(s.root);
  s.open();
  surface.rect = { ...surface.rect, left:350, width:380 };
  seek.rect = { ...seek.rect, left:380, width:240 };
  control.rect = { ...control.rect, left:480, top:600, width:40, height:40 };
  elapsed.rect = { ...elapsed.rect, left:380, top:520, width:35 };
  remaining.rect = { ...remaining.rect, left:580, top:520, width:40 };
  animatePartyPlayer(before, s.root, { open:true }, animations);
  assert.deepEqual(surface.calls[0].frames[0], { translate:'-250px 0px', scale:'2 1' });
  assert.deepEqual(seek.calls[0].frames[0], { translate:'-260px 0px', scale:'3 1' });
  assert.deepEqual(control.calls[0].frames[0], { translate:'-10px 0px', scale:'1.5 1.5' });
  assert.deepEqual(elapsed.calls[0].frames[0], { translate:'-260px 60px', scale:'1 1' });
  assert.deepEqual(remaining.calls[0].frames[0], { translate:'220px 60px', scale:'1 1' });
  assert.equal(s.info.calls[0].frames[0].scale, '1 1');
});

test('collapsing the library in an open room animates the player and only the library column', () => {
  const s = motionScene(), animations = new Set();
  s.open();
  const panel = new MotionElement({ left:650, top:40, width:250, height:620 });
  panel.offsetWidth = 250;
  panel.style.overflow = 'hidden';
  panel.dataset = { side:'right' };
  const library = new MotionElement({ left:650, top:56, width:234, height:584 }, null, panel);
  const select = s.root.querySelector;
  s.root.querySelector = selector => selector === '.player-library-shell' ? library : select(selector);
  const snapshot = snapshotPartyPlayer(s.root);
  panel.offsetWidth = 0;
  panel.rect.left = 900;
  s.info.rect.left -= 120;
  animatePartyPlayer(snapshot, s.root, { open:true, roomChanged:false, libraryChanged:true, libraryCollapsed:true }, animations);
  assert.equal(s.sidebar.calls.length, 0);
  assert.equal(s.info.calls[0].frames[0].translate, '120px 0px');
  assert.equal(library.style.left, '-250px');
  assert.equal(panel.style.overflow, 'visible');
  library.calls[0].animation.onfinish();
  assert.equal(panel.style.overflow, 'hidden');
  assert.equal(library.style.left, '');
});

test('the UI stores only public room data, never credentials, local paths or signed streams', () => {
  const original = { ...initialPartyState };
  const state = partyReducer(original, { type: 'session', code: 'SW7K2M', role: 'host', memberId: 'self', token: 'secret',
    track: { path: 'C:\\private.mp3', resolvedUrl: 'signed-url' }, isPlaying: true });
  assert.deepEqual(original, initialPartyState);
  assert.equal(state.screen, 'room');
  assert.deepEqual(state.room, { code: 'SW7K2M', role: 'host', memberId: 'self', members: [], track: null });
  assert.equal(JSON.stringify(state).includes('secret'), false);
  assert.equal(JSON.stringify(state).includes('private'), false);
  assert.equal(JSON.stringify(state).includes('signed-url'), false);
  assert.equal(guest().room.role, 'guest');
  assert.equal(guest().room.members.length, 2);
  assert.equal(sharedPartyTrack({ path: 'C:\\private.mp3', id: 1, duration: 180 }), null);
  const shared = sharedPartyTrack({ id: 123, duration: 180, title: 'song', artist: 'artist',
    token: 'secret', streamUrl: 'signed-url', queue: [1, 2], eq: [6] });
  assert.deepEqual(Object.keys(shared), ['source', 'id', 'title', 'artist', 'coverUrl', 'duration']);
});

test('join validation, request state, copy feedback and leave confirmation remain reversible', () => {
  let state = partyReducer(initialPartyState, { type: 'show-join' });
  assert.equal(state.screen, 'join');
  state = partyReducer(state, { type: 'invalid-code' });
  assert.equal(state.error, true);
  assert.equal(state.room, null);
  state = partyReducer(state, { type: 'draft', value: 'abc234' });
  assert.equal(state.error, false);
  state = partyReducer(state, { type: 'request' });
  assert.equal(state.busy, true);
  assert.equal(partyReducer(state, { type: 'back' }), state);
  assert.equal(partyReducer(state, { type: 'draft', value: 'other' }), state);
  state = partyReducer(state, { type: 'session', code: 'ABC234', role: 'guest', memberId: 'self' });
  assert.equal(state.screen, 'room');
  state = partyReducer(state, { type: 'copy-result', ok: false });
  assert.equal(state.copyError, true);
  state = partyReducer(state, { type: 'copy-result', ok: true });
  assert.equal(state.copied, true);
  assert.equal(state.copyError, false);
  state = partyReducer(state, { type: 'confirm-leave' });
  assert.equal(state.confirmLeave, true);
  state = partyReducer(state, { type: 'cancel-leave' });
  assert.equal(state.confirmLeave, false);
  assert.ok(state.room);
  state = partyReducer(state, { type: 'closed' });
  assert.deepEqual(state, initialPartyState);
  assert.equal(partyReducer(state, { type: 'copy-result', ok: true }), state);
});

test('rooms show real members and connection status with no duplicate player, fake listeners or effects controls', () => {
  for (const state of [initialPartyState, host(), guest()]) {
    const html = markup(state);
    assert.equal(html.includes('макет'), false);
    assert.equal(html.includes('пример участника'), false);
    assert.equal(html.includes('эквалайзер и стерео'), false);
    assert.ok(html.includes(l.people));
    assert.equal(html.includes('type="range"'), false);
    assert.equal(html.includes('<audio'), false);
  }
  assert.ok(markup(initialPartyState).includes(l.create));
  assert.ok(markup(host()).includes(l.friendSeat));
  assert.ok(markup(guest()).includes('a host'));
  assert.ok(markup(guest()).includes(l.connected));
  assert.equal(markup(guest()).includes(l.friendSeat), false);
});

test('create, join, copy, close and leave controls call only their explicit UI callbacks', () => {
  const calls = [];
  const dispatch = action => calls.push(action.type);
  const lobby = PartySurface({ ...props(initialPartyState), dispatch, onCreate: () => calls.push('create') });
  withClass(lobby, 'party-button party-button-primary').props.onClick();
  withClass(lobby, 'party-button party-button-secondary').props.onClick();
  const room = PartySurface({ ...props(host()), dispatch, onCopy: () => calls.push('copy'), onClose: () => calls.push('close') });
  withClass(room, 'party-copy-button').props.onClick();
  withClass(room, 'party-icon-button party-close').props.onClick();
  withClass(room, 'party-button party-leave').props.onClick();
  assert.deepEqual(calls, ['create', 'show-join', 'copy', 'close', 'confirm-leave']);
  const confirm = PartySurface({ ...props({ ...host(), confirmLeave: true }), dispatch, onLeave: () => calls.push('leave') });
  assert.equal(withClass(confirm, 'party-button party-leave'), undefined);
  withClass(confirm, 'party-leave-yes').props.onClick();
  assert.equal(calls.at(-1), 'leave');
});

test('guests can leave when the host disconnects and dismiss a closed room', () => {
  const state = guest();
  const offline = { ...state, room:{ ...state.room, members:state.room.members.filter(member => member.role !== 'host') } };
  assert.ok(markup(offline).includes(l.hostAway));
  assert.ok(withClass(PartySurface(props(offline)), 'party-button party-leave'));
  const closed = partyReducer(state, { type:'closed', reason:'host_left' });
  assert.equal(closed.room, null);
  assert.ok(markup(closed).includes(l.error_host_left));
  const calls = [];
  const tree = PartySurface({ ...props(closed), dispatch:action => calls.push(action.type), onClose:() => calls.push('close') });
  withClass(tree, 'party-button party-leave').props.onClick();
  assert.deepEqual(calls, ['back', 'close']);
});

test('code entry is labelled, invalid submit is disabled and Enter uses the same join action', () => {
  const calls = [];
  const tree = draft => PartySurface({ ...props({ ...initialPartyState, screen: 'join', draft }),
    dispatch: action => calls.push(action), onJoin: () => calls.push('join') });
  const invalid = tree('abc');
  const input = find(invalid, node => node.type === 'input')[0];
  assert.equal(input.props.id, 'party-code-input');
  assert.equal(input.props['aria-describedby'], 'party-code-hint');
  assert.equal(withClass(invalid, 'party-button party-button-primary').props.disabled, true);
  input.props.onChange({ target: { value: 'ABC234' } });
  assert.equal(calls[0].type, 'draft');
  assert.equal(calls[0].value, 'ABC234');
  const valid = tree('ABC234');
  assert.equal(withClass(valid, 'party-button party-button-primary').props.disabled, false);
  find(valid, node => node.type === 'form')[0].props.onSubmit({ preventDefault: () => calls.push('prevent') });
  assert.deepEqual(calls.slice(1), ['prevent', 'join']);
});

test('participant names are escaped, avatar failures fall back and locale dictionaries stay equivalent', () => {
  const state = host();
  state.room.members[0].name = '<script>bad</script>';
  const html = renderToStaticMarkup(React.createElement(PartySurface, props(state)));
  assert.ok(html.includes('&lt;script&gt;bad&lt;/script&gt;'));
  const image = find(PartyAvatar({ user }), node => node.type === 'img')[0];
  assert.equal(image.key, user.avatarUrl);
  assert.equal(image.props.alt, '');
  const failed = { hidden: false };
  image.props.onError({ currentTarget: failed });
  assert.equal(failed.hidden, true);
  assert.deepEqual(Object.keys(partyLabels('ru')), Object.keys(partyLabels('en')));
  assert.equal(partyLabels('unknown'), partyLabels('ru'));
  assert.ok(renderToStaticMarkup(React.createElement(PartySurface,
    { ...props(host()), labels: partyLabels('en') })).includes('together'));
});

function sidebar(state, visible = true, clipboard = { writeText: async () => {} }) {
  const effects = [], listeners = new Map(), refs = [], events = [], actions = [];
  const fakeReact = { ...React, useRef: value => {
    const ref = { current: value }; refs.push(ref); return ref;
  }, useEffect: effect => effects.push(effect) };
  const triggerRef = { current: { focus: () => events.push('trigger-focus'), contains: target => target?.trigger === true } };
  const document = {
    addEventListener: (name, callback, capture) => { assert.equal(capture, true); listeners.set(name, callback); },
    removeEventListener: (name, callback, capture) => { assert.equal(capture, true); assert.equal(listeners.get(name), callback); listeners.delete(name); },
  };
  const { ListeningParty } = componentContext(fakeReact, { document, navigator: { clipboard } });
  const tree = ListeningParty({ visible, state, dispatch: action => actions.push(action),
    onClose: () => events.push('close'), triggerRef, user });
  refs[0].current = { focus: () => events.push('sidebar-focus'), contains: target => target?.room === true,
    querySelector: () => ({ focus: () => events.push('input-focus') }) };
  return { tree, effects, listeners, events, actions };
}

test('inline rooms have no portal or outside-click dismissal; Escape restores focus and cleans up', () => {
  const s = sidebar(host());
  assert.equal(s.tree.type, 'section');
  assert.equal(s.tree.props.id, 'listening-party-stage');
  assert.equal(s.tree.props.className, 'party-sidebar');
  assert.equal(s.tree.props.role, undefined);
  const cleanup = s.effects[0]();
  s.effects[1]();
  assert.deepEqual(s.events, ['sidebar-focus']);
  assert.equal(s.listeners.has('pointerdown'), false);
  s.listeners.get('keydown')({ key: 'Escape', target: { titleEditor: true },
    preventDefault: () => assert.fail('room must not steal Escape from another control'),
    stopPropagation: () => assert.fail('room must not steal Escape from another control') });
  assert.deepEqual(s.events, ['sidebar-focus']);
  s.listeners.get('keydown')({ key: 'Escape', target: { room: true }, preventDefault: () => {}, stopPropagation: () => {} });
  assert.deepEqual(s.events, ['sidebar-focus', 'close', 'trigger-focus']);
  cleanup();
  assert.equal(s.listeners.size, 0);
  let stopped = false;
  s.tree.props.onKeyDownCapture({ key: 'Tab', stopPropagation: () => { stopped = true; } });
  assert.equal(stopped, true);
  const hidden = sidebar(host(), false);
  assert.equal(hidden.tree.props.hidden, true);
  assert.equal(hidden.tree.props['aria-hidden'], true);
  assert.equal(hidden.tree.props.inert, '');
  for (const effect of hidden.effects) assert.equal(effect(), undefined);
  assert.equal(hidden.listeners.size, 0);
});

test('join focuses the code field; clipboard success and denial have honest local feedback', async () => {
  const codeEntry = sidebar({ ...initialPartyState, screen: 'join' });
  codeEntry.effects[1]();
  assert.deepEqual(codeEntry.events, ['input-focus']);
  for (const ok of [true, false]) {
    const codes = [];
    const s = sidebar(host(), true, { writeText: async code => { codes.push(code); if (!ok) throw new Error('denied'); } });
    await s.tree.props.children.props.onCopy();
    assert.deepEqual(codes, ['SW7K2M']);
    assert.equal(s.actions[0].type, 'copy-result');
    assert.equal(s.actions[0].ok, ok);
  }
});

test('the room view keeps real progress under the artwork and the lower controls outside the switched stage', () => {
  const start = app.indexOf('<PartyPlayerLayout open=');
  const player = app.slice(start, app.indexOf('</PartyPlayerLayout>', start));
  const sidebarIndex = player.indexOf('<ListeningParty visible=');
  const mediaIndex = player.indexOf('className="player-stage-media"');
  const mainIndex = player.indexOf('className="player-main"');
  const artIndex = player.indexOf('id="player-album-art"');
  const controls = player.indexOf('className="player-controls-layout"');
  const progressIndex = player.indexOf('<ProgressBar progressRef=');
  const transportIndex = player.indexOf('<PlayBtn isPlaying=');
  assert.ok(sidebarIndex >= 0 && sidebarIndex < mainIndex && mainIndex < mediaIndex && mediaIndex < artIndex);
  assert.ok(artIndex < progressIndex && progressIndex < controls && controls < transportIndex);
  assert.match(player, /className="player-progress-layout">\s*<div className="player-stage-progress"/);
  assert.match(playerCss, /\[data-player-compact="true"\] \.player-stage-media \{[^}]*grid-template-areas:'info' 'art' 'progress'/);
  assert.equal((app.match(/<AlbumArt track=\{coverTrack\}/g) || []).length, 1);
  assert.match(app, /data-party-shared-art=[^\n]+[\s\S]*?<AlbumArt track=\{coverTrack\}/);
  assert.equal((player.match(/<ProgressBar /g) || []).length, 1);
  assert.equal((player.match(/<PlayBtn /g) || []).length, 1);
  assert.match(player, /ref=\{playerArtRef\}/);
  assert.match(player, /ref=\{playerInfoRef\}/);
  assert.match(player, /\{playerTitle\}/);
  assert.match(player, /playerArtistParts\.map/);
  assert.doesNotMatch(source, /createPortal|new Audio|AudioContext|\.play\(|setIsPlaying|scFetch|WebSocket|fetch\(/);
});

test('the main content reserves the space below the titlebar even with no track loaded', () => {
  const styles = readFileSync(new URL('../src/styles.css', import.meta.url), 'utf8');
  const root = styles.match(/^\s*#root\s*\{([^}]+)\}/m)?.[1];
  assert.ok(root, 'The player needs a sized containing block below the titlebar');
  assert.match(root, /position:\s*relative/);
  assert.match(root, /(?:^|;)\s*flex:\s*1\s*;/);
  assert.match(styles, /#app-shell\.lyrics-fullscreen-open > :is\(#root, #titlebar\)\s*\{/);
  assert.match(styles, /#app-shell\.lyrics-fullscreen-motion > :is\(#root, #titlebar, #accent-top\)\s*\{\s*transition:opacity/);
});

test('Studio V2 leads the right-hand sidebar and both layouts use the original skip icons', () => {
  const start = app.indexOf('className="player-main"');
  assert.ok(start > 0 && app.indexOf('id="player-library-panel"', start) > start);
  const stage = app.slice(start, app.indexOf('</PartyPlayerLayout>', start));
  assert.match(stage, /onClick=\{handlePrev\}[^>]*>\s*<MotionIcon name="player\/previous"/);
  assert.match(stage, /onClick=\{handleNext\}[^>]*>\s*<MotionIcon name="player\/next"/);
  assert.match(playerCss, /\.player-skip-back\s*\{[^}]*url\('\/assets\/rewind\.png'\)/);
  assert.match(playerCss, /\.player-skip-next\s*\{[^}]*url\('\/assets\/forward\.png'\)/);
  for (const control of ['like', 'shuffle', 'repeat', 'lyrics']) {
    assert.ok(stage.includes(`kind="${control}"`));
  }
  assert.doesNotMatch(stage, /<PlayerActions|onClick=\{startPlayerTitleEdit\}/);
  assert.match(stage, /if \(event.shiftKey\) startPlayerTitleEdit\(\)/);
});

test('the heart keeps its place and reads the incoming SoundCloud track during a switch', () => {
  const stateStart = app.indexOf('const playerLikeTrack =');
  const stateEnd = app.indexOf('const handleLike =', stateStart);
  const buttonStart = app.indexOf('<TransportButton kind="like"');
  const buttonEnd = app.indexOf('</TransportButton>', buttonStart) + '</TransportButton>'.length;
  const code = transformSync(`${app.slice(stateStart, stateEnd)}\nmodule.exports = (${app.slice(buttonStart, buttonEnd)});`, { loader:'jsx' }).code;
  const current = { id:1 }, incoming = { id:2 };
  const states = [
    { scPlayingTrack:current, pendingPlayerTrack:null, expected:[false, false, false] },
    { scPlayingTrack:current, pendingPlayerTrack:incoming, expected:[false, true, true] },
    { scPlayingTrack:incoming, pendingPlayerTrack:null, expected:[false, false, true] },
    { scPlayingTrack:null, pendingPlayerTrack:null, expected:[true, true, false] },
  ];
  const TransportButton = () => null;
  for (const state of states) {
    const context = { ...state, module:{ exports:{} }, React, TransportButton, MotionIcon:() => null,
      likedIds:new Set([incoming.id]), t:key => key };
    vm.runInNewContext(code, context);
    const button = context.module.exports;
    assert.equal(button.type, TransportButton);
    assert.deepEqual([button.props.concealed, button.props.disabled, button.props.active], state.expected);
  }
});

test('the sidebar uses the same row height for rendering and virtual track offsets', () => {
  const moduleSource = readFileSync(new URL('../src/features/library/virtual-track-list.jsx', import.meta.url), 'utf8');
  const start = moduleSource.indexOf('function VirtualTrackList(');
  const end = moduleSource.lastIndexOf('export {');
  assert.ok(start > 0 && end > start);
  const context = { module: { exports: {} }, React, useLang: () => key => key,
    useRef: value => ({ current: value }), useState: () => [{ start: 41, end: 51 }],
    useCallback: fn => fn, useMemo:factory => factory(), useReducedMotion:() => false, useEffect() {}, useLayoutEffect() {},
    TrackRow: ({ track, isActive }) => React.createElement('button', { 'aria-current': isActive || undefined }, track.title) };
  vm.runInNewContext(transformSync(moduleSource.slice(start, end) + '\nmodule.exports = VirtualTrackList;', { loader: 'jsx' }).code, context);
  const items = Array.from({ length: 100 }, (_, id) => ({ id, title: `Track ${id}` }));
  const html = renderToStaticMarkup(React.createElement(context.module.exports, { items, activeId: 46,
    pinned: { id: 100, title: 'Pinned track' } }));
  assert.match(html, /--player-library-row-height:50px/);
  assert.match(html, /height:5000px/);
  assert.match(html, /translateY\(2050px\)/);
  assert.match(html, /aria-current="true">Track 46/);
  assert.match(html, /class="player-track-highlight"/);
  assert.equal((html.match(/<button/g) || []).length, 11);
});

test('the room occupies a scrollable column of the same width on the opposite side of the library', () => {
  assert.match(app, /const partySide = librarySide === 'left' \? 'right' : 'left'/);
  assert.match(app, /className="player-party-panel" data-open=\{partyOpen\} data-side=\{partySide\}/);
  assert.match(playerCss, /\.player-party-panel\[data-open="true"\] \{ flex-basis:var\(--player-panel-width\); \}/);
  assert.match(playerCss, /\.player-party-panel\[data-side="left"\] \{ order:-1; \}/);
  assert.match(playerCss, /\.player-party-panel\[data-side="right"\] \{ order:1; \}/);
  assert.match(playerCss, /\.player-party-panel > \.party-sidebar \{[^}]*overflow:auto/);
  const english = renderToStaticMarkup(React.createElement(PartySurface,
    { ...props(host()), labels: partyLabels('en') }));
  assert.equal(english.includes('your EQ and stereo'), false);
});

test('artist and title visibility follows player state even when metadata remounts or the room is toggled rapidly', () => {
  const start = app.indexOf('<div ref={playerInfoRef} className="player-info"');
  assert.ok(start > 0);
  const end = app.indexOf('</div>{/* playerInfoRef end */}', start) + '</div>'.length;
  const metadata = app.slice(start, end);
  const labels = app.slice(app.indexOf('  const playerTitle ='), app.indexOf('  const librarySide ='));
  const compiled = transformSync(`${labels}\nmodule.exports = (${metadata});`, { loader: 'jsx', format: 'cjs' }).code;
  for (let i = 0; i < 40; i++) {
    const visible = i % 3 !== 0;
    const context = { module: { exports: {} }, React, playerInfoRef: { current: null }, playerVisible: visible,
      hasTrack: true, scPlayingTrack: i % 2 ? { id: 1 } : null, pendingPlayerTrack: null, editingTitle: false, legacyPlayer: false, lyricsInPlayer: false,
      playerDisplayTrack: { title: i === 39 ? 'a'.repeat(43) : 'a favourite song', artist: i === 39 ? 'b'.repeat(34) : 'a favourite artist' },
      formatArtistDisplay: artist => artist, splitArtists: artist => [{ name: artist, sep: '' }],
      t: key => key, startPlayerTitleEdit: () => {} };
    // A fresh render each time also covers replacing the metadata DOM while
    // playerVisible is already true, without any visibility effect rerunning.
    vm.runInNewContext(compiled, context);
    const tree = context.module.exports;
    assert.equal(tree.props['data-visible'], String(visible));
    assert.equal(tree.props.style, undefined);
    const html = renderToStaticMarkup(tree);
    if (i === 39) {
      assert.match(html, /a{43}<\/button>/);
      assert.match(html, /b{34}<\/button>/);
    } else {
      assert.ok(html.includes('a favourite song'));
      assert.ok(html.includes('a favourite artist'));
    }
    assert.doesNotMatch(html, /data-tooltip|\stitle=/);
    assert.doesNotMatch(html, /player-track-loading|player_loading/);
    assert.match(html, /class="player-info-artist" data-lyrics-meta-anchor="artist"/);
  }
  assert.match(css, /\.player-info\[data-visible="true"\]\s*\{\s*opacity:1; visibility:visible; pointer-events:auto;/);
  assert.match(css, /data-reduced-motion\][\s\S]*?\.player-info[^{}]+\{ transition:none; transform:none;/);
  assert.doesNotMatch(app, /const el = playerInfoRef\.current|gsap\.(?:fromTo|to)\(playerInfoRef/);
});

test('Ctrl+S works in both layouts and restores the player panels it hid', async () => {
  const toggleStart = app.indexOf('  const togglePlayerPanels = ');
  const toggle = app.slice(toggleStart, app.indexOf('\n  /* панель уезжает', toggleStart));
  const externalCalls = [];
  const transitionModes = [];
  const context = {
    view:'player', playerVisible:true, libCollapsed:false, partyOpen:true, lyricsOpen:true, fxOpen:false, queueOpen:true,
    settings:{}, fxPlacement:'window',
    get sidebarCollapsed() { return this.libCollapsed && !this.fxOpen; },
    get lyricsInSidebar() { return this.lyricsOpen && this.settings.lyricsPlacement !== 'player'; },
    externalOpen:{ equalizer:true }, externalPanelRequest:{ current:null }, playerPanelsSnapshot:{ current:null },
    setPartyInstant:instant => transitionModes.push(['panels', instant]),
    setQueueInstant:instant => transitionModes.push(['queue', instant]),
    showToast:message => assert.fail(message), t:key => key,
    window:{ electronAPI:{ setExternalPanelsVisibility:async (visible, kinds) => {
      externalCalls.push([visible, Array.from(kinds)]);
      return ['equalizer'];
    } } },
    setExternalOpen:update => { context.externalOpen = update(context.externalOpen); },
  };
  for (const [setter, property] of Object.entries({
    setLibCollapsed:'libCollapsed', setPartyOpen:'partyOpen', setLyricsOpen:'lyricsOpen',
    setFxOpen:'fxOpen', setQueueOpen:'queueOpen',
  })) context[setter] = value => { context[property] = value; };
  const togglePlayerPanels = vm.runInNewContext(`${toggle}\ntogglePlayerPanels;`, context);
  assert.equal(isPlayerPanelsShortcut({ ctrlKey:true, key:'s' }), true);
  assert.equal(isPlayerPanelsShortcut({ ctrlKey:true, key:'ы' }), true);
  assert.equal(isPlayerPanelsShortcut({ ctrlKey:true, key:'Ы', code:'KeyS' }), true);
  assert.equal(isPlayerPanelsShortcut({ ctrlKey:true, shiftKey:true, key:'S' }), false);
  assert.equal(isPlayerPanelsShortcut({ ctrlKey:false, key:'s' }), false);

  const local = () => [context.libCollapsed, context.partyOpen, context.lyricsOpen, context.fxOpen, context.queueOpen];
  togglePlayerPanels();
  await context.externalPanelRequest.current;
  assert.deepEqual(local(), [true, false, false, false, false]);
  assert.equal(context.externalOpen.equalizer, false);
  togglePlayerPanels();
  await context.externalPanelRequest.current;
  assert.deepEqual(local(), [false, true, true, false, true]);
  assert.equal(context.externalOpen.equalizer, true);
  assert.deepEqual(externalCalls, [[false, []], [true, ['equalizer']]]);
  assert.deepEqual(transitionModes, [['panels', false], ['queue', false], ['panels', false], ['queue', false]]);

  Object.assign(context, { libCollapsed:true, partyOpen:false, queueOpen:false, externalOpen:{} });
  context.settings.lyricsPlacement = 'player';
  togglePlayerPanels();
  assert.deepEqual(local(), [false, false, true, false, false]);
  togglePlayerPanels();
  assert.deepEqual(local(), [true, false, true, false, false]);
  togglePlayerPanels();
  assert.deepEqual(local(), [false, false, true, false, false]);

  // A manual change after Ctrl+S supersedes the saved visibility on the next press.
  delete context.settings.lyricsPlacement;
  togglePlayerPanels();
  context.libCollapsed = false;
  togglePlayerPanels();
  assert.deepEqual(local(), [true, false, false, false, false]);
  togglePlayerPanels();
  assert.deepEqual(local(), [false, false, false, false, false]);
});

test('party entry switches only the player view and preserves the unsaved playlist guard', () => {
  const callback = app.slice(app.indexOf('const toggleParty = event =>'), app.indexOf('/* ── Кнопки «назад/вперёд»'));
  const run = (view, partyOpen, editingPlaylist = null, partyPlacement) => {
    const events = [];
    const context = { view, partyOpen, editingPlaylist, settings:{ partyPlacement },
      toggleExternalPanel: kind => events.push(['panel', kind]),
      plEditorRef: { current: { requestClose: () => events.push('guard') } },
      setPartyInstant: value => events.push(['instant', value]), setPartyOpen: value => events.push(['open', value]),
      setHomeVisible: value => events.push(['home', value]), setPlayerVisible: value => events.push(['player', value]),
      setView: value => events.push(['view', value]), setNavActive: value => events.push(['nav', value]),
    };
    vm.runInNewContext(`${callback}\ntoggleParty({ detail:0 });`, context);
    return events;
  };
  assert.deepEqual(run('home', false), [['instant', true], ['open', true], ['home', false], ['player', true], ['view', 'player'], ['nav', 'library']]);
  assert.deepEqual(run('player', true), [['instant', true], ['open', false]]);
  assert.deepEqual(run('player', false), [['instant', true], ['open', true]]);
  assert.deepEqual(run('playlistEditor', false, { id: 1 }), ['guard']);
  assert.deepEqual(run('home', false, null, 'window'), [['panel', 'party']]);
  assert.deepEqual(run('playlistEditor', false, { id: 1 }, 'window'), ['guard']);
});

test('party icon precedes list collapse, uses the supplied PNG and preserves the theme and reduced-motion settings', () => {
  const topbar = readFileSync(new URL('../src/shell/top-bar.jsx', import.meta.url), 'utf8');
  const triggerIndex = topbar.indexOf('className="party-trigger"');
  const collapseIndex = topbar.indexOf('onClick={onToggleLib}');
  assert.ok(triggerIndex > 0 && triggerIndex < collapseIndex);
  assert.match(topbar, /aria-controls="listening-party-stage"/);
  assert.doesNotMatch(topbar, /aria-haspopup=/);
  assert.equal((strings.match(/\bnav_party:/g) || []).length, 2);
  assert.match(css, /mask:url\('\/assets\/party.png'\)/);
  assert.match(css, /@supports \(color:color-mix\(in oklch/);
  assert.match(css, /@container \(max-width:205px\)/);
  assert.match(css, /data-reduced-motion\][\s\S]*?transition:none/);
  assert.doesNotMatch(css, /backdrop-filter|\.party-sidebar[^{}]*\{[^{}]*position:(?:fixed|absolute)/);
  const image = readFileSync(new URL('../public/assets/party.png', import.meta.url));
  assert.deepEqual(Array.from(image.subarray(0, 8)), [137, 80, 78, 71, 13, 10, 26, 10]);
});
