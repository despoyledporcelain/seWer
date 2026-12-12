import React, { useLayoutEffect, useState, useRef, useCallback } from 'react'
import { useTransform, motion } from 'framer-motion'
import { useRail } from './use-rail.js'
import { EQ_GAIN_MAX, EQ_BANDS, EQ_FLAT, SPEED_MIN, SPEED_MAX, EQ_PRESETS } from '../../playback/effect-settings.js'
import { sliderFraction } from '../../shared/ui/slider.js'
import { Segmented, Switch } from '../../shared/ui/choice-controls.jsx'
import { spatialSettings, spatialPresetOf, SPATIAL_PRESETS } from '../../playback/spatial-audio.js'
import { SpatialStage } from './spatial-stage.jsx'
import { useLang } from '../../shared/i18n/language.js'
import { clampNum } from '../../shared/numbers.js'
import { useReducedMotion } from '../../shared/motion/use-motion-preference.js'
import { createEqContourModel, EqContour } from './eq-contour.jsx'
import MotionIcon from '../../shared/ui/motion-icon.jsx'

/* ── FxPanel ──────────────────────────────────────────────────────────────── */
/* панель эффектов. живёт в той же колонке 260px и тем же приёмом, что
   LyricsPanel: список уезжает влево, панель приезжает справа. сделана
   панелью на всю колонку, а не всплывашкой у кнопки, потому что настроек
   много (семь полос плюс транспорт) — попап такого размера закрывал бы сам
   плеер, а ради одного ползунка скорости уходить в «Настройки» далеко.

   полосы свои, а не нативные input[type=range]: нативному треку заливку
   принято рисовать от левого края, а эквалайзеру нужна заливка ОТ НУЛЕВОЙ
   ЛИНИИ (иначе «−6 дБ» выглядит как «ничего не поднято»), и на ширине 30px
   системный бегунок не попадается мышью. клавиатура и role=slider при этом
   сохранены руками: стрелки — шаг, Shift — крупный шаг, двойной клик — ноль. */

const fmtDb = v => (v === 0 ? '0' : `${v > 0 ? '+' : ''}${Math.round(v * 10) / 10}`);
/* подпись полосы в панели: 350 / 1k / 3.5k — длина строки важнее точных
   герц, полное «3 500 Гц» в тридцати пикселях не влезает */
const hzShort = hz => (hz >= 1000
  ? `${hz % 1000 ? (hz / 1000).toFixed(1) : hz / 1000}k`
  : String(hz));

/* Семь вертикальных зон ввода остаются фейдерами, но визуально это ручки
   единой кривой. Передаём ей spring-position, чтобы линия не обгоняла ручки.
   Сама ручка двигается только transform; звук и шаг 0.5 дБ прежние. */
function EqFader({ value, onChange, label, band, onPosition }) {
  const { ref, position, reset, ...events } = useRail({
    value, min: -EQ_GAIN_MAX, max: EQ_GAIN_MAX, step: 0.5, vertical: true, onChange,
  });
  useLayoutEffect(() => {
    onPosition(band, position.get());
    return position.on('change', value => onPosition(band, value));
  }, [band, position, onPosition]);
  const thumbPosition = useTransform(position, pct => `translateY(${(1 - pct) * 100}%)`);
  return (
    <div ref={ref} className="eq-fader" role="slider" tabIndex={0}
      aria-orientation="vertical" aria-label={label}
      aria-valuemin={-EQ_GAIN_MAX} aria-valuemax={EQ_GAIN_MAX} aria-valuenow={value}
      aria-valuetext={`${fmtDb(value)} dB`}
      onDoubleClick={() => reset(0)} {...events}>
      <div className="eq-slot"/>
      <motion.div style={{
        position:'absolute', left:0, right:0, top:0, height:'100%',
        transform: thumbPosition,
        pointerEvents:'none',
      }}>
        <div className="eq-thumb"/>
      </motion.div>
    </div>
  );
}

/* горизонтальная полоса транспорта. заливка растёт от `origin` — у скорости
   это 1×, и ровно там же стоит метка: без неё непонятно, куда возвращаться,
   когда ползунок уехал в край.

   Двигается только transform. Раньше заливка анимировала `left`/`width`, а
   точка — `left`: это layout на каждое движение мыши, и полоса ехала
   ступеньками — та же история, что была у фейдеров с `top`/`height`.
   translateX в процентах считается от СОБСТВЕННОЙ ширины элемента, а у
   заливки она равна дорожке, поэтому всё считается в процентах без пикселей. */
function FxSlider({ value, min, max, step, origin, onChange, resetTo, label }) {
  const { ref, position, reset, ...events } = useRail({ value, min, max, step, vertical: false, onChange });
  const o = origin == null ? 0 : sliderFraction(origin, min, max);
  const fillPosition = useTransform(position, pct => `translateX(${Math.min(pct, o) * 100}%) scaleX(${Math.abs(pct - o)})`);
  const fillOpacity = useTransform(position, pct => Math.abs(pct - o) > 0.002 ? 0.9 : 0);
  const thumbPosition = useTransform(position, pct => `translateX(${pct * 100}%)`);
  return (
    <div ref={ref} className="eq-rail" role="slider" tabIndex={0} aria-label={label}
      aria-valuemin={min} aria-valuemax={max} aria-valuenow={value}
      onDoubleClick={() => reset(resetTo)} {...events}>
      <div className="eq-groove">
        {origin != null && (
          <div style={{
            position:'absolute', left:`${o * 100}%`, top:-3, width:1, height:10, marginLeft:-0.5,
            borderRadius:1, background:'rgba(255,255,255,0.13)',
          }}/>
        )}
        <motion.div style={{
          position:'absolute', inset:0, borderRadius:2, background:'var(--accent)',
          transformOrigin:'left center',
          transform: fillPosition,
          opacity: fillOpacity,
        }}/>
        <motion.div style={{
          position:'absolute', inset:0, pointerEvents:'none',
          transform: thumbPosition,
        }}>
          <div className="eq-dot"
            style={{transition:'transform 0.16s ease, box-shadow 0.18s ease'}}/>
        </motion.div>
      </div>
    </div>
  );
}

const SPATIAL_PRESET_MARKS = {
  near: 'M6 4c-3 2-3 6 0 8m8-8c3 2 3 6 0 8M9 8h2',
  hall: 'M4 13V9a6 6 0 0 1 12 0v4M7 13v-3a3 3 0 0 1 6 0v3M10 13v-2',
  swirl: 'M10 4c5-3 11 2 6 6s-13 3-13-1c0-3 5-4 8-3s3 3 1 4',
};

function SpatialControls({ settings, active, reduced, onChange, t }) {
  const spatial = spatialSettings(settings);
  const selectedPreset = spatialPresetOf(spatial);
  const [feedback, setFeedback] = useState(0);
  const set = (control, value) => onChange({ type:'spatial', control, value });
  const options = keys => keys.map(v => ({ v, label:t('spatial_' + v) }));
  return (
    <section className="spatial-controls" aria-label={t('spatial')}>
      <div className="spatial-presets" role="group" aria-label={t('spatial_presets')}>
        {Object.keys(SPATIAL_PRESETS).map(key => (
          <button type="button" className="spatial-preset" key={key} aria-pressed={selectedPreset === key}
            onClick={event => {
              if (selectedPreset === key) return;
              set('preset', key);
              if (event.detail > 0) setFeedback(count => count + 1);
            }}>
            <svg viewBox="0 0 20 16" aria-hidden="true"><path d={SPATIAL_PRESET_MARKS[key]}/></svg>
            <span>{t('spatial_' + key)}</span>
          </button>
        ))}
      </div>
      <SpatialStage settings={spatial} active={active} reduced={reduced} feedback={feedback} label={t('spatial_source')}
        front={t('spatial_front')} back={t('spatial_back')}
        onPreview={position => onChange({ type:'spatial-preview', position })}
        onCommit={position => onChange({ type:'spatial', control:'position', ...position })}/>
      <div className="spatial-stage-controls">
        <Segmented stretch label={t('spatial_mode')} value={spatial.mode}
          options={options(['point', 'orbit'])} onChange={value => set('mode', value)}/>
        <Switch label={t('spatial')} on={spatial.enabled} onChange={value => set('enabled', value)}/>
      </div>
      <Segmented stretch label={t('spatial_output')} value={spatial.output}
        options={options(['headphones', 'speakers'])} onChange={value => set('output', value)}/>
      <div className="spatial-sliders">
        {['mix', 'width', 'room', 'period'].filter(control => control !== 'period' || spatial.mode === 'orbit').map(control => {
          const period = control === 'period';
          const label = t('spatial_' + control);
          const value = spatial[control];
          return (
            <div className="spatial-slider" key={control}>
              <div className="fx-speed-heading">
                <span>{label}</span>
                <span className="fx-speed-value">{period ? `${value} ${t('spatial_seconds')}` : `${value}%`}</span>
              </div>
              <FxSlider value={value} min={period ? 4 : 0} max={period ? 60 : 100} step={1}
                onChange={next => set(control, next)} resetTo={spatialSettings()[control]} label={label}/>
            </div>
          );
        })}
      </div>
    </section>
  );
}

function FxPanel({ open, inPlayer, settings, onChange, onOpenCrossfade, partyActive = false }) {
  const t = useLang();
  const reduced = useReducedMotion();
  const [{ page, immediate }, setPage] = useState({ page:'eq', immediate:true });
  /* значения нормализуются на КАЖДОМ чтении, как и в настройках: файл мог
     остаться от версии без этих полей, а ползунок с NaN — это пустая
     дорожка и `-Infinity` в dB */
  const eqOn  = !!settings.eqOn;
  const gains = eqOn && Array.isArray(settings.eqGains) && settings.eqGains.length === EQ_BANDS.length
    ? settings.eqGains.map(v => clampNum(Number(v) || 0, -EQ_GAIN_MAX, EQ_GAIN_MAX))
    : EQ_FLAT;
  const speed = clampNum(Number(settings.speed) || 1, SPEED_MIN, SPEED_MAX);

  /* совпавшие с пресетом полосы подсвечивают свой чип — иначе не видно, из
     чего исходишь, и «сбросить» приходится на глаз */
  const matched = Object.keys(EQ_PRESETS).find(k =>
    EQ_PRESETS[k].every((v, i) => Math.abs(v - gains[i]) < 0.01));

  const [contourModel] = useState(() => createEqContourModel(EQ_BANDS.length));
  const contourRef = useRef(null);
  const reportPosition = useCallback((index, position) => contourModel.set(index, position), [contourModel]);

  const setGain = (band, value) => onChange({ type:'gain', band, value });
  const setPreset = k => {
    if (matched === k && eqOn === (k !== 'flat')) return;
    onChange({ type:'preset', preset:k });
    contourRef.current?.pulse();
  };
  const setSpeed = value => onChange({ type:'speed', value });
  const showingStage = page === 'spatial';

  return (
    <div className="fx-panel" data-motion-spatial="" inert={!inPlayer || !open ? '' : undefined} style={{
      position:'absolute', inset:0, display:'flex', flexDirection:'column',
      opacity: open ? 1 : 0,
      /* обе защиты те же, что у панели текста: `pointer-events:none` на слое
         плеера не гасит потомка с auto, а закрытая панель с inset:0 ловила бы
         клики по списку рядом */
      pointerEvents: inPlayer && open ? 'auto' : 'none',
      visibility: inPlayer && open ? 'visible' : 'hidden',
      transform: open ? 'translateX(0)' : 'translateX(14px)',
      transition: open
        ? 'opacity 0.3s ease 0.08s, transform 0.44s cubic-bezier(0.22,1,0.36,1) 0.08s'
        : 'opacity 0.16s ease, transform 0.16s ease',
    }}>
      <div className="fx-page-buttons" role="group" aria-label={t('fx_page')}>
        {['eq', 'spatial'].map(value => (
          <button type="button" key={value} className="fx-page-button" aria-pressed={page === value}
            onClick={event => {
              if (value !== page) setPage({ page:value, immediate:event.detail === 0 });
            }}>{t(value === 'spatial' ? 'spatial_tab' : 'eq')}</button>
        ))}
      </div>
      <div className="fx-pages" data-immediate={immediate || reduced || !open || !inPlayer}>
        <div className="fx-panel-body" data-page="eq" data-active={!showingStage}
          aria-hidden={showingStage || undefined} inert={showingStage ? '' : undefined}>
          <section className="eq-instrument" data-enabled={eqOn ? 'true' : 'false'} aria-label={t('eq')}>
            <div className="eq-presets" role="group" aria-label={t('eq')}>
              {Object.keys(EQ_PRESETS).map(k => <button type="button" key={k} className="eq-preset"
                onClick={() => setPreset(k)} aria-pressed={matched === k}>{t('eqp_' + k)}</button>)}
            </div>

            <div className="eq-band-grid">
              <EqContour ref={contourRef} model={contourModel} active={open && inPlayer && !showingStage} reduced={reduced}/>
              {EQ_BANDS.map((b, i) => (
                <div key={b.hz} className="eq-band" data-adjusted={gains[i] ? 'true' : 'false'}>
                  <span className="eq-gain">{fmtDb(gains[i])}</span>
                  <EqFader value={gains[i]} onChange={v => setGain(i, v)} band={i} onPosition={reportPosition}
                    label={b.hz >= 1000 ? `${b.hz / 1000} ${t('khz')}` : `${b.hz} ${t('hz')}`}/>
                  <span className="eq-frequency">{hzShort(b.hz)}</span>
                </div>
              ))}
            </div>
            <div className="eq-footer">
              <span className="eq-range">±{EQ_GAIN_MAX} dB</span>
              <button type="button" className="eq-reset" disabled={matched === 'flat'}
                onClick={() => setPreset('flat')}>{t('eq_reset')}</button>
            </div>
          </section>

          <div className="fx-secondary">
            {!partyActive && <div className="fx-speed">
              <div className="fx-speed-heading">
                <span>{t('speed')}</span>
                <span className="fx-speed-value">{speed.toFixed(2)}×</span>
              </div>
              <FxSlider value={speed} min={SPEED_MIN} max={SPEED_MAX} step={0.01} origin={1}
                onChange={setSpeed} resetTo={1} label={t('speed')}/>
            </div>}
            <button type="button" className="fx-crossfade-link" onClick={onOpenCrossfade}>
              <span>{t('crossfade')}</span>
              <MotionIcon name="equalizer/open-crossfade" size={14}/>
            </button>
          </div>
        </div>
        <div className="fx-panel-body" data-page="spatial" data-active={showingStage}
          aria-hidden={!showingStage || undefined} inert={!showingStage ? '' : undefined}>
          <SpatialControls settings={settings.spatial} active={open && inPlayer && showingStage} reduced={reduced} onChange={onChange} t={t}/>
        </div>
      </div>
    </div>
  );
}

export { FxPanel }
