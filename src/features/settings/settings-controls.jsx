import React, { useRef, useLayoutEffect } from 'react'
import { useMotionValue, useTransform, motion } from 'framer-motion'
import { HIDE_DIVIDERS } from '../../shared/ui/layout-settings.js'
import { useSmoothPosition } from '../../shared/ui/use-smooth-position.js'
import { pointerFraction, sliderFraction } from '../../shared/ui/slider.js'
import { useLang } from '../../shared/i18n/language.js'

/* ── примитивы настроек ───────────────────────────────────────────────────── */
/* Модульный уровень, не тело SettingsView. Раньше Card, Row и Toggle были
   объявлены внутри SettingsView, а значит пересоздавались на каждом рендере
   (те же грабли, что описаны у TrackContextMenu) и ещё передавались в
   LyricsSettings и ClearCacheCard пропсами. Здесь они общие, и у всех рядов
   одна геометрия вместо пяти копий.

   Язык экрана сжат до двух контролов: тумблер (булево) и сегменты
   (выбор из нескольких). Раньше их было пять видов — тумблер, чипсы таймстампа,
   сегменты акцента, крупные кнопки языка, квадратный степпер, — и каждый со
   своим радиусом, отступом и цветом. */

/* Значения цветов настроек. Собраны здесь, потому что раньше один и тот же
   серый писался по двадцати раз инлайном в восьми местах, и любая правка
   тона означала вычитку всего SettingsView. Прозрачности, а не hex: поверх
   материала окна подложки складываются с тем, что видно сквозь окно. */
const SN = {
  line: 'color-mix(in oklch, var(--text) 6%, transparent)',
  hi: 'color-mix(in oklch, var(--text) 88%, transparent)',
  mid: 'color-mix(in oklch, var(--text) 72%, transparent)',
  dim: 'color-mix(in oklch, var(--text) 60%, transparent)',
  faint: 'color-mix(in oklch, var(--text) 52%, transparent)',
  fill: 'color-mix(in oklch, var(--text) 7%, transparent)',
};

function Card({ title, children }) {
  return (
    <div className="settings-card" data-disclosure-surface="">
      <div className="settings-card-background" data-disclosure-background="" aria-hidden="true"/>
      {title && <h2 className="settings-card-title">{title}</h2>}
      {children}
    </div>
  );
}

function Row({ label, sub, badge, children, last, dim, wrap, lead }) {
  return (
    <div className="settings-row" data-wrap={wrap || undefined} data-dim={dim || undefined}
      data-lead={lead || undefined}
      style={{ borderBottom: last || HIDE_DIVIDERS ? 'none' : `1px solid ${SN.line}` }}>
      <div className="settings-row-copy">
        <div className="settings-row-label">{label}{badge}</div>
        {sub && <div className="settings-row-description">{sub}</div>}
      </div>
      {children && <div className="settings-row-control">{children}</div>}
    </div>
  );
}

/* Мелкая плашка рядом с подписью: ограничения и метки. */
function Badge({ children }) {
  return (
    <span style={{
      fontSize: 'var(--fs-eyebrow)', letterSpacing: '0.08em', textTransform: 'uppercase',
      color: SN.mid, background: SN.fill,
      padding: '2px 6px', borderRadius: 5, whiteSpace: 'nowrap', flexShrink: 0,
    }}>{children}</span>
  );
}

/* Общий нативный ползунок настроек: клавиши работают, колесо не меняет
   значение случайно при прокрутке раздела. Заливку задаёт --fill. */
function MiniSlider({ label, value, min, max, step = 1, onChange, display, disabled }) {
  const rail = useRef(null);
  const dragging = useRef(false);
  const { target, position } = useSmoothPosition(value, min, max, dragging);
  const length = useMotionValue(0);
  const thumbX = useTransform([position, length], ([fraction, width]) => fraction * width);
  useLayoutEffect(() => {
    const el = rail.current;
    const measure = () => length.set(Math.max(0, el.getBoundingClientRect().width - 14));
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, [length]);
  const follow = e => {
    if (!disabled) target.set(pointerFraction(e, rail.current.getBoundingClientRect(), false, 7));
  };
  const finish = e => {
    dragging.current = false;
    target.set(sliderFraction(+e.currentTarget.value, min, max));
  };
  return (
    <div className="settings-slider" data-dim={disabled || undefined}>
      <div className="settings-slider-header">
        <span>{label}</span>
        <span className="settings-slider-value">{display ?? value}</span>
      </div>
      <div className="smooth-slider" ref={rail} data-disabled={disabled || undefined}>
        <div className="smooth-slider-track" aria-hidden="true">
          <motion.div className="smooth-slider-fill" style={{ scaleX: position }}/>
        </div>
        <motion.div className="smooth-slider-thumb" aria-hidden="true" style={{ x: thumbX }}/>
        <input type="range" className="th-range smooth-slider-input" min={min} max={max} step={step}
          value={value} disabled={disabled} aria-label={label} aria-valuetext={display == null ? undefined : String(display)}
          onPointerDown={e => {
            if (e.button || disabled) return;
            dragging.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
            follow(e);
          }}
          onPointerMove={e => { if (dragging.current) follow(e); }}
          onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}
          onChange={e => {
            const next = +e.target.value;
            if (!dragging.current) target.set(sliderFraction(next, min, max));
            onChange(next);
          }}/>
      </div>
    </div>
  );
}

function Btn({ children, tone = 'quiet', onClick, disabled }) {
  return <button type="button" className="settings-action" data-tone={tone}
    disabled={disabled} onClick={onClick}>{children}</button>;
}

/* Степпер числовой настройки. Раньше был свёрстан прямо в строке и не умел
   показывать, что уже на минимуме: − жал бесконечно. */
function Stepper({ value, onChange, step = 5, min = 0, label }) {
  const t = useLang();
  const btn = (dir, glyph) => {
    const edge = dir < 0 ? value <= min : false;
    return (
      <button type="button" className="settings-action settings-stepper-button"
        aria-label={t(dir < 0 ? 'min_dur_decrease' : 'min_dur_increase')}
        disabled={edge} onClick={() => onChange(value + dir * step)}>{glyph}</button>
    );
  };
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
      {btn(-1, '−')}
      {/* tabular-nums: без него цифры прыгают по ширине и счётчик дёргается
         на каждом шаге, потому что окно неприлично узкое и не меняет размер */}
      <span style={{
        minWidth: 48, textAlign: 'center', fontSize: 'var(--fs-md)', color: SN.hi,
        fontVariantNumeric: 'tabular-nums',
      }}>{label}</span>
      {btn(1, '+')}
    </div>
  );
}

export { SN, Card, Row, Badge, MiniSlider, Btn, Stepper }
