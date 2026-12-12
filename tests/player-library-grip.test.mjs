import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { fakeClock, findNode, hookHarness } from './motion-harness.mjs';

const source = readFileSync(new URL('../src/features/player/player-library-shell.jsx', import.meta.url), 'utf8');
const resizeSource = readFileSync(new URL('../src/features/player/player-sidebar-resizer.jsx', import.meta.url), 'utf8');

function grip(side, reduced = false, roomOpen = false, vertical = false, party = false) {
  const flights = [];
  const harness = hookHarness(source, { 'framer-motion': { animate(_start, _end, options) {
    const flight = {
      stopped:false,
      stop() { this.stopped = true; },
      sample(progress) { if (!this.stopped) options.onUpdate(progress); },
      finish() { this.sample(1); if (!this.stopped) options.onComplete(); },
    };
    flights.push(flight);
    return flight;
  } } });
  const placements = [], attributes = new Map(), styles = new Map();
  const main = { style:{ removeProperty() { delete this.translate; } } };
  const room = roomOpen ? { offsetWidth:250, querySelector:() => ({ offsetWidth:234 }),
    style:{ removeProperty() { delete this.translate; } } } : null;
  const panel = {
    offsetWidth:250, parentElement: { clientWidth:900, querySelector: selector => selector === '.player-main' ? main
      : selector === (party ? '[data-player-library-panel]' : '.player-party-panel[data-open="true"]') ? room : null },
    setAttribute: (key, value) => attributes.set(key, value),
    removeAttribute: key => attributes.delete(key),
    style: { setProperty: (key, value) => styles.set(key, value), removeProperty: key => styles.delete(key) },
  };
  let captured = null;
  const shell = {
    offsetWidth:234,
    closest: selector => selector === (party ? '.player-party-panel' : '[data-player-library-panel]') ? panel : null,
    contains: target => !target.outside,
    focus() {},
    setPointerCapture: id => { captured = id; },
    hasPointerCapture: id => captured === id,
    releasePointerCapture: () => { captured = null; },
  };
  const render = (nextSide, enabled = true, bottom = false) => harness.render(harness.exports.PlayerLibraryShell, {
    side:nextSide, enabled, reduced, bottom, label:'Move sidebar', onSideChange:placement => placements.push(placement),
    party, children:party ? props => ({ props }) : undefined,
    onBottomChange:vertical ? (docked, instant) => placements.push({ docked, instant }) : undefined,
  }).props;
  const event = (clientX, clientY = 80, pointerId = 1, target = shell) => ({ button:0, clientX, clientY, pointerId, currentTarget:shell, target });
  const key = (value, target = shell) => ({ ...event(0, 0, 1, target), key:value, preventDefault() {}, stopPropagation() {} });
  const offset = () => styles.get('translate')?.split(' ').map(value => Number.parseFloat(value));
  return { harness, props:render(side), render, event, key, shell, placements, attributes, styles, offset, flights,
    mainOffset:() => Number.parseFloat(main.style.translate ?? 0), room };
}

test('a strong vertical drag docks the list below the player and an upward drag restores the side', () => {
  const { props, render, event, key, placements, attributes } = grip('right', false, false, true);
  props.onPointerDown(event(785, 80));
  props.onPointerMove(event(790, 192));
  assert.equal(attributes.get('data-player-library-dragging'), 'pull');
  props.onPointerMove(event(790, 232));
  assert.equal(attributes.get('data-player-library-dragging'), 'vertical-ready');
  assert.deepEqual(placements, []);
  props.onPointerUp(event(790, 218));
  assert.deepEqual(placements, [{ docked:true, instant:false }]);

  const docked = render('right', true, true);
  assert.equal(attributes.size, 0);
  docked.onPointerDown(event(400, 600));
  docked.onPointerMove(event(410, 440));
  docked.onPointerUp(event(410, 440));
  assert.deepEqual(placements.at(-1), { docked:false, instant:false });
  render('right').onKeyDown(key('ArrowDown'));
  assert.deepEqual(placements.at(-1), { docked:true, instant:true });
});

test('the room swaps sides and stays beside the player on downward gestures', () => {
  const { props, render, event, key, placements } = grip('left', true, true, false, true);
  props.onPointerDown(event(100, 80));
  props.onPointerUp(event(370, 80));
  assert.deepEqual(placements, ['right']);

  const right = render('right');
  right.onPointerDown(event(780, 80));
  right.onPointerUp(event(780, 230));
  right.onKeyDown(key('ArrowDown'));
  assert.deepEqual(placements, ['right']);
});

test('vertical docking cancels if the pointer backs out of the threshold', () => {
  const { props, event, placements, attributes } = grip('left', true, false, true);
  props.onPointerDown(event(130, 80));
  props.onPointerMove(event(130, 230));
  assert.equal(attributes.get('data-player-library-dragging'), 'vertical-ready');
  props.onPointerMove(event(130, 170));
  props.onPointerUp(event(130, 170));
  assert.deepEqual(placements, []);
  assert.equal(attributes.size, 0);
});

test('the virtual track list preserves scroll position across axes and reveals tracks horizontally', () => {
  const moduleSource = readFileSync(new URL('../src/features/library/virtual-track-list.jsx', import.meta.url), 'utf8');
  const start = moduleSource.indexOf('function VirtualTrackList(');
  const end = moduleSource.lastIndexOf('export {');
  assert.ok(start > 0 && end > start);
  const list = moduleSource.slice(start, end);
  const scroller = Object.assign(new EventTarget(), {
    scrollTop:1000, scrollLeft:0, clientHeight:200, clientWidth:620, scrollWidth:20800, scrollHeight:5000,
  });
  const clock = fakeClock();
  const scrolls = [];
  let firstRef;
  const harness = hookHarness(`${list}\nexport { VirtualTrackList };`, {}, {
    useRef(initial) {
      const ref = harness.react.useRef(initial);
      if (firstRef) ref.current = scroller;
      firstRef = false;
      return ref;
    },
    useLang:() => key => key, useMemo:factory => factory(), useReducedMotion:() => false,
    PARTY_PLAYER_EASE:'ease-out', TrackRow:'track-row', ResizeObserver:class { observe() {} disconnect() {} },
    bindScrollInterrupt:() => () => {}, stopSmoothScroll() {},
    requestAnimationFrame:fn => clock.setTimeout(() => fn(clock.now), 16), cancelAnimationFrame:clock.clearTimeout,
    smoothScroll:(_element, position, _duration, _onComplete, axis) => scrolls.push({ position, axis }),
  });
  const items = Array.from({ length:100 }, (_, id) => ({ id }));
  const render = (horizontal, scrollToActive, activeId) => {
    firstRef = true;
    return harness.render(harness.exports.VirtualTrackList, { items, horizontal, scrollToActive, scrollTargetId:60, activeId });
  };
  render(false);
  render(true);
  const tree = render(true, 1);
  assert.equal(scroller.scrollLeft, 20 * 208);
  assert.equal(findNode(tree, node => node.props?.className === 'player-track-window').props.style.transform, 'translateX(3120px)');
  const highlight = findNode(render(true, 1, 20), node => node.props?.className === 'player-track-highlight').ref.current;
  assert.equal(highlight.style.transform, 'translateX(4160px)');
  render(true, 1, 21);
  assert.equal(highlight.calls[0].frames[0].transform, 'translateX(4160px)');
  assert.equal(highlight.calls[0].frames[1].transform, 'translateX(4368px)');
  render(false, 1, 21);
  assert.equal(highlight.calls.length, 1, 'changing axis snaps the highlight to the matching row');
  render(true, 1, 21);
  assert.deepEqual(scrolls, [{ position:60 * 208 - 310 + 104, axis:'scrollLeft' }]);
  const wheel = Object.assign(new Event('wheel', { cancelable:true }), { deltaY:40, deltaX:0, deltaMode:0 });
  assert.equal(scroller.dispatchEvent(wheel), false);
  clock.advance(16);
  assert.ok(scroller.scrollLeft > 20 * 208 && scroller.scrollLeft < 20 * 208 + 40);
  scroller.dispatchEvent(wheel);
  clock.advance(360);
  assert.equal(scroller.scrollLeft, 20 * 208 + 80);
  render(false, 1, 21);
  const previousTop = scroller.scrollTop;
  scroller.dispatchEvent(wheel);
  clock.advance(360);
  assert.equal(scroller.scrollTop, previousTop + 40);
  harness.unmount();
});

test('the grip resists small drags and springs toward either edge before committing once on release', () => {
  for (const [side, start, direction, expected] of [
    ['right', 785, -1, 'left'],
    ['left', 135, 1, 'right'],
  ]) {
    const { props, event, placements, attributes, styles, offset, flights, mainOffset } = grip(side);
    props.onPointerDown(event(start));
    props.onPointerMove(event(start + 2));
    assert.equal(styles.size, 0);
    const end = start + direction * 285;
    props.onPointerMove(event(end, 80, 2));
    assert.equal(styles.size, 0);
    props.onPointerMove(event(start + direction * 120, 450));
    const [x, y] = offset();
    assert.ok(x * direction > 0 && x * direction < 120);
    assert.ok(y > 0 && y < 18);
    assert.notEqual(styles.get('scale'), '1 1');
    assert.equal(attributes.get('data-player-library-dragging'), 'pull');
    assert.ok(mainOffset() * direction < 0);

    props.onPointerMove(event(end, 450));
    assert.equal(attributes.get('data-player-library-dragging'), 'dock');
    assert.deepEqual(offset(), [x, y]);
    flights[0].sample(0.6);
    const [inFlightX] = offset();
    const inFlightMainX = mainOffset();
    assert.ok(inFlightX * direction > 300 && inFlightX * direction < 634);
    assert.ok(inFlightMainX * direction < -100);
    assert.deepEqual(placements, []);

    props.onPointerUp(event(end, 450));
    assert.equal(attributes.get('data-player-library-dragging'), 'side-settling');
    assert.equal(flights[0].stopped, true);
    assert.equal(offset()[0] + direction * 634, inFlightX, 'layout handoff preserves the painted position');
    assert.ok(Math.abs(mainOffset() - direction * 250 - inFlightMainX) < 0.0001, 'the player keeps the same on-screen position');
    assert.deepEqual(placements, [expected]);
    flights[1].finish();
    assert.equal(attributes.size, 0);
    assert.equal(styles.size, 0);
    assert.equal(mainOffset(), 0);
  }
});

test('hysteresis keeps the preview armed near the threshold and lets a deliberate reversal cancel docking', () => {
  const { props, event, attributes, flights, offset, placements } = grip('right');
  props.onPointerDown(event(785));
  props.onPointerMove(event(515));
  flights[0].sample(0.4);
  props.onPointerMove(event(580));
  assert.equal(attributes.get('data-player-library-dragging'), 'dock');
  assert.equal(flights.length, 1);
  const inFlight = offset();
  props.onPointerMove(event(620));
  assert.equal(attributes.get('data-player-library-dragging'), 'pull');
  assert.equal(flights[0].stopped, true);
  assert.deepEqual(offset(), inFlight, 'reversal starts at the current position');
  props.onPointerUp(event(620));
  assert.deepEqual(placements, []);
  flights.at(-1).finish();
  assert.equal(offset(), undefined);
});

test('cancelling or removing the panel clears the preview and keeps keyboard placement available', () => {
  const { harness, props, event, key, placements, attributes, styles, flights } = grip('right');
  props.onPointerDown(event(785));
  props.onPointerMove(event(200));
  props.onKeyDown(key('Escape'));
  assert.deepEqual(placements, []);
  flights.at(-1).finish();
  assert.equal(styles.size, 0);
  props.onKeyDown(key('ArrowLeft'));
  props.onKeyDown(key('Enter'));
  assert.deepEqual(placements, ['left', 'left']);

  props.onPointerDown(event(785));
  props.onPointerMove(event(200));
  harness.unmount();
  assert.equal(attributes.size, 0);
  assert.equal(styles.size, 0);
  assert.deepEqual(placements, ['left', 'left']);
});

test('re-grabbing during a spring keeps the painted pose and cancels its old flight', () => {
  const { props, render, event, flights, offset, placements, harness } = grip('right');
  props.onPointerDown(event(785));
  props.onPointerUp(event(520));
  const nextProps = render('left');
  const landing = flights.at(-1);
  landing.sample(0.65);
  const beforeGrab = offset();

  nextProps.onPointerDown(event(350));
  assert.equal(landing.stopped, true);
  nextProps.onPointerMove(event(370));
  assert.deepEqual(offset(), beforeGrab);
  assert.deepEqual(placements, ['left']);
  harness.unmount();
  assert.equal(flights.at(-1).stopped, true);
  assert.equal(offset(), undefined);
});

test('reduced motion tracks horizontally and settles without a spring', () => {
  const { props, event, offset, flights, placements, styles, mainOffset } = grip('left', true);
  props.onPointerDown(event(135));
  props.onPointerMove(event(450, 355));
  assert.deepEqual(offset(), [315, 0]);
  assert.equal(styles.get('scale'), '1 1');
  assert.equal(mainOffset(), 0);
  props.onPointerUp(event(450, 355));
  assert.deepEqual(placements, ['right']);
  assert.equal(flights.length, 0);
  assert.equal(styles.size, 0);
});

test('a press without movement leaves the panel in place and keyboard placement stays immediate', () => {
  const { props, event, key, offset, flights, placements } = grip('right');
  props.onPointerDown(event(785));
  props.onPointerUp(event(787));
  assert.deepEqual(placements, []);
  assert.equal(offset(), undefined);
  props.onKeyDown(key('Enter'));
  assert.deepEqual(placements, ['left']);
  assert.equal(flights.length, 0);
});

test('only free areas inside the enabled panel can start a drag', () => {
  const { props, render, event, key, shell, styles, placements } = grip('right');
  for (const control of ['button', 'input', '[role="slider"]', '[role="switch"]', '.player-library-search', '[data-no-sidebar-drag]']) {
    const target = { closest: selector => selector.split(', ').includes(control) ? target : null };
    props.onPointerDown(event(785, 80, 1, target));
    assert.equal(shell.hasPointerCapture(1), false);
    props.onKeyDown(key('ArrowLeft', target));
  }
  props.onPointerDown(event(785, 80, 1, { outside:true, closest: () => null }));
  assert.equal(shell.hasPointerCapture(1), false);
  assert.deepEqual(placements, []);

  props.onPointerDown(event(785, 400, 1, { closest: () => null }));
  assert.equal(shell.hasPointerCapture(1), true);
  props.onPointerMove(event(720, 400));
  assert.notEqual(styles.size, 0);
  const disabled = render('right', false);
  assert.equal(shell.hasPointerCapture(1), false);
  assert.equal(styles.size, 0);
  disabled.onPointerDown(event(785));
  assert.equal(shell.hasPointerCapture(1), false);
});

test('the room and track list swap sides in one spring while the center stays in place', () => {
  const { props, event, placements, mainOffset, offset, flights, room } = grip('right', false, true);
  props.onPointerDown(event(785));
  props.onPointerMove(event(480));
  flights[0].sample(0.65);
  assert.equal(Number.parseFloat(room.style.translate), -offset()[0]);
  assert.equal(mainOffset(), 0);
  props.onPointerUp(event(480));
  assert.deepEqual(placements, ['left']);
  assert.equal(Number.parseFloat(room.style.translate), -offset()[0]);
  flights.at(-1).finish();
  assert.equal(room.style.translate, undefined);
  assert.equal(mainOffset(), 0);
});

function resize(side, { reduced = false, withTransport = false } = {}) {
  const clock = fakeClock(), sizes = [], collisions = [], flights = [], attributes = new Map(), styles = new Map();
  const moves = [];
  let activeMove;
  const deck = {};
  const transport = {
    getBoundingClientRect() {
      const width = Number.parseFloat(styles.get('--player-panel-width') ?? 250);
      return { left:350 + (width - 250) / 2 + (activeMove?.x ?? 0), top:(width >= 280 ? 550 : 580) + (activeMove?.y ?? 0),
        width:120, height:50 };
    },
    animate(frames, options) {
      const [x, y] = frames[0].translate.split(' ').map(Number.parseFloat);
      const move = { frames, options, x, y, cancelled:false, cancel() {
        this.cancelled = true;
        if (activeMove === this) activeMove = null;
        this.oncancel?.();
      } };
      moves.push(move);
      activeMove = move;
      return move;
    },
  };
  const harness = hookHarness(resizeSource, { 'framer-motion': { animate(from, to, options) {
    const flight = { from, to, stop() {}, finish() { options.onUpdate(to); options.onComplete(); } };
    flights.push(flight);
    return flight;
  } }, '../../shared/motion/party-player-motion.js': { PARTY_PLAYER_EASE:'ease-out' } }, {
    requestAnimationFrame: callback => clock.setTimeout(callback, 16), cancelAnimationFrame: clock.clearTimeout,
    setTimeout:clock.setTimeout, clearTimeout:clock.clearTimeout,
    getComputedStyle: node => node === deck
      ? { gridTemplateAreas:Number.parseFloat(styles.get('--player-panel-width') ?? 250) >= 280 ? '"main" "actions"' : '"actions main"' }
      : { getPropertyValue: key => key.endsWith('min-width') ? '184px' : '310px' },
    ResizeObserver: class { observe() {} disconnect() {} },
  });
  const panel = { offsetWidth:250, parentElement:{ querySelector:selector => {
    if (!withTransport) return null;
    if (selector === '.player-transport-main') return transport;
    if (selector === '.player-transport-deck') return deck;
    return null;
  } },
    style:{ setProperty:(name, value) => styles.set(name, value), removeProperty:name => styles.delete(name) } };
  let captured;
  const handle = {
    parentElement:panel, focus() {}, setPointerCapture:id => { captured = id; },
    hasPointerCapture:id => captured === id, releasePointerCapture:() => { captured = null; },
    setAttribute:(name, value) => attributes.set(name, value), removeAttribute:name => attributes.delete(name),
    toggleAttribute:(name, enabled) => enabled ? attributes.set(name, '') : attributes.delete(name),
  };
  const render = enabled => harness.render(harness.exports.PlayerSidebarResizer, {
    side, enabled, compact:true, reduced, label:'Sidebar width', onResize:width => sizes.push(width),
    onCollapse:instant => collisions.push(instant),
    onReset:() => sizes.push(null),
  });
  render(false).ref.current = handle;
  const props = render(true).props;
  const event = clientX => ({ button:0, currentTarget:handle, pointerId:1, clientX });
  const key = value => ({ ...event(0), key:value, preventDefault() {}, stopPropagation() {} });
  const width = () => Number.parseFloat(styles.get('--player-panel-width'));
  return { props, event, key, render, width, sizes, collisions, flights, clock, attributes, styles, moves };
}

test('clicking the resize handle resets the studio width and a disabled handle ignores it', () => {
  const { props, event, sizes, render } = resize('right');
  props.onPointerDown(event(450));
  props.onPointerMove(event(451));
  props.onPointerUp(event(451));
  assert.deepEqual(sizes, [null]);
  const disabled = render(false).props;
  assert.equal(disabled.hidden, true);
  disabled.onPointerDown(event(450));
  disabled.onPointerUp(event(450));
  assert.deepEqual(sizes, [null]);
});

test('sidebar resizing follows either inner edge, clamps to available space and saves only on release', () => {
  for (const [side, direction] of [['left', 1], ['right', -1]]) {
    const { props, event, width, sizes, clock, styles } = resize(side);
    props.onPointerDown(event(450));
    props.onPointerMove(event(450 + 30 * direction));
    props.onPointerMove(event(450 + 90 * direction));
    assert.equal(clock.timers.size, 1);
    assert.equal(width(), 250);
    clock.advance(16);
    assert.equal(width(), 310);
    assert.deepEqual(sizes, []);
    props.onPointerUp(event(450 + 90 * direction));
    assert.deepEqual(sizes, [310]);
    assert.equal(styles.size, 0);
  }
});

test('the sidebar collapses only past its elastic threshold and retains the previously saved width', () => {
  const { props, event, width, sizes, collisions, clock, attributes, render, styles } = resize('right');
  props.onPointerDown(event(450));
  const pull = x => { props.onPointerMove(event(x)); clock.advance(16); };
  pull(550);
  assert.ok(width() < 184 && width() > 162);
  assert.equal(attributes.has('data-collapse-ready'), false);
  pull(570);
  assert.ok(attributes.has('data-collapse-ready'));
  pull(550);
  assert.ok(attributes.has('data-collapse-ready'));
  pull(540);
  assert.equal(attributes.has('data-collapse-ready'), false);
  pull(570);
  props.onPointerUp(event(570));
  assert.deepEqual(collisions, [false]);
  assert.deepEqual(sizes, []);
  assert.ok(styles.size, 'the closing animation can sample the dragged width');
  render(false);
  assert.equal(styles.size, 0);
  assert.equal(attributes.has('data-collapse-ready'), false);
});

test('Escape restores the sidebar width and keyboard controls resize or collapse without drag', () => {
  const { props, event, key, sizes, collisions, flights, width, clock } = resize('left');
  props.onPointerDown(event(450));
  props.onPointerMove(event(490));
  clock.advance(16);
  assert.equal(width(), 290);
  props.onKeyDown(key('Escape'));
  assert.equal(flights.at(-1).to, 250);
  flights.at(-1).finish();
  assert.deepEqual(sizes, []);
  props.onKeyDown(key('ArrowRight'));
  props.onKeyDown(key('Home'));
  props.onKeyDown(key('Delete'));
  assert.deepEqual(sizes, [258, 184]);
  assert.deepEqual(collisions, [true]);
});

test('holding maximum compression for 800ms collapses before release and backing off resets the timer', () => {
  const { props, event, collisions, clock, render, styles } = resize('right');
  props.onPointerDown(event(450));
  props.onPointerMove(event(570));
  clock.advance(1000);
  assert.deepEqual(collisions, [], 'ordinary release threshold does not start the hold');
  props.onPointerMove(event(600));
  clock.advance(650);
  props.onPointerMove(event(580));
  clock.advance(500);
  assert.deepEqual(collisions, []);
  props.onPointerMove(event(600));
  clock.advance(799);
  assert.deepEqual(collisions, []);
  clock.advance(1);
  assert.deepEqual(collisions, [false]);
  props.onPointerUp(event(600));
  assert.deepEqual(collisions, [false]);
  render(false);
  assert.equal(clock.timers.size, 0);
  assert.equal(styles.size, 0);
});

test('resizing carries all primary transport buttons from their visible position across a layout break', () => {
  const { props, event, clock, render, moves } = resize('left', { withTransport:true });
  props.onPointerDown(event(450));
  props.onPointerMove(event(500));
  clock.advance(16);
  assert.equal(moves[0].frames[0].translate, '-25px 30px');
  moves[0].x = -10;
  moves[0].y = 15;
  props.onPointerMove(event(510));
  clock.advance(16);
  assert.equal(moves.length, 1, 'continuous width changes do not restart the transition');
  props.onPointerMove(event(470));
  clock.advance(16);
  assert.equal(moves[0].cancelled, true);
  assert.equal(moves[1].frames[0].translate, '10px -15px');
  props.onPointerUp(event(470));
  assert.equal(moves[1].cancelled, false, 'the controls finish their motion after release');
  render(false);
  assert.equal(moves[1].cancelled, true);

  const reduced = resize('left', { reduced:true, withTransport:true });
  reduced.props.onPointerDown(reduced.event(450));
  reduced.props.onPointerMove(reduced.event(500));
  reduced.clock.advance(16);
  assert.equal(reduced.moves.length, 0);
});
