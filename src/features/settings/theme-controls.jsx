import React, { useRef, useState, useEffect } from 'react'
import {
  hexToHsv, hsvToRgb, rgbToHex, hexToRgb, windowEffectOf,
  themeAccent, themeCoverTint, hyperglassBackground, acrylicTint, themeBackgroundColor,
  hyperglassFrostOf, themeBgImage, rgbTriplet, coverTransparencyOf,
} from '../../shared/theme/theme.js'
import { clampNum } from '../../shared/numbers.js'
import { useLang } from '../../shared/i18n/language.js'
import MotionIcon from '../../shared/ui/motion-icon.jsx'
import { SN } from './settings-controls.jsx'

/* ── примитивы редактора темы ─────────────────────────────────────────────
   Четыре контрола на весь раздел. Раньше здесь не было ничего, кроме пяти
   кружков: произвольный цвет, число и фон произвольной формы нечем было
   задать, поэтому всё это пришлось бы писать руками в каждом режиме. */

/* Квадрат насыщенности×светлоты и полоса оттенка. Тянуть можно мышью прямо
   по элементу, без захвата: события висят на window, пока зажата кнопка, и
   снимаются на pointerup. Оттенок живёт в ref, а не в пропсе, — иначе
   движение по полосе оттенка подменяло бы насыщенность и светлоту, только
   что выведенные квадратом, и кадр дёргался на каждом пикселе.

   ⚠️ События мыши НЕ пишут в состояние напрямую — они копятся в позицию и
   применяются раз в кадр. Это главная причина, по которой пикер когда-то
   «перекрашивал всё приложение и лагал»: цвет лежит в настройках, те лежат
   в App, и одно движение мыши пересобирало весь интерфейс. Мышь даёт больше
   событий, чем кадров (до 240 в секунду на 100hz-мониторе, а браузер рисует
   60), поэтому промежуточные позиции всё равно не показывались — только
   тратили на перерисовку. */
function ColorPad({ hex, onChange }) {
  const padRef  = useRef(null);
  const barRef  = useRef(null);
  const [drag, setDrag] = useState(null);        /* 'pad' | 'hue' | null */
  const hsv = hexToHsv(hex);
  /* Обработчики движения живут в ref, а пересоздаются каждый рендер.
     Раньше эффект подписки зависел от `hex`, и на каждое движение мыши он
     переподписывался — за время между commit'ом и кадром указатель
     успевал отдать пару pointermove в никуда, и протяжка дёргалась рывками.
     Ссылка на ref даёт подписку один раз на всё время нажатия. */
  const live = useRef(null);
  live.current = { hex, onChange };
  /* последнее событие мыши и номер кадра, на котором оно будет применено.
     Позиция нужна целиком: пока ждём кадра, указатель может уйти дальше, и
     применять надо ту, что свежее всего.
     ⚠️ Режим (квадрат или полоса) берём из ref, а НЕ из e.target: во время
     протяжки указатель ходит над всей страницей, и target у pointermove —
     элемент под курсором, а не пикер. */
  const pending = useRef(null);
  const mode    = useRef('pad');
  const frame   = useRef(0);

  const flush = () => {
    frame.current = 0;
    const e = pending.current;
    if (!e) return;
    pending.current = null;
    if (mode.current === 'pad') {
      const el = padRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = clampNum((e.clientX - r.left) / r.width, 0, 1);
      const y = clampNum((e.clientY - r.top) / r.height, 0, 1);
      /* оттенок берём из ТЕКУЩЕГО значения, а не из замыкания: пока тянут по
         квадрату, раз в кадр меняется насыщенность, и вчерашний оттенок в
         замыкании дал бы палитру, уезжающую в другую часть круга */
      const c = hsvToRgb(hexToHsv(live.current.hex).h, x * 100, (1 - y) * 100);
      live.current.onChange(rgbToHex(c.r, c.g, c.b));
    } else {
      const el = barRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      const x = clampNum((e.clientX - r.left) / r.width, 0, 1);
      const cur = hexToHsv(live.current.hex);
      const c = hsvToRgb(x * 360, cur.s, cur.v);
      live.current.onChange(rgbToHex(c.r, c.g, c.b));
    }
  };

  /* Позиция от указателя — кладём в очередь и просим кадр. Пока кадр не
     пришёл, новые движения только перезаписывают позицию: применяется
     ровно одна, последняя. */
  const queue = (e, m) => {
    if (m) mode.current = m;
    pending.current = e;
    if (!frame.current) frame.current = requestAnimationFrame(flush);
  };

  useEffect(() => {
    if (!drag) return;
    const move = e => queue(e);
    const up   = () => {
      /* Последнее движение не ждём следующего кадра: иначе цвет встал бы на
         позицию указателя с задержкой в кадр после отпускания */
      if (pending.current) {
        cancelAnimationFrame(frame.current);
        flush();
      }
      setDrag(null);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    return () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      if (frame.current) cancelAnimationFrame(frame.current);
      frame.current = 0;
      pending.current = null;
    };
  }, [drag]);

  /* Стиль кружка, а не компонент: возвращать <div> здесь нельзя —
     JSX-вызов развернулся бы в объект, и react попытался бы отрисовать
     его как содержимое. */
  const knobStyle = (x, y) => ({
    position: 'absolute', left: x, top: y, width: 12, height: 12, marginLeft: -6, marginTop: -6,
    borderRadius: '50%', background: hex, pointerEvents: 'none',
    /* два кольца: внутреннее цвета фона отделяет кружок от пестрых участков
       квадрата, внешнее — белое, иначе на светлом тоне его не видно */
    boxShadow: '0 0 0 2px rgba(10,10,14,0.9), 0 0 0 3.5px rgba(255,255,255,0.85)',
  });

  return (
    <div style={{ width: 148, flexShrink: 0 }}>
      <div ref={padRef} onPointerDown={e => { e.preventDefault(); setDrag('pad'); queue(e, 'pad'); }}
        style={{
          position: 'relative', height: 108, borderRadius: 10, cursor: 'crosshair',
          /* долгое свойство, а не шорткат background: ниже в том же объекте
             стоит backgroundImage, и react при обновлении ругается на
             смешение шортката с длинным (background сбрасывал бы картинку) */
          backgroundColor: `hsl(${hsv.h}, 100%, 50%)`,
          /* сверху — чёрный, снизу прозрачный: так светлота уезжает вниз */
          backgroundImage: 'linear-gradient(to top, #000, transparent)',
        }}>
        <div style={{
          position: 'absolute', inset: 0, borderRadius: 10, pointerEvents: 'none',
          backgroundImage: 'linear-gradient(to right, #fff, transparent)',
        }}/>
        <div style={knobStyle(`${hsv.s}%`, `${100 - hsv.v}%`)}/>
      </div>
      <div ref={barRef} onPointerDown={e => { e.preventDefault(); setDrag('hue'); queue(e, 'hue'); }}
        style={{
          position: 'relative', height: 14, marginTop: 12, borderRadius: 7, cursor: 'ew-resize',
          /* радугу держим в backgroundImage: ниже того же элемента нет, но
             соседние слои в этом файле уже на longhand — одинаково везде */
          backgroundImage: 'linear-gradient(to right, #f00, #ff0 17%, #0f0 33%, #0ff 50%, #00f 67%, #f0f 83%, #f00)',
        }}>
        <div style={knobStyle(`${(hsv.h / 360) * 100}%`, '50%')}/>
      </div>
    </div>
  );
}

/* Пипетка. Системный EyeDropper из Chromium (в WebView2 он есть): нажал —
   экран темнеет, водишь мышью, клик забирает цвет пикселя. Отдаёт sRGBHex,
   то есть ровно то, что понимает ColorField.

   Вызов обязан идти из обработчика клика: без пользовательского жеста
   браузер отказывает. Отмену (Escape) глотаем — это не ошибка. Если API
   нет (старый WebView2), кнопка просто не рисуется: мёртвая кнопка хуже
   отсутствующей. */
function EyedropperButton({ onChange }) {
  const t = useLang();
  if (typeof window === 'undefined' || typeof window.EyeDropper !== 'function') return null;
  const pick = async () => {
    try {
      const res = await new window.EyeDropper().open();
      if (res?.sRGBHex) onChange(res.sRGBHex.toLowerCase());
    } catch { /* отменили — ничего не делаем */ }
  };
  return (
    <div role="button" tabIndex={0} aria-label={t('pick_color')}
      onClick={pick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } }}
      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; e.currentTarget.style.color = 'rgba(255,255,255,0.9)'; }}
      onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; e.currentTarget.style.color = 'rgba(255,255,255,0.62)'; }}
      style={{
        width: 30, height: 28, flexShrink: 0, borderRadius: 8, cursor: 'pointer',
        display: 'flex', alignItems: 'center', justifyContent: 'center',
        color: 'rgba(255,255,255,0.62)', background: 'rgba(255,255,255,0.05)',
        transition: 'background 0.15s ease, color 0.15s ease',
      }}>
      <MotionIcon name="settings/color-eyedropper" size={14}/>
    </div>
  );
}

/* Hex-поле с локальным черновиком. Напрямую значение в state не годится:
   пользователь набирает «ff0000» и на второй же букве «ff» получает
   откат — поле не даёт допечатать. Поэтому текст живёт здесь, наружу
   уходит разобранный цвет, а по потере фокуса черновик приводится к
   тому, что реально применено.

   Трёхзначную запись принимаем как есть: пользователь ставит курсор в
   середину строки и вбивает «ff0» — это уже цвет, и требовать дописывания
   до шести знаков было бы придиркой к способу печатать. */
function ColorField({ value, onChange }) {
  const [text, setText] = useState(value);
  const [dirty, setDirty] = useState(false);
  /* синхронизация извне: пикер, второй цвет, «удиви меня» и пресет меняют
     значение, не проходя через это поле — без эффекта оно показывало бы
     прошлый цвет */
  useEffect(() => {
    if (!dirty) setText(value);
  }, [value, dirty]);
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <input type="color" className="th-color" value={value} onChange={e => onChange(e.target.value)}/>
      <input className="th-hex" value={text} spellCheck={false}
        onChange={e => {
          const s = e.target.value;
          setText(s);
          setDirty(true);
          /* применяем как только цвет дописан — тогда результат виден
             сразу, без отдельного «применить» и без потери фокуса */
          const c = hexToRgb(s) || (s.length === 3
            ? hexToRgb('#' + s[0] + s[0] + s[1] + s[1] + s[2] + s[2])   /* «ff0» → #ff00aa */
            : null);
          if (c) onChange(rgbToHex(c.r, c.g, c.b));
        }}
        onBlur={() => { setDirty(false); setText(value); }}/>
      <EyedropperButton onChange={onChange}/>
    </div>
  );
}

/* Ряд «подпись — значение» для параметров, которые меняют одну цифру.
   Отдельного компонента не делал: это две строки, а рост компонентов
   в файле уже заметно мешает читать соседние секции. */
function ThRow({ label, children, dim }) {
  return (
    <div style={{
      display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 16,
      padding: '11px 16px', opacity: dim ? 0.4 : 1, transition: 'opacity 0.22s ease',
    }}>
      <span style={{ fontSize: 'var(--fs-md)', color: SN.hi }}>{label}</span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 7, flexShrink: 0 }}>{children}</div>
    </div>
  );
}

function ThemeTile({ label, settings, coverUrl, coverAccent, winAccent, active, onClick, onDelete, deleteTitle, onRename, renameTitle }) {
  const theme = settings.theme;
  const effect = windowEffectOf(settings.windowEffect);
  const { r, g, b } = themeAccent(settings, coverAccent);
  const accent = rgbToHex(r, g, b);
  const tint = themeCoverTint(settings, coverAccent, winAccent);
  return (
    <div className="theme-tile" data-active={active || undefined}>
      <button type="button" className="theme-tile-select" aria-pressed={active} onClick={onClick}>
        <span className="theme-tile-scene" data-material={effect} aria-hidden="true" style={{
          '--tile-accent':accent,
          '--tile-accent-end':theme.accentGrad ? theme.accent2 : accent,
          '--tile-wallpaper':winAccent || '#66758c',
          '--tile-bg':effect === 'hyperglass' ? hyperglassBackground(settings) : effect === 'acrylic' ? acrylicTint(settings)
            : effect === 'mica' ? 'rgba(10, 10, 15, 0.10)' : themeBackgroundColor(theme),
          '--tile-glass-blur':`${hyperglassFrostOf(settings) / 20}px`,
          '--tile-image':effect === 'off' ? themeBgImage(theme, rgbTriplet(accent)) : 'none',
          '--tile-cover-opacity':settings.coverEffect === 'acrylic' ? 1 - coverTransparencyOf(settings) / 100 : 1,
          '--tile-tint':rgbToHex(tint.r, tint.g, tint.b),
          '--tile-tint-opacity':settings.coverTintMode === 'off' ? 0 : (settings.coverTint ?? 0),
          '--tile-radius':Math.max(2, theme.radius * 0.44) + 'px',
        }}>
          <span className="theme-preview">
            <span className="theme-preview-bar"><i/><i/><i/></span>
            <span className="theme-preview-main" data-glow={settings.accentMode !== 'off' && settings.ambientGlow !== false || undefined}>
              <span className="theme-preview-art">
                {coverUrl && <img key={coverUrl} alt="" draggable={false} src={coverUrl} onError={event => { event.currentTarget.hidden = true; }}/>}
              </span>
              <span className="theme-preview-title"/>
              <span className="theme-preview-progress"/>
            </span>
            <span className="theme-preview-library"><i/><i/><i/></span>
          </span>
        </span>
        <span className="theme-tile-label">{label}</span>
      </button>
      {onRename && <button type="button" className="theme-rename" aria-label={renameTitle} onClick={onRename}>
        <MotionIcon name="settings/theme-rename" size={11}/>
      </button>}
      {onDelete && <button type="button" className="theme-delete" aria-label={deleteTitle} onClick={onDelete}>
        <MotionIcon name="settings/theme-delete" size={9}/>
      </button>}
    </div>
  );
}

export { ColorPad, ColorField, ThRow, ThemeTile }
