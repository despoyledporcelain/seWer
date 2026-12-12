const FULL_TURN = 2 * Math.PI;
const INITIAL_POSITION = { x: 0.62, z: 0 };
const clamp = (value, min, max, fallback) =>
  Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;

export const SPATIAL_PRESETS = {
  near: { mode: 'point', x: 0, z: -0.48, mix: 48, width: 25, room: 0 },
  hall: { mode: 'point', x: 0, z: -0.88, mix: 72, width: 100, room: 82 },
  swirl: { mode: 'orbit', x: 0.76, z: -0.28, mix: 80, width: 68, room: 28, period: 12 },
};

export function spatialPresetOf(settings) {
  if (!settings.enabled) return undefined;
  return Object.keys(SPATIAL_PRESETS).find(key => {
    const { x, z, ...controls } = SPATIAL_PRESETS[key];
    if (!Object.entries(controls).every(([control, value]) => settings[control] === value)) return false;
    if (controls.mode === 'orbit') {
      return Math.abs(Math.hypot(x, z) - Math.hypot(settings.x, settings.z)) < 0.001;
    }
    return settings.x === x && settings.z === z;
  });
}

export function spatialPosition(x, z) {
  if (!Number.isFinite(x) || !Number.isFinite(z)) return INITIAL_POSITION;
  const scale = Math.max(1, Math.hypot(x, z));
  return { x: x / scale, z: z / scale };
}

export function spatialSettings(value) {
  const { x, z } = spatialPosition(value?.x, value?.z);
  return {
    x, z,
    enabled: value?.enabled === true,
    output: value?.output === 'speakers' ? 'speakers' : 'headphones',
    mode: value?.mode === 'orbit' ? 'orbit' : 'point',
    mix: clamp(value?.mix, 0, 100, 70),
    width: clamp(value?.width, 0, 100, 65),
    room: clamp(value?.room, 0, 100, 15),
    period: clamp(value?.period, 4, 60, 20),
    since: clamp(value?.since, 0, Number.MAX_SAFE_INTEGER, 0),
  };
}

export function spatialPositionAt(settings, now = Date.now()) {
  const { x, z, period, since } = settings;
  if (!settings.enabled || settings.mode !== 'orbit' || !since) return { x, z };
  const angle = FULL_TURN * ((now - since) % (period * 1000)) / (period * 1000);
  return { x: x * Math.cos(angle) - z * Math.sin(angle), z: x * Math.sin(angle) + z * Math.cos(angle) };
}

export function updateSpatialSettings(value, change, now = Date.now()) {
  const current = spatialSettings(value);
  switch (change.control) {
    case 'preset':
      if (!Object.hasOwn(SPATIAL_PRESETS, change.value)) return value;
      return { ...current, ...SPATIAL_PRESETS[change.value], enabled: true, since: now };
    case 'position':
      if (!Number.isFinite(change.x) || !Number.isFinite(change.z)) return value;
      return { ...current, ...spatialPosition(change.x, change.z), since: now };
    case 'enabled':
    case 'mode':
    case 'period':
      return spatialSettings({
        ...current, ...spatialPositionAt(current, now), [change.control]: change.value, since: now,
      });
    case 'output':
    case 'mix':
    case 'width':
    case 'room':
      return spatialSettings({ ...current, [change.control]: change.value });
    default:
      return value;
  }
}

export function createSpatialEffect(context, input, destination) {
  const dry = context.createGain();
  const wet = context.createGain();
  const scene = context.createGain();
  const rear = context.createBiquadFilter();
  const splitter = context.createChannelSplitter(2);
  wet.gain.value = 0;
  rear.type = 'lowpass';
  rear.Q.value = 0;
  input.connect(dry).connect(destination);
  input.connect(rear).connect(splitter);
  scene.connect(wet).connect(destination);

  const sources = [-1, 1].map((side, channel) => {
    const panner = context.createPanner();
    panner.panningModel = 'HRTF';
    panner.rolloffFactor = 0;
    const level = context.createGain();
    level.gain.value = 0.5;
    splitter.connect(panner, channel);
    panner.connect(level).connect(scene);
    return { panner, side };
  });
  const reflections = [[0.021, -0.75], [0.037, 0.75]].map(([seconds, pan]) => {
    const delay = context.createDelay();
    const stereo = context.createStereoPanner();
    const level = context.createGain();
    delay.delayTime.value = seconds;
    stereo.pan.value = pan;
    level.gain.value = 0;
    scene.connect(delay).connect(stereo).connect(level).connect(wet);
    return level.gain;
  });

  // A looping control signal keeps the orbit running when the webview is in the background.
  const circle = context.createBuffer(2, 1024, context.sampleRate);
  const cosine = circle.getChannelData(0);
  const sine = circle.getChannelData(1);
  for (let i = 0; i < circle.length; i++) {
    cosine[i] = Math.cos(FULL_TURN * i / circle.length);
    sine[i] = Math.sin(FULL_TURN * i / circle.length);
  }

  const targets = new WeakMap();
  let playingOrbit;
  function apply(settings, preview) {
    const time = context.currentTime;
    const now = Date.now();
    const position = preview ?? spatialPositionAt(settings, now);
    const radius = Math.hypot(position.x, position.z);
    // Near the listener the angle changes quickly. Blend toward the original stereo field.
    const mix = settings.enabled ? settings.mix / 100 * Math.min(1, radius * 2.5) : 0;
    const orbitKey = mix > 0 && !preview && settings.mode === 'orbit' && settings.since && radius > 0
      ? `${settings.since}:${settings.period}:${settings.x}:${settings.z}` : null;
    const set = (param, value, immediate = false) => {
      if (!immediate && targets.get(param) === value) return;
      targets.set(param, value);
      param.cancelScheduledValues(time);
      if (immediate) param.setValueAtTime(value, time);
      else param.setTargetAtTime(value, time, 0.018);
    };

    const cutoff = Math.min(16000, context.sampleRate * 0.4);
    const rearSweep = cutoff * 0.28;
    if (playingOrbit && playingOrbit.key !== orbitKey) {
      const { source, x, z, filter, from, angle, radius, period } = playingOrbit;
      const phase = angle + FULL_TURN * (time - from) / period;
      const lastX = radius * Math.cos(phase);
      const lastZ = radius * Math.sin(phase);
      source.stop();
      x.disconnect();
      z.disconnect();
      filter.disconnect();
      playingOrbit = null;
      for (const { panner } of sources) {
        set(panner.positionX, panner.positionX.value + lastX, true);
        set(panner.positionZ, lastZ, true);
      }
      set(rear.frequency, cutoff - lastZ * rearSweep, true);
    }

    const moving = !!orbitKey;
    for (const { panner, side } of sources) {
      const model = settings.output === 'speakers' ? 'equalpower' : 'HRTF';
      if (panner.panningModel !== model) panner.panningModel = model;
      const spread = side * settings.width / 100 * 0.55;
      set(panner.positionX, spread + (moving ? 0 : position.x), moving && !playingOrbit);
      set(panner.positionZ, moving ? 0 : position.z, moving && !playingOrbit);
    }
    set(rear.frequency, cutoff - (moving ? 0 : position.z * rearSweep), moving && !playingOrbit);
    set(dry.gain, 1 - mix);
    set(wet.gain, mix);
    for (const gain of reflections) set(gain, settings.room / 100 * 0.16);

    if (moving && !playingOrbit) {
      const source = context.createBufferSource();
      const axes = context.createChannelSplitter(2);
      const x = context.createGain();
      const z = context.createGain();
      const filter = context.createGain();
      source.buffer = circle;
      source.loop = true;
      source.playbackRate.value = circle.duration / settings.period;
      x.gain.value = z.gain.value = radius;
      filter.gain.value = -radius * rearSweep;
      source.connect(axes);
      axes.connect(x, 0);
      axes.connect(z, 1);
      axes.connect(filter, 1);
      for (const { panner } of sources) {
        x.connect(panner.positionX);
        z.connect(panner.positionZ);
      }
      filter.connect(rear.frequency);
      const angle = (Math.atan2(position.z, position.x) + FULL_TURN) % FULL_TURN;
      source.start(time, circle.duration * angle / FULL_TURN);
      playingOrbit = { key: orbitKey, source, x, z, filter, from: time, angle, radius, period: settings.period };
    }
  }

  return { apply };
}
