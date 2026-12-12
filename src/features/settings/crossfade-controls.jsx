import React, { useId, useRef, useLayoutEffect, useEffect } from 'react'
import { motion } from 'framer-motion'
import { useLang } from '../../shared/i18n/language.js'
import { useReducedMotion } from '../../shared/motion/use-motion-preference.js'
import { crossfadeCurvePoints, mixCurvePoints, crossfadeSettings, CROSSFADE_PRESETS, CROSSFADE_MAX } from '../../playback/crossfade.js'
import { crossfadeBoltEnvelope, crossfadeBoltPath, crossfadeBoltBranches } from './crossfade-preview-motion.js'
import { SelectionFill, Switch } from '../../shared/ui/choice-controls.jsx'
import { Card, Row, MiniSlider } from './settings-controls.jsx'
import { Disclosure } from '../../shared/ui/disclosure.jsx'

/* Геометрия морфится от уже показанного кадра: быстрые повторные клики не
   сбрасывают линии. Разряд следует обеим кривым независимо от эффекта EQ. */
function CrossfadeCurvePreview({ curve }) {
  const t = useLang();
  const reduced = useReducedMotion();
  const filterId = `crossfade-glow-${useId().replace(/:/g, '')}`;
  const lines = useRef({});
  const bolts = useRef({});
  const shown = useRef(crossfadeCurvePoints(curve));
  const previous = useRef(curve);
  const path = points => points.map((p, i) => `${i ? 'L' : 'M'}${p.x.toFixed(2)},${p.y.toFixed(2)}`).join(' ');
  const paint = points => {
    shown.current = points;
    lines.current.out?.setAttribute('d', path(points.out));
    lines.current.in?.setAttribute('d', path(points.in));
  };
  const clear = () => {
    for (const el of Object.values(bolts.current)) {
      el?.setAttribute('d', '');
      if (el) el.style.opacity = 0;
    }
  };
  useLayoutEffect(() => { paint(shown.current); }, []);
  useEffect(() => {
    const changed = previous.current !== curve;
    previous.current = curve;
    const from = shown.current;
    const to = crossfadeCurvePoints(curve);
    clear();
    if (!changed || reduced) { paint(to); return; }
    let frame;
    const start = performance.now();
    const tick = now => {
      const elapsed = Math.max(0, now - start);
      const progress = Math.min(1, elapsed / 420);
      const points = mixCurvePoints(from, to, 1 - (1 - progress) ** 4);
      paint(points);
      const alpha = crossfadeBoltEnvelope(elapsed) * 0.72;
      if (!alpha) { clear(); return; }
      const anchors = channel => points[channel].filter((_, i) => i % 6 === 0);
      const outgoing = anchors('out'), incoming = anchors('in');
      const d = `${crossfadeBoltPath(outgoing)} ${crossfadeBoltPath(incoming)}`;
      bolts.current.main.setAttribute('d', d);
      bolts.current.glow.setAttribute('d', d);
      bolts.current.bits.setAttribute('d', `${crossfadeBoltBranches(outgoing)} ${crossfadeBoltBranches(incoming)}`);
      bolts.current.main.style.opacity = alpha;
      bolts.current.glow.style.opacity = alpha * 0.36;
      bolts.current.bits.style.opacity = alpha * 0.5;
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => { cancelAnimationFrame(frame); clear(); };
  }, [curve, reduced]);
  return <div className="crossfade-preview">
    <svg viewBox="0 0 320 132" role="img" aria-label={t('crossfade_preview')}>
      <defs>
        <filter id={filterId} x="-30%" y="-80%" width="160%" height="260%">
          <feGaussianBlur stdDeviation="3"/>
        </filter>
      </defs>
      <path ref={el => { lines.current.out = el; }} fill="none" stroke="var(--text)" strokeOpacity="0.46" strokeWidth="2.6" strokeLinecap="round"/>
      <path ref={el => { lines.current.in = el; }} fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round"/>
      <g aria-hidden="true" fill="none" strokeLinecap="round" strokeLinejoin="round">
        <path ref={el => { bolts.current.glow = el; }} stroke="var(--accent)" strokeWidth="7" filter={`url(#${filterId})`} opacity="0"/>
        <path ref={el => { bolts.current.bits = el; }} stroke="var(--accent)" strokeWidth="1" opacity="0"/>
        <path ref={el => { bolts.current.main = el; }} stroke="var(--text)" strokeWidth="1.25" opacity="0"/>
      </g>
    </svg>
    <div className="crossfade-preview-labels">
      <span>{t('crossfade_current')}</span><span>{t('crossfade_next')}</span>
    </div>
  </div>;
}

function CrossfadeCurvePicker({ value, onChange }) {
  const t = useLang();
  const reduced = useReducedMotion();
  return <div className="crossfade-curves" role="group" aria-label={t('crossfade_curve')}>
    {['power', 'smooth', 'linear'].map(curve => {
      const active = curve === value;
      const sample = crossfadeCurvePoints(curve).in;
      const path = sample.map((p, i) => `${i ? 'L' : 'M'}${(p.x - 12) / 296 * 38 + 3},${(p.y - 14) / 104 * 18 + 3}`).join(' ');
      return <motion.button key={curve} data-motion-spatial="" type="button" className="crossfade-curve" aria-pressed={active}
        whileTap={reduced ? undefined : { scale: 0.96 }} onClick={() => { if (!active) onChange(curve); }}>
        <SelectionFill active={active} className="crossfade-curve-active"/>
        <svg viewBox="0 0 44 24" aria-hidden="true"><path d={path} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"/></svg>
        <span>{t('crossfade_' + curve)}</span>
      </motion.button>;
    })}
  </div>;
}

/* Кривая на схеме и в звуке считается одной функцией. Дополнительные
   настройки остаются в дереве до завершения плавного закрытия. */
function CrossfadeControls({ settings, onSettings }) {
  const t = useLang();
  const config = crossfadeSettings(settings);
  const matched = CROSSFADE_PRESETS.find(preset =>
    Math.abs(config.seconds - preset.seconds) < 0.01 && config.curve === preset.curve
    && config.smart === preset.smart && Math.abs(config.intro - preset.intro) < 0.01)?.id;
  const setPreset = preset => {
    if (matched === preset.id) return;
    onSettings(s => ({ ...s, crossfade: preset.seconds, crossfadeLast: preset.seconds,
      crossfadeCurve: preset.curve, crossfadeSmart: preset.smart, crossfadeIntro: preset.intro }));
  };
  const set = (key, value) => onSettings({ ...settings, [key]: value });
  return <Card>
    <div className="settings-target-highlight" aria-hidden="true"/>
    <Row label={t('crossfade')} lead last>
      <Switch label={t('crossfade')} on={config.seconds > 0} onChange={on => onSettings({ ...settings,
        crossfade: on ? (crossfadeSettings({ crossfade: settings.crossfadeLast ?? 5 }).seconds || 5) : 0,
        crossfadeLast: config.seconds || settings.crossfadeLast || 5,
      })}/>
    </Row>
    <div className="crossfade-presets" role="group" aria-label={t('crossfade')}>
      {CROSSFADE_PRESETS.map(preset => <button type="button" key={preset.id} className="crossfade-preset"
        aria-pressed={matched === preset.id} onClick={() => setPreset(preset)}>
        <span>{t('crossfade_' + preset.id)}</span>
        <span className="crossfade-preset-duration">{preset.seconds} {t('sec')}</span>
      </button>)}
    </div>
    <Disclosure open={config.seconds > 0}>
      <MiniSlider label={t('crossfade_length')} min={0.5} max={CROSSFADE_MAX} step={0.5}
        value={config.seconds} display={`${config.seconds} ${t('sec')}`}
        onChange={value => set('crossfade', value)}/>
      <Row label={t('crossfade_curve')} last wrap>
        <CrossfadeCurvePicker value={config.curve} onChange={value => set('crossfadeCurve', value)}/>
      </Row>
      <CrossfadeCurvePreview curve={config.curve}/>
      <Row label={t('crossfade_smart')} last>
        <Switch label={t('crossfade_smart')} on={config.smart} onChange={value => set('crossfadeSmart', value)}/>
      </Row>
      <MiniSlider label={t('crossfade_intro')} min={0} max={10} step={0.5} value={config.intro}
        display={config.intro ? `${config.intro} ${t('sec')}` : t('off')}
        onChange={value => set('crossfadeIntro', value)}/>
    </Disclosure>
  </Card>;
}

export { CrossfadeControls }
