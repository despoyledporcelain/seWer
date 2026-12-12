import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { createNavigationOwner, createToastOwner } from '../src/shared/motion/motion-lifecycle.js';
import { bindTopbarDock } from '../src/shell/topbar-dock.js';
import { fakeClock } from './motion-harness.mjs';

const splashScript = readFileSync(new URL('../public/startup-splash.js', import.meta.url), 'utf8');

test('the titlebar reveals near its edge and magnifies icons by pointer distance', () => {
  const clock = fakeClock();
  const window = Object.assign(new EventTarget(), clock, { innerWidth:900, matchMedia: () => ({ matches:true }) });
  let reduced = false;
  let overControl = false;
  let pointerY = 0;
  const document = Object.assign(new EventTarget(), {
    defaultView:window, documentElement:{ hasAttribute:() => reduced }, closest:() => overControl ? {} : null,
  });
  const attrs = new Set();
  const transitions = [];
  const animate = (frames, timing) => {
    const animation = { frames, timing, cancelled:false, cancel() { this.cancelled = true; } };
    transitions.push(animation);
    return animation;
  };
  window.getComputedStyle = () => ({
    opacity:'0.6',
    transform:attrs.has('data-topbar-hidden') ? 'matrix(1, 0, 0, 1, 0, -24)' : 'none',
  });
  function buttonAt(left) {
    const values = new Map();
    return {
      style:{ setProperty:(key, value) => values.set(key, value), removeProperty:key => values.delete(key) },
      getBoundingClientRect:() => ({ left, top:10, width:38, height:38 }),
      scale:() => Number(values.get('--topbar-icon-scale') ?? 1),
    };
  }
  const buttons = [buttonAt(40), buttonAt(83)];
  const bar = {
    ownerDocument:document, offsetHeight:54,
    firstElementChild:{ animate }, nextElementSibling:{
      animate,
      querySelector:selector => selector.includes('#player-album-art') ? ({
        animate,
        getBoundingClientRect() {
          return attrs.has('data-topbar-hidden')
            ? { left:40, top:140, width:320, height:320 }
            : { left:60, top:170, width:280, height:280 };
        },
      }) : null,
      getBoundingClientRect() {
        const top = attrs.has('data-topbar-hidden')
          ? transitions.length > 0 && !transitions[0].cancelled ? 30 : 0
          : 54;
        return { top, height:600 - top };
      },
    },
    setAttribute:key => attrs.add(key), hasAttribute:key => attrs.has(key), removeAttribute:key => attrs.delete(key),
    querySelectorAll:() => buttons, contains:() => pointerY <= 54 && !overControl && !attrs.has('data-topbar-hidden'),
  };
  const pointer = (clientX, clientY) => {
    pointerY = clientY;
    document.dispatchEvent(Object.assign(new Event('pointermove'), {
      pointerType:'mouse', buttons:0, clientX, clientY,
    }));
  };
  const unbind = bindTopbarDock(bar);
  clock.advance(800);
  assert.ok(attrs.has('data-topbar-hidden'));
  assert.ok(!('marginBlockEnd' in transitions[0].frames[1]));
  assert.equal(transitions[0].frames[1].transform, 'matrix(1, 0, 0, 1, 0, -24)');
  assert.equal(transitions[1].frames[0].transform, 'translateY(54px) scaleY(0.91)');
  assert.match(transitions[2].frames[0].transform, /^translate\(20px, .*\) scale\(0\.875, /);
  assert.equal(transitions[0].timing.duration, 360);
  pointer(59, 66);
  assert.ok(attrs.has('data-topbar-hidden'));
  overControl = true;
  pointer(59, 8);
  assert.ok(attrs.has('data-topbar-hidden'));
  overControl = false;
  pointer(59, 8);
  assert.ok(!attrs.has('data-topbar-hidden'));
  assert.ok(transitions[0].cancelled);
  assert.match(transitions[4].frames[0].transform, /^translateY\(-24px\) scaleY\(/);
  pointer(59, 29);
  assert.equal(buttons[0].scale(), 1.14);
  assert.ok(buttons[1].scale() > 1 && buttons[1].scale() < buttons[0].scale());
  reduced = true;
  pointer(59, 29);
  assert.deepEqual(buttons.map(button => button.scale()), [1, 1]);
  pointer(59, 100);
  clock.advance(400);
  overControl = true;
  pointer(59, 60);
  clock.advance(400);
  assert.ok(!attrs.has('data-topbar-hidden'));
  overControl = false;
  document.dispatchEvent(Object.assign(new Event('pointerout'), {
    relatedTarget:null, clientX:450, clientY:25, pointerType:'mouse', buttons:0,
  }));
  clock.advance(800);
  assert.ok(!attrs.has('data-topbar-hidden'), 'empty native drag area keeps the titlebar open');
  overControl = true;
  pointer(59, 100);
  clock.advance(800);
  assert.ok(attrs.has('data-topbar-hidden'), 'a distant control does not delay hiding');
  unbind();
  assert.ok(!attrs.has('data-topbar-hidden'));
  assert.equal(clock.timers.size, 0);

  const unbindPinned = bindTopbarDock(bar, { autoHide:false });
  overControl = false;
  pointer(59, 100);
  window.dispatchEvent(new Event('blur'));
  window.dispatchEvent(new Event('sewer:startup-finished'));
  clock.advance(1600);
  assert.ok(!attrs.has('data-topbar-hidden'));
  assert.equal(clock.timers.size, 0);
  reduced = false;
  pointer(59, 29);
  assert.equal(buttons[0].scale(), 1.14);
  unbindPinned();
});

function splashHarness({ matches = false, appReducedMotion = false, hash = '', fail = false, pending = false,
  themed = false, webm = true, storage = new Map(), fade } = {}) {
  const clock = fakeClock();
  const style = () => ({ setProperty() {}, removeProperty() {} });
  const shell = { inert: true, style: style() };
  const background = { style: style() };
  const motion = Object.assign(new EventTarget(), { matches });
  const window = new EventTarget();
  let starts = 0, reloads = 0, fetches = 0, finished = 0, fetchSignal, completeBlob, asset;
  window.addEventListener('sewer:startup-finished', () => { finished++; });
  const revoked = [];
  const video = Object.assign(new EventTarget(), {
    dataset: { src: '/assets/seWer-startup.mp4', transparentSrc: '/assets/seWer-startup-transparent.webm' },
    canPlayType: () => webm ? 'probably' : '',
    play() { starts++; return Promise.resolve(); },
    pause() {},
  });
  const classes = new Set();
  const splash = {
    dataset: {},
    style: style(),
    getAnimations: () => fade ? [{ finished: fade }] : [],
    toggleAttribute() {},
    removeAttribute() {},
    querySelector: () => video,
    classList: { add: value => classes.add(value) },
    remove() { this.removed = true; },
  };
  vm.runInNewContext(splashScript, {
    window, Event, CustomEvent, AbortController, location: { hash, reload: () => { reloads++; } }, matchMedia: () => motion,
    localStorage: { getItem: key => key === 'sewer:reduce-motion' && appReducedMotion ? 'true' : null },
    document: {
      getElementById: id => ({ 'app-shell': shell, 'bg-fx': background, 'startup-splash': splash })[id],
      body: { classList: { contains: () => false } },
    },
    sessionStorage: {
      getItem: key => storage.get(key) ?? null,
      setItem: (key, value) => storage.set(key, value),
      removeItem: key => storage.delete(key),
    },
    getComputedStyle: () => ({
      backgroundColor: 'rgba(10, 10, 15, 0.1)',
      borderRadius: '8px',
      backgroundImage: 'none',
      getPropertyValue: name => name === '--startup-surface' && themed ? 'transparent' : '',
    }),
    fetch: async (src, { signal }) => {
      asset = src;
      fetches++;
      fetchSignal = signal;
      return { ok: !fail, blob: () => pending ? new Promise(resolve => { completeBlob = resolve; }) : Promise.resolve({}) };
    },
    URL: { createObjectURL: () => 'blob:splash', revokeObjectURL: url => revoked.push(url) },
    setTimeout: clock.setTimeout, clearTimeout: clock.clearTimeout,
  });
  return {
    shell, splash, clock, video, revoked,
    asset: () => asset,
    starts: () => starts,
    fetches: () => fetches,
    fetchAborted: () => fetchSignal.aborted,
    completeBlob: () => completeBlob({}),
    reloads: () => reloads,
    finished: () => finished,
    onReloadRequest: listener => window.addEventListener('sewer:reload-request', listener),
    hidden: () => classes.has('is-hidden'),
    ready: () => window.dispatchEvent(new Event('sewer:startup-ready')),
    reduceMotion() {
      motion.matches = true;
      motion.dispatchEvent(Object.assign(new Event('change'), { matches: true }));
    },
    shortcut(repeat = false) {
      const event = new Event('keydown', { cancelable: true });
      window.dispatchEvent(Object.assign(event, { code: 'KeyR', key: 'к', ctrlKey: true, repeat }));
      return event.defaultPrevented;
    },
  };
}

const settleSplash = () => new Promise(resolve => setImmediate(resolve));

test('startup waits for the applied appearance and full video before revealing the player', async () => {
  const splash = splashHarness();
  splash.clock.advance(5000);
  assert.equal(splash.fetches(), 0);
  assert.equal(splash.hidden(), false);
  splash.ready();
  await settleSplash();
  assert.equal(splash.starts(), 1);
  assert.equal(splash.asset(), '/assets/seWer-startup.mp4');
  assert.equal(splash.video.src, 'blob:splash');
  assert.equal(splash.shell.inert, true);
  splash.video.dispatchEvent(new Event('ended'));
  assert.equal(splash.hidden(), true);
  assert.equal(splash.shell.inert, false);
  assert.deepEqual(splash.revoked, ['blob:splash']);
  assert.equal(splash.shortcut(), true);
  assert.equal(splash.shortcut(true), true);
  assert.equal(splash.starts(), 1);
  assert.equal(splash.clock.timers.size, 0);
  assert.equal(splash.reloads(), 1);
});

test('themed window surfaces use the alpha video when supported and otherwise use the MP4', async () => {
  const themed = splashHarness({ themed: true });
  const fallback = splashHarness({ themed: true, webm: false });
  themed.ready();
  fallback.ready();
  await settleSplash();
  assert.equal(themed.asset(), '/assets/seWer-startup-transparent.webm');
  assert.equal(fallback.asset(), '/assets/seWer-startup.mp4');
});

test('the app can defer Ctrl+R while writing settings', () => {
  const splash = splashHarness({ matches: true });
  let reload;
  splash.onReloadRequest(event => { reload = event.detail; event.preventDefault(); });
  assert.equal(splash.shortcut(), true);
  assert.equal(typeof reload, 'function');
  assert.equal(splash.reloads(), 0);
  reload();
  reload();
  assert.equal(splash.reloads(), 1);
});

test('Ctrl+R keeps the window surface and starts the video before the replacement UI is ready', async () => {
  const storage = new Map();
  const original = splashHarness({ matches: true, themed: true, storage });
  original.ready();
  original.shortcut();
  assert.equal(original.reloads(), 1);

  const next = splashHarness({ storage });
  assert.equal(next.shell.style.backgroundColor, 'rgba(10, 10, 15, 0.1)');
  assert.equal(next.shell.style.borderRadius, '8px');
  await settleSplash();
  assert.equal(storage.size, 0);
  assert.equal(next.asset(), '/assets/seWer-startup-transparent.webm');
  assert.equal(next.starts(), 1);
  next.video.dispatchEvent(new Event('ended'));
  assert.equal(next.shell.inert, true);
  assert.equal(next.finished(), 0);
  next.ready();
  assert.equal(next.shell.inert, false);
  assert.equal(next.finished(), 1);
});

test('the startup completion event waits for the video and the splash fade', async () => {
  let endFade;
  const fade = new Promise(resolve => { endFade = resolve; });
  const splash = splashHarness({ fade });
  splash.ready();
  await settleSplash();
  assert.equal(splash.finished(), 0);
  splash.video.dispatchEvent(new Event('ended'));
  assert.equal(splash.finished(), 0);
  endFade();
  await settleSplash();
  assert.equal(splash.finished(), 1);
  assert.equal(splash.splash.dataset.finished, 'true');
});

test('enabling reduced motion cancels a pending video and ignores late media', async () => {
  const splash = splashHarness({ pending: true });
  splash.ready();
  await settleSplash();
  splash.reduceMotion();
  splash.completeBlob();
  await settleSplash();
  assert.equal(splash.hidden(), true);
  assert.equal(splash.fetchAborted(), true);
  assert.equal(splash.starts(), 0);
  assert.equal(splash.clock.timers.size, 0);
});

test('video errors reveal the player and progress resets the startup watchdog', async () => {
  const failed = splashHarness({ fail: true });
  failed.ready();
  await settleSplash();
  assert.equal(failed.hidden(), true);

  const stalled = splashHarness();
  stalled.ready();
  await settleSplash();
  stalled.clock.advance(4200);
  stalled.video.dispatchEvent(new Event('timeupdate'));
  stalled.clock.advance(4200);
  assert.equal(stalled.hidden(), false);
  stalled.clock.advance(300);
  assert.equal(stalled.hidden(), true);
  assert.deepEqual(stalled.revoked, ['blob:splash']);
});

test('reduced motion and external panels skip loading the startup video', () => {
  for (const options of [{ matches: true }, { appReducedMotion: true }]) {
    const reduced = splashHarness(options);
    reduced.ready();
    assert.equal(reduced.hidden(), true);
    assert.equal(reduced.fetches(), 0);
  }

  const panel = splashHarness({ hash: '#panel-lyrics' });
  assert.equal(panel.splash.removed, true);
  panel.ready();
  assert.equal(panel.fetches(), 0);
});

for (const delay of [240, 300]) test(`settings preserves its ordinary ${delay}ms delay`, () => {
  const clock = fakeClock(), routes = [], nav = createNavigationOwner(value => routes.push(value), clock);
  nav.settings(delay); clock.advance(delay - 1); assert.deepEqual(routes, []);
  clock.advance(1); assert.deepEqual(routes, ['settings']); assert.equal(clock.timers.size, 0);
});

for (const destination of ['search', 'history', 'player', 'home', 'artist', 'playlistEditor', 'playlists']) {
  test(`settings cannot replace a newer direct ${destination} commit, even from a queued callback`, () => {
    const clock = fakeClock(), routes = [], nav = createNavigationOwner(value => routes.push(value), clock);
    nav.settings(240); const stale = clock.queued.at(-1);
    clock.advance(100); nav.commit(destination); stale(); clock.advance(1000);
    assert.deepEqual(routes, [destination]); assert.equal(clock.timers.size, 0);
  });
}

test('same-destination navigation supersedes the first timer and unmount rejects queued work', () => {
  const clock = fakeClock(), routes = [], nav = createNavigationOwner(value => routes.push(value), clock);
  nav.settings(240); const stale = clock.queued.at(-1);
  clock.advance(100); nav.settings(240); stale(); clock.advance(239);
  assert.deepEqual(routes, []); clock.advance(1); assert.deepEqual(routes, ['settings']);
  nav.settings(300); nav.cancel(); clock.queued.at(-1)(); clock.advance(1000);
  assert.deepEqual(routes, ['settings']); assert.equal(clock.timers.size, 0);
});

const app = readFileSync(new URL('../src/app.jsx', import.meta.url), 'utf8');

test('real navigation cancels at entry, retains the unsaved guard and restores same-route visibility', async () => {
  const begin = app.indexOf('  const handleNav = async (id) => {');
  const end = app.indexOf('  handleNavRef.current = handleNav;', begin);
  assert.ok(begin > 0 && end > begin);
  const clock = fakeClock();
  const state = { view: 'home', nav: 'home', home: true, player: false };
  const context = {
    view: 'home', reduced: false, editingPlaylist: null, track: { id: 1 },
    homeScrollRef: { current: null }, plEditorRef: { current: null }, navRequestRef: { current: 0 },
    setNavActive: value => { state.nav = value; },
    setHomeVisible: value => { state.home = value; }, setPlayerVisible: value => { state.player = value; },
    setLibScrollTargetId: () => {}, setLibScrollTrigger: () => {},
    navigationRef: { current: createNavigationOwner(value => { state.view = value; }, clock) },
  };
  context.setView = context.navigationRef.current.commit;
  vm.runInNewContext(`${app.slice(begin, end)}\nglobalThis.nav = handleNav;`, context);
  await context.nav('settings'); assert.equal(state.home, false);
  await context.nav('home'); clock.advance(1000);
  assert.equal(state.view, 'home'); assert.equal(state.nav, 'home'); assert.equal(state.home, true);
  await context.nav('settings'); await context.nav('search'); clock.advance(1000);
  assert.equal(state.view, 'search'); assert.equal(state.nav, 'search');
  context.view = 'player'; await context.nav('settings'); await context.nav('library'); clock.advance(1000);
  assert.equal(state.player, true); assert.equal(state.nav, 'library');
  context.view = 'playlistEditor'; context.editingPlaylist = {};
  let guard = 0; context.plEditorRef.current = { requestClose: () => guard++ };
  await context.nav('search'); assert.equal(guard, 1); assert.equal(state.nav, 'library');
  assert.match(app, /const setView = useCallback\(destination => navigationRef\.current\.commit\(destination\), \[\]\)/);
  assert.match(app, /useEffect\(\(\) => \(\) => navigationRef\.current\.cancel\(\), \[\]\)/);
});

function toastHarness() {
  const clock = fakeClock(), updates = [], state = { message: null, exiting: false };
  const toast = createToastOwner(value => { state.message = value; updates.push(['message', value]); },
    value => { state.exiting = value; updates.push(['exiting', value]); }, clock);
  return { clock, updates, state, toast };
}
test('toast keeps 2200ms display and 240ms cleanup', () => {
  const t = toastHarness(); t.toast.show('first'); t.clock.advance(2199);
  assert.equal(t.state.exiting, false); t.clock.advance(1); assert.equal(t.state.exiting, true);
  t.clock.advance(239); assert.equal(t.state.message, 'first'); t.clock.advance(1);
  assert.deepEqual(t.state, { message: null, exiting: false });
});
for (const at of [1000, 2300]) test(`replacement at ${at}ms survives obsolete lifetime and exit callbacks`, () => {
  const t = toastHarness(); t.toast.show('old'); t.clock.advance(at);
  const obsolete = [...t.clock.queued]; t.toast.show('new');
  const updates = t.updates.length;
  for (const callback of obsolete) callback();
  assert.equal(t.updates.length, updates); t.clock.advance(2199);
  assert.deepEqual(t.state, { message: 'new', exiting: false });
  t.clock.advance(241); assert.deepEqual(t.state, { message: null, exiting: false });
});
test('rapid toast replacement and unmount release both timer stages', () => {
  const t = toastHarness();
  for (let i = 0; i < 20; i++) { t.toast.show(String(i)); t.clock.advance(10); }
  assert.equal(t.clock.timers.size, 1); t.clock.advance(2200); assert.equal(t.clock.timers.size, 1);
  t.toast.cancel(); const count = t.updates.length;
  for (const callback of t.clock.queued) callback();
  assert.equal(t.updates.length, count); assert.equal(t.clock.timers.size, 0);
  assert.match(app, /toastOwnerRef\.current = createToastOwner\(setToast, setToastExiting\)/);
  assert.match(app, /useEffect\(\(\) => \(\) => toastOwnerRef\.current\.cancel\(\), \[\]\)/);
});
