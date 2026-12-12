import { clampNum } from '../numbers.js'

/* ── accent presets ──────────────────────────────────────────────────────── */
/* Пять быстрых образцов. Остались как «шорткаты» внутри полного пикера
   цвета: сам акцент давно произвольный, а эти — то, что хочется достать в
   одно нажатие. Хранятся как rgb, потому что приходят в appAccent напрямую. */
const ACCENT_PRESETS = {
  default:  { r: 178, g: 178, b: 178 },
  lavender: { r: 155, g: 125, b: 255 },
  mint:     { r: 130, g: 220, b: 195 },
  rose:     { r: 255, g: 145, b: 175 },
  amber:    { r: 255, g: 178, b: 100 },
};

/* ── тема: разбор цвета ────────────────────────────────────────────────────
   Пикер рисует квадрат насыщенности×светлоты и полосу оттенка, то есть
   думает в HSV, а фон собирается в градиент из тех же чисел и уходит в CSS
   строкой. Поэтому конвертации живут здесь, модулем, а не внутри
   компонента настроек: ими пользуются и пикер, и пресеты, и экспорт. */

const windowEffectOf = value => ['mica', 'acrylic', 'hyperglass'].includes(value) ? value : 'off';
const acrylicValue = (value, min, max, fallback) =>
  Number.isFinite(value) ? clampNum(value, min, max) : fallback;
const MAX_ACRYLIC_TRANSPARENCY = 60;
const acrylicTransparencyOf = settings => acrylicValue(settings.acrylicTransparency, 0, MAX_ACRYLIC_TRANSPARENCY, 45);
const coverTransparencyOf = settings => acrylicValue(settings.coverTransparency, 0, MAX_ACRYLIC_TRANSPARENCY, 35);
const hyperglassFrostOf = settings => Math.round(acrylicValue(settings.hyperglassFrost, 0, 100, 35));
const hyperglassTintOf = settings => acrylicValue(settings.hyperglassTint, 0, 100, 54);
const hyperglassBackground = settings => `rgb(17 17 22 / ${(25 + 0.65 * hyperglassTintOf(settings)) / 100})`;
function acrylicTint(settings) {
  return `rgb(17 17 22 / ${1 - acrylicTransparencyOf(settings) / 100})`;
}

const rgbToHex = (r, g, b) => '#' + [r, g, b]
  .map(v => clampNum(Math.round(v), 0, 255).toString(16).padStart(2, '0')).join('');

function hexToRgb(h) {
  const s = String(h || '').trim().replace(/^#/, '');
  const full = s.length === 3 ? s[0] + s[0] + s[1] + s[1] + s[2] + s[2] : s;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  const n = parseInt(full, 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}
/* мусорный hex из старого settings.json не должен ронять тему: подставляем
   запасной цвет и едем дальше */
const hexOr = (h, fallback) => (hexToRgb(h) ? h : fallback);

function rgbToHsv(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), d = mx - mn;
  let h = 0;
  if (d) {
    if (mx === r)      h = ((g - b) / d) % 6;
    else if (mx === g) h = (b - r) / d + 2;
    else               h = (r - g) / d + 4;
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: mx ? (d / mx) * 100 : 0, v: mx * 100 };
}

function hsvToRgb(h, s, v) {
  h = ((h % 360) + 360) % 360;
  s = clampNum(s, 0, 100) / 100;
  v = clampNum(v, 0, 100) / 100;
  const c = v * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = v - c;
  const t = h < 60  ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x]
          : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return { r: Math.round((t[0] + m) * 255), g: Math.round((t[1] + m) * 255), b: Math.round((t[2] + m) * 255) };
}

const hexToHsv = h => { const c = hexToRgb(h) || { r: 178, g: 178, b: 178 }; return rgbToHsv(c.r, c.g, c.b); };

function mixHex(a, b, amount = 0.5) {
  const ca = hexToRgb(a) || hexToRgb(THEME_DEFAULT.bgColor);
  const cb = hexToRgb(b) || ca;
  return rgbToHex(ca.r + (cb.r - ca.r) * amount,
    ca.g + (cb.g - ca.g) * amount, ca.b + (cb.b - ca.b) * amount);
}

/* Случайный цвет для «удиви меня». Оттенок берём целиком, а насыщенность и
   светлоту — из узких «вкусных» диапазонов: если крутить все три свободно,
   половина розырков выходит грязно-жёлтой или почти чёрной, и результат
   выглядит как поломка, а не как сюрприз. */
function randomVividHex() {
  const c = hsvToRgb(Math.random() * 360, 58 + Math.random() * 34, 72 + Math.random() * 24);
  return rgbToHex(c.r, c.g, c.b);
}
/* тёмный фон в том же настроении — hue слегка сдвинут, светлота убита */
function randomDeepHex() {
  const c = hsvToRgb(Math.random() * 360, 34 + Math.random() * 40, 7 + Math.random() * 10);
  return rgbToHex(c.r, c.g, c.b);
}

/* ── тема ──────────────────────────────────────────────────────────────────
   Настройка целиком: акцент, фон, свечение, форма, зерно. Раньше «оформление»
   умело только переключить пять заранее заданных цветов и режим «от
   обложки» — то есть покрасить интерфейс можно было ровно пятью способами. */

const THEME_BG_MODES = ['default', 'color', 'gradient', 'cover'];

const THEME_DEFAULT = {
  accent:      '#b2b2b2',
  accent2:     '#9b7dff',
  accentGrad:  false,        /* линия у верхнего края: accent → accent2 */
  bgMode:      'default',
  surfaceStyle:'cards',
  bgColor:     '#07070a',
  bgColor2:    '#1b1030',
  bgAngle:     145,
  radius:      12,           /* скругление окна и карточек, px */
  preset:      null,
};

const THEME_PRESETS = [
  { id:'default', label:'theme_standard', v:{ bgMode:'default', surfaceStyle:'flat' }, fx:{ accentMode:'off' } },
  /* Фон под обложку. Зерно здесь выключено намеренно: шум поверх
     плавно ползущего градиента превращается в песочницу — он не
     перерисовывается вместе с ним, и при смене трека фон едет, а зерно
     остаётся на месте, и глаз это видит. */
  { id:'cover', label:'theme_cover', v:{
    accent:'#7cf7ff', bgMode:'cover', radius:20 } },
  /* Пресет Mica также тонирует обложки в цвет акцента Windows. */
  { id:'mica', label:'theme_material', v:{
    bgMode:'default' }, fx:{
    windowEffect:'mica', coverTintMode:'accent',
    /* сила — как у дефолта: если у человека тонировка была выключена в ноль,
       набор иначе выглядел бы «включил и ничего не произошло». Это пресет,
       он и тему сбрасывает к своим значениям — так же и здесь. */
    coverTint: 0.45 } },
  { id:'acrylic', label:'Acrylic', v:{ bgMode:'default' },
    fx:{ windowEffect:'acrylic', coverEffect:'acrylic', coverTransparency:40 } },
];

const THEME_DEFAULTS_VERSION = 2;
function defaultTheme() {
  const p = THEME_PRESETS.find(x => x.id === 'cover');
  return cleanTheme({ ...THEME_DEFAULT, ...(p ? p.v : null) });
}

/* Число из settings.json: мусор, строки и NaN заменяем дефолтом и зажимаем
   в диапазон. Всё, что приходит с диска, проходит через это — иначе один
   битое числовое значение уносил в invalid всё, что на нём висит. */
const numOr = (v, d, a, b) => (Number.isFinite(+v) ? clampNum(+v, a, b) : d);

function cleanTheme(raw, userThemes = []) {
  const t = { ...THEME_DEFAULT, ...(raw && typeof raw === 'object' ? raw : {}) };
  t.accent      = hexOr(t.accent, THEME_DEFAULT.accent);
  t.accent2     = hexOr(t.accent2, t.accent);
  t.accentGrad  = !!t.accentGrad;
  t.bgMode      = THEME_BG_MODES.includes(t.bgMode) ? t.bgMode : 'default';
  t.surfaceStyle = t.surfaceStyle === 'flat' ? 'flat' : 'cards';
  t.bgColor     = hexOr(t.bgColor, THEME_DEFAULT.bgColor);
  t.bgColor2    = hexOr(t.bgColor2, THEME_DEFAULT.bgColor2);
  t.bgAngle     = Math.round(numOr(t.bgAngle, THEME_DEFAULT.bgAngle, 0, 360));
  t.radius       = Math.round(numOr(t.radius, THEME_DEFAULT.radius, 0, 28));
  /* пресет держим только если он ещё существует — иначе в сетке не горит
     ни одна карточка, а тема вполне может быть применена */
  if (t.preset === 'old') t.preset = 'default';
  if (t.preset === 'default') t.surfaceStyle = 'flat';
  if (!THEME_PRESETS.some(p => p.id === t.preset)
    && !(Array.isArray(userThemes) && userThemes.some(p => p?.id === t.preset))) t.preset = null;
  return t;
}

function themeAccent(settings, accentRGB) {
  if (settings.accentMode === 'cover' && accentRGB) {
    // boost too-dark colors so var(--accent) text stays readable
    let { r, g, b } = accentRGB;
    const lum = (r + g + b) / 3;
    if (lum < 110) {
      const k = 110 / Math.max(1, lum);
      r = Math.min(255, Math.round(r * k));
      g = Math.min(255, Math.round(g * k));
      b = Math.min(255, Math.round(b * k));
    }
    return { r, g, b };
  }
  if (settings.accentMode === 'color') {
    /* произвольный цвет из темы, а не один из пяти образцов. Раньше здесь
       стояло `ACCENT_PRESETS[settings.accentPreset]` — те самые пять */
    return hexToRgb(cleanTheme(settings.theme).accent) || ACCENT_PRESETS.default;
  }
  return ACCENT_PRESETS.default;
}

function themeCoverTint(settings, accentRGB, winAccent) {
  let c;
  if (settings.coverTintMode === 'color') {
    c = hexToRgb(settings.coverTintColor || '#000000') || { r: 0, g: 0, b: 0 };
  } else if (settings.coverTintMode === 'accent') {
    /* системный акцент: оттенок и насыщенность берутся как есть — под
       `mix-blend-mode: color` яркость всё равно остаётся у обложки, а
       подкручивать системный цвет значило бы врать про «цвет Windows».
       пока цвет не пришёл, нейтральный серый: чёрный дал бы на первом
       кадре рывок в десатурацию */
    c = hexToRgb(winAccent || '') || { r: 178, g: 178, b: 178 };
  } else if (accentRGB) {
    const hsv = rgbToHsv(accentRGB.r, accentRGB.g, accentRGB.b);
    c = hsvToRgb(hsv.h, hsv.s < 10 ? hsv.s : 82, 55);
  } else {
    /* трека нет — тонировать нечем: нейтральный серый даёт мягкую
       десатурацию вместо чужого цвета */
    c = { r: 178, g: 178, b: 178 };
  }
  return c;
}

function themeBackgroundColor(theme) {
  return theme.bgMode === 'default' ? THEME_DEFAULT.bgColor : theme.bgColor;
}

function applyThemePreset(settings, { id, v, fx }) {
  const next = {
    ...settings,
    ...fx,
    windowEffect: fx?.windowEffect ?? 'off',
    theme: cleanTheme({ ...THEME_DEFAULT, ...v, preset: id }, settings.userThemes),
  };
  if (next.windowEffect !== 'off') next.accentMode = 'off';
  else if (v.bgMode === 'cover') next.accentMode = 'cover';
  return next;
}

/* Свои темы. Живут рядом с theme в settings.userThemes — по тем же воротам,
   что всё остальное: не массив, не строки, а {id, name, v}. Идентификатор
   выдаёт счётчик + время, а не Math.random: при двух сохранениях подряд
   случайные id почти не могут совпасть, но «почти» здесь означает
   перетирание чужой темы, а стоимость проверки нулевая. */
const MAX_USER_THEMES = 24;
function newThemeId() {
  return 'u' + Date.now().toString(36) + Math.floor(Math.random() * 1e4).toString(36);
}
function cleanUserThemes(arr) {
  if (!Array.isArray(arr)) return [];
  const seen = new Set();
  const out = [];
  for (const raw of arr) {
    if (!raw || typeof raw !== 'object' || out.length >= MAX_USER_THEMES) continue;
    const id = typeof raw.id === 'string' && raw.id && !seen.has(raw.id) ? raw.id : newThemeId();
    seen.add(id);
    const name = String(raw.name ?? '').slice(0, 24);
    out.push({ id, name, v: cleanTheme(raw.v) });
  }
  return out;
}

/* Фон оболочки → строка CSS. Пишется в --bg-image и рисуется поверх
   --bg-цвета, поэтому режим «цвет» и режим по умолчанию дают 'none'.

   `rgb` — подстановка для превью плитки. В самом окне его не передают, и
   тогда в градиент попадает `var(--accent-rgb)`, то есть ЖИВОЕ значение:
   оно обновляется лерпом акцента, и фон едет за обложкой сам, без
   отдельной анимации. Именно поэтому фон «под обложку» плавный: он не
   перерисовывается по своему таймеру, а просто переиспользует тот же
   цвет, что и всё остальное свечение. */
function themeBgImage(t, rgb) {
  if (t.bgMode === 'cover') {
    /* Два пятна от одного цвета, а не одно: с одним пятном тёмный фон
       читался бы как просто затемнение, а не как «обложка светится». */
    return `radial-gradient(130% 100% at 18% 0%, rgba(${rgb || 'var(--accent-rgb)'},0.28) 0%, transparent 62%),`
         + `radial-gradient(100% 85% at 86% 100%, rgba(${rgb || 'var(--accent-rgb)'},0.17) 0%, transparent 60%)`;
  }
  return t.bgMode === 'gradient'
    ? `linear-gradient(${t.bgAngle}deg, ${t.bgColor}, ${t.bgColor2})`
    : 'none';
}
/* «r, g, b» для подстановки в превью: там живого --accent-rgb нет, и под
   него подставлялся бы глобальный акцент, из-за чего все плитки с этим
   режимом показывали бы один и тот же фон */
const rgbTriplet = hex => {
  const c = hexToRgb(hex) || { r: 0, g: 0, b: 0 };
  return `${c.r}, ${c.g}, ${c.b}`;
};

/* Имя своей темы по оттенку акцента. Автоматическое, потому что спрашивать
   имя перед сохранением — лишний шаг, а «Тема 1 / Тема 2» ни о чём не
   говорит. Оттенок — самый узнаваемый признак цвета, по нему список
   читается. */
const HUE_NAMES = {
  ru: ['Красный', 'Оранжевый', 'Янтарный', 'Лаймовый', 'Зелёный', 'Изумрудный',
       'Бирюзовый', 'Голубой', 'Синий', 'Индиго', 'Фиолетовый', 'Пурпурный', 'Розовый'],
  en: ['Red', 'Orange', 'Amber', 'Lime', 'Green', 'Emerald',
       'Teal', 'Sky', 'Blue', 'Indigo', 'Violet', 'Purple', 'Pink'],
};
function themeHueName(accent, lang) {
  const en = lang === 'en';
  const names = en ? HUE_NAMES.en : HUE_NAMES.ru;
  const { h, s, v } = hexToHsv(accent);
  /* Бледный и тёмный акцент называем иначе: серый «Голубой» вводит в
     заблуждение сильнее, чем нейтральное «Пепел». */
  if (v < 22) return en ? 'Charcoal' : 'Уголь';
  if (s < 18) return en ? 'Ash' : 'Пепел';
  return names[Math.round(h / 360 * names.length) % names.length];
}

export {
  ACCENT_PRESETS, windowEffectOf, MAX_ACRYLIC_TRANSPARENCY, acrylicTransparencyOf,
  coverTransparencyOf, hyperglassFrostOf, hyperglassTintOf, hyperglassBackground,
  acrylicTint, rgbToHex, hexToRgb, hexOr, hsvToRgb, hexToHsv, mixHex, randomVividHex,
  randomDeepHex, THEME_DEFAULT, THEME_PRESETS, THEME_DEFAULTS_VERSION, defaultTheme,
  cleanTheme, themeAccent, themeCoverTint, themeBackgroundColor, applyThemePreset,
  MAX_USER_THEMES, newThemeId, cleanUserThemes, themeBgImage, rgbTriplet, themeHueName,
}
