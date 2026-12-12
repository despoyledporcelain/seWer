import React, { useState, useEffect, useLayoutEffect, useRef, useCallback, useMemo, useDeferredValue, useId, useReducer, useSyncExternalStore } from 'react'
/* createPortal шёл через глобальный ReactDOM из cdn-скрипта; в es-модуле
   глобала нет, поэтому импортируем точечно. Правка в PATCHES — замена
   ReactDOM.createPortal на createPortal. */
import { createPortal, flushSync } from 'react-dom'
import acrylicReleaseNotes from '../release-notes/v1.2.8.txt?raw'
import { ReleaseHistory } from './features/updates/release-history.jsx'
import { Discovery, DiscoveryIcon } from './features/discovery/discovery.jsx'
import { buildDiscoveryQueue, discoverySeeds } from './features/discovery/discovery-queue.js'
import { motion, AnimatePresence, LayoutGroup, Reorder, useSpring, useMotionValue, useTransform } from 'framer-motion'
import { EqContour, createEqContourModel } from './features/effects/eq-contour.jsx'
import { createSpatialEffect, SPATIAL_PRESETS, spatialPosition, spatialPresetOf, spatialSettings, updateSpatialSettings } from './playback/spatial-audio.js'
import { SpatialStage } from './features/effects/spatial-stage.jsx'
import { crossfadeBoltEnvelope, crossfadeBoltPath, crossfadeBoltBranches } from './features/settings/crossfade-preview-motion.js'
import './features/effects/equalizer.css'
/* ⚠️ hls.js и gsap грузятся ЛЕНИВО, а не в шапке модуля. Оба нужны не на
   старте: hls — только когда включаем SC-трек (и только для hls-стримов),
   gsap — на первом hero-перелёте и на входе в плеер. Статический импорт
   тащил их в стартовый чанк: ~1.2 МБ разбиралось и исполнялось ДО первого
   кадра, на старте, где они не нужны. Теперь каждый — свой чанк, который
   приезжает по динамическому import() ровно в момент первой нужды и дальше
   живёт в памяти (модули кэшируются) — туда-обратно через границу IPC тут
   ничего не ходит, это тот же webview.
   Контракт: loader возвращает модуль целиком, потребитель берёт .default. */
let _hlsPromise = null;
let _gsapPromise = null;
const loadHls = () => (_hlsPromise ||= import('hls.js/light').then(m => m.default));
const loadGsap = () => (_gsapPromise ||= import('gsap').then(m => m.default));
/* этот модуль ставит window.electronAPI surface; импорт идёт первым, чтобы
   фасад существовал до того, как App смонтируется (bridge ставит его на импорте) */
import './bridge.js'
import { fileSrc } from './bridge.js'
import { authenticateSoundCloud, soundCloudLikesError } from './soundcloud/soundcloud-login.js'
import { useAppUpdate } from './features/updates/use-app-update.js'
import { createSettingsWriter } from './shell/settings-writer.js'
import { createLyricLine, lyricTimeline, watchLyricPosition } from './features/lyrics/lyric-clock.js'
import { createTrackArtwork, TrackArtworkContext, useTrackCover } from './shared/tracks/track-artwork.js'
/* порядок перемешивания: перестановка + курсор в одном месте (src/playback/shuffle.js) */
import { Shuffle } from './playback/shuffle.js'
import { discordSnapshot, updateDiscordPlayback } from './shell/discord-presence.js'
import { CROSSFADE_MAX, CROSSFADE_PRESETS, crossfadeSettings, cleanCrossfadeSettings,
  crossfadeDuration, crossfadeIntroPosition, crossfadeCurvePoints, mixCurvePoints,
  mediaDuration, rotateDecks, CrossfadeEnvelope, waitForDeck } from './playback/crossfade.js'
import { sliderFraction, sliderValue, pointerFraction } from './shared/ui/slider.js'
import { Disclosure, DisclosureLayout } from './shared/ui/disclosure.jsx'
import { MiniPlayer } from './features/player/mini-player.jsx'
import { PlaybackQueue, QueueIcon, QueueToggle } from './features/queue/playback-queue.jsx'
import { moveQueueItem, moveQueuedTrack, queueSource, queueTrackKey } from './playback/playback-queue.js'
import { useSoundCloudWaveform } from './soundcloud/use-soundcloud-waveform.js'
import { lyricsListFlight } from './features/lyrics/lyrics-transition.js'
import { prepareLyricWords, lyricWordProgress } from './features/lyrics/lyrics-words.js'
import { cleanLyricsPresentation, DEFAULT_LYRICS_PRESENTATION, isLyricsFullscreenShortcut,
  LYRICS_EFFECTS, LYRICS_SIZE } from './features/lyrics/lyrics-presentation.js'
import { checkSoundCloudFollowing } from './soundcloud/soundcloud-followings.js'
import { addListeningHistory, cleanListeningHistory, historyTrackKey } from './features/history/listening-history.js'
import { useListeningHistory } from './features/history/use-listening-history.js'
import { ListeningHistory } from './features/history/listening-history.jsx'
import { ListeningParty, partyLabels } from './features/party/listening-party.jsx'
import { PartyPlayerLayout } from './features/player/party-player-layout.jsx'
import { PARTY_PLAYER_EASE, sharedCoverFlightFrames, takePartyCoverMotion } from './shared/motion/party-player-motion.js'
import { PlayerLibraryShell } from './features/player/player-library-shell.jsx'
import { PlayerSidebarResizer } from './features/player/player-sidebar-resizer.jsx'
import { AboutEmblem } from './features/settings/about-emblem.jsx'
import './features/player/player.css'
import './features/player/player-classic.css'
import './features/player/player-full-cover.css'
import { initialPartyState, partyReducer, sharedPartyTrack } from './features/party/listening-party.js'
import { PartyClient } from './features/party/party-client.js'
import { withScArtwork, resolvePartyArtwork } from './features/party/party-artwork.js'
import { waitForPartyAudio } from './features/party/party-audio.js'
import { createNavigationOwner, createToastOwner, createFeedbackMotion, isFineHover } from './shared/motion/motion-lifecycle.js'
import { bindTopbarIconHover } from './shared/motion/topbar-icon-motion.js'
import { bindTopbarDock } from './shell/topbar-dock.js'
import MotionIcon from './shared/ui/motion-icon.jsx'
import { INTERFACE_FONTS, INTERFACE_FONT_SIZE, importInterfaceFont, interfaceFontSize,
  useInterfaceFont, useInterfaceFontSize } from './shared/theme/interface-font.js'
import { SettingsNavIcon } from './features/settings/settings-nav-icon.jsx'
import { useSuccessFeedback } from './shared/motion/use-motion-feedback.js'
import { useReducedMotion } from './shared/motion/use-motion-preference.js'
import { appReducedMotionNow, setAppReducedMotion, reducedMotionNow, subscribeReducedMotion, animateHeroFlight } from './shared/motion/motion-preference.js'


/* Chromium can switch to :focus-visible even when Tab's default action is cancelled. */
function blockTab(event) {
  const root = document.documentElement;
  if (event.key === 'Tab') {
    event.preventDefault();
    event.stopImmediatePropagation();
    root.toggleAttribute('data-tab-blocked', true);
  } else if (event.type === 'keydown' && !['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) {
    root.removeAttribute('data-tab-blocked');
  }
}
window.addEventListener('keydown', blockTab, true);
window.addEventListener('keyup', blockTab, true);
window.addEventListener('pointerdown', () => document.documentElement.removeAttribute('data-tab-blocked'), true);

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

const clampNum = (v, a, b) => (v < a ? a : v > b ? b : v);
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

/* ── lyrics sources ───────────────────────────────────────────────────────── */
/* порядок в settings.lyricsSources — это порядок поиска, сверху вниз.
   synced: true — источник умеет отдавать текст с таймкодами (строка
   подсвечивается по позиции воспроизведения).
   musixmatch сюда не внесён намеренно: поиск у него требует apikey или
   сессионный токен, без них он молча вернул бы 401 на каждый трек */
const LYRICS_SOURCES = [
  { id: 'lrclib', label: 'LRCLib', synced: true  },
  { id: 'genius', label: 'Genius', synced: false },
];
const LYRICS_SOURCE_IDS = LYRICS_SOURCES.map(s => s.id);
/* массив в настройках = включённые источники в порядке приоритета.
   не-массив (поле ещё не было в файле настроек) → все включены по умолчанию;
   массив остаётся как есть, иначе выключенный источник снова «включался» бы */
function cleanLyricsSources(arr) {
  if (!Array.isArray(arr)) return LYRICS_SOURCE_IDS.slice();
  return [...new Set(arr.filter(id => LYRICS_SOURCE_IDS.includes(id)))];
}

/* значения RPC-настроек. мусор из settings.json (или значения из будущей
   версии) раньше уезжали в main как есть: 'Progress' не совпадал ни с одним
   чипом в ui и в main проваливался в ветку 'elapsed' молча, без ошибки */
const DISCORD_TS    = ['progress', 'elapsed', 'none'];
const DISCORD_PAUSE = ['show', 'hide'];
function cleanDiscordSettings(s) {
  s.discordRpc        = s.discordRpc   !== false;
  s.discordCover      = s.discordCover !== false;
  s.discordTimestamp  = DISCORD_TS.includes(s.discordTimestamp)    ? s.discordTimestamp    : 'progress';
  s.discordPause      = DISCORD_PAUSE.includes(s.discordPause)     ? s.discordPause        : 'show';
  return s;
}

/* Локальные переименования sc-треков. мусор из старого/битого settings.json
   (не-объект, пустые значения, не-строки) выкидываем: иначе в SC_TITLES
   попадёт id → undefined и трек останется без названия */
function cleanScTitles(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k in raw) {
    const v = raw[k];
    if (typeof v === 'string' && v.trim()) out[k] = v.trim();
  }
  return out;
}

/* Один вариант текста: сам текст + источник, которым он найден. Источников
   два, и оба могут дать текст на один трек — тогда в кеше лежат оба, чтобы
   переключаться между ними можно было и после перезапуска, а не только пока
   они оба в памяти. Валидатор общий с чтением настроек: settings.json
   возвращается в программу и правится руками не реже, чем пишется. */
function cleanLyricsVariant(v) {
  if (!v || !Array.isArray(v.lines)) return null;
  const lines = v.lines.filter(l => l && typeof l.text === 'string');
  if (!lines.length) return null;
  return {
    lines,
    synced: !!v.synced,
    source: typeof v.source === 'string' ? v.source : '',
  };
}

/* Кеш найденного текста и ручные пары из карандаша — та же история, что у
   scTitles: битый или очень старый settings.json не должен приносить ни
   падений в рендере, ни записей, по которым нечего искать.
   Запись кеша без единой строки бесполезна — её выбрасываем. */
function cleanLyricsCache(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k in raw) {
    const e = raw[k];
    if (!e || typeof e !== 'object') continue;
    /* старая запись писалась «плоско» (lines/synced/source без alts) —
       заворачиваем её в единственный вариант, чтобы форма в файле была
       одна и читающий код не разбирал два случая */
    const list = Array.isArray(e.alts) ? e.alts : [e];
    const alts = list.map(cleanLyricsVariant).filter(Boolean);
    if (!alts.length) continue;
    out[k] = { alts, at: Number(e.at) || 0, misses: Array.isArray(e.misses) ? cleanLyricsSources(e.misses) : [] };
  }
  return out;
}
function cleanLyricsQueries(raw) {
  const out = {};
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return out;
  for (const k in raw) {
    const e = raw[k];
    const title = typeof e?.title === 'string' ? e.title.trim() : '';
    if (!title) continue;                 /* без названия искать нечего */
    out[k] = { artist: typeof e.artist === 'string' ? e.artist.trim() : '', title };
  }
  return out;
}

/* ── lyrics fetching ──────────────────────────────────────────────────────── */
function cleanTrackName(value) {
  return String(value || '').normalize('NFKC')
    .replace(/[\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F]/gu, '')
    .replace(/\p{Cf}/gu, '')
    .replace(/\s+(?:#[\p{L}\p{N}_]+)+(?=\s|$)/gu, ' ')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .replace(/^[^\p{L}\p{N}@([]+|[^\p{L}\p{N}\p{M})\]!?'’]+$/gu, '')
    .trim();
}

/* [00:12.34] / [01:02.5] → секунды */
function parseLrcStamp(mm) {
  const m = /^(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?$/.exec(mm);
  if (!m) return null;
  return Number(m[1]) * 60 + Number(m[2]) + (m[3] ? Number('0.' + m[3]) : 0);
}

/* LRC → строки. на строке бывает несколько тегов ([00:10][01:20] chorus).
   меты вида [ar:…] выкидываем, метки секций ([Verse], [Chorus 2]) — идут
   без времени и рендерятся разделителями.
   порядок строк НЕ сортируем: в LRC он уже правильный, а сортировка
   закинула бы все метки секций в конец */
function parseLrc(text) {
  const out = [];
  for (const raw of String(text || '').split(/\r?\n/)) {
    const stamps = [];
    let rest = raw;
    for (;;) {
      const m = /^\s*\[([^\]]*)\]/.exec(rest);
      if (!m) break;
      const t = parseLrcStamp(m[1]);
      /* не таймкод — значит это сама метка секции ([Chorus], [Verse 2]).
         её нельзя срезать: строка останется пустой и потеряется.
         срезаем только то, что действительно распарсилось как время */
      if (t === null) break;
      stamps.push(t);
      rest = rest.slice(m[0].length);
    }
    const line = rest.trim();
    if (!line) continue;
    if (/^\[(ar|ti|al|au|by|length|offset|re|ve|tool|id|encoding):/i.test(line)) continue;
    if (!stamps.length) { out.push({ t: null, text: line, section: true }); continue; }
    for (const t of stamps) out.push({ t, text: line, section: false });
  }
  return out;
}

function parsePlainLyrics(text) {
  return String(text || '')
    .split(/\r?\n/)
    .map(l => l.trim())
    .filter(Boolean)
    .map(l => ({ t: null, text: l, section: /^\[.+\]$/.test(l) }));
}

const LYRICS_TRACK_SEPARATOR = /\s+[-–—]\s+/;
const LYRICS_CREDIT = /\s+(?:[([]\s*@|[([]?\s*(?:feat(?:uring)?|ft|prod(?:uced)?(?:\s+by)?|prodby|pr)(?:[.\s]+)|w\/\s*|\+\s*@?|\*\s+)/i;
const LYRICS_VERSION = /(?:\b(?:remix|rmx|rework|edit|vip|bootleg|mash[\s-]?up|nightcore|cover|mix)\s*$|^(?:sped[\s-]*up|slowed|nightcore|live(?:\s+(?:at|in|from)\b|$)|acoustic|instrumental|karaoke|demo|radio edit|extended(?: mix)?|remaster(?:ed)?)\b)/i;

function lyricsVersionTail(title) {
  const suffix = title.match(/\s*[([][^\])]*[)\]]$/)?.[0]
    || title.match(/\s+[-–—]\s+[^-–—]+$/)?.[0] || '';
  const label = suffix.replace(/^[\s[(–—-]+|[\s)\]]+$/g, '');
  return LYRICS_VERSION.test(label) ? suffix : '';
}

function lyricsTitleWithoutCredits(title) {
  for (const credit of title.matchAll(new RegExp(LYRICS_CREDIT, 'gi'))) {
    const prefix = title.slice(0, credit.index).trim();
    if (!/[([][^)\]]*$/.test(prefix)) return prefix;
  }
  return title;
}

function lyricsBaseTitle(title) {
  const base = lyricsTitleWithoutCredits(title);
  return base.slice(0, base.length - lyricsVersionTail(base).length).trim();
}

function lyricsVersion(title) {
  return geniusNorm(lyricsVersionTail(lyricsTitleWithoutCredits(title)));
}

function lyricsArtists(value) {
  const name = cleanTrackName(value);
  return [...new Set([
    name,
    name.replace(/\s*\((?:unofficial(?: \d+)?|archive)\)$/i, ''),
    ...name.split(/\s+(?:[&+×x]|feat\.?|ft\.?|with)\s+|\s*,\s*/i),
  ].filter(Boolean))];
}

function trackQueries(artist, rawTitle, allowTitleArtist, allowUploaderFallback = allowTitleArtist) {
  const title = cleanTrackName(rawTitle);
  const artists = lyricsArtists(artist);
  const pairs = [];
  const seen = new Set();
  const add = (name, trackTitle, allowOtherArtist = false) => {
    const t = cleanTrackName(trackTitle);
    const key = JSON.stringify([geniusNorm(name), geniusNorm(t)]);
    if (!geniusNorm(t) || seen.has(key)) return;
    seen.add(key);
    pairs.push({ artist: name, title: t, version: lyricsVersion(t), allowOtherArtist });
  };

  const [prefix, ...rest] = title.split(LYRICS_TRACK_SEPARATOR);
  const suffix = rest.join(' - ');
  const base = lyricsBaseTitle(title);
  if (allowTitleArtist && suffix && base !== prefix && prefix.length <= 60 && LYRICS_CREDIT.exec(' ' + suffix)?.index !== 0) {
    const artistIsSuffix = artists.some(name => geniusNorm(name) === geniusNorm(suffix));
    const [titleArtist, embeddedTitle] = artistIsSuffix ? [suffix, prefix] : [prefix, suffix];
    for (const name of lyricsArtists(titleArtist)) {
      add(name, embeddedTitle);
      add(name, lyricsBaseTitle(embeddedTitle));
    }
  }

  for (const name of artists.length ? artists : ['']) {
    add(name, title, allowUploaderFallback);
    add(name, base, allowUploaderFallback);
    if (allowTitleArtist && suffix && geniusNorm(name) === geniusNorm(prefix) + ' archive') {
      add(name, prefix);
    }
  }
  return pairs;
}

function lyricsSearchPairs(pairs) {
  const variants = [];
  const seen = new Set();
  for (const { artist, title } of pairs) {
    const [artistLatin = artist, alternateArtist = artistLatin] = latinVariants(artist);
    const [titleLatin = title, alternateTitle = titleLatin] = latinVariants(title);
    for (const pair of [
      [artist, title], [artistLatin, titleLatin], [alternateArtist, alternateTitle],
      [artistLatin, title], [artist, titleLatin],
    ]) {
      const query = pair.join(' ').trim();
      if (seen.has(query)) continue;
      seen.add(query);
      variants.push(pair);
    }
  }
  return variants;
}

const CYR_LATIN = {
  'а':'a','б':'b','в':'v','г':'g','д':'d','е':'e','ё':'e','ж':'zh','з':'z',
  'и':'i','й':'i','к':'k','л':'l','м':'m','н':'n','о':'o','п':'p','р':'r',
  'с':'s','т':'t','у':'u','ф':'f','х':'kh','ц':'ts','ч':'ch','ш':'sh',
  'щ':'shch','ъ':'','ы':'y','ь':'','э':'e','ю':'yu','я':'ya',
};
/* Вторая схема отличается РОВНО ОДНИМ символом: «х» → h вместо kh.
   В официальной транслитерации — kh, но в вокале/на обложках/в базах
   LRCLib «х» пишут как h. Одной схемы на всё не хватает, а различает их
   ровно одна буква, поэтому вторая схема почти ничего не стоит.
   Проверено: «седьмоенебо» → sedmoenebo (совпадает с написанием на сайте),
   «Королевский XVII» → korolevskii XVII, «Щедрик» → shchedrik,
   «Съезд» → sezd (твёрдый знак схлопывается, как и на сайте). */
const CYR_LATIN_H = { ...CYR_LATIN, 'х':'h' };
/* ДВЕ регулярки, намеренно, а не одна с `g`:
   • `CYR_RE_G` — с `g`, только для `replace` (иначе заменяется ПЕРВЫЙ
     символ, а не все: «седьмоенебо» выходило «sедьмоенебо»);
   • `CYR_RE` — БЕЗ `g`, только для `.test()`.
   ⚠️ ровно поэтому их нельзя объединять: у регулярки с `g` состояние
   `lastIndex` переживает вызов, и `.test()` начинает через раз возвращать
   false на одной и той же строке — транслитерация молча включалась бы и
   выключалась сама. */
const CYR_RE_G = /[Ѐ-ӿ]/g;
const CYR_RE   = /[Ѐ-ӿ]/;

function translitCyr(s, map) {
  return String(s || '').replace(CYR_RE_G, ch => {
    const m = map[ch.toLowerCase()];
    return m === undefined ? ch : m;
  });
}
/* Латинские варианты строки. Пусто, если кириллицы нет — тогда строка уже
   в том виде, в каком она на сайте, и трактовка ничего не добавит. */
function latinVariants(s) {
  const src = String(s || '');
  if (!CYR_RE.test(src)) return [];
  const out = [];
  for (const v of [translitCyr(src, CYR_LATIN), translitCyr(src, CYR_LATIN_H)]) {
    if (v && v !== src && !out.includes(v)) out.push(v);
  }
  return out;
}
/* числовые сущности: genius отдаёт `&#x27;` (hex), не только `&#39;` */
const safeChar = n => (Number.isFinite(n) && n > 0 && n < 0x110000) ? String.fromCodePoint(n) : '';
function decodeEntities(s) {
  return String(s)
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g,       (_, d) => safeChar(parseInt(d, 10)))
    .replace(/&lt;/gi, '<').replace(/&gt;/gi, '>').replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'").replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&');   /* &amp; строго последним, иначе раскроет уже раскрытое */
}

/* Содержимое div начиная с позиции ПОСЛЕ его открывающего тега, конец — по
   СЧЁТЧИКУ вложенности, а не ленивым /<\/div>/.
   Именно на этом Genius и ломался: в контейнере текста лежат ВЛОЖЕННЫЕ div'ы
   (шапка «Contributors / Translations» со своей разметкой), и не-greedy
   вариант обрывался на ПЕРВОМ внутреннем </div> — и вместе с шапкой уносил
   куплет, идущий после неё. На проверенном треке это давало 11 строк вместо
   41: оставался только последний припев. */
function divInnerAt(html, openEnd) {
  const tags = /<\/?div\b[^>]*>/gi;
  tags.lastIndex = openEnd;
  let depth = 1;
  for (let t; (t = tags.exec(html)) !== null; ) {
    if (t[0][1] === '/') { if (--depth === 0) return html.slice(openEnd, t.index); }
    else depth++;
  }
  return html.slice(openEnd);
}

/* все контейнеры текста песни со страницы genius, по порядку */
function geniusLyricChunks(html) {
  const open = /<div[^>]+data-lyrics-container="true"[^>]*>/gi;
  const out = [];
  let m;
  while ((m = open.exec(html)) !== null) {
    const start = m.index + m[0].length;
    const inner = divInnerAt(html, start);
    /* прыгаем за весь матченный блок, иначе open повторно найдёт вложенный
       контейнер (или тот же самый) и зациклится */
    open.lastIndex = start + inner.length;
    out.push(inner);
  }
  return out;
}

/* вырезает блоки, помеченные data-exclude-from-selection — в Genius это
   шапка «Contributors / Translations». она лежит В ТОМ ЖЕ контейнере, что и
   текст песни, поэтому считаем вложенность, а не режем по первому </div> */
function stripExcluded(html) {
  let out = html;
  for (let guard = 0; guard < 50; guard++) {
    const m = /<div[^>]*\sdata-exclude-from-selection="true"[^>]*>/i.exec(out);
    if (!m) return out;
    const start = m.index + m[0].length;
    const inner = divInnerAt(out, start);
    out = out.slice(0, m.index) + out.slice(start + inner.length + 6);
  }
  return out;
}

function geniusNorm(value) {
  return String(value || '').normalize('NFKD').toLowerCase()
    .replace(/ё/g, 'е').replace(/[\u0300-\u036f]/g, '').replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}\p{M}]+/gu, ' ').trim();
}

function lyricsNameForms(value) {
  return new Set([value, ...latinVariants(value)].map(geniusNorm).filter(Boolean));
}

function lyricsMatch(pairs, title, artist) {
  const candidateTitle = cleanTrackName(title);
  const candidateBase = lyricsBaseTitle(candidateTitle);
  const candidateForms = lyricsNameForms(candidateTitle);
  const candidateBaseForms = lyricsNameForms(candidateBase);
  const candidateArtists = new Set(lyricsArtists(artist).flatMap(name => [...lyricsNameForms(name)]));
  const version = lyricsVersion(candidateTitle);
  let best = null;
  for (const [index, pair] of pairs.entries()) {
    const titleForms = [...lyricsNameForms(pair.title)];
    const exactTitle = titleForms.some(form => candidateForms.has(form));
    const artistMatch = [...lyricsNameForms(pair.artist)].some(form => candidateArtists.has(form));
    if (!exactTitle && !(artistMatch && titleForms.some(form => candidateBaseForms.has(form)))) continue;
    if (pair.artist && !artistMatch &&
        (!pair.allowOtherArtist || !exactTitle || !geniusNorm(pair.title).includes(' '))) continue;
    const score = (artistMatch ? 60 : 0) + (exactTitle ? 35 : 20) - Math.min(index, 14);
    const sameVersion = pair.version === version;
    if (!best || score > best.score) best = { score, artistMatch, sameVersion, version };
  }
  return best;
}

const LYRICS_BUDGET_MS = 9000;

async function netGet(url, headers, deadline) {
  if (Date.now() >= deadline) throw new Error('budget');
  let timer;
  try {
    const res = await Promise.race([
      window.electronAPI.netFetch(url, headers),
      new Promise((_, reject) => {
        timer = setTimeout(() => reject(new Error('budget')), Math.max(0, deadline - Date.now()));
      }),
    ]);
    if (!res || res.error) throw new Error(res?.error || 'net_error');
    return res;
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLrclib(pairs, duration, deadline) {
  const headers = { 'Lrclib-Client': 'seWer Tauri (https://github.com/despoyledporcelain/sewer-tauri)' };
  const variants = lyricsSearchPairs(pairs);
  const [artist, title] = variants[0];
  const searches = variants.filter(([name]) => name)
    .map(([name, trackTitle]) => ({ track_name: trackTitle, artist_name: name }));
  for (const trackTitle of new Set(pairs.flatMap(pair => [pair.title, ...latinVariants(pair.title)]))) {
    searches.push({ track_name: trackTitle });
  }
  // Keep a title-only search in reach when the SoundCloud artist is an uploader.
  const broad = searches.findIndex(params => !params.artist_name);
  if (broad > 3) searches.splice(3, 0, ...searches.splice(broad, 2));
  const requests = searches.slice(0, 7)
    .map(params => 'search?' + new URLSearchParams(params));
  if (artist && duration >= 1 && duration <= 3600) {
    requests.unshift('get?' + new URLSearchParams({
      artist_name: artist, track_name: title, duration: String(Math.round(duration)),
    }));
  }

  const expectedVersion = pairs[0].version;
  let best = null;
  let failure = null;
  for (const request of requests) {
    if (Date.now() >= deadline) { failure = new Error('budget'); break; }
    let records;
    try {
      const response = await netGet('https://lrclib.net/api/' + request, headers, Math.min(deadline, Date.now() + 2200));
      if (response.status === 429 || response.status === 503) {
        failure = new Error('HTTP ' + response.status);
        break;
      }
      if (response.status === 404) continue;
      if (response.status !== 200) throw new Error('HTTP ' + response.status);
      records = JSON.parse(response.body);
    } catch (error) {
      failure = error;
      continue;
    }

    for (const record of Array.isArray(records) ? records : [records]) {
      if (!record || record.instrumental) continue;
      const match = lyricsMatch(pairs, record.trackName || record.name, record.artistName);
      if (!match) continue;
      const delta = duration > 0 && Number(record.duration) > 0
        ? Math.abs(Number(record.duration) - duration) : Infinity;
      if (artist && !match.artistMatch && delta > Math.max(8, duration * 0.08)) continue;
      const timed = parseLrc(record.syncedLyrics);
      const synced = match.sameVersion && expectedVersion === match.version &&
        (match.artistMatch || !artist) && delta <= 2.5 && timed.some(line => line.t !== null);
      const lines = synced ? timed : typeof record.plainLyrics === 'string' && record.plainLyrics.trim() ? parsePlainLyrics(record.plainLyrics)
        : timed.filter(line => line.t !== null || /^\[.+\]$/.test(line.text))
          .map(line => ({ ...line, t: null }));
      if (!lines.length) continue;
      const rank = match.score + (synced ? 18 : 0) + Math.max(0, 5 - delta);
      if (!best || rank > best.rank) best = { rank, result: { lines, synced } };
    }
    if (best?.result.synced && best.rank >= 107) break;
  }
  if (best) return best.result;
  if (failure) throw failure;
  return null;
}

async function fetchGenius(pairs, deadline) {
  const queries = [...new Set(lyricsSearchPairs(pairs).map(pair => pair.join(' ').trim()))];
  const titleOnly = [...new Set(pairs.flatMap(({ title }) => [title, ...latinVariants(title)]))];
  queries.splice(3, 0, ...titleOnly.slice(0, 2));
  const candidates = new Map();
  const tried = new Set();
  let failure = null;
  const readCandidate = async (id) => {
    tried.add(id);
    try { return await fetchGeniusLyrics(id, deadline); }
    catch (error) { failure = error; return null; }
  };
  for (const query of [...new Set([...queries, ...titleOnly])].slice(0, 9)) {
    if (Date.now() >= deadline - 2000) { failure = new Error('budget'); break; }
    try {
      const response = await netGet('https://genius.com/api/search/multi?q=' + encodeURIComponent(query), undefined, deadline - 2000);
      if (response.status !== 200) throw new Error('HTTP ' + response.status);
      const sections = JSON.parse(response.body)?.response?.sections || [];
      for (const hit of sections.find(section => section.type === 'song')?.hits || []) {
        const song = hit.result;
        if (!song?.id || tried.has(song.id)) continue;
        const match = lyricsMatch(pairs, song.title, song.primary_artist_names || song.primary_artist?.name);
        if (match) candidates.set(song.id, match.score);
      }
      const top = [...candidates].sort((a, b) => b[1] - a[1])[0];
      if (top && top[1] >= 90) {
        candidates.delete(top[0]);
        const result = await readCandidate(top[0]);
        if (result) return result;
      }
    } catch (error) {
      failure = error;
      break;
    }
  }
  for (const [id] of [...candidates].sort((a, b) => b[1] - a[1]).slice(0, 3)) {
    if (Date.now() >= deadline) { failure = new Error('budget'); break; }
    const result = await readCandidate(id);
    if (result) return result;
  }
  if (failure) throw failure;
  return null;
}

async function fetchGeniusLyrics(id, deadline) {
  let failure = null;
  /* 2. страница трека — рабочий путь. genius режет текст на НЕСКОЛЬКО
     контейнеров (по секциям: [Verse] / [Chorus] / [Bridge]), между ними
     лежат пустые плейсхолдеры для мобильной вёрстки. поэтому склеиваем
     все непустые по порядку: взять первый непустой = оставить только
     первую секцию песни.
     границы контейнеров — по счётчику вложенности (divInnerAt), ленивый
     /<\/div>/ тут обрезал песню до последнего припева */
  try {
    const r = await netGet(`https://genius.com/songs/${id}`, { Accept: 'text/html,application/xhtml+xml' }, deadline);
    if (r.status === 200) {
      let txt = '';
      for (const inner of geniusLyricChunks(r.body)) {
        const chunk = decodeEntities(
          stripExcluded(inner).replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '')
        ).trim();
        if (chunk) txt += chunk + '\n';
      }
      if (txt.trim()) return { lines: parsePlainLyrics(txt), synced: false };
    } else if (r.status !== 404) throw new Error('HTTP ' + r.status);
  } catch (error) { failure = error; }

  /* 3. json — на случай если Genius вернёт lyrics в api без токена */
  try {
    const r = await netGet(`https://genius.com/api/songs/${id}`, undefined, deadline);
    if (r.status === 200) {
      const txt = JSON.parse(r.body)?.response?.song?.lyrics;
      if (txt?.trim()) return { lines: parsePlainLyrics(txt), synced: false };
    } else if (r.status !== 404) throw new Error('HTTP ' + r.status);
  } catch (error) { failure = error; }
  if (failure) throw failure;
  return null;
}

async function fetchLyrics(track, order, query, allowTitleArtist, onReport) {
  const pairs = trackQueries(query.artist, query.title, allowTitleArtist, allowTitleArtist && !track.artistReal);
  if (!pairs.length || !order.length) return { status:'empty', tried:[], pending:[] };

  const deadline = Date.now() + LYRICS_BUDGET_MS;
  const reports = new Map();
  const inflight = order.map(async id => {
    let timer;
    let report;
    try {
      const lookup = id === 'lrclib'
        ? fetchLrclib(pairs, track.duration, deadline - 100)
        : fetchGenius(pairs, deadline - 100);
      const value = await Promise.race([
        lookup,
        new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('budget')), Math.max(0, deadline - Date.now()));
        }),
      ]);
      report = value?.lines?.length
        ? { id, result:'ok', variant:{ source:id, lines:value.lines, synced:!!value.synced } }
        : { id, result:'miss' };
    } catch (error) {
      report = { id, result:'error', why:String(error?.message || error) };
    } finally {
      clearTimeout(timer);
    }
    reports.set(id, report);
    onReport?.(report);
    return report;
  });

  // Search concurrently, then use the first successful source in preference order.
  for (const request of inflight) {
    const { variant } = await request;
    if (variant) {
      const alts = order.map(id => reports.get(id)?.variant).filter(value => value && value.source !== variant.source);
      return { status:'ready', ...variant, alts:[variant, ...alts],
        tried:[...reports.values()], pending:order.filter(id => !reports.has(id)) };
    }
  }
  const tried = [...reports.values()];
  return { status:tried.every(report => report.result === 'error') ? 'error' : 'empty', tried, pending:[] };
}

function lyricsSourceStatus(state, id) {
  if (state?.status === 'ready' && state.source === id) return 'active';
  if (state?.alts?.some(alt => alt.source === id)) return 'available';
  if (state?.pending?.includes(id)) return 'searching';
  const report = state?.tried?.find(entry => entry.id === id);
  if (report?.result === 'ok') return 'found';
  if (report?.result === 'error' && report.why === 'budget') return 'timeout';
  return report?.result ?? 'unchecked';
}

/* ── кеш текста и ручной поиск ────────────────────────────────────────────── */
/* Текст ищется по сети — от 0.3 до 9 секунд, — а трек в это время уже играет.
   Поэтому найденный текст сразу ложится в settings.lyricsCache, и в
   следующий раз панель открывается с текстом без единого запроса и без
   «ищем текст…». Кеш живёт в settings.json, то есть переживает перезапуск.

   Ключа два, и они разные намеренно:
   · Ключ кеша включает запрос и длительность записи для синхронизации.
   · lyricsTrackKey — по ТРЕКУ, для ручной пары из карандаша. У локального
     трека id — это индекс скана, он съезжает при удалении любого файла,
     поэтому в ключ идёт пара artist+title, а не id. */
const normKeyPart = s => String(s || '').replace(/\s+/g, ' ').trim().toLowerCase();
function lyricsQueryKey(artist, title) {
  return normKeyPart(artist) + '\u0001' + normKeyPart(title);
}
function lyricsTrackKey(track) {
  return lyricsQueryKey(track?.artist, track?.title);
}
/* Что реально уходит в источники: ручная пара, если она закреплена за
   треком, иначе метаданные. Эти же поля предзаполняют форму поиска. */
function lyricsQueryFor(track, pinned) {
  if (pinned && normKeyPart(pinned.title)) {
    return {
      artist: String(pinned.artist || '').trim(),
      title:  String(pinned.title || '').trim(),
    };
  }
  return {
    artist: String(track?.artistReal || track?.artist || track?.uploaderUsername || '').trim(),
    title:  String(track?.title || '').trim(),
  };
}
/* Сколько текстов держим. Строка песни в объектах — это 3–5 КБ, то есть
   три сотни записей ≈ 1 МБ в settings.json. Дальше вытесняются самые
   старые: слушают всё-таки последнее, а не то, что было полгода назад. */
const LYRICS_CACHE_MAX = 300;
function putLyricsCache(cache, key, entry) {
  const next = { ...(cache || {}), [key]: entry };
  const keys = Object.keys(next);
  if (keys.length > LYRICS_CACHE_MAX) {
    keys.sort((a, b) => (next[a]?.at || 0) - (next[b]?.at || 0));
    for (const k of keys.slice(0, keys.length - LYRICS_CACHE_MAX)) delete next[k];
  }
  return next;
}

/* ── live accent ─────────────────────────────────────────────────────────── */
/* актуальное анимируемое значение акцента: App лерпит его покадрово,
   canvas-компоненты подписываются и перерисовываются в такт */
const LIVE_ACCENT = { r: 178, g: 178, b: 178 };
/* гейт свечений (настройка «Акцент и свечение» → Выкл): App переключает,
   canvas-компоненты читают при каждой перерисовке */
const LIVE_GLOW = { on: true };
const _accentSubs = new Set();
function onAccentChange(fn) {
  _accentSubs.add(fn);
  return () => _accentSubs.delete(fn);
}

/* ── color extraction ────────────────────────────────────────────────────── */
const _accentCache = new Map();
function extractAccentColor(url) {
  if (!url) return Promise.resolve(null);
  // Встроенная обложка целиком находится в строке data URL.
  const cacheable = !/^data:/i.test(url);
  if (cacheable && _accentCache.has(url)) return Promise.resolve(_accentCache.get(url));
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let done = false;
    const finish = val => {
      if (done) return;
      done = true;
      if (cacheable) {
        _accentCache.set(url, val);
        if (_accentCache.size > 128) _accentCache.delete(_accentCache.keys().next().value);
      }
      resolve(val);
    };
    img.onload = () => {
      try {
        const W = 32, H = 32;
        const canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, W, H);
        const { data } = ctx.getImageData(0, 0, W, H);

        // Try a series of relaxing filters; first non-empty wins.
        const passes = [
          { sat: 28, lumMin: 38, lumMax: 222, minCount: 3 },
          { sat: 14, lumMin: 22, lumMax: 235, minCount: 2 },
          { sat: 6,  lumMin: 12, lumMax: 244, minCount: 1 },
        ];

        const tryPass = (p) => {
          const buckets = new Map();
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i+1], b = data[i+2];
            const max = Math.max(r,g,b), min = Math.min(r,g,b);
            const sat = max - min;
            const lum = (r + g + b) / 3;
            if (sat < p.sat || lum < p.lumMin || lum > p.lumMax) continue;
            const key = ((r>>5)<<10) | ((g>>5)<<5) | (b>>5);
            const e = buckets.get(key) || { c:0, r:0, g:0, b:0, s:0 };
            e.c++; e.r += r; e.g += g; e.b += b; e.s += sat;
            buckets.set(key, e);
          }
          let best = null;
          for (const e of buckets.values()) {
            const score = e.c * (e.s / e.c);
            if (!best || score > best.score) best = { ...e, score };
          }
          if (!best || best.c < p.minCount) return null;
          return {
            r: Math.round(best.r / best.c),
            g: Math.round(best.g / best.c),
            b: Math.round(best.b / best.c),
          };
        };

        let color = null;
        for (const p of passes) {
          color = tryPass(p);
          if (color) break;
        }

        // Last resort: weighted mean of all mid-luminance pixels (works on grayscale covers)
        if (!color) {
          let sr=0, sg=0, sb=0, n=0;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i+1], b = data[i+2];
            const lum = (r + g + b) / 3;
            if (lum < 18 || lum > 245) continue;
            sr += r; sg += g; sb += b; n++;
          }
          if (n > 0) color = { r: Math.round(sr/n), g: Math.round(sg/n), b: Math.round(sb/n) };
        }

        if (!color) { finish(null); return; }

        // Boost low-luminance colors so the glow & accent text stay visible
        let { r, g, b } = color;
        const lum = (r + g + b) / 3;
        if (lum < 90) {
          const k = 90 / Math.max(1, lum);
          r = Math.min(255, Math.round(r * k));
          g = Math.min(255, Math.round(g * k));
          b = Math.min(255, Math.round(b * k));
        }
        finish({ r, g, b });
      } catch { finish(null); }
    };
    img.onerror = () => finish(null);
    img.src = url;
  });
}

/* Плавный скролл с перехватом пользователем. ⚠️ раньше анимацию было
   невозможно прервать: колесо мыши во время автоскролла (переход к треку
   из библиотеки, ведение по тексту песни) — список 420-480мс «убегал»
   из-под руки, потому что rAF продолжал перезаписывать `scrollTop`.
   плюс два вызова подряд (быстрое next/prev) писали в один scrollTop
   ДВУМЯ циклами, и порог был `if (!delta)` — только на точное равенство
   нулю, то есть при delta 0.4px анимация 420мс рисовала нулевое изменение. */
const _smoothScrolls = new WeakMap();
function smoothScroll(el, targetTop, duration, onComplete, axis = 'scrollTop',
                      ease = x => x < 0.5 ? 2*x*x : 1 - Math.pow(-2*x + 2, 2)/2) {
  stopSmoothScroll(el);
  if (reducedMotionNow()) { el[axis] = targetTop; onComplete?.(); return; }
  const startTop = el[axis];
  const delta    = targetTop - startTop;
  if (Math.abs(delta) < 1) { onComplete?.(); return; }
  const t0 = performance.now();
  const unsubscribe = subscribeReducedMotion(event => {
    if (!event.matches) return;
    el[axis] = targetTop;
    owner.onComplete = null;
    stopSmoothScroll(el);
    onComplete?.();
  });
  const owner = { frame: 0, unsubscribe, cancelled: false, onComplete };
  const tick = now => {
    if (owner.cancelled) return;
    const p = Math.min((now - t0) / duration, 1);
    el[axis] = startTop + delta * ease(p);
    if (p < 1) owner.frame = requestAnimationFrame(tick);
    else { unsubscribe(); _smoothScrolls.delete(el); onComplete?.(); }
  };
  owner.frame = requestAnimationFrame(tick);
  _smoothScrolls.set(el, owner);
}
function stopSmoothScroll(el) {
  const h = _smoothScrolls.get(el);
  if (h) {
    h.cancelled = true;
    cancelAnimationFrame(h.frame);
    h.unsubscribe();
    _smoothScrolls.delete(el);
    h.onComplete?.();
  }
}
/* пользователь перехватывает автоскролл. вешается на сам скроллер */
function bindScrollInterrupt(el) {
  const stop = () => stopSmoothScroll(el);
  el.addEventListener('wheel', stop, { passive: true });
  el.addEventListener('touchstart', stop, { passive: true });
  el.addEventListener('pointerdown', stop);
  return () => {
    el.removeEventListener('wheel', stop);
    el.removeEventListener('touchstart', stop);
    el.removeEventListener('pointerdown', stop);
    stopSmoothScroll(el);
  };
}

function followLyricRow(list, row, reduced) {
  const top = Math.max(0, row.offsetTop + (row.offsetHeight - list.clientHeight) / 2);
  if (reduced) list.scrollTop = top;
  else smoothScroll(list, top, 460, undefined, 'scrollTop', progress => 1 - (1 - progress) ** 3);
}

function fmt(s) {
  const m = Math.floor(s/60), sec = Math.floor(s%60);
  return `${m}:${sec.toString().padStart(2,'0')}`;
}

/* суммарная длительность в H:MM:SS — для чипа плейлиста. `fmt` тут не
   годится: у него минуты без разряда часов, и «135:07» читается как
   полтора часа только если помнить, что это минуты. часы всегда на
   месте, даже когда их ноль («0:04:12») — колонка не прыгает по ширине */
function fmtHMS(s) {
  const t = Math.max(0, Math.floor(s) || 0);
  const h = Math.floor(t / 3600);
  const m = Math.floor((t % 3600) / 60);
  const sec = t % 60;
  return `${h}:${String(m).padStart(2,'0')}:${String(sec).padStart(2,'0')}`;
}

function fmtCount(n) {
  if (!n) return null;
  if (n >= 1_000_000) return (n / 1_000_000).toFixed(1).replace(/\.0$/, '') + 'M';
  if (n >= 1_000) return (n / 1_000).toFixed(1).replace(/\.0$/, '') + 'K';
  return String(n);
}

/* Год выхода трека для колонки в строке: «2019», а не полная дата.
   Ровно год, потому что колонка узкая, а месяц и день в списке из сотни
   треков — шум: разница между соседними релизами всё равно не читается.
   Разбираем UTC, не локальное время: `new Date('2019-01-01')` без часового
   пояса — это полночь UTC, и на машине к востоку от Гринвича getFullYear()
   отдавала бы 2018-й год на бóльшую часть суток */
function fmtYear(ms) {
  if (!ms) return null;
  return String(new Date(ms).getUTCFullYear());
}

/* логотип discord в том же приёме, что SoundCloudIcon: инлайн-svg с
   currentColor, потому что картинкой currentColor не красится */
function DiscordIcon({ size = 15, fill = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill={fill} style={{display:'block'}}>
      <path d="M20.32 4.57A19.79 19.79 0 0 0 15.43 3c-.24.42-.51.99-.7 1.44a18.3 18.3 0 0 0-5.48 0c-.19-.45-.47-1.02-.71-1.44a19.74 19.74 0 0 0-4.9 1.57C.63 9.2-.3 13.71.13 18.16A19.9 19.9 0 0 0 6.15 21.3c.49-.66.92-1.37 1.29-2.11-.71-.27-1.39-.6-2.03-.99.17-.13.34-.26.5-.4a14.2 14.2 0 0 0 12.18 0c.16.14.33.27.5.4-.64.39-1.32.72-2.03.99.37.74.8 1.45 1.29 2.11a19.87 19.87 0 0 0 6.02-3.14c.5-5.15-.85-9.62-3.55-13.55zM8.02 15.44c-1.18 0-2.15-1.08-2.15-2.4 0-1.32.95-2.4 2.15-2.4 1.21 0 2.18 1.09 2.16 2.4 0 1.32-.95 2.4-2.16 2.4zm7.96 0c-1.18 0-2.15-1.08-2.15-2.4 0-1.32.95-2.4 2.15-2.4 1.21 0 2.18 1.09 2.16 2.4 0 1.32-.95 2.4-2.16 2.4z"/>
    </svg>
  );
}

function SoundCloudIcon({ size = 16, fill = 'currentColor' }) {
  return (
    <svg width={size} height={size} viewBox="-271 345.8 256 111.2" fill={fill}>
      <path d="M-238.4,398.1c-0.8,0-1.4,0.6-1.5,1.5l-2.3,28l2.3,27.1c0.1,0.8,0.7,1.5,1.5,1.5c0.8,0,1.4-0.6,1.5-1.5l2.6-27.1l-2.6-28C-237,398.7-237.7,398.1-238.4,398.1z"/>
      <path d="M-228.2,399.9c-0.9,0-1.7,0.7-1.7,1.7l-2.1,26l2.1,27.3c0.1,1,0.8,1.7,1.7,1.7c0.9,0,1.6-0.7,1.7-1.7l2.4-27.3l-2.4-26C-226.6,400.6-227.3,399.9-228.2,399.9z"/>
      <path d="M-258.6,403.5c-0.5,0-1,0.4-1.1,1l-2.5,23l2.5,22.5c0.1,0.6,0.5,1,1.1,1c0.5,0,1-0.4,1.1-1l2.9-22.5l-2.9-23C-257.7,404-258.1,403.5-258.6,403.5z"/>
      <path d="M-268.1,412.3c-0.5,0-1,0.4-1,1l-1.9,14.3l1.9,14c0.1,0.6,0.5,1,1,1s0.9-0.4,1-1l2.2-14l-2.2-14.2C-267.2,412.8-267.6,412.3-268.1,412.3z"/>
      <path d="M-207.5,373.5c-1.2,0-2.1,0.9-2.2,2.1l-1.9,52l1.9,27.2c0.1,1.2,1,2.1,2.2,2.1s2.1-0.9,2.2-2.1l2.1-27.2l-2.1-52C-205.4,374.4-206.4,373.5-207.5,373.5z"/>
      <path d="M-248.6,399c-0.7,0-1.2,0.5-1.3,1.3l-2.4,27.3l2.4,26.3c0.1,0.7,0.6,1.3,1.3,1.3c0.7,0,1.2-0.5,1.3-1.2l2.7-26.3l-2.7-27.3C-247.4,399.6-247.9,399-248.6,399z"/>
      <path d="M-217.9,383.4c-1,0-1.9,0.8-1.9,1.9l-2,42.3l2,27.3c0.1,1.1,0.9,1.9,1.9,1.9s1.9-0.8,1.9-1.9l2.3-27.3l-2.3-42.3C-216,384.2-216.9,383.4-217.9,383.4z"/>
      <path d="M-154.4,359.3c-1.8,0-3.2,1.4-3.2,3.2l-1.2,65l1.2,26.1c0,1.8,1.5,3.2,3.2,3.2c1.8,0,3.2-1.5,3.2-3.2l1.4-26.1l-1.4-65C-151.1,360.8-152.6,359.3-154.4,359.3z"/>
      <path d="M-197.1,368.9c-1.3,0-2.3,1-2.4,2.4l-1.8,56.3l1.8,26.9c0,1.3,1.1,2.3,2.4,2.3s2.3-1,2.4-2.4l2-26.9l-2-56.3C-194.7,370-195.8,368.9-197.1,368.9z"/>
      <path d="M-46.5,394c-4.3,0-8.4,0.9-12.2,2.4C-61.2,368-85,345.8-114,345.8c-7.1,0-14,1.4-20.1,3.8c-2.4,0.9-3,1.9-3,3.7v99.9c0,1.9,1.5,3.5,3.4,3.7c0.1,0,86.7,0,87.3,0c17.4,0,31.5-14.1,31.5-31.5C-15,408.1-29.1,394-46.5,394z"/>
      <path d="M-143.6,353.2c-1.9,0-3.4,1.6-3.5,3.5l-1.4,70.9l1.4,25.7c0,1.9,1.6,3.4,3.5,3.4c1.9,0,3.4-1.6,3.5-3.5l1.5-25.8l-1.5-70.9C-140.2,354.8-141.7,353.2-143.6,353.2z"/>
      <path d="M-186.5,366.8c-1.4,0-2.5,1.1-2.6,2.6l-1.6,58.2l1.6,26.7c0,1.4,1.2,2.6,2.6,2.6s2.5-1.1,2.6-2.6l1.8-26.7l-1.8-58.2C-184,367.9-185.1,366.8-186.5,366.8z"/>
      <path d="M-175.9,368.1c-1.5,0-2.8,1.2-2.8,2.8l-1.5,56.7l1.5,26.5c0,1.6,1.3,2.8,2.8,2.8s2.8-1.2,2.8-2.8l1.7-26.5l-1.7-56.7C-173.1,369.3-174.3,368.1-175.9,368.1z"/>
      <path d="M-165.2,369.9c-1.7,0-3,1.3-3,3l-1.4,54.7l1.4,26.3c0,1.7,1.4,3,3,3c1.7,0,3-1.3,3-3l1.5-26.3l-1.5-54.7C-162.2,371.3-163.5,369.9-165.2,369.9z"/>
    </svg>
  );
}

function scHashColor(id) {
  let h = 0; const s = String(id);
  for (const c of s) h = ((h << 5) - h + c.charCodeAt(0)) | 0;
  return `hsl(${Math.abs(h) % 360},48%,38%)`;
}

/* Локальные переименования sc-треков: id → title.
   Живёт на уровне модуля (приём `LIVE_ACCENT`), потому что `mapScTrack` —
   единственная точка, где создаются треки soundcloud: лайки, поиск,
   плейлисты, станции. Она не видит `settings`, а переименование должно
   выживать и после перезагрузки кэша лайков, и после нового поиска.
   В КЭШ НА ДИСК НЕ ПИШЕМ: кэш хранит то, что отдал soundcloud, иначе
   следующая загрузка вернула бы переименованное как «настоящее» и отмена
   правки стала бы невозможной. Это чисто локальная подмена поверх ответа. */
const SC_TITLES = new Map();

/* ⚠️ КЛЮЧ ВСЕГДА СТРОКА. id у sc-трека — ЧИСЛО (`t.id` из ответа soundcloud),
   а в settings.json ключ объекта — строка, и `for...in` тоже даёт строки.
   `Map` сравнивает ключи по типу: `has(2300654447)` против `'2300654447'` —
   всегда false. Симптом был обманчив: переименование жило до перезапуска
   (там ключ ещё число), а после — откатывалось, потому что ключ стал строкой.
   Поэтому `String(...)` на каждом обращении, а не «где-то». */
const scTitleKey = (id) => String(id);
function scTitleOf(id) {
  return SC_TITLES.get(scTitleKey(id));
}

/* Подставить переименования в готовые sc-треки.
   Нужна там, где треки приходят МИМО mapScTrack — а это дисковый кэш
   лайков: initScLikes кладёт его в state как есть, и без этой функции
   переименование после перезапуска просто исчезало. */
function applyScTitles(list) {
  if (!SC_TITLES.size || !Array.isArray(list)) return list;
  return list.map(t => {
    if (!t) return t;
    const title = scTitleOf(t.id);
    return title ? { ...t, title } : t;
  });
}

/* ISO-дата с необязательным временем. Проверка формы нужна ДО Date.parse,
   потому что парсер слишком снисходителен: он разбирает «2 years ago»
   (которое soundcloud реально присылает в display_date у части треков)
   в 1997 год — не NaN, а вполне правдоподобное число, которое молча
   уехало бы в колонку даты как настоящий год выхода */
const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}([T ]\d{2}:\d{2}(:\d{2})?)?/;

/* дата выхода трека. soundcloud отдаёт несколько почти одинаковых полей:
     created_at     — когда залили (у перезаливов это может быть позже
                      настоящего выхода),
     display_date   — то же самое, но в своём формате,
     release_date /
     published_at   — встречаются у треков, оформленных как релиз альбома.
   берём по убыванию «свежести» */
function scReleaseDate(t) {
  const raw = t.display_date || t.release_date || t.published_at || t.created_at;
  if (!raw || typeof raw !== 'string') return null;
  if (!ISO_DATE_RE.test(raw.trim())) return null;
  const ms = Date.parse(raw.trim());
  if (Number.isNaN(ms)) return null;
  const y = new Date(ms).getUTCFullYear();
  /* 1990 — раньше soundcloud не существовал; сверху — текущий год +1.
     без верхней границы трек с датой «31.12.2031» показал бы в колонке
     год из будущего: такие значения SC отдаёт у перезаливов с
     неправленной меткой, и проверить их иначе нечем */
  if (y < 1990 || y > new Date().getUTCFullYear() + 1) return null;
  return ms;
}

function mapScTrack(t, noTitle) {
  const progressive = t.media?.transcodings?.find(tc => tc.format?.protocol === 'progressive');
  const hls = t.media?.transcodings?.find(tc => tc.format?.protocol === 'hls');
  return {
    id: t.id,
    title: scTitleOf(t.id) || t.title || noTitle || '—',
    artist: t.publisher_metadata?.artist || t.user?.username || '',
    /* publisher_metadata.artist = настоящий исполнитель, uploader — часто
       канал/лейбл. различаем, иначе разбор «X - Y» лезет в имя трека */
    artistReal: t.publisher_metadata?.artist || null,
    artistId: t.user?.id || null,
    artistAvatarUrl: t.user?.avatar_url || null,
    uploaderUsername: t.user?.username || null,
    duration: Math.floor((t.duration || 0) / 1000),
    color: scHashColor(t.id),
    coverUrl: t.artwork_url ? t.artwork_url.replace('-large', '-t500x500') : null,
    likesCount: t.likes_count || 0,
    playCount: t.playback_count || 0,
    releasedAt: scReleaseDate(t),
    streamUrl: progressive?.url || null,
    hlsUrl: hls?.url || null,
    permalinkUrl: t.permalink_url || null,
    waveformUrl: t.waveform_url || null,
    waveTags: [t.genre, t.tag_list].filter(Boolean).join(' '),
  };
}

/* playlist-объект SC (из users/{id}/playlists / лайков).
   ВАЖНО: во встроенном p.tracks SC отдаёт первые ~4 трека полными,
   остальные — заглушки {id} без title/media — фильтруем их, чтобы
   сработала ленивая догрузка /playlists/{id}/tracks */
function mapScPlaylist(p, auth) {
  const noTitle = null;
  return {
    id: p.id,
    title: p.title || '—',
    ownerName: p.user?.username || '',
    ownerAvatarUrl: p.user?.avatar_url || null,
    coverUrl: p.artwork_url ? p.artwork_url.replace('-large', '-t500x500') : null,
    trackCount: p.track_count ?? (p.tracks ? p.tracks.length : 0),
    isOwn: auth ? p.user_id === auth.userId : false,
    permalinkUrl: p.permalink_url || null,
    tracks: (p.tracks || []).filter(t => t && t.title && t.media).map(t => mapScTrack(t, noTitle)),
  };
}

/* SC в /users/{id}/playlists отдаёт вперемешку плейлисты и альбомы.
   признаки albums, найденные в реальном ответе (проба в консоли):
     playlist_kind — ОТСУТСТВУЕТ, type — ОТСУТСТВУЕТ, kind у всех "playlist"
     → различают is_album (bool) и set_type ("playlist"|"album")
   плюс альбомы видно по album-only полям: purchase_title, label_name,
   release_date, published_at, display_date.
   неизвестное значение НЕ режем, чтобы не потерять реальные плейлисты,
   если SC поменяет разметку */
function isScPlaylist(p) {
  if (!p) return true;
  if (p.is_album === true) return false;
  if (typeof p.set_type === 'string') return p.set_type !== 'album';
  return true;
}

/* ─── разбор имени трека для тегов и имени файла ──────────────────────────
   В SC мусорный мета-текст: «Artist - Song (feat. X)», «Song feat. X»,
   «Artist & Other — Song», «[4K] Song», «Song (prod. Y)».
   Разбираем в три части: исполнитель, название, feat-участники
   (feat из имени исполнителя убираем — в тегах он засоряет артиста). */
const TITLE_NOISE = [
  /\[[^\]]*\]/g,                       /* [4K], [Official Video] */
  /* в скобках может быть несколько слов до маркера: «(Official Audio)»,
     «(prod. metro)», «(Audio Version)» — поэтому \\b не сразу после ( */
  /\((?:[^)]*?\b)?(?:prod|produced|official|audio|video|lyrics?|visualizer|hq)\b[^)]*\)/gi,
  /\bofficial\s*(?:music\s*)?video\b/gi,
  /\bhq\b/gi,
];
const FEAT_RE = /\s*[([]?\s*\b(?:feat|ft|featuring|feat\.)[\s.][^)\]]*[)\]]?\s*$/i;
/* «исполнитель — название»: тире в разных кодировках, сократки */
const DASH_RE = /\s+[-–—]\s+/;

function cleanTrackMeta(rawTitle, rawArtist, artistReal, uploader) {
  let title = String(rawTitle || '').replace(/\s+/g, ' ').trim();
  /* artistReal = publisher_metadata.artist (настоящий исполнитель).
     uploader = username аккаунта: часто это канал/лейбл, а не артист */
  let artist = String(artistReal || '').replace(/\s+/g, ' ').trim()
            || String(rawArtist || '').replace(/\s+/g, ' ').trim()
            || String(uploader || '').replace(/\s+/g, ' ').trim();

  for (const re of TITLE_NOISE) title = title.replace(re, ' ');
  title = title.replace(/\s*[([]\s*[)\]]\s*/g, ' ');   /* остатки пустых скобок */
  title = title.replace(/\s+/g, ' ').trim();

  /* feat вытаскиваем ДО разбора на артиста/название, иначе «feat. X» уедет
     в имя трека через разделитель */
  const feats = []
  const featM = title.match(FEAT_RE)
  if (featM) {
    const f = featM[0].replace(/^[\s([]+|[)\]]+$/g, '')
      .replace(/\s*\b(feat|ft|featuring)\b\.?\s*/i, '').trim()
    if (f) feats.push(f)
    title = title.replace(FEAT_RE, '').trim()
  }
  const artistFeatM = artist.match(FEAT_RE)
  if (artistFeatM) {
    const f = artistFeatM[0].replace(/^[\s([]+|[)\]]+$/g, '')
      .replace(/\s*\b(feat|ft|featuring)\b\.?\s*/i, '').trim()
    if (f && !feats.includes(f)) feats.push(f)
    artist = artist.replace(FEAT_RE, '').trim()   /* feat из артиста — выкидываем */
  }

  /* «Исполнитель - Название» в поле title. если исполнитель уже известен —
     не разбираем, а ВЫРЕЗАЕМ префикс из названия: иначе в теги уехало бы
     «GloRilla — Glowing» целиком. если неизвестен — левая часть и есть артист,
     и она важнее uploader'а (канал/лейбл) */
  if (DASH_RE.test(title)) {
    const [a, ...rest] = title.split(DASH_RE)
    const right = rest.join(' ').trim()
    const norm = s => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '')
    if (right) {
      if (!artistReal && a.length <= 60) { title = right; artist = a.trim() }
      else if (norm(a) === norm(artist)) { title = right }   /* артист уже назван — отрезаем */
    }
  }

  const featStr = feats.filter(Boolean).join(', ')
  return {
    title: title || '—',
    artist: artist || (featStr || '—'),
    /* для тегов: артист без feat + feat отдельной строкой в comment */
    comment: featStr ? `feat. ${featStr}` : '',
  }
}

/* ─── что печатаем в выдаче поиска и чем ищем в soundcloud ─────────────────
   Названия в soundcloud пишут как хотят: «мило #333 #333planet #ripraywan»,
   «song prod. junoes», «трек w/ @user, @other», «lux aeterna (archive)».
   Плеер такие уже разбирает (cleanTrackMeta), а выдача поиска печатала
   сырое поле title — строка читалась как лента хэштегов.

   Второе, и главное: по такой строке НЕ НАХОДИТСЯ трек. Поиск api-v2
   почти буквальный, и «lux aeterna (archive)» промахивается мимо
   «lux aeterna»: в индексе скобочной пометки нет. То же с эмодзи и
   знаками-украшениями — «✞трек✞» человек ищет как «трек». Поэтому одна
   и та же чистка применяется дважды: к строке на экране и к запросу,
   который уходит в soundcloud.

   Чистим ТОЛЬКО строки: id, обложки, ссылки и ручные переименования
   (scTitleOf) не трогаем — по ним ищутся дубли и живёт заголовок, который
   дал человек. */
const SC_MARK_RE = /(^|[\s_+])(?:[#@][\p{L}\p{N}_-]+)+/gu;
/* скобки вместе с содержимым — любой формы: «(archive)», «[Archive]» */
const SC_BRACKETS_RE = /[(（\[【{「『][^)）\]】}」』]*[)）\]】}」』]/g;
/* эмодзи: пиктограммы, флаги, оттенки кожи, склейки ZWJ, селекторы
   начертания (FE0E «текстовый» тоже: он остаётся после вырезанной эмодзи
   и висит в строке невидимым мусором) */
const SC_EMOJI_RE = /[\p{Extended_Pictographic}\u{1F1E6}-\u{1F1FF}\u{1F3FB}-\u{1F3FF}\uFE0F\uFE0E\u200D]/gu;
/* цифра/решётка/звёздочка в рамке-клавише: 1️⃣ #️⃣ *️⃣ — рисуются цифрой,
   поэтому в SC_EMOJI_RE не попадают */
const SC_KEYCAP_RE = /[0-9#*]\uFE0F?\u20E3/gu;
/* кресты, звёзды, ромбы, треугольники — украшение вокруг слова */
const SC_DECOR_RE = /[†‡✝✞☨☦☧♰♱✟✠★☆✦✧✩✪✫✬✭✮✯✰⋆⁂⁎❖◈◆◇■□▲△▼▽●○▪▫▸▹►◄❦❧☙✿❀☬⸸⛧⛥]+/gu;
/* египетские иероглифы: ими в этой сцене только украшают, словами они не
   пишутся. отдельной строкой от SC_DECOR_RE, потому что это диапазоны
   вне BMP, и в класс их удобнее вынести целиком */
const SC_HIEROGLYPH_RE = /[\u{13000}-\u{1345F}]/gu;
/* хвост «студии»: от «prod.», «pr.», «w/» до конца строки — там только
   отметки людей и пометки выпуска, а сам трек назван левее */
const SC_TAIL_RE = /\s+(?:w\/|prod\b\.?|pr\.)\s*\S[\s\S]*$/i;
/* разделители, оставшиеся от вырезанных кусков: « + - », «*, *» */
const SC_SEP_RE = /(?:\s*[+\-–—|,·*]\s*){2,}/g;

/* украшения и скобки — то, чего в индексе soundcloud нет */
function softenScText(raw) {
  return String(raw || '')
    .replace(SC_KEYCAP_RE, ' ')
    .replace(SC_EMOJI_RE, ' ')
    /* «<3» — сердце из двух знаков. иначе от него осталась бы голая «3» */
    .replace(/<+\s*3/g, ' ')
    .replace(SC_HIEROGLYPH_RE, ' ')
    .replace(SC_DECOR_RE, ' ')
    .replace(SC_BRACKETS_RE, ' ');
}

/* хвосты от вырезанных кусков: «авари  , evacry», «camilla , akiko!»,
   «issue +  - ». запятая в пустоте и двойные разделители — это след
   удалённой вставки, а не часть имени */
function tidyScSpacing(s) {
  return String(s || '')
    .replace(/\s*,\s*/g, ', ')
    .replace(/(?:,\s*){2,}/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .replace(/^[\s,;:.|+·*/\\\-–—]+|[\s,;:.|+·*/\\\-–—]+$/g, '')
    .trim();
}

function squeezeScTitle(raw) {
  let s = softenScText(raw).replace(SC_TAIL_RE, ' ');
  /* склейку перед отметкой убираем вместе с ней: «+@user», «song_#333» —
     иначе на их месте остался бы висячий плюс или подчёркивание */
  s = s.replace(SC_MARK_RE, (m, pre) => (pre === '_' || pre === '+' ? '' : pre));
  /* пометки выпуска, которые глушит плеер: [FREE DL], (Official Audio) */
  for (const re of TITLE_NOISE) s = s.replace(re, ' ');
  s = s.replace(/\s*[([]\s*[)\]]\s*/g, ' ');
  s = s.replace(SC_SEP_RE, ' ');
  /* висячие разделители по краям: «999 - », «999 +», «* 999» */
  s = s.replace(/^[\s+\-–—|,·*]+/, '').replace(/[\s+\-–—|,·*]+$/, '');
  return s.replace(/\s{2,}/g, ' ').trim();
}

/* ─── имя артиста в выдаче ────────────────────────────────────────────────
   Ники в этой сцене — витрина: «Syrit ငါ့အတွက်ပူတယ်»,
   «А Р Т Е М_ ል የ ፐ ይ ጠ», «𓇢𓆸𝘭𝘶𝘹 𝘢𝘦𝘵𝘦𝘳𝘯𝘢». Прочесть в них можно только
   латиницу/кириллицу, остальное — узор из чужих шрифтов (мьянманский,
   эфиопский, иероглифы, каомодзи), и в списке он читается как мусор
   посреди строки.

   Стилизованные ЛАТИНСКИЕ буквы остаются: «𝒮𝒾𝓁𝓋𝑒𝓇», «𝕤𝕖𝕒», «𝙡𝙪𝙭 𝙖𝙚𝙩𝙚𝙧𝙣𝙖»,
   «ＬＵＸ» — это то же имя, просто другим начертанием, и в этой сцене так
   и пишут. Поэтому в белом списке не только «A-Z», но и математические /
   полноширинные формы латиницы.

   Но если от имени не осталось НИЧЕГО (артист и правда пишется только
   японским), возвращаем исходное: пустая строка хуже, чем непривычная. */
/* ⚠️ дефис стоит ПЕРВЫМ и экранирован: в середине класса «&-–» читается
   как диапазон от «&» до «–», то есть весь алфавит подряд — и чистка не
   убирала бы ничего */
const SC_READABLE_RE = /[^\-\p{Script=Latin}\p{Script=Cyrillic}\p{Script=Greek}\p{M}0-9\u{1D400}-\u{1D7FF}\u{2100}-\u{214F}\u{FF21}-\u{FF3A}\u{FF41}-\u{FF5A}\u{FF10}-\u{FF19}\s.,'’"“”«»!?&+_–—*÷()[\]/|·×:;%$]+/gu;

function tidyScArtist(raw) {
  const base = squeezeScTitle(raw) || String(raw || '').trim();
  const readable = tidyScSpacing(
    base
      .replace(SC_READABLE_RE, ' ')
      /* вырезанная вставка оставляла свои диакритики в начале слова:
         «ខ្ញុំ audio terror club» → «្ ុំ audio terror club» */
      .replace(/(^|\s)\p{M}+/gu, '$1')
      /* куски каомодзи, от которых осталась одна пунктуация-украшение:
         «deathkawaii ^_#» → «deathkawaii _». обычную пунктуацию
         (запятую между именами) это не трогает */
      .replace(/(^|\s)[_^~*=+|<>\\/·]+(?=\s|$)/gu, '$1')
  );
  /* одни скобки/знаки без единой буквы — это уже не имя: оставляем как было
     в soundcloud (у «(￣□￣」)» от чистки остаётся голая скобка) */
  return /[\p{L}0-9]/u.test(readable) ? readable : (String(raw || '').trim() || base);
}

/* Запрос для api-v2. Если после чистки не осталось ничего (вставили одни
   смайлики), пробуем ещё раз мягче — без «#» и «@»: по нику «@user» поиск
   надёжнее находит без собаки. Совсем пустой запрос не шлём: он дал бы
   «ничего не найдено» без всякой на то причины. */
function scQueryFor(raw) {
  const deep = squeezeScTitle(raw);
  if (deep) return deep;
  return String(raw || '').replace(/[#@]/g, ' ').replace(/\s{2,}/g, ' ').trim()
      || String(raw || '').trim();
}

function cleanScTrackForSearch(track) {
  if (!track) return track;
  const meta = cleanTrackMeta(track.title, track.artist, track.artistReal, track.uploaderUsername);
  return {
    ...track,
    /* пусто после чистки — значит в названии был только мусор (#333).
       тогда честнее показать авторское, чем прочерк */
    title: squeezeScTitle(meta.title) || track.title,
    artist: tidyScArtist(meta.artist) || track.artist,
  };
}

/* Имя аккаунта для ЗАПРОСА к api-v2. Чистим мягче, чем строку на экране:
   «(archive)» и смайлики вырезаем (с ними человек не находится), а «@» и
   «#» оставляем — в запросе это часть имени, а не пометка */
function softenScName(raw) {
  /* вырезанное «(╥_╥)» оставляло запятую в пустоте: «авари  , evacry» */
  return tidyScSpacing(softenScText(raw)) || String(raw || '').trim();
}

/* имя файла: Windows не любит \/:*?"<>| и хвостовые точки */
const ILLEGAL_FS = /[<>:"/\\|?*\x00-\x1f]/g;
const fileNameFor = (artist, title) =>
  (artist && artist !== '—' ? `${artist} - ${title}` : (title || 'track'))
    .replace(ILLEGAL_FS, '_')
    .replace(/\s+/g, ' ')
    .replace(/[. ]+$/, '')
    .trim() || 'track';

/* полный список треков плейлиста. /playlists/{id}/tracks отдаёт голый массив
   ИЛИ {collection, next_href}, и там бывают заглушки {id} без title/media —
   гидратируем их пачками /tracks?ids= (порядок сохраняем как в плейлисте).
   фолбэк если пусто: полный объект /playlists/{id} → .tracks */
async function fetchPlaylistTracks(id, auth, noTitle) {
  let raw = [];
  let url = `https://api-v2.soundcloud.com/playlists/${id}/tracks?limit=200`;
  let pages = 0;
  while (url && pages < 10) {
    const res = await window.electronAPI.scFetch(url, auth.token, auth.clientId);
    if (res.error) break;
    const col = Array.isArray(res.data) ? res.data : res.data?.collection;
    if (!col) break;
    raw.push(...col.filter(x => x?.id));
    url = Array.isArray(res.data) ? null : (res.data?.next_href || null);
    pages++;
  }
  if (raw.length === 0) {
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/playlists/${id}`, auth.token, auth.clientId);
    raw = (res.data?.tracks || []).filter(x => x?.id);
  }
  const need = raw.filter(x => !(x.title && x.media)).map(x => x.id);
  const hydrated = new Map();
  for (let i = 0; i < need.length; i += 25) {
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/tracks?ids=${need.slice(i, i + 25).join(',')}`,
      auth.token, auth.clientId
    );
    if (res.error) continue;
    const arr = Array.isArray(res.data) ? res.data : res.data?.collection;
    for (const tr of (arr || [])) if (tr?.id) hydrated.set(tr.id, tr);
  }
  const out = [];
  for (const x of raw) {
    const tr = (x.title && x.media) ? x : hydrated.get(x.id);
    if (tr?.title && tr?.media) out.push(mapScTrack(tr, noTitle));
  }
  return out;
}

/* состав плейлиста для чекбокса в контекст-меню: только id, без гидратации
   и маппинга (fetchPlaylistTracks тут слишком тяжёлый). отдаёт null при ошибке,
   чтобы вызывающий мог отличить «пусто» от «не знаю» */
async function fetchPlaylistTrackIds(id, auth, expected) {
  const ids = new Set();
  let url = `https://api-v2.soundcloud.com/playlists/${id}/tracks?limit=200`;
  let pages = 0;
  while (url && pages < 10) {
    const res = await window.electronAPI.scFetch(url, auth.token, auth.clientId);
    if (res.error) return null;
    const col = Array.isArray(res.data) ? res.data : res.data?.collection;
    if (!col) break;
    for (const x of col) if (x?.id != null) ids.add(x.id);
    pages++;
    if (expected != null && ids.size >= expected) break; /* всё нашли — пагинация не нужна */
    url = Array.isArray(res.data) ? null : (res.data?.next_href || null);
  }
  return ids;
}

/* рекомендации для плейлиста — station-эндпоинт SC (как radio плейлиста).
   URL изолирован тут: если SC поменяет — правится одно место */
const plRecsUrl = id =>
  `https://api-v2.soundcloud.com/stations/soundcloud:playlist-stations:${id}/tracks?limit=50`;

/* картинка → обложка плейлиста: центр-кроп в квадрат, сторона ≤1600,
   jpeg 0.9 (многовато байтов SC не любит, а альфа не нужна). возвращает
   { dataUrl — превью, b64 — голый base64 без data:-префикса, ровно то,
   что SC ждёт в image_data } */
function prepareArtwork({ dataUrl, name }) {
  return new Promise(resolve => {
    const img = new Image();
    img.onload = () => {
      try {
        const crop = Math.min(img.width, img.height);
        const side = Math.min(1600, crop);
        const cv = document.createElement('canvas');
        cv.width = cv.height = side;
        const ctx = cv.getContext('2d');
        ctx.fillStyle = '#101014';
        ctx.fillRect(0, 0, side, side);
        ctx.drawImage(img, (img.width - crop) / 2, (img.height - crop) / 2, crop, crop, 0, 0, side, side);
        const out = cv.toDataURL('image/jpeg', 0.9);
        resolve({ dataUrl: out, b64: out.split(',')[1], mime: 'image/jpeg', filename: 'cover.jpg' });
      } catch { resolve(null); }
    };
    img.onerror = () => resolve(null);
    img.src = dataUrl;
  });
}

/* Разделитель артистов в SoundCloud часто без пробелов: «a,b», «a&b».
   Раньше это уезжало в интерфейс как есть, и подряд стоящие имена
   читались как одно («@emo3ater2000,@nowagz»). Разбирать строку заново
   НЕЛЬЗЯ: `splitArtists` считает точку и амперсанд разделителями
   (на проверенных примерах «R&B» → R + B, «Dr. Dre» → Dr + Dre, «A.B» → A
   + B), то есть он годится для разбора кредитов, а не для показа имени.
   Поэтому здесь только КОСМЕТИКА: ставим пробел вокруг запятой и ничего
   больше не трогаем.

   ⚠️ `&` и `.` намеренно НЕ трогаем. «R&B» — это одно название, и любая
   попытка вставить пробел вокруг амперсанда разорвёт его надвое; в точке
   сразу «Dr. Dre», «A.B.», номера вроде «S1.E2». Только запятая: в
   отличие от них, перед запятой артист всегда заканчивается. */
function formatArtistDisplay(str) {
  return String(str || '')
    /* серия запятых (пустой сегмент между ними) схлопывается в одну:
       иначе «A,,B» превратилось бы в «A, , B» — висячая запятая посреди
       строки выглядит хуже, чем было изначально */
    .replace(/(?:\s*,\s*){2,}/g, ', ')
    .replace(/\s*,\s*/g, ', ')
    .replace(/\s{2,}/g, ' ')
    .trim()
    /* запятая в конце строки — просто мусор, её убираем */
    .replace(/,\s*$/, '');
}

function splitArtists(str) {
  if (!str) return [{ name: '', sep: null }];
  const re = /(\s*[&×,.]\s*|\s+(?:ft\.?|feat\.?|with|vs\.?)\s+)/gi;
  const raw = str.split(re);
  const result = [];
  for (let i = 0; i < raw.length; i += 2) {
    const name = raw[i]?.trim();
    const sep  = raw[i + 1] || null;
    if (name) result.push({ name, sep });
  }
  return result.length ? result : [{ name: str, sep: null }];
}


/* ── i18n ────────────────────────────────────────────────────────────────── */
const STRINGS = {
  ru: {
    minimize:'Свернуть', close:'Закрыть',
    nav_tracks:'Треки', nav_search:'Поиск', nav_player:'Плеер', nav_playlists:'Плейлисты',
    nav_discovery:'Волна', nav_settings:'Настройки', nav_party:'слушать вместе',
    wave_start:'Запустить волну', wave_update:'Обновить волну', wave_open:'Вернуться к волне', wave_exit:'Выйти из волны',
    wave_loading:'Собираем волну…', wave_connect:'Подключить SoundCloud',
    wave_seed_missing:'Включи или лайкни трек SoundCloud, чтобы запустить волну',
    wave_error:'Не удалось запустить волну. Попробуй ещё раз',
    wave_hide_track:'Скрыть трек из волны',
    wave_room:'Волна доступна вне комнаты',
    wave_mood:'Настроение', wave_mood_calm:'Спокойно', wave_mood_flow:'В потоке', wave_mood_energy:'Энергично',
    wave_familiarity:'Знакомость', wave_new_share: value => `${value}% новых`,
    wave_familiar:'Знакомые', wave_new:'Открытия',
    wave_pause_motion:'Приостановить анимацию волны', wave_resume_motion:'Возобновить анимацию волны',
    show_player_sidebar:'Показать боковую панель', hide_player_sidebar:'Скрыть боковую панель',
    player_move_sidebar:'Переместить колонку треков',
    player_move_bottom_list:'Переместить ленту треков обратно вбок',
    player_move_party:'Переместить панель комнаты',
    player_resize_library:'Ширина списка треков', player_resize_party:'Ширина колонки комнаты',
    player_pick:'Выбери трек',
    player_layout:'Вид плеера', player_layout_v1:'Классика', player_layout_v2:'Студия V2',
    eq_placement_sidebar_sub:'Кнопка эквалайзера переключает список треков и настройки звука.',
    lyrics_placement_inline_sub:'Текст песни временно занимает место списка треков.',
    player_appearance:'Плеер', panel_placement:'Размещение панелей',
    placement_lyrics:'Текст песни', placement_eq:'Эквалайзер', placement_party:'Комнаты',
    placement_tracks:'Вместо треков', placement_window:'Рядом', placement_inline:'В плеере',
    lyrics_placement_player_sub:'Текст занимает место названия и имени артиста.',
    party_placement_inline:'В боковой колонке', party_placement_inline_sub:'Комнаты открываются внутри плеера, напротив колонки треков.',
    external_panel_sub:'Отдельная панель сбоку от приложения. Список треков остаётся на месте.',
    panel_limit:'Уже открыты две панели. Закройте одну, чтобы открыть другую.',
    panel_error:'Не удалось открыть отдельную панель.',
    player_volume:'Громкость', player_seek:'Позиция трека', player_lyrics:'Текст песни',
    player_repeat_off:'Повтор выключен', player_repeat_all:'Повтор списка', player_repeat_one:'Повтор трека',
    player_rename:'Переименовать трек', player_find_track:'Показать трек в списке',
    player_like:'Добавить в лайки', player_unlike:'Убрать из лайков',
    player_library_empty:'Треков пока нет', player_clear_search:'Очистить поиск',
    mini_player:'Миниплеер', playback_previous:'Предыдущий трек', playback_next:'Следующий трек',
    mini_player_open:'Открыть плеер',
    queue_title:'Очередь', queue_upcoming:'Далее',
    queue_empty:'Нажмите правой кнопкой на трек и выберите «Добавить в очередь».',
    queue_add:'Добавить в очередь', queue_next:'Играть следующим', queue_added:'Трек добавлен в очередь',
    queue_added_next:'Трек будет следующим', queue_back:'Вернуться к списку треков', queue_clear:'Очистить',
    queue_remove:'Убрать из очереди', queue_playing_status:'Сейчас играет', queue_paused_status:'На паузе',
    queue_manual:'Вручную', queue_reorder:'Перетащите или используйте ↑ и ↓',
    queue_more:'Показать ещё', queue_end:'В очереди больше нет треков', queue_repeat_one:'Включён повтор трека',
    queue_autoplay:'Автоплей станций',
    queue_room:'Очередь комнаты', queue_room_empty:'Добавь трек SoundCloud в очередь комнаты.',
    queue_unavailable:'Трек из очереди недоступен',
    nav_history:'История прослушиваний', history_title:'История', history_subtitle:'Прослушанное в этом приложении',
    history_count:'Прослушиваний: {n}', history_clear:'Очистить', history_confirm_clear:'Удалить историю?',
    history_empty:'Здесь будет твоя музыка', history_empty_hint:'Включи трек. Через несколько секунд он появится здесь.',
    history_play_error:'Не удалось включить трек', history_login:'Войди в soundcloud, чтобы включить этот трек',
    history_recent_tracks:'Недавно слушали',
    history_local:'локально', history_unavailable:'Файл больше не в библиотеке',
    history_today:'Сегодня', history_yesterday:'Вчера',
    playback_play:'Воспроизвести', playback_pause:'Пауза', track_untitled:'Без названия',
    /* ⚠️ Три строки текста в этой плашке были абзацем на весь ряд. Правило
       «что именно несовместимо» осталось, порядок действий («сначала выключи
       материал») убран: он виден прямо на тумблере, который гасит акцент. */
    mica_accent_lock:'Материал окна несовместим с подсветкой акцента и своим фоном: пока включён он, оба выключены.',
    mica_unsupported:'Система не поддерживает материал окна — нужен Windows 11',
    window_material:'Материал окна',
    window_effect:'Эффект',
    window_transparency:'Прозрачность',
    window_effect_off:'Без эффекта',
    window_effect_acrylic:'Acrylic',
    window_effect_mica:'Mica',
    window_effect_hyperglass:'HyperGlass',
    hyperglass_frost:'Матовость',
    hyperglass_tint:'Оттенок',
    hyperglass_fallback:'HyperGlass недоступен. Переключились на Acrylic',
    acrylic_unsupported:'Не удалось включить Acrylic',
    unavailable:'недоступен',
    off:'выкл', sec:'с',
    cancel:'отмена',
    cache:'Кэш',
    covers_cache:'Кэш обложек SoundCloud', covers_cache_sub:'Сохранённые обложки треков',
    del:'удалить', clear:'очистить',
    likes_cache:'Кэш треков SoundCloud', likes_cache_sub:'Список лайков, перезагрузится при входе',
    sec_library:'Библиотека', sec_playback:'Воспроизведение', sec_appearance:'Оформление',
    sec_system:'Система', sec_about:'О приложении',
    settings_title:'Настройки',
    /* ❌ УДАЛЕНЫ `card_audio`, `lyrics_sources`, `accent_title`, `card_discord`,
       `accent_off_title`. Все пять были надзаголовками карточек, которые
       называли то же самое, что уже написано в навигации слева или в
       выбранном сегменте: «Аккаунт / Аккаунт», «Акцент и свечение / Акцент»,
       «От обложки / От обложки». Два одинаковых заголовка подряд — это шум,
       а не структура. `default_repeat` тоже был без единого обращения. */
    crossfade:'Кроссфейд', crossfade_sub:'Плавное перекрытие треков',
    crossfade_length:'Длина перехода', crossfade_curve:'Характер перехода',
    crossfade_power:'Ровно', crossfade_smooth:'Мягко', crossfade_linear:'Линейно',
    crossfade_smart:'Умная длина для коротких треков', crossfade_intro:'Пропуск вступления',
    crossfade_current:'Текущий трек', crossfade_next:'Следующий трек', crossfade_preview:'Кривая перехода',
    crossfade_short:'Коротко', crossfade_flow:'Плавно', crossfade_mix:'Длинный микс',
    crossfade_cut:'Склейка', crossfade_radio:'Радио', crossfade_dj:'DJ-микс',
    /* эквалайзер и транспорт */
    fx:'Эффекты',
    eq:'Эквалайзер', eq_on:'Включить', eq_on_sub:'Тембр в реальном времени — и для локальных, и для soundcloud',
    eqp_flat:'Ровно', eqp_bass:'Бас', eqp_vocal:'Вокал', eqp_treble:'Верх', eq_reset:'сбросить',
    eqp_punch:'Панч', eqp_air:'Воздух', eqp_rock:'Рок', eqp_electro:'Электро',
    width:'Ширина стерео', width_sub:'1× — как есть, 2× — шире', mono:'моно',
    fx_page:'Звуковые эффекты', spatial:'Пространственный звук', spatial_tab:'Сцена',
    spatial_presets:'Пресеты сцены', spatial_near:'Близко', spatial_hall:'Зал', spatial_swirl:'Вихрь',
    spatial_headphones:'Наушники', spatial_speakers:'Колонки',
    spatial_output:'Устройство прослушивания', spatial_mode:'Движение источника',
    spatial_point:'Точка', spatial_orbit:'Орбита', spatial_front:'Спереди', spatial_back:'Сзади',
    spatial_source:'Положение источника звука. Используйте стрелки для перемещения',
    spatial_mix:'Погружение', spatial_width:'Ширина сцены', spatial_room:'Отражения',
    spatial_period:'Время оборота', spatial_seconds:'с / круг',
    db:'дБ', hz:'Гц', khz:'кГц',
    speed_pitch:'Скорость и тон',
    speed:'Скорость', hold_pitch:'Не менять тональность',
    hold_pitch_sub:'Высота остаётся прежней — едет только темп',
    pitch:'Тональность', semitones:'пт',
    /* ❌ УДАЛЕНЫ ключи `card_interface`, `hide_dividers`, `hide_dividers_sub` —
       карточка «Интерфейс» была из одного тумблера разделителей, он убран,
       а поведение зафиксировано константой HIDE_DIVIDERS */
    discord_rpc:'Discord Rich Presence', discord_rpc_sub:'Показывать текущий трек в Discord',
    /* ❌ card_discord — см. список удалённых надзаголовков выше */
    discord_timestamp:'Таймстамп',
    discord_ts_progress:'Прогресс', discord_ts_elapsed:'Прошло', discord_ts_none:'Нет',
    discord_on_pause:'При паузе',
    discord_pause_show:'Показывать', discord_pause_hide:'Скрывать',
    discord_cover:'Обложка трека', discord_cover_sub:'Показывать art в присутствии',
    discord_st_off:'Discord не запущен или RPC выключен',
    discord_st_connecting:'Подключение к Discord…',
    discord_st_connected:'Discord подключён',
    discord_st_lost:'Соединение с Discord потеряно, переподключаемся…',
    card_account:'Аккаунт', card_language:'Язык интерфейса', language_label:'Язык',
    /* ❌ language_sub убран вместе с самим рядом: подпись «Язык» и пояснение
       «Язык элементов управления» говорили одно и то же двумя строками */
    card_startup:'Запуск',
    reduce_motion:'Уменьшить движение', reduce_motion_sub:'Настройка анимации Windows также учитывается',
    start_windows:'Запускать при старте Windows', minimize_tray:'Сворачивать в трей',
    card_local:'Локальная музыка', music_folder:'Папка с музыкой', no_folder:'Не выбрана',
    remove:'Удалить', choose:'Выбрать',
    min_dur:'Мин. длительность аудиофайлов', min_dur_sub:'Файлы короче этого значения пропускаются при сканировании',
    min_dur_decrease:'Уменьшить минимальную длительность', min_dur_increase:'Увеличить минимальную длительность',
    secs:'сек',
    version:'Версия', about_emblem:'Оживить значок seWer',
    repository_error:'Не удалось открыть GitHub',
    website:'Сайт', website_error:'Не удалось открыть сайт',
    update_idle:'Обновления', update_check:'Проверить', update_checking:'Проверяем обновления…',
    update_available:'Доступно обновление', update_install:'Обновить и перезапустить',
    update_whats_new:'Что нового', update_notes_empty:'Описание изменений для этой версии не опубликовано.',
    update_history:'История обновлений', update_installed_version:'Установленная версия',
    update_studio_v2:'Мы обновили дизайн плеера.', update_try_studio_v2:'Попробовать Студию V2',
    update_try_acrylic:'Попробовать Acrylic',
    update_acrylic_notes:acrylicReleaseNotes.trim(),
    update_later:'Позже', update_dialog_install:'Установить',
    update_dialog_restart:'После установки seWer перезапустится.',
    update_current:'Установлена последняя версия', update_checkFailed:'Не удалось проверить обновления',
    update_downloading:'Скачиваем обновление…', update_installing:'Запускаем установку…',
    update_installFailed:'Не удалось установить обновление',
    profile_error:'Не удалось подтвердить вход. Попробуй ещё раз.',
    conn_error:'ошибка подключения',
    unknown:'неизвестно', logout:'выйти',
    sc_not_connected:'SoundCloud не подключён',
    sc_hint:'войди чтобы видеть лайки,\nартистов и подписки',
    opening_browser:'Ожидаем входа…', login_browser:'Войти в SoundCloud',
    /* Коды ошибок из sc_login (src-tauri/src/soundcloud.rs). Раньше на любой
       провал возвращался null, кнопка молча возвращалась в исходное, и понять
       «не логинится» было нечем. */
    sc_err_cert:'soundcloud.com не открылся: провайдер подменяет сертификат. включи VPN',
    sc_err_blocked:'провайдер отдаёт заглушку вместо soundcloud.com. нужен VPN',
    sc_err_offline:'soundcloud.com не отвечает: проверь интернет',
    sc_err_closed:'Вход отменён',
    sc_err_timeout:'окно входа закрылось по таймауту (5 минут) — попробуй ещё раз',
    sc_err_window:'окно входа не открылось',
    sc_err_expired:'Сессия SoundCloud истекла',
    sc_expired_hint:'Войди снова, чтобы обновить лайки.',
    sc_login_again:'Войти снова', sc_likes_error:'Не удалось загрузить лайки', sc_likes_retry:'Повторить',
    sc_err_proxy:'прокси не разобрался: нужна форма socks5://хост:порт или хост:порт',
    sc_local_proxy:'SoundCloud через Happ',
    sc_local_proxy_sub:'Открой Happ и подключись. seWer найдёт его автоматически.',
    sc_proxy_connect:'Подключить Happ', sc_proxy_check:'Проверить Happ',
    sc_proxy_checking:'Проверяем…', sc_proxy_disconnect:'Отключить',
    sc_proxy_ready:'Проверка прошла. Полностью перезапусти seWer, чтобы применить настройку.',
    sc_proxy_verified:'SoundCloud доступен через Happ.',
    sc_proxy_saved:'Локальный прокси включён в настройках.',
    sc_proxy_off:'Полностью перезапусти seWer, чтобы отключить прокси.',
    sc_proxy_unreachable:'Happ найден, но SoundCloud через него недоступен. Проверь подключение в Happ.',
    sc_proxy_not_running:'Открой Happ, подключись и попробуй снова.',
    sc_proxy_discovery_failed:'Не удалось проверить запущенные приложения. Попробуй снова.',
    search_ph:'поиск',
    artists:'Исполнители', followers:'подписчиков', tracks_label:'Треки',
    search_best:'Лучшее', search_recent:'Недавние запросы', search_recent_clear:'очистить',
    search_hint:'начни вводить название трека, исполнителя\nили название плейлиста',
    loading:'загрузка...',
    likes:'Лайки', all_tracks:'Все треки',
    loading_dots:'загружаем...', updating:'обновляем...',
    search_short:'поиск',
    search_hinted:'поиск  (Ctrl+F)',
    sort_added:'по дате', sort_artist:'по артисту', sort_title:'по названию', sort_dur:'по длине',
    welcome_title:'добро пожаловать в seWer',
    welcome_sub:'выбери папку с локальной музыкой\nили войди в soundcloud чтобы начать',
    pick_folder:'выбрать папку', login_sc:'войти в soundcloud',
    loading_likes:'загружаем лайки...', load_failed:'не удалось загрузить',
    not_found:'ничего не найдено', no_likes:'лайков нет', retry:'повторить',
    playlists_empty:'плейлистов пока нет', playlists_empty_sub:'лайкнутые плейлисты soundcloud\nпоявятся в этой вкладке',
    pl_new_title:'Новый плейлист', pl_create_err:'не удалось создать плейлист',
    pl_del:'Удалить плейлист', pl_del_sure:'удалить?', pl_del_err:'не удалось удалить плейлист',
    sc_blocked:'soundcloud ограничил запросы (анти-бот) — подожди пару минут',
    pl_edit:'Редактировать плейлист', pl_login_hint:'войди в soundcloud,\nчтобы видеть плейлисты',
    ed_saving:'сохраняем…', ed_saved:'сохранено', ed_save_err:'ошибка сохранения',
    ed_save_btn:'Сохранить', ed_dirty:'не сохранено', ed_unsaved:'Есть несохранённые изменения',
    ed_save_exit:'Сохранить и выйти', ed_discard:'Не сохранять',
    ed_add:'Добавить', ed_add_search:'Поиск', ed_add_recs:'Рекомендации',
    ed_added:'добавлено', ed_empty:'пусто — добавь треки ниже',
    ed_recs_empty:'рекомендаций нет', ed_rec_loading:'подбираем рекомендации…',
    ed_track_del:'убрать из плейлиста',
    pl_count_1:'трек', pl_count_2:'трека', pl_count_5:'треков',
    unlike_err:'ошибка: не удалось убрать лайк', like_err:'ошибка: не удалось поставить лайк',
    track_unavailable:'трек недоступен', no_title:'Без названия',
    userid_err:'не удалось получить userId', api_err:'ошибка api',
    artist_popular:'Популярные', artist_tracks:'Треки',
    artist_label:'Артист',
    artist_play_all:'Слушать всё',
    back:'назад',
    subscribe:'Подписаться', subscribed:'Вы подписаны',
    follow_err:'не удалось подписаться', unfollow_err:'не удалось отписаться',
    follow_check_retry:'Повторить проверку подписки',
    copy_link:'Скопировать ссылку', link_copied:'Ссылка скопирована', copy_link_err:'не удалось скопировать ссылку',
    start_station:'Запустить станцию', station_for:'Станция по треку', station_label:'Станция', station_exit:'выйти', station_err:'не удалось запустить станцию',
    add_to_pl:'Добавить в плейлист', add_pl_new:'новый плейлист', added_to:'добавлено в',
    removed_from:'удалено из', pl_rm_err:'не удалось удалить трек',
    dl_save:'Скачать', dl_folder:'Папка', dl_change:'изменить', dl_name:'Имя файла',
    dl_title:'Название', dl_artist:'Автор',
    dl_no_dir:'папка не выбрана', dl_no_auth:'нужен вход в SoundCloud',
    dl_no_stream:'у трека нет доступного звука',
    dl_resolve:'не удалось получить ссылку на файл',
    dl_not_audio:'сервер вернул не аудио — файл не записан',
    dl_resolving:'получаем ссылку…',
    dl_err:'не удалось скачать', dl_wait:'скачивание…', dl_ok:'скачано',
    dl_no_tags:'скачано, но без тегов и обложки',
    dl_no_cover:'скачано, но без обложки',
    dl_m4a:'скачано в m4a: для mp3 нужен ffmpeg',
    pl_in:'убрать из плейлиста', pl_out:'добавить в плейлист', pl_in_loading:'проверяем…',
    pl_add_err:'не удалось добавить трек', pl_list_err:'не удалось загрузить плейлисты',
    ed_title_ph:'Название плейлиста', ed_art_pick:'Выбрать обложку', ed_art_err:'не удалось загрузить обложку',
    accent_sub:'Свечения и цвет активных элементов интерфейса',
    accent_default:'По умолчанию', accent_lavender:'Лавандовый', accent_mint:'Мятный', accent_rose:'Розовый', accent_amber:'Янтарный', accent_cover:'От обложки',
    accent_cover_sub:'Динамически меняется под обложку трека',
    accent_seg_off:'Выкл', accent_seg_color:'Цвет',
    accent_off_sub:'Фоновые свечения скрыты, акцент — статичный серый',
    art_glow:'Мягкое свечение за обложкой', art_glow_sub:'Цветное пятно вокруг обложки в плеере. Меньше нагрузки на видеокарту, чем настоящее размытие',

    /* ── редактор темы ── */
    card_themes:'Темы',
    theme_random:'Удиви меня', theme_reset:'Сбросить', theme_mine:'своя',
    theme_standard:'Стандарт', theme_cover:'Обложка', theme_material:'Материал',
    theme_mine_list:'Свои темы', theme_save:'Сохранить тему', theme_delete:'Удалить тему',
    theme_name:'Название темы', theme_rename:'Переименовать тему', theme_name_save:'Сохранить',
    accent_random:'Случайный цвет',
    pick_color:'Взять цвет с экрана',
    accent_second:'Второй цвет',
    accent_quick:'Быстрый выбор',
    card_bg:'Фон',
    bg_seg_default:'Стандарт', bg_seg_color:'Цвет', bg_seg_gradient:'Градиент', bg_seg_cover:'Обложка',
    bg_from:'Откуда', bg_to:'Куда', bg_angle:'Угол',
    bg_sub_default:'Фон приложения: #07070a',
    bg_sub_custom:'Фон залит во всё окно — под содержимым',
    bg_sub_cover:'Фон едет за обложкой трека, плавно. Нужен живой акцент — включи его одной кнопкой',
    bg_cover_turn_on:'Взять акцент тоже от обложки',
    bg_sub_mica:'Материал окна рисует свой фон — свой поверх него класть нельзя',
    card_look:'Скругление', appearance_interface:'Интерфейс', appearance_accent:'Акцент',
    auto_hide_topbar:'Автоматически скрывать верхнюю панель',
    ui_radius:'Скругление', ui_radius_sub:'Углы карточек в настройках. Углы самого окна рисует система',
    card_ui:'Элементы интерфейса',
    progress_bar_style:'Стиль полосы прогресса', progress_bar_waveform:'Волна SoundCloud', progress_bar_classic:'Классическая', progress_bar_signal:'Живая волна',
    ui_hide_mini_player:'Миниплеер в шапке', ui_hide_mini_player_sub:'Обложка и управление треком вне плеера',
    ui_show_history:'История прослушивания', ui_show_playlists:'Плейлисты', ui_show_party:'Пати-режим',
    interface_font:'Шрифт интерфейса', interface_font_size:'Размер шрифта', interface_font_custom:'Свой шрифт',
    interface_font_import:'Выбрать TTF', interface_font_loading:'Загрузка шрифта…',
    interface_font_error:'Не удалось загрузить шрифт. Выбери рабочий файл TTF до 8 МБ.',
    ui_show_all:'Вернуть всё',
    source_label:'Источник', source_sub:'Какую библиотеку показывает приложение',
    source_local:'Локальные', source_sc:'Облако',
    card_covers:'Обложки',
    player_cover_mode:'Обложка в плеере', player_cover_square:'Квадратная', player_cover_full:'На весь блок',
    cover_tint:'Сила',
    cover_effect:'Эффект обложки',
    cover_preview:'Обложка текущего трека',
    cover_preview_empty:'У текущего трека нет обложки',
    cover_tint_off:'выкл',
    cover_recolor:'Перекраска', cover_recolor_none:'Нет',
    cover_recolor_off_desc:'Показывает обложки в исходных цветах.',
    cover_recolor_cover_desc:'Тонирует все обложки оттенком обложки текущего трека.',
    cover_recolor_accent_desc:'Тонирует все обложки системным цветом Windows.',
    cover_recolor_color_desc:'Тонирует все обложки выбранным цветом.',
    cover_tint_by_cover:'От обложки', cover_tint_by_accent:'Акцент Windows', cover_tint_by_color:'Свой цвет',
    sec_lyrics:'Текст песен',
    sec_discord:'Discord',
    shuffle_all:'Случайно', shuffle_empty:'Нечего перемешивать',
    lyrics_sources_sub:'Поиск идёт одновременно. Верхний источник выбирается первым, если нашёл текст.',
    lyrics_sources_title:'Источники текста',
    lyrics_display_title:'Отображение',
    lyrics_effect:'Эффект строки', lyrics_effect_plain:'Мягкий', lyrics_effect_glow:'Свечение', lyrics_effect_lift:'Подъём',
    lyrics_sync:'Подсветка', lyrics_sync_line:'По строкам', lyrics_sync_word:'По словам',
    lyrics_align:'Выравнивание', lyrics_align_start:'Слева', lyrics_align_center:'По центру',
    lyrics_size:'Размер текста', lyrics_follow:'Следовать за активной строкой',
    lyrics_shortcut:'Полноэкранный режим по F',
    lyrics_preview:'Пример подсветки текста',
    lyrics_preview_previous:'Город стихает за окном',
    lyrics_preview_active:'Я слышу музыку в тишине',
    lyrics_preview_next:'И свет ложится на стекло',
    lyrics_source_active:'Показывается', lyrics_source_cached:'Из кеша', lyrics_source_available:'Найден · выбрать',
    lyrics_source_searching:'Ищет…', lyrics_source_found:'Найден', lyrics_source_miss:'Нет текста',
    lyrics_source_error:'Ошибка', lyrics_source_timeout:'Тайм-аут', lyrics_source_unchecked:'Не проверялся',
    lyrics_source_timed:'С таймкодами', lyrics_source_plain:'Без таймкодов',
    lyrics_source_unknown:'Текст из кеша, источник неизвестен',
    lyrics_partial_failure:'Часть источников не ответила',
    lyrics_missing_query:'Укажи название трека для поиска',
    lyrics_off:'Выключенные', lyrics_synced:'синхронный',
    lyrics_up:'Выше по списку', lyrics_down:'Ниже по списку',
    lyrics_edit:'найти текст вручную',
    lyrics_edit_artist:'артист', lyrics_edit_title:'название трека',
    lyrics_edit_find:'найти', lyrics_edit_unpin:'сбросить',
    lyrics_refresh:'найти текст заново',
    lyrics_fullscreen:'полноэкранный текст', lyrics_close:'закрыть полноэкранный текст',
    lyrics_loading:'ищем текст…', lyrics_notfound:'текст не нашёлся',
    lyrics_err:'не удалось загрузить текст', lyrics_err_sub:'источники не ответили',
    lyrics_notfound_sub:'попробовали все включённые источники',
    lyrics_retry:'попробовать снова',
    lyrics_all_off:'Все источники выключены — искать негде',
  },
  en: {
    minimize:'Minimize', close:'Close',
    nav_tracks:'Tracks', nav_search:'Search', nav_player:'Player', nav_playlists:'Playlists',
    nav_discovery:'Wave', nav_settings:'Settings', nav_party:'listen together',
    wave_start:'Start Wave', wave_update:'Refresh Wave', wave_open:'Return to Wave', wave_exit:'Leave Wave',
    wave_loading:'Building your Wave…', wave_connect:'Connect SoundCloud',
    wave_seed_missing:'Play or like a SoundCloud track to start your Wave',
    wave_error:'Couldn’t start your Wave. Try again',
    wave_hide_track:'Hide track from Wave',
    wave_room:'Wave is available outside listening rooms',
    wave_mood:'Mood', wave_mood_calm:'Calm', wave_mood_flow:'In the zone', wave_mood_energy:'Energetic',
    wave_familiarity:'Familiarity', wave_new_share: value => `${value}% new`,
    wave_familiar:'Familiar', wave_new:'Discoveries',
    wave_pause_motion:'Pause wave animation', wave_resume_motion:'Resume wave animation',
    show_player_sidebar:'Show sidebar', hide_player_sidebar:'Hide sidebar',
    player_move_sidebar:'Move the track sidebar',
    player_move_bottom_list:'Move the track strip back to the side',
    player_move_party:'Move the listening room panel',
    player_resize_library:'Track list width', player_resize_party:'Listening room width',
    player_pick:'Pick a track',
    player_layout:'Player layout', player_layout_v1:'Classic', player_layout_v2:'Studio V2',
    eq_placement_sidebar_sub:'The equalizer button switches between the track list and sound controls.',
    lyrics_placement_inline_sub:'Lyrics temporarily replace the track list.',
    player_appearance:'Player', panel_placement:'Panel placement',
    placement_lyrics:'Lyrics', placement_eq:'Equalizer', placement_party:'Rooms',
    placement_tracks:'Replace tracks', placement_window:'Beside', placement_inline:'In player',
    lyrics_placement_player_sub:'Lyrics take the place of the title and artist.',
    party_placement_inline:'Inside the player', party_placement_inline_sub:'Rooms open in a sidebar opposite the tracks panel.',
    external_panel_sub:'A separate panel beside the app keeps the tracks visible.',
    panel_limit:'Two panels are already open. Close one to open another.',
    panel_error:'Could not open the separate panel.',
    player_volume:'Volume', player_seek:'Track position', player_lyrics:'Lyrics',
    player_repeat_off:'Repeat off', player_repeat_all:'Repeat list', player_repeat_one:'Repeat track',
    player_rename:'Rename track', player_find_track:'Show track in list',
    player_like:'Like track', player_unlike:'Unlike track',
    player_library_empty:'No tracks yet', player_clear_search:'Clear search',
    mini_player:'Mini player', playback_previous:'Previous track', playback_next:'Next track',
    mini_player_open:'Open player',
    queue_title:'Queue', queue_upcoming:'Up next',
    queue_empty:'Right-click a track and choose “Add to queue”.',
    queue_add:'Add to queue', queue_next:'Play next', queue_added:'Track added to queue',
    queue_added_next:'Track will play next', queue_back:'Back to track list', queue_clear:'Clear',
    queue_remove:'Remove from queue', queue_playing_status:'Now playing', queue_paused_status:'Paused',
    queue_manual:'Added manually', queue_reorder:'Drag or use ↑ and ↓',
    queue_more:'Show more', queue_end:'No more tracks in the queue', queue_repeat_one:'Repeating the current track',
    queue_autoplay:'Autoplay stations',
    queue_room:'Room queue', queue_room_empty:'Add a SoundCloud track to the room queue.',
    queue_unavailable:'Queued track is unavailable',
    nav_history:'Listening history', history_title:'History', history_subtitle:'Played in this app',
    history_count:'Listens: {n}', history_clear:'Clear', history_confirm_clear:'Delete history?',
    history_empty:'Your music will appear here', history_empty_hint:'Play a track. It will appear here after a few seconds.',
    history_play_error:'Could not play this track', history_login:'Sign in to soundcloud to play this track',
    history_recent_tracks:'Recently played',
    history_local:'local', history_unavailable:'File is no longer in your library',
    history_today:'Today', history_yesterday:'Yesterday',
    playback_play:'Play', playback_pause:'Pause', track_untitled:'Untitled track',
    /* см. ru — текст ужат до одной строки */
    mica_accent_lock:'Window material is incompatible with the accent glow and a custom background: while it is on, both are off.',
    mica_unsupported:'This system does not support window material — needs Windows 11',
    window_material:'Window material',
    window_effect:'Effect',
    window_transparency:'Transparency',
    window_effect_off:'No effect',
    window_effect_acrylic:'Acrylic',
    window_effect_mica:'Mica',
    window_effect_hyperglass:'HyperGlass',
    hyperglass_frost:'Frost',
    hyperglass_tint:'Tint',
    hyperglass_fallback:'HyperGlass is unavailable. Switched to Acrylic',
    acrylic_unsupported:'Could not enable Acrylic',
    unavailable:'unavailable',
    off:'off', sec:'s',
    cancel:'cancel',
    cache:'Cache',
    covers_cache:'SoundCloud covers cache', covers_cache_sub:'Saved track artwork',
    del:'delete', clear:'clear',
    likes_cache:'SoundCloud tracks cache', likes_cache_sub:'Likes list, reloads on login',
    sec_library:'Library', sec_playback:'Playback', sec_appearance:'Appearance',
    sec_system:'System', sec_about:'About',
    settings_title:'Settings',
    /* ❌ removed card_audio, autoplay, autoplay_sub, default_repeat,
       card_discord, lyrics_sources, accent_title, accent_off_title — см. ru */
    crossfade:'Crossfade', crossfade_sub:'Smooth overlap between tracks',
    crossfade_length:'Transition length', crossfade_curve:'Transition shape',
    crossfade_power:'Even', crossfade_smooth:'Soft', crossfade_linear:'Linear',
    crossfade_smart:'Adapt to short tracks', crossfade_intro:'Skip intro',
    crossfade_current:'Current track', crossfade_next:'Next track', crossfade_preview:'Transition curve',
    crossfade_short:'Short', crossfade_flow:'Smooth', crossfade_mix:'Long mix',
    crossfade_cut:'Quick cut', crossfade_radio:'Radio', crossfade_dj:'DJ mix',
    fx:'Effects',
    eq:'Equalizer', eq_on:'Enable', eq_on_sub:'Real-time tone shaping — for local files and soundcloud alike',
    eqp_flat:'Flat', eqp_bass:'Bass', eqp_vocal:'Vocal', eqp_treble:'Treble', eq_reset:'reset',
    eqp_punch:'Punch', eqp_air:'Air', eqp_rock:'Rock', eqp_electro:'Electro',
    width:'Stereo width', width_sub:'1× — as is, 2× — wider', mono:'mono',
    fx_page:'Sound effects', spatial:'Spatial audio', spatial_tab:'Stage',
    spatial_presets:'Stage presets', spatial_near:'Close', spatial_hall:'Hall', spatial_swirl:'Swirl',
    spatial_headphones:'Headphones', spatial_speakers:'Speakers',
    spatial_output:'Listening device', spatial_mode:'Source movement',
    spatial_point:'Point', spatial_orbit:'Orbit', spatial_front:'Front', spatial_back:'Back',
    spatial_source:'Sound source position. Use the arrow keys to move it',
    spatial_mix:'Immersion', spatial_width:'Stage width', spatial_room:'Room reflections',
    spatial_period:'Orbit period', spatial_seconds:'s / turn',
    db:'dB', hz:'Hz', khz:'kHz',
    speed_pitch:'Speed and pitch',
    speed:'Speed', hold_pitch:'Keep pitch',
    hold_pitch_sub:'Pitch stays put — only the tempo moves',
    pitch:'Pitch', semitones:'st',
    /* ❌ removed card_interface, hide_dividers, hide_dividers_sub — см. ru */
    discord_rpc:'Discord Rich Presence', discord_rpc_sub:'Show current track in Discord',
    discord_timestamp:'Timestamp',
    discord_ts_progress:'Progress', discord_ts_elapsed:'Elapsed', discord_ts_none:'None',
    discord_on_pause:'On pause',
    discord_pause_show:'Show', discord_pause_hide:'Hide',
    discord_cover:'Track artwork', discord_cover_sub:'Show art in presence',
    discord_st_off:'Discord is not running or RPC is off',
    discord_st_connecting:'Connecting to Discord…',
    discord_st_connected:'Discord connected',
    discord_st_lost:'Lost connection to Discord, reconnecting…',
    card_account:'Account', card_language:'Interface language', language_label:'Language',
    /* ❌ language_sub — см. ru */
    card_startup:'Startup',
    reduce_motion:'Reduce motion', reduce_motion_sub:'Windows animation preferences also apply',
    start_windows:'Launch at Windows startup', minimize_tray:'Minimize to tray',
    card_local:'Local music', music_folder:'Music folder', no_folder:'Not selected',
    remove:'Remove', choose:'Choose',
    min_dur:'Min. audio file duration', min_dur_sub:'Files shorter than this are skipped when scanning',
    min_dur_decrease:'Decrease minimum duration', min_dur_increase:'Increase minimum duration',
    secs:'sec',
    version:'Version', about_emblem:'Animate the seWer icon',
    repository_error:'Could not open GitHub',
    website:'Website', website_error:'Could not open the website',
    update_idle:'Updates', update_check:'Check for updates', update_checking:'Checking for updates…',
    update_available:'Update available', update_install:'Update and restart',
    update_whats_new:'What’s new', update_notes_empty:'Release notes are unavailable for this version.',
    update_history:'Update history', update_installed_version:'Installed version',
    update_studio_v2:'We redesigned the player.', update_try_studio_v2:'Try Studio V2',
    update_try_acrylic:'Try Acrylic',
    update_acrylic_notes:'• New: Acrylic gives the player and its covers a translucent look.\n• Bug fixes.',
    update_later:'Later', update_dialog_install:'Install',
    update_dialog_restart:'seWer will restart after installation.',
    update_current:'You’re on the latest version', update_checkFailed:'Could not check for updates',
    update_downloading:'Downloading update…', update_installing:'Starting the installer…',
    update_installFailed:'Could not install the update',
    profile_error:'Couldn’t verify your sign-in. Try again.',
    conn_error:'connection error',
    unknown:'unknown', logout:'log out',
    sc_not_connected:'SoundCloud is disconnected',
    sc_hint:'log in to see your likes,\nartists and subscriptions',
    opening_browser:'Waiting for sign-in…', login_browser:'Sign in to SoundCloud',
    sc_err_cert:'soundcloud.com did not open: your provider is serving a forged certificate. turn on a VPN',
    sc_err_blocked:'your provider serves a block page instead of soundcloud.com. a VPN is required',
    sc_err_offline:'soundcloud.com is not responding: check the connection',
    sc_err_closed:'Sign-in cancelled',
    sc_err_timeout:'the sign-in window closed after the 5 minute timeout — try again',
    sc_err_window:'the sign-in window did not open',
    sc_err_expired:'Your SoundCloud session expired',
    sc_expired_hint:'Sign in again to refresh your likes.',
    sc_login_again:'Sign in again', sc_likes_error:'Couldn’t load your likes', sc_likes_retry:'Retry',
    sc_err_proxy:'the proxy could not be parsed: use socks5://host:port or host:port',
    sc_local_proxy:'SoundCloud via Happ',
    sc_local_proxy_sub:'Open Happ and connect. seWer will find it automatically.',
    sc_proxy_connect:'Connect Happ', sc_proxy_check:'Check Happ',
    sc_proxy_checking:'Checking…', sc_proxy_disconnect:'Disconnect',
    sc_proxy_ready:'Connection verified. Quit and reopen seWer to apply the setting.',
    sc_proxy_verified:'SoundCloud is reachable through Happ.',
    sc_proxy_saved:'Local proxy is enabled in settings.',
    sc_proxy_off:'Quit and reopen seWer to disable the proxy.',
    sc_proxy_unreachable:'Happ was found, but SoundCloud is unreachable through it. Check the connection in Happ.',
    sc_proxy_not_running:'Open Happ, connect, and try again.',
    sc_proxy_discovery_failed:'Could not check running apps. Try again.',
    search_ph:'search',
    artists:'Artists', followers:'followers', tracks_label:'Tracks',
    search_best:'Top result', search_recent:'Recent searches', search_recent_clear:'clear',
    search_hint:'start typing a track, an artist\nor a playlist name',
    loading:'loading...',
    likes:'Likes', all_tracks:'All tracks',
    loading_dots:'loading...', updating:'updating...',
    search_short:'search',
    search_hinted:'search  (Ctrl+F)',
    sort_added:'by date', sort_artist:'by artist', sort_title:'by title', sort_dur:'by length',
    welcome_title:'welcome to seWer',
    welcome_sub:'choose a local music folder\nor log in to soundcloud to start',
    pick_folder:'choose folder', login_sc:'log in to soundcloud',
    loading_likes:'loading likes...', load_failed:'failed to load',
    not_found:'nothing found', no_likes:'no likes', retry:'retry',
    playlists_empty:'no playlists yet', playlists_empty_sub:'soundcloud playlists you like\nwill appear in this tab',
    pl_new_title:'New playlist', pl_create_err:'could not create playlist',
    pl_del:'Delete playlist', pl_del_sure:'delete?', pl_del_err:'could not delete playlist',
    sc_blocked:'soundcloud rate-limited requests (anti-bot) — wait a couple of minutes',
    pl_edit:'Edit playlist', pl_login_hint:'log in to soundcloud\nto see your playlists',
    ed_saving:'saving…', ed_saved:'saved', ed_save_err:'save failed',
    ed_save_btn:'Save', ed_dirty:'unsaved', ed_unsaved:'You have unsaved changes',
    ed_save_exit:'Save and exit', ed_discard:'Discard',
    ed_add:'Add tracks', ed_add_search:'Search', ed_add_recs:'Recommended',
    ed_added:'added', ed_empty:'empty — add tracks below',
    ed_recs_empty:'no recommendations', ed_rec_loading:'picking recommendations…',
    ed_track_del:'remove from playlist',
    pl_count_1:'track', pl_count_2:'tracks', pl_count_5:'tracks',
    unlike_err:'error: could not remove like', like_err:'error: could not add like',
    track_unavailable:'track unavailable', no_title:'Untitled',
    userid_err:'could not get userId', api_err:'api error',
    artist_popular:'Popular', artist_tracks:'Tracks',
    artist_label:'Artist',
    artist_play_all:'Play all',
    back:'back',
    subscribe:'Follow', subscribed:'Following',
    follow_err:'could not follow', unfollow_err:'could not unfollow',
    follow_check_retry:'Retry follow check',
    copy_link:'Copy link', link_copied:'Link copied', copy_link_err:'could not copy link',
    start_station:'Start station', station_for:'Station for', station_label:'Station', station_exit:'exit', station_err:'could not start station',
    add_to_pl:'Add to playlist', add_pl_new:'new playlist', added_to:'added to',
    removed_from:'removed from', pl_rm_err:'could not remove the track',
    dl_save:'Download', dl_folder:'Folder', dl_change:'change', dl_name:'File name',
    dl_title:'Title', dl_artist:'Artist',
    dl_no_dir:'no folder selected', dl_no_auth:'SoundCloud login required',
    dl_no_stream:'no playable audio for this track',
    dl_resolve:'could not get a file url',
    dl_not_audio:'server returned non-audio — nothing was written',
    dl_resolving:'getting the file url…',
    dl_err:'download failed', dl_wait:'downloading…', dl_ok:'downloaded',
    dl_no_tags:'downloaded, but without tags and cover',
    dl_no_cover:'downloaded, but without the cover',
    dl_m4a:'downloaded as m4a: mp3 needs ffmpeg',
    pl_in:'remove from playlist', pl_out:'add to playlist', pl_in_loading:'checking…',
    pl_add_err:'could not add the track', pl_list_err:'could not load playlists',
    ed_title_ph:'Playlist name', ed_art_pick:'Choose cover', ed_art_err:'cover upload failed',
    accent_sub:'Glow effects and the color of active interface elements',
    accent_default:'Default', accent_lavender:'Lavender', accent_mint:'Mint', accent_rose:'Rose', accent_amber:'Amber', accent_cover:'From cover',
    accent_cover_sub:'Dynamically follows the current track artwork',
    accent_seg_off:'Off', accent_seg_color:'Color',
    accent_off_sub:'Background glows hidden, accent is flat gray',
    art_glow:'Soft glow behind artwork', art_glow_sub:'Colored halo around the cover in the player. Cheaper for the GPU than a real blur',

    /* ── theme editor ── */
    card_themes:'Themes',
    theme_random:'Surprise me', theme_reset:'Reset', theme_mine:'custom',
    theme_standard:'Standard', theme_cover:'Artwork', theme_material:'Material',
    theme_mine_list:'Your themes', theme_save:'Save theme', theme_delete:'Delete theme',
    theme_name:'Theme name', theme_rename:'Rename theme', theme_name_save:'Save',
    accent_random:'Random color',
    pick_color:'Pick a color from the screen',
    accent_second:'Second color',
    accent_quick:'Quick pick',
    card_bg:'Background',
    bg_seg_default:'Default', bg_seg_color:'Solid', bg_seg_gradient:'Gradient', bg_seg_cover:'Cover',
    bg_from:'From', bg_to:'To', bg_angle:'Angle',
    bg_sub_default:'Application background: #07070a',
    bg_sub_custom:'Painted across the whole window, under the content',
    bg_sub_cover:'The background follows the track artwork, smoothly. Needs a live accent — turn it on with one button',
    bg_cover_turn_on:'Take the accent from the cover too',
    bg_sub_mica:'Window material paints its own background — nothing can be layered on top',
    card_look:'Corners', appearance_interface:'Interface', appearance_accent:'Accent',
    auto_hide_topbar:'Automatically hide the top bar',
    ui_radius:'Corner radius', ui_radius_sub:'Corners of the settings cards. The window corners are drawn by the system',
    card_ui:'Interface elements',
    progress_bar_style:'Progress bar style', progress_bar_waveform:'SoundCloud waveform', progress_bar_classic:'Classic', progress_bar_signal:'Live wave',
    ui_hide_mini_player:'Titlebar mini player', ui_hide_mini_player_sub:'Artwork and playback controls outside the player',
    ui_show_history:'Listening history', ui_show_playlists:'Playlists', ui_show_party:'Listening party',
    interface_font:'Interface font', interface_font_size:'Font size', interface_font_custom:'Custom font',
    interface_font_import:'Choose TTF', interface_font_loading:'Loading font…',
    interface_font_error:'Could not load the font. Choose a valid TTF file up to 8 MB.',
    ui_show_all:'Show everything',
    source_label:'Source', source_sub:'Which library the app shows',
    source_local:'Local', source_sc:'Cloud',
    card_covers:'Artwork',
    cover_tint:'Strength',
    cover_effect:'Artwork effect',
    player_cover_mode:'Player artwork', player_cover_square:'Square', player_cover_full:'Full panel',
    cover_preview:'Current track artwork',
    cover_preview_empty:'The current track has no artwork',
    cover_tint_off:'off',
    cover_recolor:'Recolour artwork', cover_recolor_none:'None',
    cover_recolor_off_desc:'Shows artwork in its original colours.',
    cover_recolor_cover_desc:'Tints all artwork using a colour from the current track’s cover.',
    cover_recolor_accent_desc:'Tints all artwork using the Windows accent colour.',
    cover_recolor_color_desc:'Tints all artwork using the colour you choose.',
    cover_tint_by_cover:'From artwork', cover_tint_by_accent:'Windows accent', cover_tint_by_color:'Custom colour',
    sec_lyrics:'Lyrics',
    sec_discord:'Discord',
    shuffle_all:'Shuffle', shuffle_empty:'Nothing to shuffle',
    lyrics_sources_sub:'Sources search at the same time. The highest source with a match is selected first.',
    lyrics_sources_title:'Lyrics sources',
    lyrics_display_title:'Display',
    lyrics_effect:'Line effect', lyrics_effect_plain:'Soft', lyrics_effect_glow:'Glow', lyrics_effect_lift:'Lift',
    lyrics_sync:'Highlight', lyrics_sync_line:'By line', lyrics_sync_word:'By word',
    lyrics_align:'Alignment', lyrics_align_start:'Left', lyrics_align_center:'Center',
    lyrics_size:'Text size', lyrics_follow:'Follow the active line',
    lyrics_shortcut:'Fullscreen shortcut (F)',
    lyrics_preview:'Lyrics highlight preview',
    lyrics_preview_previous:'The city quiets down outside',
    lyrics_preview_active:'I hear music in the silence',
    lyrics_preview_next:'And light settles on the glass',
    lyrics_source_active:'Showing', lyrics_source_cached:'From cache', lyrics_source_available:'Found · switch',
    lyrics_source_searching:'Searching…', lyrics_source_found:'Found', lyrics_source_miss:'No lyrics',
    lyrics_source_error:'Error', lyrics_source_timeout:'Timed out', lyrics_source_unchecked:'Not checked',
    lyrics_source_timed:'Timed lyrics', lyrics_source_plain:'Plain lyrics',
    lyrics_source_unknown:'Cached lyrics, source unknown',
    lyrics_partial_failure:'Some sources did not respond',
    lyrics_missing_query:'Enter a track title to search',
    lyrics_off:'Turned off', lyrics_synced:'synced',
    lyrics_up:'Move up', lyrics_down:'Move down',
    lyrics_edit:'search for the lyrics by hand',
    lyrics_edit_artist:'artist', lyrics_edit_title:'track title',
    lyrics_edit_find:'search', lyrics_edit_unpin:'reset',
    lyrics_refresh:'search for the lyrics again',
    lyrics_fullscreen:'fullscreen lyrics', lyrics_close:'close fullscreen lyrics',
    lyrics_loading:'looking for lyrics…', lyrics_notfound:'lyrics not found',
    lyrics_err:'could not load lyrics', lyrics_err_sub:'sources did not respond',
    lyrics_notfound_sub:'tried every enabled source',
    lyrics_retry:'try again',
    lyrics_all_off:'All sources are turned off — nowhere to look',
  },
};
const LangContext = React.createContext('ru');
function useLang() {
  const lang = React.useContext(LangContext);
  return React.useCallback(key => STRINGS[lang]?.[key] ?? STRINGS.ru[key] ?? key, [lang]);
}
/* Язык как есть, без функции-переводчика. Нужен там, где значение
   ПРОИЗВОДИТСЯ из языка, а не переводится: имя своей темы по оттенку. */
function useLangCode() {
  return React.useContext(LangContext);
}

/* ── MarqueeText ─────────────────────────────────────────────────────────── */
function MarqueeText({ text, style, onClick, maxWidth }) {
  const outerRef = useRef(null);
  const [clipped, setClipped] = useState(false);
  const [showTip, setShowTip] = useState(false);

  useLayoutEffect(() => {
    const el = outerRef.current;
    if (!el) return;
    setClipped(el.scrollWidth > el.clientWidth + 1);
  }, [text, maxWidth]);

  return (
    <div style={{
      position:'relative',
      ...(maxWidth != null ? { width:'fit-content', maxWidth } : { flex:1, minWidth:0 }),
    }}>
      <div ref={outerRef} data-marquee-text="" onClick={onClick}
        onMouseEnter={() => { if (clipped) setShowTip(true); }}
        onMouseLeave={() => setShowTip(false)}
        style={{
          overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
          textAlign:'center',
          cursor: onClick ? 'pointer' : 'default',
          ...style,
        }}>
        {text}
      </div>
      {showTip && (
        <div style={{
          position:'absolute', bottom:'calc(100% + 8px)', left:'50%',
          translate:'-50% 0',
          background:'rgba(18,18,24,0.97)',
          border:'1px solid rgba(255,255,255,0.08)',
          borderRadius:8, padding:'6px 12px',
          fontSize: 'var(--fs-md)', whiteSpace:'nowrap',
          pointerEvents:'none', zIndex:1000,
          color:'rgba(255,255,255,0.78)',
          boxShadow:'0 4px 20px rgba(0,0,0,0.55)',
          animation:'fadeInUp 0.15s ease',
        }}>
          {text}
        </div>
      )}
    </div>
  );
}

/* ── LikeHeart ───────────────────────────────────────────────────────────── */
/* сердце-лайк: маска по PNG, заливка currentColor → красится в accent без фильтров */
function LikeHeart({ liked, size, className, style }) {
  return (
    <span className={className} style={{
      display:'block', width:size, height:size,
      background: liked ? 'var(--accent)' : 'currentColor',
      WebkitMaskImage:`url('${liked ? '../assets/heart1.png' : '../assets/heart0.png'}')`,
      WebkitMaskSize:'contain', WebkitMaskRepeat:'no-repeat', WebkitMaskPosition:'center',
      ...style,
    }}/>
  );
}

/* ── корни вкладок («стопка») ──────────────────────────────────────────────
   Все вьюхи лежат одной стопкой (position:absolute; inset:0) и прячутся
   прозрачностью, а не размонтированием: так дешевле, и анимация входа не
   рвётся. Но `opacity:0` в WebView2 НЕ исключает поддерево из hit-test:
   элемент невидим, а клики ловит — стоит потомку вернуть себе
   `pointerEvents:'auto'`, а он есть почти у каждой кнопки.
   `pointerEvents:'none'` на корне поэтому не спасал: скрытая вкладка
   продолжала перехватывать клики у видимой. Отсюда были и «ушёл с поиска, а
   он всё ещё нажимается», и «в настройках кнопки не те, что под курсором» —
   просто вкладка лежит в дереве ПОСЛЕ текущей и перекрывает её.

   `visibility:hidden` выключает hit-test на всём поддереве гарантированно и
   на layout не влияет (размеры остаются, framer измеряет как обычно).
   Задержка в transition нужна только на скрытие — чтобы анимация opacity
   успела доехать; при показе visibility переключается сразу, иначе первое
   0.14с элемент был бы невидим. */
const stackRoot = (visible, fadeMs = 0.14) => ({
  position:'absolute', inset:0,
  opacity: visible ? 1 : 0,
  visibility: visible ? 'visible' : 'hidden',
  pointerEvents: visible ? 'auto' : 'none',
  transition:`opacity ${fadeMs}s ease, visibility 0s linear ${visible ? '0s' : `${fadeMs}s`}`,
});

/* ── аудио-движок: эквалайзер, скорость, тон ───────────────────────────────
   Зачем свой граф. Web Audio — единственный способ и править тембр, и менять
   тон независимо от скорости: у `<audio>` есть только `playbackRate`, который
   всегда тянет за собой высоту. Значит медиаэлемент нужно завести в
   AudioContext (`createMediaElementSource`) и дальше гнать сигнал по цепочке
   фильтров.

   ⚠️ Два свойства этой схемы, которые легко забыть:
   1) `crossOrigin='anonymous'` на элементе ОБЯЗАТЕЛЕН и обязан стоять ДО
      первого `src`. Без него кросс-доменный поток (soundcloud отдаёт треки с
      cf-media.sndcdn.com) считается «испорченным», и Chromium глушит узел
      источника — трек просто замолкает при включённом эквалайзере. Проверено:
      CDN отдаёт `access-control-allow-origin: *`, asset-протокол tauri —
      заголовок с origin окна, а hls идёт через MSE (blob:), где CORS вообще
      не участвует.
   2) как только для элемента вызван `createMediaElementSource`, звук идёт
      ТОЛЬКО через граф. Если AudioContext окажется в состоянии `suspended`
      (политика автовоспроизведения), будет тишина. Поэтому `resume()` зовём
      из обработчиков play и из первого клика по окну.

   Громкость и кроссфейд остаются на `element.volume` — он применяется до
   источника, поэтому граф их не ломает и переписывать fade-код не нужно. */

/* полосы. Крайние — полки: peaking у самого низа/верха режет за пределами
   слышимого, а полка двигает весь диапазон, как на настоящем эквалайзере */
const EQ_BANDS = [
  { hz:    60, type: 'lowshelf',  q: 0.7 },
  { hz:   170, type: 'peaking',   q: 1.0 },
  { hz:   350, type: 'peaking',   q: 1.0 },
  { hz:  1000, type: 'peaking',   q: 1.0 },
  { hz:  3500, type: 'peaking',   q: 1.0 },
  { hz:  8000, type: 'peaking',   q: 1.0 },
  { hz: 15000, type: 'highshelf', q: 0.7 },
];
const EQ_FLAT = EQ_BANDS.map(() => 0);
/* ±12 дБ: на 18 дБ любой пресет упирается в клиппинг на мастеринге, а
   пользователь всё равно слышит только «громче», а не «другой тембр» */
const EQ_GAIN_MAX = 12;

/* Пресеты по полосам выше. Значения — в дБ. */
const EQ_PRESETS = {
  flat:  [0, 0, 0, 0, 0, 0, 0],
  bass:  [7, 5, 1, -1, -1, 0, 1],
  vocal: [-3, -1, 2, 5, 3, 1, 0],
  treble:[-2, -1, 0, 0, 2, 4, 5],
  punch: [-1, 4, 3, -1, 0, 1, -1],
  air:   [-1, -2, -1, 0, 0, 1, 6],
  rock:  [3, 2, -1, -2, 2, 3, 2],
  electro:[4, 3, 0, -2, 0, 2, 3],
};

/* 0.75–1.25: шире было 0.5–2, но на краях стретчер уже «пластилит» — форма
   волны слышна на голосе, а вернуть ползунок в 1× приходилось на глаз. четверти
   в обе стороны хватает и подкасту, и медленным вещам */
const SPEED_MIN = 0.75, SPEED_MAX = 1.25;
const PITCH_MAX = 12;          /* полутона в обе стороны */

/* ── переживание hot-reload (только dev) ────────────────────────────────────
   правка этого файла в dev окно не перезагружает, но модуль пересоздаёт и все
   эффекты прогоняет заново: cleanup глушил <audio>, стирал `src`, обнулял
   `_afx` — и музыка обрывалась на каждой правке, даже если менялась одна цифра
   в отступе кнопки.

   Пережить подмену модуля может только `import.meta.hot.data`, поэтому туда
   уходит то, что пересоздать нельзя: сами <audio> (для элемента
   `createMediaElementSource` вызывается один раз в жизни) и AudioContext с
   узлами. Всё остальное состояние и так лежит в хуках — react-refresh их
   сохраняет. */
const HOT = import.meta.hot;
const HOT_STORE = HOT ? HOT.data : {};
/* выставляется ровно перед подменой модуля. cleanup этого модуля читает флаг и
   понимает: окно не закрывают, обрывать воспроизведение нельзя */
let hotSwapping = false;
if (HOT) HOT.dispose(() => { hotSwapping = true; });
/* форма цепочки в afxAttach. старый контекст годится, только пока она та же,
   иначе в живом графе остались бы узлы прошлой версии. меняешь цепочку —
   подними число: окно один раз перезагрузится и соберёт граф заново */
/* 12 — защита от хрипа, 13 — стерео-буст 2× на общей шине, 14 — защита убрана */
const AFX_SCHEMA = 14;

/* перевесить обработчики деки так, чтобы после подмены модуля на элементе не
   остались прежние: иначе timeupdate обрабатывался бы дважды, трижды, ... */
const DECK_PLAYBACK_EVENTS = ['playing', 'pause', 'waiting', 'seeking', 'seeked', 'ratechange', 'loadedmetadata', 'durationchange', 'ended', 'emptied', 'timeupdate'];

function unbindDeck(el) {
  if (el.__sewTime)  el.removeEventListener('timeupdate', el.__sewTime);
  if (el.__sewEnded) el.removeEventListener('ended',      el.__sewEnded);
  if (el.__sewRpc) for (const event of DECK_PLAYBACK_EVENTS) el.removeEventListener(event, el.__sewRpc);
  el.__sewTime = el.__sewEnded = el.__sewRpc = null;
}

function bindDeck(el, onTime, onEnded, onPlayback) {
  unbindDeck(el);
  el.__sewTime  = onTime;
  el.__sewEnded = onEnded;
  el.addEventListener('timeupdate', onTime);
  el.addEventListener('ended',      onEnded);
  el.__sewRpc = event => {
    const changed = updateDiscordPlayback(el, event.type);
    if (event.type === 'playing') afxResume();
    if (changed || event.type === 'playing') onPlayback?.(event);
  };
  for (const event of DECK_PLAYBACK_EVENTS) el.addEventListener(event, el.__sewRpc);
}

/* Звук правится ОДНИМ AudioContext на приложение: два контекста дали бы две
   разные временные базы и рассинхрон дек в кроссфейде. */
let _afx = HOT_STORE.afx && HOT_STORE.afx.schema === AFX_SCHEMA ? HOT_STORE.afx : null;
if (HOT_STORE.afx && !_afx) HOT?.invalidate?.();   /* цепочка поменялась — перезагрузка честнее */

/* Обе деки сходятся на общей шине пространственной обработки. */
function afxEnsureBus() {
  const fx = _afx;
  if (!fx) return;
  if (fx.bus) {
    // Smoothly return the old matrix to unity if a live graph survived hot reload.
    const width = fx.bus.width;
    if (width && !width.neutral) {
      const time = fx.ctx.currentTime;
      for (const [node, gain] of [[width.ll, 1], [width.rr, 1], [width.lr, 0], [width.rl, 0]]) {
        node.gain.setTargetAtTime(gain, time, 0.02);
      }
      width.neutral = true;
    }
    return;
  }
  const input = fx.ctx.createGain();
  input.channelCount = 2;
  input.channelCountMode = 'explicit';
  input.connect(fx.ctx.destination);
  fx.bus = { input, output: input };
}

function afxApplySpatial(settings, preview) {
  const fx = _afx;
  if (!fx?.bus || (!settings.enabled && !fx.bus.spatial)) return;
  const bus = fx.bus;
  if (!bus.spatial) {
    if (!bus.output) {
      // Upgrade a live graph from before spatial audio without replacing either deck.
      bus.input.channelCount = 2;
      bus.input.channelCountMode = 'explicit';
      bus.output = fx.ctx.createChannelMerger(2);
      const { ll, lr, rl, rr } = bus.width;
      for (const [node, channel] of [[ll, 0], [rl, 0], [lr, 1], [rr, 1]]) {
        node.disconnect();
        node.connect(bus.output, 0, channel);
      }
    } else {
      bus.output.disconnect(fx.ctx.destination);
    }
    bus.spatial = createSpatialEffect(fx.ctx, bus.output, fx.ctx.destination);
  }
  bus.spatial.apply(settings, preview);
}

/* состояние загрузки процессора тона: null — ещё не начинали,
   промис — грузится, 'fail' — не вышло, { SoundTouchNode } — готов.
   Ворклет нужен ТОЛЬКО тону: эквалайзер живёт на biquad-фильтрах и его
   не грузит, иначе 70 КБ скрипта висели бы в памяти у всех подряд.
   готовый берём из хранилища: ворклет привязан к контексту, и после правки
   файла его пришлось бы регистрировать в том же контексте второй раз. */
let _st = HOT_STORE.st || null;

/* Ленивый граф: пока ни эквалайзер не включён, ни скорость/тон не сдвинуты,
   ни одного узла не создаём — апп не должен платить за фичу, которой не
   пользуются. Как только понадобилось — поднимаем контекст и подключаем в
   него ОБЕ деки (уже созданные и будущие). */
function afx() {
  if (_afx) return _afx;
  const Ctor = window.AudioContext || window.webkitAudioContext;
  const ctx = new Ctor({ latencyHint: 'playback' });
  _afx = { ctx, decks: new Map(), eqOn: false, gains: EQ_FLAT.slice(), speed: 1, preserve: true, pitch: 0, schema: AFX_SCHEMA };
  HOT_STORE.afx = _afx;
  /* контекст создан вне пользовательского жеста — он стартует suspended.
     resume() из первого клика/play (см. afxResume) это лечит */
  return _afx;
}

function afxResume() {
  const fx = _afx;
  if (!fx) return;
  if (fx.ctx.state !== 'running') fx.ctx.resume().catch(() => {});
}

/* Цепочка одной деки: источник → 7 полос → (тон) → выход.
   ⚠️ выход отдельным GainNode, а НЕ сразу destination: узлы тона вставляются
   между полосами и выходом, и без такой точки их пришлось бы перекоммутировать
   вручную при каждом включении/выключении, рискуя оставить деку без звука. */
function afxAttach(audio) {
  /* граф поднимаем только по требованию: если ни эквалайзер, ни транспорт
     ещё не включали, подключать элемент некуда и незачем */
  const fx = _afx;
  if (!fx || !audio) return null;

  /* Смена src сбрасывает скорость элемента (см. defaultPlaybackRate в
     afxApplyTransport): переустанавливаем профиль на каждый новый трек.
     Слушатель один и тот же на элемент, поэтому старый снимаем — иначе после
     правки файла тут остались бы функции прошлой версии модуля. */
  if (audio.__sewTransport) audio.removeEventListener('loadstart', audio.__sewTransport);
  audio.__sewTransport = () => { if (_afx) afxApplyTransport(); };
  audio.addEventListener('loadstart', audio.__sewTransport);

  const seen = fx.decks.get(audio);
  if (seen) return seen;
  const src = fx.ctx.createMediaElementSource(audio);
  const filters = EQ_BANDS.map(b => {
    const f = fx.ctx.createBiquadFilter();
    f.type = b.type;
    f.frequency.value = b.hz;
    f.Q.value = b.q;
    f.gain.value = 0;
    return f;
  });
  const out = fx.ctx.createGain();
  filters.forEach((f, i) => (i === 0 ? src.connect(f) : filters[i - 1].connect(f)));
  /* в общую шину, а не прямо в destination: только так обработка видит сумму
     двух дек при кроссфейде. шина создаётся здесь же. */
  afxEnsureBus();
  out.connect(fx.bus.input);
  const deck = { src, filters, out, tail: filters[filters.length - 1], st: null };
  fx.decks.set(audio, deck);
  deck.tail.connect(out);
  /* полосы и транспорт уже могут быть сдвинуты: вторая дека появляется при
     первом кроссфейде, то есть уже после того, как включили эквалайзер */
  deck.filters.forEach((f, i) => {
    f.gain.setTargetAtTime(fx.eqOn ? (fx.gains[i] || 0) : 0, fx.ctx.currentTime, 0.02);
  });
  afxApplyTransport();        /* выставит скорость/тон и подключит ворклет */
  return deck;
}

/* Эквалайзер: включение и профиль. Значения едут плавно (setTargetAtTime),
   иначе на каждом движении ползунка был бы щелчок. */
function afxApplyEq(on, gains) {
  if (!_afx) {
    if (!on) return;                       /* выключен и графа нет — ничего не делаем */
    /* включили — граф нужен, деки подключит эффект App через afxAttach */
    afx();
  }
  const fx = _afx;
  fx.eqOn = !!on;
  fx.gains = (gains || EQ_FLAT).slice();
  const t0 = fx.ctx.currentTime;
  fx.decks.forEach(deck => {
    deck.filters.forEach((f, i) => {
      const g = fx.eqOn ? (fx.gains[i] || 0) : 0;
      f.gain.setTargetAtTime(g, t0, 0.02);
    });
  });
}

/* Модуль процессора тона грузим динамически: 70 КБ воркл-скрипта нужны только
   тем, кто реально двигает тон. Vite кладёт его отдельным файлом-ассетом
   (`?url`), а не в бандл. */
function afxLoadSt() {
  const fx = _afx;
  if (!fx || _st) return _st;
  _st = (async () => {
    try {
      const [{ SoundTouchNode }, proc] = await Promise.all([
        import('@soundtouchjs/audio-worklet'),
        import('@soundtouchjs/audio-worklet/processor?url'),
      ]);
      await SoundTouchNode.register(fx.ctx, proc.default);
      const ready = { SoundTouchNode };
      _st = ready;
      HOT_STORE.st = ready;
      afxApplyTransport();       /* тон могли сдвинуть, пока ворклет грузился */
      return ready;
    } catch (e) {
      console.warn('[audio] процессор тона не загрузился:', e);
      _st = 'fail';
      return null;
    }
  })();
  /* промис тоже кладём в хранилище: иначе подмена модуля на середине загрузки
     начала бы регистрацию ворклета в том же контексте второй раз */
  HOT_STORE.st = _st;
  return _st;
}

/* Скорость и тон.
   Скорость меняется на самом элементе (`playbackRate`): только так
   `currentTime` идёт с той же скоростью, что и звук, — иначе прогресс-бар,
   полоса в дискорде и оставшееся время врут.

   ⚠️ Тон. `<audio>` при `playbackRate ≠ 1` меняет и высоту. Держать её на
   месте элемент умеет сам (`preservesPitch`), а вот сдвинуть на N полутонов —
   нет. Поэтому при `pitch ≠ 0` включается ворклет soundtouch, и правила такие:

   • элемент отдаёт сырое смещение (`preservesPitch = false`): на входе темп `r`
     и высота `r`;
   • ворклету сообщаем ту же `r` — процессор делит на неё
     (`soundtouch-processor.js`: `pitch = 2^(semitones/12) / playbackRate`) и
     возвращает высоту к исходной, добавляя наши полутона;
   • если тональность держать не надо, `playbackRate` ворклета = 1, и высота
     остаётся сдвинутой вместе со скоростью.

   Темп в обоих случаях остаётся `r`: транспондер ворклета скорость не трогает,
   её держит стретчер при tempo = 1. */
function afxApplyTransport() {
  const fx = _afx;
  if (!fx) return;
  const rate = fx.speed, semis = fx.pitch, keep = fx.preserve;
  const stMod = _st && _st.SoundTouchNode ? _st : null;
  if (semis !== 0) afxLoadSt();

  fx.decks.forEach((deck, audio) => {
    /* defaultPlaybackRate, а не только playbackRate: `load()` (его вызывает
       любая смена src) сбрасывает текущую скорость к дефолтной, и новый трек
       стартовал бы на 1× до первой правки ползунка. дефолт держим равным
       скорости — тогда сброс возвращает её же */
    audio.defaultPlaybackRate = rate;
    audio.playbackRate = rate;
    const useSt = semis !== 0;
    /* без ворклета высоту держит сам элемент — это бесплатно и качественнее
       любого стретчера, поэтому на чистой скорости идём нативным путём */
    audio.preservesPitch = !useSt && keep;

    if (!useSt) {
      if (deck.st) {
        try { deck.tail.disconnect(deck.st); } catch {}
        try { deck.st.disconnect(deck.out); } catch {}
        deck.tail.connect(deck.out);
        deck.st = null;
      }
      return;
    }

    if (!stMod) return;              /* ворклет ещё грузится — ждём */
    if (!deck.st) {
      deck.st = new stMod.SoundTouchNode({ context: fx.ctx });
      try { deck.tail.disconnect(deck.out); } catch {}
      deck.tail.connect(deck.st);
      deck.st.connect(deck.out);
    }
    deck.st.playbackRate.value = keep ? rate : 1;
    deck.st.pitchSemitones.value = semis;
  });
}

/* Единая точка правки транспорта из настроек: одно поле за раз.
   Граф поднимаем только если правка реально что-то меняет. */
function afxTransport(patch) {
  const needed = patch.pitch ? true : (patch.speed != null && patch.speed !== 1);
  if (!_afx && !needed) return;
  const fx = afx();
  if (patch.speed != null)  fx.speed = Math.min(SPEED_MAX, Math.max(SPEED_MIN, Number(patch.speed) || 1));
  if (patch.pitch != null)  fx.pitch = Math.max(-PITCH_MAX, Math.min(PITCH_MAX, Number(patch.pitch) || 0));
  if (patch.preserve != null) fx.preserve = !!patch.preserve;
  afxApplyTransport();
}

/* ── Progress Bar ────────────────────────────────────────────────────────── */
const PLAYER_PROGRESS_ENTRANCE_MS = 280;

function ProgressBar({ progressRef, audioRef, total, onSeek, onSeekEnd, isPlaying, visible, disabled = false, label, positionVersion, waveformPath, classic = false, signal = false, soloSignal = false, trackId, entranceDelay = 0 }) {
  const reduced = useReducedMotion();
  const seekRef          = useRef(null);
  const trackRef         = useRef(null);
  const fillRef          = useRef(null);
  const thumbRef         = useRef(null);
  const glowRef          = useRef(null);
  const signalKickRef    = useRef(null);
  const classicRef       = useRef(classic);
  classicRef.current = classic;
  const rafRef           = useRef(null);
  const dragging         = useRef(false);
  const visibleRef       = useRef(visible);
  const elapsedSpanRef   = useRef(null);
  const remainingSpanRef = useRef(null);
  const totalRef         = useRef(total);
  totalRef.current = total;
  const isPlayingRef     = useRef(isPlaying);
  isPlayingRef.current = isPlaying;
  const [hover, setHover]   = useState(false);
  const [active, setActive] = useState(false);
  const [waveReady, setWaveReady] = useState(false);
  const [liveBarCount, setLiveBarCount] = useState(32);

  const initP = useRef(progressRef.current).current;

  /* ширина дорожки в css-px. кэшируется, потому что читать offsetWidth
     в rAF — это принудительный layout каждый кадр. меняется только на
     ресайзе, ловится ResizeObserver'ом */
  const trackWRef = useRef(0);

  const drawRef = useRef(null);
  const kick = () => {
    if (!document.hidden && visibleRef.current && rafRef.current == null && drawRef.current) {
      rafRef.current = requestAnimationFrame(drawRef.current);
    }
  };

  useEffect(() => {
    visibleRef.current = visible;
    if (visible) kick();
    else { cancelAnimationFrame(rafRef.current); rafRef.current = null; }
  }, [visible]);

  useEffect(() => { kick(); signalKickRef.current?.(); }, [isPlaying]);
  useEffect(() => { kick(); }, [positionVersion, classic, signal]);
  useEffect(() => { if (disabled) { dragging.current = false; setActive(false); } }, [disabled]);

  useEffect(() => {
    const meter = trackRef.current;
    if (!signal || !visible || reduced || !meter) return;

    const bandFrequencies = [45, 165, 450, 1250, 3500, 12000];
    const levels = new Float32Array(bandFrequencies.length - 1);
    const painted = new Uint8Array(levels.length);
    const signalGainDb = 20 * Math.log10(0.2);
    let audio, tap, samples, bandEdges, frame;
    let lastDraw = -Infinity;
    let retryAt = 0;
    let refreshCapture = false;
    let windowMoving = false;
    const paint = () => {
      for (let i = 0; i < levels.length; i++) {
        const level = Math.round(levels[i] * 100);
        if (level === painted[i]) continue;
        painted[i] = level;
        meter.style.setProperty(`--live-band-${i}`, String(level / 100));
      }
    };
    const draw = now => {
      frame = null;
      if (document.hidden || windowMoving) return;
      if (audio !== audioRef.current) {
        tap?.dispose();
        tap = null;
        audio = audioRef.current;
        retryAt = 0;
        levels.fill(0);
        paint();
      }
      const elapsed = lastDraw === null ? 16 : Math.min(now - lastDraw, 32);
      if (elapsed >= 16) {
        lastDraw = now;
        const paused = !isPlayingRef.current || audio?.paused || audio?.ended;
        const playing = audio && !paused && !audio.seeking && audio.readyState >= 2;
        if (paused && tap) {
          tap.dispose();
          tap = null;
          retryAt = 0;
        }
        if (playing && !tap && now >= retryAt) {
          retryAt = now + 1000;
          tap = connectPlaybackAnalyser(audio, { beforeVolume: true, refreshCapture });
          if (tap) {
            refreshCapture = false;
            const { analyser } = tap;
            samples = new Float32Array(analyser.frequencyBinCount);
            const hzPerBin = analyser.context.sampleRate / analyser.fftSize;
            bandEdges = bandFrequencies.map(hz =>
              Math.min(samples.length - 1, Math.max(1, Math.round(hz / hzPerBin))));
          }
        }
        if (playing && tap) {
          const { analyser } = tap;
          analyser.getFloatFrequencyData(samples);
          const rangeDb = analyser.maxDecibels - analyser.minDecibels;
          for (let i = 0; i < levels.length; i++) {
            const end = Math.max(bandEdges[i] + 1, bandEdges[i + 1]);
            let energy = 0;
            for (let bin = bandEdges[i]; bin < end; bin++) {
              const level = (samples[bin] + signalGainDb - analyser.minDecibels) / rangeDb;
              energy += Math.max(0, Math.min(1, level)) ** 2;
            }
            const level = Math.sqrt(energy / (end - bandEdges[i]));
            const target = Math.min(1, level * (1.15 + i * 0.09));
            const current = levels[i];
            levels[i] += (target - current) * (1 - Math.exp(-elapsed / (target > current ? 30 : 115)));
          }
        } else {
          const decay = Math.exp(-elapsed / 85);
          for (let i = 0; i < levels.length; i++) levels[i] *= decay;
        }
        paint();
      }
      requestDraw();
    };
    const requestDraw = () => {
      if (!windowMoving && !document.hidden && frame == null && (isPlayingRef.current || tap || painted.some(Boolean))) {
        frame = requestAnimationFrame(draw);
      }
    };
    const refreshSignal = () => {
      cancelAnimationFrame(frame);
      frame = null;
      if (windowMoving && !document.hidden) return;
      // Release the visualizer's capture in the background and reopen it on return.
      tap?.dispose();
      tap = null;
      retryAt = 0;
      lastDraw = -Infinity;
      refreshCapture = true;
      requestDraw();
    };
    const stopWindowListener = window.electronAPI?.onWindowMoving?.(moving => {
      if (windowMoving === moving) return;
      windowMoving = moving;
      if (moving) {
        cancelAnimationFrame(frame);
        frame = null;
      } else {
        // Continue from the frozen levels without counting time spent dragging.
        lastDraw = null;
        requestDraw();
      }
    });
    signalKickRef.current = requestDraw;
    document.addEventListener('visibilitychange', refreshSignal);
    window.addEventListener('focus', refreshSignal);
    requestDraw();
    return () => {
      stopWindowListener?.();
      document.removeEventListener('visibilitychange', refreshSignal);
      window.removeEventListener('focus', refreshSignal);
      cancelAnimationFrame(frame);
      signalKickRef.current = null;
      tap?.dispose();
      levels.fill(0);
      paint();
    };
  }, [audioRef, signal, visible, reduced, trackId]);

  useEffect(() => {
    if (!visible) {
      setWaveReady(false);
      return;
    }
    if (!entranceDelay) {
      setWaveReady(true);
      return;
    }
    // Wait for the player stage to start fading in, including for cached tracks.
    const timer = setTimeout(() => setWaveReady(true), entranceDelay);
    return () => clearTimeout(timer);
  }, [visible, entranceDelay]);

  useEffect(() => {
    let lastRaw = -1;
    let lastDuration = -1;
    let lastElapsedText;
    let lastRemainingText;
    const draw = () => {
      rafRef.current = null;
      if (document.hidden || !visibleRef.current) return;
      /* ЦЕЛЬ БЕРЁТСЯ ИЗ САМОГО audio, а не из progressRef.
         progressRef обновляется событием timeupdate, а оно в html5-аудио
         шлётся примерно 4 раза в секунду, а не каждый кадр. раньше бар
         догонял эту «лестницу» экспоненциальным сглаживанием — отсюда и
         ощущение, что он едет «покадрово»: цель прыгала на 0.25с, а
         сглаживание лишь размазывало прыжок, не убирая его.
         audio.currentTime читается в каждом кадре непрерывно, поэтому
         сглаживать больше нечего и не нужно — плавность получается сама. */
      const audio = audioRef?.current;
      const raw = (audio && audio.duration) ? audio.currentTime / audio.duration : progressRef.current;
      const p = Math.max(0, Math.min(1, raw));
      if (fillRef.current) {
        if (classicRef.current) {
          fillRef.current.style.transform = `scaleX(${p.toFixed(5)})`;
          glowRef.current?.style.setProperty('--pb-glow', p.toFixed(5));
        } else {
          // Keep the waveform fixed in place and clip only the accent overlay.
          const inset = ((1 - p) * 100).toFixed(3);
          fillRef.current.style.clipPath = `inset(0 ${inset}% 0 0)`;
        }
      }
      if (thumbRef.current) thumbRef.current.style.transform =
        `translate(calc(${(p * trackWRef.current).toFixed(2)}px - 50%), -50%)`;
      const dur = totalRef.current || 0;
      const de = Math.floor(p * dur);
      if (de !== lastElapsedText && elapsedSpanRef.current) {
        const elapsed = fmt(de);
        elapsedSpanRef.current.textContent = elapsed;
        seekRef.current?.setAttribute?.('aria-valuenow', String(de));
        seekRef.current?.setAttribute?.('aria-valuetext', elapsed);
        lastElapsedText = de;
      }
      const remaining = Math.floor(dur - de);
      if (remaining !== lastRemainingText && remainingSpanRef.current) {
        remainingSpanRef.current.textContent = '-' + fmt(remaining);
        lastRemainingText = remaining;
      }
      /* остановка на паузе: цель перестала меняться. сравнение с прошлым
         кадром, а не «сблизились два числа» — сглаживания больше нет */
      if (!isPlayingRef.current && !dragging.current && raw === lastRaw && dur === lastDuration) return;
      lastRaw = raw;
      lastDuration = dur;
      rafRef.current = requestAnimationFrame(draw);
    };
    drawRef.current = draw;
    /* ширина дорожки — для translate thumb'а. меряем здесь и на ресайзе,
       в rAF НЕ меряем: offsetWidth там = принудительный layout каждый кадр */
    const measure = () => {
      const width = trackRef.current?.offsetWidth || 0;
      trackWRef.current = width;
      if (width > 0) setLiveBarCount(Math.max(1, Math.round(width / 9)));
    };
    measure();
    const ro = new ResizeObserver(() => { measure(); kick(); });
    if (trackRef.current) ro.observe(trackRef.current);
    const syncVisibility = () => {
      if (document.hidden) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = null;
      } else {
        kick();
      }
    };
    document.addEventListener('visibilitychange', syncVisibility);
    syncVisibility();
    return () => {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
      drawRef.current = null;
      document.removeEventListener('visibilitychange', syncVisibility);
      ro.disconnect();
    };
  }, []);

  const getVal = (e) => {
    const rect = trackRef.current.getBoundingClientRect();
    return Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
  };
  const onSeekKey = event => {
    if (disabled || !(total > 0)) return;
    const key = event.key;
    const direction = key === 'ArrowRight' || key === 'ArrowUp' ? 1 : key === 'ArrowLeft' || key === 'ArrowDown' ? -1 : 0;
    if (!direction && key !== 'Home' && key !== 'End') return;
    event.preventDefault();
    const audio = audioRef?.current;
    const position = audio?.duration ? audio.currentTime / audio.duration : progressRef.current;
    const next = direction ? position + direction * (event.shiftKey ? 30 : 5) / total : Number(key === 'End');
    onSeek(Math.max(0, Math.min(1, next)));
    kick();
  };
  useEffect(() => {
    const onMove = (e) => { if (dragging.current && !disabled) onSeek(getVal(e), true); };
    const onUp = () => {
      if (!dragging.current) return;
      dragging.current = false;
      setActive(false);
      onSeekEnd?.();
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
    document.defaultView?.addEventListener('blur', onUp);
    return () => {
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      document.defaultView?.removeEventListener('blur', onUp);
    };
  }, [onSeek, onSeekEnd, disabled]);
  useEffect(() => () => {
    if (dragging.current) onSeekEnd?.();
  }, [onSeekEnd]);

  const strokes = !classic && !signal && waveformPath ? waveformPath.match(/M[^M]+/g) : null;
  const groupSize = strokes ? Math.ceil(strokes.length / 8) : 1;
  const waveform = strokes
    ? <svg key={trackId} className="player-wave-pattern" viewBox="0 0 576 24" preserveAspectRatio="none"
        data-entrance={visible && !reduced ? (waveReady ? 'play' : 'wait') : undefined}
        fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
        {Array.from({ length: Math.ceil(strokes.length / groupSize) }, (_, group) => (
          <path key={group} d={strokes.slice(group * groupSize, (group + 1) * groupSize).join('')}
            style={{ animationDelay: `${group * 18}ms` }}/>
        ))}
      </svg>
    : <span className="player-wave-rail"/>;
  const timelineBars = signal ? (
    <div className="player-live-meter" style={{'--live-count': liveBarCount}}>
      {Array.from({ length: liveBarCount }, (_, i) => {
        const band = i * 4 / Math.max(1, liveBarCount - 1);
        const lower = Math.floor(band);
        const upper = Math.ceil(band);
        const blend = band - lower;
        const energy = `calc(var(--live-band-${lower}, 0) * ${(1 - blend).toFixed(3)} + var(--live-band-${upper}, 0) * ${blend.toFixed(3)})`;
        return <span key={i} style={{'--live-energy': energy}}/>;
      })}
    </div>
  ) : null;
  return (
    <div className="player-timeline" data-engaged={hover || active}>
      <span ref={elapsedSpanRef} className="player-time" data-party-motion="elapsed">{fmt(Math.floor(progressRef.current * (total||0)))}</span>
      {/* clickable hit-zone with vertical padding */}
      <div
        ref={seekRef} className="player-seek" data-party-motion="seek" role="slider" tabIndex={disabled ? -1 : 0} aria-label={label}
        aria-valuemin={0} aria-valuemax={Math.floor(total || 0)}
        aria-valuenow={Math.floor(progressRef.current * (total || 0))}
        aria-valuetext={fmt(Math.floor(progressRef.current * (total || 0)))} onKeyDown={onSeekKey}
        onPointerEnter={e => { if (isFineHover(e)) setHover(true); }}
        onPointerLeave={() => setHover(false)}
        aria-disabled={disabled || undefined}
        onMouseDown={e => { if (disabled) return; dragging.current = true; setActive(true); onSeek(getVal(e), true); kick(); }}
        style={{
          flex:1, minWidth:0, position:'relative',
          padding: '10px 0', cursor:disabled ? 'default' : 'pointer',
          display:'flex', alignItems:'center',
        }}
      >
        <div className="player-wave" aria-hidden="true"
          data-signal={signal}
          data-solo={signal && soloSignal || undefined}
          data-classic={classic}
          data-reduced-motion={reduced}
          data-hover={hover}
          data-active={active}
          data-empty={!(total > 0)}
          data-engaged={hover || active}>
          <div ref={trackRef} className="player-wave-track" data-motion-position="">
            {signal ? timelineBars : !classic && waveform}
            <div ref={fillRef} className="player-wave-played"
              style={classic ? {transform: `scaleX(${initP})`} : {clipPath: `inset(0 ${(1 - initP) * 100}% 0 0)`}}>
              {signal ? timelineBars : !classic && waveform}
            </div>
          </div>
          {classic && <div key="classic-glow" ref={glowRef} className="player-classic-glow"/>}
          {!classic && <div key="position" ref={thumbRef} className="player-wave-cursor" data-motion-position=""
            style={{transform: 'translate(0, -50%)'}}/>}
        </div>
      </div>
      <span ref={remainingSpanRef} className="player-time" data-party-motion="remaining">-{fmt((total||0) - Math.floor(progressRef.current * (total||0)))}</span>
    </div>
  );
}

/* шкала громкости. ползунок линеен по ПОЗИЦИИ (0..1), а gain, который идёт
   в audio.volume, проходит перцептивную степень: audio.volume линейна по
   амплитуде, а слух — нет, поэтому на тихой громкости линейный ползунок
   отдавал весь полезный диапазон в самый низ и приходилось тянуть едва ли
   не в ноль. gain = pos^VOL_GAMMA — верх ползунка по-прежнему 100% */
/* варианты меню — В МОДУЛЬНОЙ ОБЛАСТИ, не внутри компонента.
   пересоздание объекта variants на каждом рендере заставляло Motion
   пере-резолвить варианты, и пункты заново проигрывали hidden→show:
   меню дёргалось всеми тремя кнопками при ЛЮБОМ обновлении state
   (setPlMembers сыплет по записи на каждый плейлист, пока едут чекбоксы) */
const MENU_VARIANTS = {
  hidden: { opacity: 0, scale: 0.92, y: -7 },
  show:   { opacity: 1, scale: 1, y: 0,
            transition: { duration: 0.18, ease: [0.22, 1, 0.36, 1],
                          staggerChildren: 0.03, delayChildren: 0.06 } },
};
const itemVars = {
  hidden: { opacity: 0, y: -5 },
  show:   { opacity: 1, y: 0, transition: { duration: 0.24, ease: [0.22, 1, 0.36, 1] } },
};
const itemStyle = {
  display:'flex', alignItems:'center', gap:10,
  padding:'7px 11px', borderRadius:7,
  fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.86)',
  cursor:'pointer', transition:'background 0.12s', userSelect:'none',
};
const itemHover = {
  onMouseEnter: e => e.currentTarget.style.background='rgba(255,255,255,0.07)',
  onMouseLeave: e => e.currentTarget.style.background='transparent',
};

/* Item и PlCheck — ТОЖЕ в модульной области. объявленные внутри
   TrackContextMenu они получали новый тип на каждом рендере, и React
   пересоздавал их поддеревья: Motion проигрывал hidden→show заново, и при
   любом обновлении state (setPlMembers едет по плейлистам) первые две
   кнопки меню дёргались. третья кнопка инлайном — не дёргалась, по этому
   и вычислили причину */
function Item({ label, icon, disabled, onClick, onClose, keyboard }) {
  const Element = keyboard ? motion.button : motion.div;
  return (
    <Element variants={itemVars} data-motion-spatial="" onClick={disabled ? null : () => { onClick?.(); onClose(); }}
      style={{ ...itemStyle, color: disabled ? 'rgba(255,255,255,0.25)' : 'rgba(255,255,255,0.86)', cursor: disabled ? 'default' : 'pointer' }}
      {...(keyboard ? { type:'button', className:'queue-menu-item', disabled } : {})}
      {...(disabled ? {} : itemHover)}>
      <span style={{display:'flex', alignItems:'center', justifyContent:'center', width:14, opacity:0.7}}>{icon}</span>
      <span>{label}</span>
    </Element>
  );
}

/* чекбокс строки пикера: state = true | false | 'loading' (спиннер, пока едет
   состав), busy = по этой строке идёт запись */
function PlCheck({ state, busy }) {
  if (busy)
    return <div style={{width:13, height:13, flexShrink:0, border:'1.5px solid rgba(255,255,255,0.2)',
      borderTopColor:'rgba(255,255,255,0.65)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>;
  if (state === 'loading')
    return <div style={{width:14, height:14, flexShrink:0, border:'1.5px solid rgba(255,255,255,0.12)',
      borderTopColor:'rgba(255,255,255,0.34)', borderRadius:'50%', animation:'spin 0.9s linear infinite'}}/>;
  const on = state === true;
  return (
    <motion.span
      animate={{
        backgroundColor: on ? 'rgba(var(--accent-rgb), 0.9)' : 'rgba(255,255,255,0)',
        borderColor:     on ? 'rgba(var(--accent-rgb), 0.9)' : 'rgba(255,255,255,0.22)',
      }}
      transition={{ duration: 0.16, ease: 'easeOut' }}
      style={{
        width:14, height:14, flexShrink:0, borderRadius:4, border:'1.5px solid',
        display:'flex', alignItems:'center', justifyContent:'center',
      }}>
      <motion.svg data-motion-spatial="" width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="#0a0a0c"
        strokeWidth="3.4" strokeLinecap="round" strokeLinejoin="round"
        initial={false}
        animate={{ scale: on ? 1 : 0.4, opacity: on ? 1 : 0 }}
        transition={{ type:'spring', stiffness: 620, damping: 26, mass: 0.5 }}>
        <polyline points="20 6 9 17 4 12"/>
      </motion.svg>
    </motion.span>
  );
}

const VOL_GAMMA = 2.2;
const volPosToGain = p => Math.pow(Math.max(0, Math.min(1, p)), VOL_GAMMA);
const volGainToPos = g => Math.pow(Math.max(0, Math.min(1, g)), 1 / VOL_GAMMA);

function PlaybackVolume({ volume, onChange, onLiveChange, label, vertical = false }) {
  const inputRef = useRef(null);
  const railRef = useRef(null);
  const valueRef = useRef(null);
  const pointerRef = useRef(null);
  const initialPosition = useRef(volGainToPos(volume) * 100);

  function showPosition(position) {
    railRef.current.style.setProperty('--volume-position', `${position}%`);
    valueRef.current.textContent = `${Math.round(position)}%`;
  }

  useLayoutEffect(() => {
    const input = inputRef.current;
    const position = volGainToPos(volume) * 100;
    if (!input || pointerRef.current != null) return;
    input.value = String(position);
    showPosition(position);
  }, [volume]);

  useEffect(() => {
    const finish = event => {
      const input = inputRef.current;
      if (!input || pointerRef.current == null) return;
      if (event.type !== 'blur' && event.pointerId !== pointerRef.current) return;
      pointerRef.current = null;
      onChange(volPosToGain(input.valueAsNumber / 100));
    };
    window.addEventListener('pointerup', finish);
    window.addEventListener('pointercancel', finish);
    window.addEventListener('blur', finish);
    return () => {
      window.removeEventListener('pointerup', finish);
      window.removeEventListener('pointercancel', finish);
      window.removeEventListener('blur', finish);
    };
  }, [onChange]);

  return (
    <label className="player-volume" data-party-motion="volume">
      <span className="player-volume-caption">
        <span>{label}</span>
        <span ref={valueRef} aria-hidden="true">{Math.round(initialPosition.current)}%</span>
      </span>
      <span className="player-volume-slider" ref={railRef}>
        <input ref={inputRef} type="range" min="0" max="100" step="any" defaultValue={initialPosition.current}
          aria-label={label} aria-orientation={vertical ? 'vertical' : undefined}
          onPointerDown={event => {
            if (event.isPrimary && event.button === 0) pointerRef.current = event.pointerId;
          }}
          onChange={event => {
            const position = event.currentTarget.valueAsNumber;
            showPosition(position);
            const gain = volPosToGain(position / 100);
            onLiveChange(gain);
            if (pointerRef.current == null) onChange(gain);
          }}/>
      </span>
    </label>
  );
}

/* ── Album Art ───────────────────────────────────────────────────────────── */
/* double-buffer crossfade: новая обложка грузится скрытым слоем поверх старой,
   после load+decode плавно проявляется (0.45s), старая остаётся под ней до
   конца кроссфейда — тёмной вспышки и «пустого бокса» при смене трека нет */
function CoverLayer({ url, onLoaded, onFailed, instant, isTop = true, ready = false, topReady = true, fitFrame }) {
  const reduced = useReducedMotion();
  /* кавер рисуется в canvas ПЛОСКИМ прямоугольником, без клипа по скруглению.
     скругление делает контейнер (border-radius + overflow:hidden). вторая
     растеризация той же кривой внутри битмапа давала на стыке светлый шов
     в углах — на почти чёрных обложках это были белые пиксели. см. draw() */
  const canvasRef = useRef(null);
  const imgRef    = useRef(null);
  const retryRef  = useRef(0);

  const draw = useCallback(() => {
    const cv = canvasRef.current, im = imgRef.current;
    if (!cv || !im || !im.naturalWidth) return;
    if (fitFrame) {
      // Preserve the source ratio. CSS crops this bitmap as the player frame
      // changes, keeping the decoded image out of the resize loop.
      const resolution = Math.min(1, 2048 / Math.max(im.naturalWidth, im.naturalHeight));
      cv.width = Math.max(1, Math.round(im.naturalWidth * resolution));
      cv.height = Math.max(1, Math.round(im.naturalHeight * resolution));
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      return;
    }
    const dpr  = window.devicePixelRatio || 1;
    const rect = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width  * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    /* БЕЗ roundRect/clip — намеренно. Кант режет контейнер своими
       `border-radius` + `overflow:hidden`, и это ЕДИНСТВЕННАЯ растеризация
       кривой. Скругление в битмапе давало вторую, и на стыке двух
       растеризаций в углу проступал фон контейнера: у контейнера #111116,
       а у почти чёрных обложек (Fallen Angel и подобные) пиксели арта
       3,3,3 — на 4 пикселя в каждом углу было светлее, чем сама обложка.
       измерено: угол 17,17,22 вместо 3,3,3.
       здесь альфа 255 по всему битмапу, проступить просто нечему */
    /* запас 2px остаётся: битмап масштабируется в css-бокс, и без запаса
       на прямых краях возможна волосяная щель от округления размера */
    const bw = w + 2 * dpr, bh = h + 2 * dpr;
    const sc = Math.max(bw / im.naturalWidth, bh / im.naturalHeight);
    const dw = im.naturalWidth * sc, dh = im.naturalHeight * sc;
    ctx.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }, [fitFrame]);

  /* загрузка → decode → отрисовка → fade-in → ready */
  useEffect(() => {
    let dead = false;
    let retryTimer;
    const im = new Image();
    imgRef.current = im;
    im.decoding = 'async';
    /* ⚠️ Счётчик попыток принадлежал ПРЕДЫДУЩЕМУ url: сбрасывался только в
       `ready`, то есть на успехе. Поэтому исчерпанные попытки переносились на
       СЛЕДУЮЩУЮ обложку в том же экземпляре слоя, и та падала сразу, не
       получив ни одной попытки. Сбрасываем на смену url. */
    retryRef.current = 0;
    /* У локальных треков обложка приходит из тегов как
       `data:image/jpeg;base64,…` (см. cover_art в library.rs), а у sc —
       как сетевой url. Разница критична для обработчика ошибки ниже. */
    const isData = /^data:/i.test(url);
    im.onload = () => {
      if (dead) return;
      const ready = () => {
        if (dead) return;
        draw();
        /* прозрачностью занимается эффект положения слоя: она зависит ещё и
           от того, верхний этот слой или нет. Раньше здесь стояло
           `style.opacity = '1'` — нижний слой становился видимым и не
           уходил, поэтому кроссфейда не было, а новая обложка просто
           проявлялась поверх неподвижной старой */
        onLoaded(url);
      };
      if (im.decode) im.decode().then(ready).catch(ready); else ready();
    };
    im.onerror = () => {
      if (dead) return;
      /* 🚨 Повтор через `?_r=<timestamp>` для data-url не просто бесполезен,
         а ВРЕДИТЕЛЬ: хвост дописывается внутрь base64-полезной нагрузки, и
         следующая попытка гарантированно падает на битом base64. Дальше —
         две попытки, потом onFailed, слой выкидывается, и обложка навсегда
         остаётся заглушкой: переоткрыть трек уже не помогает, потому что
         каждый новый слой повторяет тот же цикл. Именно это и наблюдалось:
         обложка локального трека слетала после переключения трек→библиотека→
         трек. Для data-url повтор не нужен в принципе (сети нет, кэш не
         при чём), поэтому уходим в отказ сразу. */
      if (isData || retryRef.current >= 2) { onFailed(url); return; }
      retryRef.current++;
      retryTimer = setTimeout(() => {
        if (dead) return;
        const sep = url.includes('?') ? '&' : '?';
        im.src = url + sep + '_r=' + Date.now();
      }, 500 * retryRef.current);
    };
    im.src = url;
    return () => {
      dead = true;
      clearTimeout(retryTimer);
      im.onload = null;
      im.onerror = null;
      im.removeAttribute('src');
      imgRef.current = null;
    };
  }, [url, draw]);

  /* перерисовка при ресайзе окна/контейнера (canvas фиксированного битмапа) */
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || fitFrame) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(cv);
    window.addEventListener('resize', draw);
    return () => { ro.disconnect(); window.removeEventListener('resize', draw); };
  }, [draw, fitFrame]);

  /* Положение слоя. Тут и живёт смена обложки в плеере.
     Только масштаб: поворот и подъём читались как дёрганье, а холст уже
     растеризован — двигать его можно композиционно, без перерисовки
     битмапа, и ничего больше.
     Старый слой уходит не сразу, а когда новый УЖЕ готов: иначе между
     появлением нового слоя и его загрузкой мелькнул бы placeholder с
     нотой. Поэтому проверка topReady, а не просто «перестал быть верхним». */
  /* ⚠️ useLayoutEffect, а не useEffect: это свойство React пишет ИНЛАЙНОМ
     (`opacity: instant ? 1 : 0`), и в момент, когда hero-клон снимается,
     `instant` переключается с true на false — React ставит opacity = 0.
     Пассивный эффект успевает исправить это уже ПОСЛЕ кадра, и обложка на
     один кадр пропадала ровно в момент приземления клона: тот самый рывок
     в конце полёта. layout-эффект отрабатывает до отрисовки, поэтому
     нулевое значение не успевает показаться ни на кадр. */
  useLayoutEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    if (isTop) {
      cv.style.opacity = ready ? '1' : '0';
      cv.style.transform = reduced || ready ? 'none' : 'scale(1.035)';
      return;
    }
    if (!topReady) return;
    cv.style.opacity = '0';
    cv.style.transform = reduced ? 'none' : 'scale(0.985)';
    /* ⚠️ `instant` в deps — обязателен, и это и есть баг «обложка из
       библиотеки приезжает заглушкой».

       React переносит `opacity` из JSX-стиля в инлайн-проп как
       `instant ? 1 : 0`, а этот эффект управляет тем же свойством
       через `cv.style` вручную. Пока instant не меняется, React
       инлайн не трогает и эффект дописывает своё значение поверх.
       Но как только instant меняется (hero стартует при клике по
       карточке библиотеки и снимается по её прилёте), React
       ПЕРЕЗАПИСЫВАЕТ opacity своим значением — и если в этот момент
       ветка выше уже отработала (isTop / topReady не изменились),
       эффект не перезапускается, потому что instant в списке
       зависимостей не было. Верхний слой остаётся с opacity = 0
       от React, то есть невидим, и под ним видна заглушка с нотой.

       Именно поэтому баг воспроизводится ТОЛЬКО из библиотеки:
       переключение треков в списке плеера идёт без hero, там
       instant всегда false и конфликта значений не возникает. */
  }, [isTop, ready, topReady, instant, reduced]);

  return (
    <canvas ref={canvasRef} data-cover-ready={ready || undefined}
      style={{position:'absolute',inset:0,width:'100%',height:'100%',display:'block', objectFit:fitFrame ? 'cover' : undefined,
        opacity: instant ? 1 : 0, transform:'none',
        /* ⚠️ instant — на экране hero-клона кроссфейд НЕ нужен и вреден.
           клон поверх уже показывает новую обложку; если дать нижним слоям дорисовки,
           в момент снятия клона сверху будет полупрозрачная новая,
           а снизу — старая. */
        transition: instant ? 'none' : reduced ? 'opacity 0.12s ease-out' : 'opacity 0.38s ease-out, transform 0.5s cubic-bezier(0.2,0.8,0.2,1)',
        willChange:'transform, opacity',
        pointerEvents:'none'}}/>
  );
}

/* ── тонирование обложек ─────────────────────────────────────────────────── */
/* Слой цвета поверх обложки с `mix-blend-mode: color`. Это ровно приём
   tinted-иконок в ios 18: режим color берёт у источника ТОН и НАСЫЩЕННОСТЬ, а
   светлоту — у картинки под ним. Обложка остаётся собой (все переходы, лица,
   фактура), но живёт в одной палитре.

   Цвет ОДИН на всё приложение, и это принципиально: смысл режима — чтобы весь
   экран читался цельно, а не чтобы каждая обложка красовалась своим оттенком.
   Два источника (переключатель в «Оформление → Обложки»):
   • `cover` — оттенок ТЕКУЩЕЙ обложки: переключил трек — перекрасилось всё;
   • `color` — выбранный в колор-пикере.

   Оба приходят сюда одной css-переменной (--cover-tint-rgb), которую пишет
   App: обложки рисуются в полутора десятках мест, и считать/протаскивать цвет
   в каждое было бы и дороже, и бессмысленно — он одинаков для всех.

   Переход между цветами — css-транзишн на самом слое: при смене трека
   переменная меняется один раз, а дальше браузер сам едет от старого тона к
   новому. Никакого lerp-цикла здесь не нужно.

   Ставить слой нужно СРАЗУ ЗА картинкой: всё, что рисуется после (затемнение
   под курсором, спиннер, бейджи, кнопка play), должно лежать поверх
   тонировки — иначе бленд перекрасит и его. */
function CoverTint() {
  return <div aria-hidden="true" style={{
    position:'absolute', inset:0, pointerEvents:'none',
    background:'rgb(var(--cover-tint-rgb))',
    mixBlendMode:'color',
    opacity:'var(--cover-tint, 0)',
    transition:'background 0.5s ease, opacity 0.3s ease',
  }}/>;
}

function AlbumArt({ track, instant, onReady, radius = 16, fitFrame }) {
  const url = track?.coverUrl || null;
  const [layers, setLayers] = useState(() => (url ? [{ url, id: 0 }] : []));
  const nextLayerId = useRef(1);
  const requestedUrl = useRef(url);
  const alive = useRef(true);
  useLayoutEffect(() => { requestedUrl.current = url; }, [url]);
  useLayoutEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const pruneTimer = useRef(null);
  const top = layers[layers.length - 1];
  const topUrl = top?.url || null;
  /* верхний слой отрисован — сообщаем, чтобы hero-клон снимался только когда
     под ним уже лежит НОВАЯ обложка, а не предыдущая */
  const topReady = top ? !!top.ready : true;
  // An empty stack during a new request is not a decoded cover. A failed
  // current layer is retained as a settled placeholder, not mounted for retry.
  const currentReady = url ? topUrl === url && !!(top.ready || top.failed) : layers.length === 0;
  useEffect(() => {
    if (currentReady) onReady?.();
  }, [track?.id, url, currentReady, onReady]);
  /* трасса слоёв: сколько их, готов ли верхний и какой url пришёл. без неё
     «обложки нету» и «осталась чужая обложка» выглядят одинаково */
  useEffect(() => {
    window.electronAPI?.log?.(
      '[cover] слоёв ' + layers.length + ' topReady=' + topReady
      + ' instant=' + !!instant
      + ' url=' + String(url || 'НЕТ').slice(-46)
      + ' дубликатов=' + (layers.length - new Set(layers.map(l => l.url)).size),
    );
  }, [layers, topReady, url, instant]);
  /* при мгновенной подмене старые слои срезаем сразу, не ждя 800мс */
  useEffect(() => {
    if (!instant || layers.length < 2 || !topReady) return;
    setLayers(prev => (prev.length < 2 ? prev : [prev[prev.length - 1]]));
  }, [instant, topReady, layers.length]);


  /* новая обложка → новый слой сверху; без обложки → только placeholder */
  useEffect(() => {
    if (url === topUrl) return;
    if (pruneTimer.current) { clearTimeout(pruneTimer.current); pruneTimer.current = null; }
    const layer = url ? { url, id: nextLayerId.current++ } : null;
    /* 🚨 раньше здесь было `setLayers(url ? [...layers, { url }] : [])`.
       `layers` здесь — ЗАМЫКАНИЕ эффекта, а его deps = [url]. если смена
       обложки приходит в том же батче, что и другая (быстрое переключение
       треков), эффект запускается с УСТАРЕВШИМ layers и затирает `ready`
       у слоя, который уже прогрузился: сверху оказывался неготовый слой,
       и клон/кроссфейд ждал уже несуществующей готовности.
       функциональный апдейтер берёт актуальное prev, поэтому порядок
       применения неважен. */
    setLayers(prev => {
      if (!url) return [];
      const found = prev.find(l => l.url === url && !l.failed);
      // Готовые слои сохраняют фон текущего перехода. Отменённые загрузки
      // больше не нужны, а готовых подложек достаточно двух.
      const backdrop = prev.filter(l => l.url !== url && l.ready).slice(-2);
      return [...backdrop, found || layer];
    });
  }, [url, topUrl]);

  /* верхний слой проявился → срезаем нижние после кроссфейда */
  useEffect(() => {
    if (layers.length < 2) return;
    const top = layers[layers.length - 1];
    if (!top.ready) return;
    if (pruneTimer.current) clearTimeout(pruneTimer.current);
    pruneTimer.current = setTimeout(() => {
      if (!alive.current) return;
      pruneTimer.current = null;
      setLayers(prev => {
        if (prev.length < 2) return prev;
        const t = prev[prev.length - 1];
        return t.ready ? [t] : prev;
      });
    }, 800);
  }, [layers]);

  useEffect(() => () => { if (pruneTimer.current) clearTimeout(pruneTimer.current); }, []);

  const markLoaded = (u, id) => {
    if (!alive.current) return;
    setLayers(prev => {
      const i = prev.findIndex(l => l.url === u && l.id === id);
      if (i < 0 || prev[i].ready || prev[i].failed) return prev;
      const next = prev.slice();
      next[i] = { ...prev[i], ready: true };
      return next;
    });
  };
  const dropLayer = (u, id) => {
    if (!alive.current) return;
    setLayers(prev => {
      const i = prev.findIndex(l => l.url === u && l.id === id);
      if (i < 0 || prev[i].failed) return prev;
      // Never expose the preceding track or recreate this failed request.
      if (u === requestedUrl.current && i === prev.length - 1) return [{ ...prev[i], ready: false, failed: true }];
      return prev.filter(l => l.id !== id);
    });
  };

  return (
    <div className="album-art" data-ready={layers.some(layer => layer.ready) || undefined} style={{
      position:'relative', width:'100%', height:fitFrame ? '100%' : undefined, aspectRatio:'1',
      borderRadius:radius, overflow:'hidden', isolation:'isolate',
      display:'flex', alignItems:'center', justifyContent:'center',
    }}>
      <img className="album-art-placeholder" src="../assets/note.png" alt=""
        style={{width:32,height:32,filter:'brightness(0) invert(1)',opacity:0.13}}/>
      <div className="album-art-image">
        {layers.map((l, i) => !l.failed && (
          <CoverLayer key={l.id} url={l.url} onLoaded={u => markLoaded(u, l.id)} onFailed={u => dropLayer(u, l.id)} instant={instant}
            isTop={i === layers.length - 1} ready={!!l.ready} topReady={topReady} fitFrame={fitFrame}/>
        ))}
        <CoverTint/>
      </div>
    </div>
  );
}

/* ── AmbientGlow ─────────────────────────────────────────────────────────── */
/* glow за обложкой. Без `filter: blur()` — он стоил двух проходов блюра по
   ~1000×1000 px и перерисовывался на каждом кадре лерпа --accent-rgb.
   Но просто «убрать блюр и оставить тот же градиент» нельзя, и вот почему:
   `filter` применяется ПОСЛЕ обрезки `border-radius`, то есть блюр
   размазывал обрезанный круг НАРУЖУ на ~42px — именно это и давало видимый
   ореол (и заодно замазывало стык обрезки). Без него остаётся только то,
   что в градиенте.
   ⚠️ и вот тут была вторая ошибка: при inset:-30% бокс = 1.6× обложки,
   край обложки попадает на 62% радиуса градиента, где альфа ~0.1 —
   всё яркое сидит ЗА обложкой, наружу торчит только прозрачный хвост,
   и блоба не видно вообще. лечится двумя ручками:
   1) `closest-side` — доводит градиент ровно до нуля на РЕБРЕ бокса, то
      есть ровно там, где его режет border-radius. без размера circle =
      farthest-corner, ноль приходит на УГЛАХ, а режет круг по СЕРЕДИНАМ
      РЁБЕР → чёткая граница круга
   2) `inset:-50%` вместо -30% — блок в 2× обложки, край обложки уходит
      на 50% радиуса вместо 62%, и наружу остаётся читаемая альфа (~0.26) */
function AmbientGlow({ visible, off }) {
  if (off) return null;
  /* Прозрачности ступеней домножаются на --glow-strength, а не на opacity
     самого элемента: opacity выше единицы обрезается движком, и ползунок
     «сила свечений» в «Оформлении» не смог бы разогнать пятно ярче исходного.
     Читать из css нельзя — фон собирается строкой здесь. */
  const ga = k => `rgba(var(--accent-rgb), calc(${k} * var(--glow-strength, 1)))`;
  return (
    <div style={{
      /* Пятно не трогать: это ореол ЗА ОБЛОЖКОЙ, и его размер задан тут же
         ниже в комментарии функции осознанно (ближе к обложке = читаемая
         альфа снаружи). Всё, что светится цветом акцента в верхней части
         окна, приходит ОТСЮДА: пятно круглое и симметричное, поэтому его
         ореол по бокам и его хвост через верх окна — одно и то же пятно,
         и разделить их нельзя, не разрезав круг */
      position:'absolute', inset:'-50%', borderRadius:'50%',
      /* ⚠️ хвост после 60% намеренно сжат. У скруглённой обложки за дугой
         каждого угла остаётся просвет, и в него видно glow. Углы квадрата
         лежат на 0.707 радиуса градиента, а середины рёбер — на 0.5, так
         что дальнюю зону можно гасить независимо от ореола у самой
         обложки: 0.26 на 50% (ореол) оставлено как было, а на 70% вместо
         ~0.135 теперь ~0.068. без этого в просветах углов на секунду
         вспыхивало цветное пятно — glow-то как раз в этот момент гас. */
      background: `radial-gradient(circle closest-side at center, ${ga(0.42)} 0%, ${ga(0.36)} 25%, ${ga(0.26)} 50%, ${ga(0.14)} 62%, ${ga(0.06)} 72%, ${ga(0.024)} 82%, ${ga(0.008)} 91%, ${ga(0.002)} 97%, ${ga(0)} 100%)`,
      opacity: visible ? 1 : 0, transition:'opacity 0.6s ease',
      willChange:'opacity', transform:'translateZ(0)',
      pointerEvents:'none', zIndex:0,
    }}/>
  );
}

function TransportButton({ onClick, children, active, kind, size = 52, disabled = false, concealed = false, title }) {
  const reduced = useReducedMotion();
  return (
    <button type="button" className="player-transport-button" data-control={kind}
      data-party-motion="control"
      onClick={onClick} disabled={disabled} aria-label={title} aria-pressed={active} aria-hidden={concealed || undefined}
      data-reduced-motion={reduced} style={{ width:size, height:size }}>
      <span className="player-transport-icon">{children}</span>
    </button>
  );
}

/* ── PlayBtn ─────────────────────────────────────────────────────────────── */
function PlayBtn({ isPlaying, onToggle, trackKey = null, disabled = false, title }) {
  const reduced = useReducedMotion();
  const pulseRef = useRef(null);
  const pulseMotionRef = useRef(null);
  const lastTrack = useRef(trackKey);
  // Both silhouettes use the same curve sequence so a second click can reverse the morph in place.
  const playShape = 'M 12 6.8 Q 9 5 9 8.4 L 9 23.6 Q 9 27 12 25.2 L 17.5 22 Q 17.5 22 17.5 21.5 L 17.5 10.5 Q 17.5 10 17.5 10 Z M 16.5 9.4 Q 16.5 9.4 16.5 10 L 16.5 22 Q 16.5 22.6 16.5 22.6 L 25.3 17.5 Q 28 16 25.3 14.5 L 17 9.7 Q 16.5 9.4 16.5 9.4 Z';
  const pauseShape = 'M 10.5 6.5 Q 8.5 6.5 8.5 8.5 L 8.5 23.5 Q 8.5 25.5 10.5 25.5 L 12.5 25.5 Q 14.5 25.5 14.5 23.5 L 14.5 8.5 Q 14.5 6.5 12.5 6.5 Z M 19.5 6.5 Q 17.5 6.5 17.5 8.5 L 17.5 23.5 Q 17.5 25.5 19.5 25.5 L 21.5 25.5 Q 23.5 25.5 23.5 23.5 L 23.5 8.5 Q 23.5 6.5 21.5 6.5 Z';
  const shape = isPlaying ? pauseShape : playShape;

  useLayoutEffect(() => {
    pulseMotionRef.current = createFeedbackMotion(pulseRef.current);
    return () => pulseMotionRef.current.cancel();
  }, []);

  useLayoutEffect(() => {
    if (reduced || disabled) pulseMotionRef.current.cancel();
    if (lastTrack.current === trackKey) return;
    lastTrack.current = trackKey;
    if (trackKey != null && !disabled) pulseMotionRef.current.pulse(reduced);
  }, [trackKey, reduced, disabled]);

  return (
    <motion.button
      type="button"
      className="player-play-button"
      data-party-motion="control"
      data-playing={isPlaying}
      data-reduced-motion={reduced}
      data-motion-spatial=""
      aria-label={title}
      disabled={disabled}
      onClick={onToggle}
      whileTap={disabled || reduced ? undefined : { scale: 0.95 }}
      animate={reduced ? { scale: 1 } : undefined}
      transition={{ duration: 0.15, ease: [0.23, 1, 0.32, 1] }}
    >
      <span ref={pulseRef} className="player-play-surface" aria-hidden="true">
        <svg className="player-play-icon" viewBox="0 0 32 32" fill="currentColor" focusable="false">
          <motion.path
            initial={false}
            animate={{ d: shape }}
            transition={{ duration: reduced ? 0 : 0.24, ease: [0.23, 1, 0.32, 1] }}
          />
        </svg>
      </span>
    </motion.button>
  );
}

/* ── NavIcon ─────────────────────────────────────────────────────────────── */
function NavIcon({ icon, label, active, onClick, noActiveBg=false }) {
  return (
    <button type="button" className="topbar-nav-button" onClick={onClick} aria-label={label} aria-current={active ? 'page' : undefined}
      data-active={active} data-active-fill={active && !noActiveBg}>
      <span className="topbar-nav-icon" aria-hidden="true">{icon}</span>
    </button>
  );
}

/* Кнопка/плашка «случайно». две формы одного:
     icon — квадратная, в ряд чипов (плейлист) и рядом с поиском в плеере
     pill — широкая, с подписью: главный экран и шапка плеера
   Обе формы используют ту же иконку, что и основной транспорт. */
function ShuffleBtn({ on, onClick, variant='icon', label, disabled, h=26, field=false, style }) {
  const t = useLang();
  const body = (
    <MotionIcon name="player/shuffle" size={variant === 'pill' || field ? 13 : 12} style={{
      color:'var(--text)',
      opacity: disabled ? 0.25 : on ? 0.8 : (field ? 0.4 : 0.5),
      transition:'opacity 0.18s ease',
    }}/>
  );
  /* вкл/выкл — ТОЛЬКО заливкой и яркостью иконки. рамка выглядела
     чужеродно: в приложении ни одно поле не обведено, состояние везде
     обозначают фоном. актив заливкой accent читается и без обводки.
     заливка намеренно слабая (.10): на .20 живой акцент от обложки светил,
     и кнопка выглядела включённой лампой и била по глазам */
  const onBg = disabled ? 'transparent' : 'rgba(var(--accent-rgb), 0.10)';
  if (variant === 'icon') {
    /* field=true — рядом с поиском в плеере: та же высота, радиус и фон поля,
       иначе кнопка выглядит мелкой заплатой на одной линии с инпутом */
    const r = Math.round(h * 0.32);
    const idleBg = field ? 'rgba(255,255,255,0.04)' : 'transparent';
    const hovBg  = field ? 'rgba(255,255,255,0.065)' : 'rgba(255,255,255,0.07)';
    return (
      <div role="button" aria-disabled={disabled || undefined}
        aria-label={label || t('shuffle_all')} onClick={disabled ? undefined : onClick}
        style={{
          width:h, height:h, borderRadius:r, flexShrink:0,
          display:'flex', alignItems:'center', justifyContent:'center',
          cursor: disabled ? 'default' : 'pointer',
          background: on ? onBg : idleBg,
          transition:'background 0.18s',
          ...style,
        }}
        onMouseEnter={e => { if (!disabled) e.currentTarget.style.background = on ? onBg : hovBg; }}
        onMouseLeave={e => { e.currentTarget.style.background = on ? onBg : idleBg; }}>
        {body}
      </div>
    );
  }
  return (
    <div role="button" aria-disabled={disabled || undefined} aria-label={label || t('shuffle_all')} onClick={disabled ? undefined : onClick}
      style={{
        display:'flex', alignItems:'center', gap:8, flexShrink:0,
        height:h, padding:'0 16px', borderRadius:Math.round(h * 0.32),
        cursor: disabled ? 'default' : 'pointer', userSelect:'none',
        background: on ? onBg : 'rgba(255,255,255,0.05)',
        transition:'background 0.2s ease',
        ...style,
      }}
      onMouseEnter={e => {
        if (disabled) return;
        e.currentTarget.style.background = on ? onBg : 'rgba(255,255,255,0.085)';
      }}
      onMouseLeave={e => {
        e.currentTarget.style.background = on ? onBg : 'rgba(255,255,255,0.05)';
      }}>
      {body}
      <span style={{
        fontSize:'var(--fs-xs)', fontWeight:500, letterSpacing:'0.03em', whiteSpace:'nowrap',
        color: disabled ? 'rgba(255,255,255,0.18)' : on ? 'var(--accent)' : 'rgba(255,255,255,0.42)',
        transition:'color 0.2s ease',
      }}>{t('shuffle_all')}</span>
    </div>
  );
}

/* ── TrackRow ────────────────────────────────────────────────────────────── */
const TrackRow = React.memo(function TrackRow({ track, isActive, isLoading, isError, onClick, onContextMenu }) {
  const t = useLang();
  const cover = useTrackCover(track);
  const [showSpinner, setShowSpinner] = useState(false);
  useEffect(() => {
    if (!isLoading) { setShowSpinner(false); return; }
    const id = setTimeout(() => setShowSpinner(true), 300);
    return () => clearTimeout(id);
  }, [isLoading]);
  const handleClick = useCallback(() => onClick(track), [onClick, track]);
  return (
    <button type="button" className="player-library-row" onClick={handleClick}
      aria-current={isActive || undefined} aria-busy={isLoading || undefined}
      onContextMenu={event => openTrackContext(event, track, onContextMenu)}>
      <span className="player-library-cover" aria-hidden="true">
        <img className="player-library-cover-note" src="/assets/note.png" alt=""/>
        {cover && <span className="cover-art-layer">
          <img data-cover-image="" key={cover} src={cover} className="player-library-cover-image"
            alt="" loading="lazy" decoding="async" onError={event => { event.currentTarget.hidden = true; }}/>
        </span>}
      </span>
      <span className="player-library-copy">
        <span className="player-library-title">{track.title || t('track_untitled')}</span>
        <span className="player-library-artist">{formatArtistDisplay(track.artist)}</span>
      </span>
      {showSpinner && !isError ? <span className="player-library-spinner" aria-hidden="true"/> :
        <span className="player-library-time" data-error={isError}>{isError ? t('unavailable') : fmt(track.duration)}</span>}
    </button>
  );
});

/* ── TrackList ───────────────────────────────────────────────────────────── */
/* ── TrackContextMenu ────────────────────────────────────────────────────── */
/* меню ПКМ по треку: копировать ссылку / станция / добавить в плейлист.
   вход — spring + каскад пунктов (лёгкий mac-стиль), «добавить» раскрывает
   сабменю-пикер со своими плейлистами, где чекбокс = трек внутри плейлиста
   (клик снимает/кладёт, повторно добавить нельзя) */
function TrackContextMenu({ menu, onClose, onCopyLink, onStartStation, canAddPl, onDownload, onQueueTrack,
  playlists, playlistsLoading, onEnsurePlaylists, plMembers, onEnsureMembers,
  onToggleInPlaylist, onCreateWithTrack }) {
  const SUB_W = 262; /* ширины хватает чекбоксу + обложке + названию + счётчику */

  const ref = useRef(null);
  const subRef = useRef(null);
  const [pos, setPos] = useState({ x: menu.x, y: menu.y });
  const [plOpen, setPlOpen]   = useState(false);
  const [subPos, setSubPos]   = useState(null); /* {x, y, dir} — dir: 1 справа / -1 слева */
  const [busyId, setBusyId]   = useState(null); /* id плейлиста | 'new' */
  const [doneNew, setDoneNew] = useState(false);

  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const PAD = 8;
    let x = menu.x;
    let y = menu.y;
    if (x + w > window.innerWidth - PAD)  x = window.innerWidth  - w - PAD;
    if (y + h > window.innerHeight - PAD) y = window.innerHeight - h - PAD;
    if (x < PAD) x = PAD;
    if (y < PAD) y = PAD;
    setPos({ x, y });
    setPlOpen(false); setSubPos(null); setBusyId(null); setDoneNew(false);
    if (menu.focusFrom) el.querySelector('.queue-menu-item')?.focus({ preventScroll: true });
  }, [menu.x, menu.y, menu.focusFrom]);

  /* позиция сабменю: у правого края меню, при нехватке места — слева.
     сабменю — сосед меню в портале (не потомок): backdrop-filter меню иначе
     сделал бы его containing block для position:fixed */
  const placeSub = useCallback(() => {
    const mEl = ref.current, sEl = subRef.current;
    if (!mEl || !sEl) return;
    const m = mEl.getBoundingClientRect();
    const sH = sEl.offsetHeight; /* без transform — сабменю входит со scale */
    const PAD = 8;
    let dir = 1, x = m.right + 8;
    if (x + SUB_W > window.innerWidth - PAD) { dir = -1; x = m.left - SUB_W - 8; }
    if (x < PAD) { dir = 1; x = Math.min(m.right + 8, window.innerWidth - SUB_W - PAD); }
    let y = Math.min(m.top, window.innerHeight - sH - PAD);
    if (y < PAD) y = PAD;
    setSubPos(prev => (prev && prev.x === x && prev.y === y && prev.dir === dir) ? prev : { x, y, dir });
  }, []);

  useLayoutEffect(() => { if (plOpen) placeSub(); }, [plOpen, playlists, playlistsLoading, placeSub]);

  /* ресайз окна — пересчитать, пока сабменю открыто */
  useEffect(() => {
    if (!plOpen) return;
    window.addEventListener('resize', placeSub);
    return () => window.removeEventListener('resize', placeSub);
  }, [plOpen, placeSub]);

  /* пикер открыт → тянем список плейлистов и состав каждого (для чекбоксов).
     оба запроса ленивые и кешируются в App, повторно не летят */
  useEffect(() => {
    if (!plOpen) return;
    onEnsurePlaylists?.();
    onEnsureMembers?.(playlists);
  }, [plOpen, playlists]);

  useEffect(() => {
    /* сабменю — сосед меню в портале, клик/скролл внутри него тоже «свои» */
    const inside = e => {
      if (ref.current && ref.current.contains(e.target)) return true;
      if (subRef.current && subRef.current.contains(e.target)) return true;
      return false;
    };
    const onDown = (e) => {
      if (inside(e)) return;
      onClose();
    };
    const onKey = (e) => {
      if (e.key !== 'Escape') return;
      if (plOpen) { setPlOpen(false); setSubPos(null); } else onClose();
    };
    const onScroll = (e) => {
      /* скролл внутри самого пикера плейлистов не закрывает меню */
      if (inside(e)) return;
      onClose();
    };
    document.addEventListener('mousedown', onDown, true);
    document.addEventListener('keydown', onKey);
    window.addEventListener('wheel', onScroll, { passive: true });
    window.addEventListener('blur', onClose);
    return () => {
      document.removeEventListener('mousedown', onDown, true);
      document.removeEventListener('keydown', onKey);
      window.removeEventListener('wheel', onScroll);
      window.removeEventListener('blur', onClose);
    };
  }, [onClose, plOpen]);

  const t = useLang();
  const canCopy = !!menu.track.permalinkUrl;
  /* качать можно любой SC-трек со звуком: progressive даёт mp3, hls
     собирается из сегментов в m4a. локальный файл уже на диске — его не качаем.
     раньше здесь стояло только streamUrl, а у большинства треков SC отдаёт
     один hls — и пункт «Скачать» не показывался вообще */
  const canDownload = !!(menu.track.streamUrl || menu.track.hlsUrl);
  const own = (playlists || []).filter(p => p.isOwn);

  /* tri-state чекбокса: 'loading' — состав РЕАЛЬНО в полёте; true/false —
     известно. всё остальное (нет записи, запрос упал) = false: раньше такие
     случаи тоже отдавали 'loading' и строка залипала со спиннером навсегда,
     а клик по loading был заблокирован — добавление становилось невозможно */
  const inState = pl => {
    const e = plMembers?.[pl.id];
    if (!e) return false;
    if (e.pending) return 'loading';
    if (e.ids instanceof Set) return e.ids.has(menu.track.id);
    return false;
  };

  const toggleTrack = async pl => {
    if (busyId) return;
    /* 'loading' НЕ блокирует клик: handleAddToPlaylist и так делает свежий GET
       и вернёт 'exists' без PUT, так что дубль невозможен даже по незнанию */
    const isIn = inState(pl) === true;
    setBusyId(pl.id);
    await onToggleInPlaylist?.(menu.track, pl, isIn);
    setBusyId(null);
    /* меню НЕ закрываем: чекбокс снимается/ставится, можно править сразу
       несколько плейлистов подряд — это и есть смысл чекбоксов */
  };
  const createWith = async () => {
    if (busyId || doneNew) return;
    setBusyId('new');
    const r = await onCreateWithTrack?.(menu.track);
    setBusyId(null);
    if (r === 'created' || r === true) {
      setDoneNew(true);
      setTimeout(onClose, 640);
    }
  };

  return createPortal(
    <>
    <motion.div ref={ref} data-motion-spatial=""
      /* вход и каскад пунктов — на ОДНОМ элементе, на корне, и варианты
         вынесены в MENU_VARIANTS (модуль): инлайновый объект пересоздавался
         каждый рендер и пункты переанимировались на любое обновление state.
         раньше вход был размазан ещё и по двум элементам: у корня
         opacity: pos.ready?1:0 в style (обычный CSS, не Motion — переключался
         мгновенно), а scale/y жили на вложенном контейнере, который ещё и
         масштабировался от центра, а не от курсора */
      variants={MENU_VARIANTS}
      initial="hidden" animate="show"
      /* exit только на корне: у вложенного он заставлял AnimatePresence ждать
         его пружину и держать панель на экране после закрытия ~0.4с */
      exit={{ opacity: 0, scale: 0.96, y: -2, transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] } }}
      style={{
        position:'fixed', left: pos.x, top: pos.y,
        transformOrigin: 'top left',
        minWidth: 208,
        background:'var(--popup-background)',
        border:'1px solid var(--popup-border, rgba(255,255,255,0.035))',
        borderRadius:11, padding:4,
        boxShadow:'0 10px 28px rgba(0,0,0,0.42), 0 1px 4px rgba(0,0,0,0.22)',
        zIndex: 9998,
      }}>
      <div style={{ display:'flex', flexDirection:'column' }}>
      {onQueueTrack && <>
        <Item keyboard label={t('queue_next')} onClose={onClose}
          onClick={() => onQueueTrack(menu.track, true)} icon={<QueueIcon name="next" size={14}/>}/>
        <Item keyboard label={t('queue_add')} onClose={onClose}
          onClick={() => onQueueTrack(menu.track, false)} icon={<QueueIcon name="add" size={14}/>}/>
      </>}
      {/* «Скачать» ВМЕСТО «Скопировать ссылку» — по решению пользователя.
          canDownload=false, когда качать нечем: локальный файл или трек,
          у которого SC отдал только hls. тогда остаётся ссылка, а не
          заведомо мёртвый пункт. */}
      {canDownload ? (
        <Item label={t('dl_save')} onClose={onClose}
          onClick={() => onDownload?.(menu.track)}
          icon={
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/>
              <polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/>
            </svg>
          }/>
      ) : (
        <Item label={t('copy_link')} disabled={!canCopy} onClose={onClose}
          onClick={() => onCopyLink(menu.track)}
          icon={
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71"/>
              <path d="M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71"/>
            </svg>
          }/>
      )}
      <Item label={t('start_station')} disabled={!menu.track.id || !onStartStation} onClose={onClose}
        onClick={() => onStartStation(menu.track)}
        icon={
          <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="2"/>
            <path d="M16.24 7.76a6 6 0 0 1 0 8.49M7.76 16.24a6 6 0 0 1 0-8.49M20.49 4a10 10 0 0 1 0 16M3.51 20a10 10 0 0 1 0-16"/>
          </svg>
        }/>
      {canAddPl && (
        <motion.div variants={itemVars} data-motion-spatial=""
          onClick={() => setPlOpen(v => !v)}
          style={itemStyle} {...itemHover}>
          <span style={{display:'flex', alignItems:'center', justifyContent:'center', width:14, opacity:0.7}}>
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M9 18V5l12-2v13"/>
              <circle cx="6" cy="18.5" r="3"/><circle cx="18" cy="16.5" r="3"/>
            </svg>
          </span>
          <span>{t('add_to_pl')}</span>
          <motion.span data-motion-rotation={plOpen ? 'open' : 'closed'} animate={{ rotate: plOpen ? 90 : 0 }} transition={{ duration: reducedMotionNow() ? 0 : 0.18, ease:'easeOut' }}
            style={{marginLeft:'auto', display:'flex', color:'rgba(255,255,255,0.3)'}}>
            <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6"/></svg>
          </motion.span>
        </motion.div>
      )}
      </div>
    </motion.div>

      {/* Пикер плейлистов имеет свои координаты и анимацию в общем портале. */}
      <AnimatePresence>
        {plOpen && (
          <motion.div key="plPicker" ref={subRef}
            initial={{ opacity: 0, x: subPos ? (subPos.dir > 0 ? -6 : 6) : -6 }}
            animate={{ opacity: subPos ? 1 : 0, x: 0 }}
            data-motion-spatial=""
            exit={{ opacity: 0, x: subPos ? (subPos.dir > 0 ? -4 : 4) : -4, transition: { duration: 0.12, ease: [0.22, 1, 0.36, 1] } }}
            transition={{ type:'spring', stiffness: 560, damping: 36, mass: 0.5 }}
            style={{
              position:'fixed', left: subPos?.x ?? -9999, top: subPos?.y ?? -9999,
              width: SUB_W,
              background:'var(--popup-background)',
              border:'1px solid var(--popup-border, rgba(255,255,255,0.035))',
              borderRadius:11, padding:4,
              boxShadow:'0 10px 28px rgba(0,0,0,0.42), 0 1px 4px rgba(0,0,0,0.22)',
              zIndex: 9998,
            }}>
            <div style={{padding:'5px 9px 6px', fontSize: 'var(--fs-eyebrow)', letterSpacing:'0.13em',
              textTransform:'uppercase', color:'rgba(255,255,255,0.34)', fontWeight:600,
              overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
              {t('add_to_pl')}
            </div>
            {/* создать новый с этим треком */}
            <div onClick={doneNew ? undefined : createWith}
              style={{...itemStyle, padding:'7px 9px', color:'rgba(255,255,255,0.72)',
                cursor: (busyId || doneNew) ? 'default' : 'pointer'}} {...((busyId || doneNew) ? {} : itemHover)}>
              <span style={{display:'flex', alignItems:'center', justifyContent:'center', width:14}}>
                {busyId === 'new'
                  ? <div style={{width:11, height:11, border:'1.5px solid rgba(255,255,255,0.2)', borderTopColor:'rgba(255,255,255,0.65)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                  : doneNew
                    ? <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="var(--accent)" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
                    : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>}
              </span>
              <span>{t('add_pl_new')}</span>
            </div>
            <div style={{height:1, background:'rgba(255,255,255,0.055)', margin:'3px 6px 4px'}}/>
            {/* список / скелетоны / ошибка */}
            {playlistsLoading && !playlists ? (
              <div style={{padding:'2px 5px 6px'}}>
                {[0,1,2].map(i => (
                  <div key={i} className="skel" style={{height:30, borderRadius:8, marginBottom:5, ['--skel-delay']: `${i * 0.12}s`}}/>
                ))}
              </div>
            ) : playlists === null ? (
              <div style={{padding:'8px 9px 10px', fontSize: 'var(--fs-xs)', color:'rgba(255,80,60,0.75)', display:'flex', alignItems:'center', justifyContent:'space-between', gap:8}}>
                {t('pl_list_err')}
                <div onClick={() => onEnsurePlaylists?.(true)} style={{
                  fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.55)', cursor:'pointer', padding:'2px 9px',
                  borderRadius:999, border:'1px solid rgba(255,255,255,0.08)', userSelect:'none'}}>
                  ⟳ {t('retry')}
                </div>
              </div>
            ) : own.length === 0 ? null : (
              <div className="scroll-thin" style={{maxHeight:246, overflowY:'auto', padding:'1px 1px 3px'}}>
                {own.map(pl => {
                  const on = inState(pl) === true;
                  const busy = busyId === pl.id;
                  const dis = !!busyId;   /* loading не блокирует — см. toggleTrack */
                  return (
                    <div key={pl.id} onClick={dis ? undefined : () => toggleTrack(pl)}
                      role="button" aria-label={`${pl.title} · ${on ? t('pl_in') : t('pl_out')}`}
                      style={{...itemStyle, padding:'6px 8px', gap:8,
                        background: on ? 'rgba(var(--accent-rgb),0.08)' : 'transparent',
                        cursor: dis ? 'default' : 'pointer'}}
                      {...(dis ? {} : itemHover)}>
                      <PlCheck state={inState(pl)} busy={busy}/>
                      <div style={{width:26, height:26, borderRadius:6, flexShrink:0, background:'#111116', overflow:'hidden', position:'relative'}}>
                        <div className="cover-art-layer">
                          {pl.coverUrl
                            ? <img data-cover-image="" src={pl.coverUrl} loading="lazy" style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', clipPath:'inset(0 round 6px)'}}/>
                            : <img src="../assets/note.png" style={{width:9, height:9, filter:'brightness(0) invert(1)', opacity:0.2, position:'absolute', inset:0, margin:'auto'}}/>}
                          <CoverTint/>
                        </div>
                      </div>
                      <div style={{flex:1, minWidth:0, fontSize: 'var(--fs-sm)', fontWeight:500,
                        color: on ? 'rgba(255,255,255,0.95)' : 'rgba(255,255,255,0.82)',
                        overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                        {pl.title}
                      </div>
                      <span style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.28)', fontVariantNumeric:'tabular-nums', flexShrink:0}}>
                        {pl.trackCount ?? '—'}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </motion.div>
        )}
      </AnimatePresence>
    </>,
    document.body
  );
}

/* коды из main → человекочитаемый текст. раньше всё, кроме no_progressive,
   сворачивалось в общий dl_err — и «пришёл json вместо звука» выглядело так же,
   как «сеть отвалилась». различать обязательно: это разные диагнозы */
const DL_ERR = {
  no_dir:        'dl_no_dir',
  no_progressive:'dl_no_stream',
  not_audio_json:'dl_not_audio',
  not_audio_m3u8:'dl_not_audio',
  not_audio_html:'dl_not_audio',
  not_audio:     'dl_not_audio',
  too_small:     'dl_not_audio',
};
/* всё, чего здесь нет (HTTP 403, 'too many redirects', 'rename: …'), уходит в
   общий dl_err — отдельные коды для них заводить незачем */

/* ─── DownloadDialog ───────────────────────────────────────────────────────
   Кастомный диалог сохранения вместо нативного: в приложении вся отрисовка
   своя, и системный окошко выбивается. нативный появляется ровно один раз —
   для выбора папки (обойти ФС из рендерера нельзя).
   Показывает разобранные метаданные ДО сохранения, имя файла редактируется. */
function DownloadDialog({ track, scAuth, dir, onPickDir, onClose, onSaved }) {
  const t = useLang();
  const [name, setName] = useState('');
  /* автор и название правятся прямо здесь и уходят и в теги, и в имя файла.
     Это не превью отдельно от полей: то, что видно рядом с обложкой, и есть
     поля — иначе в диалоге было бы по два одинаковых значения. */
  const [title, setTitle] = useState('');
  const [artist, setArtist] = useState('');
  /* имя файла правили руками — перестаём тянуть его за автором/названием */
  const [nameTouched, setNameTouched] = useState(false);
  /* hls-трек приходит как aac: в mp3 его перекодирует ffmpeg. есть он или нет,
     знает только main — спрашиваем один раз, чтобы имя файла не обещало mp3,
     которого не будет */
  const [mp3, setMp3] = useState(true);
  const [busy, setBusy] = useState(false);
  const [prog, setProg] = useState(null);   /* { got, total } */
  const [err, setErr] = useState(null);
  /* причина от main: без неё «не удалось скачать» одинаково для HTTP 403,
     таймаута и битого файла, и разбираться приходится по логам */
  const [errDetail, setErrDetail] = useState(null);
  const idRef = useRef(null);

  const meta = useMemo(
    () => cleanTrackMeta(track?.title, track?.artist, track?.artistReal, track?.uploaderUsername),
    [track?.id, track?.title, track?.artist, track?.artistReal]
  );

  /* расширение решает формат источника: progressive — уже mp3. hls — это aac,
     его в mp3 перекодирует ffmpeg, а без ffmpeg честно остаётся m4a. Пока
     ответа нет, считаем, что ffmpeg есть: так поле сразу показывает mp3 */
  const ext = (track?.streamUrl || mp3) ? '.mp3' : '.m4a';

  useEffect(() => {
    let alive = true;
    window.electronAPI.scHasFfmpeg?.()
      .then(v => { if (alive) setMp3(v !== false) })
      .catch(() => {});
    return () => { alive = false };
  }, []);

  /* useLayoutEffect, а не useEffect: поля рисуются сразу с значениями трека,
     без кадра с пустыми плашками */
  useLayoutEffect(() => {
    if (!track) return;
    setTitle(meta.title);
    setArtist(meta.artist);
    setName(fileNameFor(meta.artist, meta.title) + ext);
    setNameTouched(false);
    setProg(null); setErr(null); setErrDetail(null); setBusy(false);
  }, [track?.id]);

  /* ffmpeg мог не найтись уже после открытия диалога: имя, которое ещё не
     правили руками, обязано догнать настоящее расширение. ref, а не флаг —
     чтобы не переписывать имя лишний раз на монтировании */
  const extRef = useRef(ext);
  useEffect(() => {
    if (extRef.current === ext) return;
    extRef.current = ext;
    if (!nameTouched) setName(fileNameFor(artist, title) + ext);
  }, [ext]);

  const changeTitle = v => {
    setTitle(v);
    /* пустое название не должно оставлять в имени висящий дефис */
    if (!nameTouched) setName((v.trim() ? fileNameFor(artist, v) : fileNameFor('', artist)) + ext);
  };
  const changeArtist = v => {
    setArtist(v);
    if (!nameTouched) setName((v.trim() ? fileNameFor(v, title) : fileNameFor('', title)) + ext);
  };

  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onDownloadProgress || !track) return;
    /* got != null — фильтр служебных сообщений (warn/done): без него
       setProg({got: undefined}) затирал бы нормальный прогресс на 35% */
    const cb = p => { if (p.id === idRef.current && p.got != null) setProg({ got: p.got, total: p.total }) };
    const off = api.onDownloadProgress(cb);
    return () => off?.();
  }, [track?.id]);

  /* РЕЗОЛВ URL. streamUrl из mapScTrack — это api-v2 .../stream/progressive,
     который отдаёт JSON-МАНИФЕСТ, а не звук. если отдать его в main как есть,
     на диск ляжет ~1кб json с расширением .mp3 (так и было). настоящий файл
     лежит в .data.url — ровно так же, как это уже делает путь воспроизведения
     в handleScTrackClick. резолвим ЗДЕСЬ, по двум причинам: scFetch — единственный
     путь, обкатанный против DataDome, и CDN-ссылка короткоживущая (policy с TTL),
     чем свежее — тем лучше.

     hls даёт не файл, а m3u8-плейлист: main собирает из него fmp4. поэтому
     возвращаем ещё и признак — от него зависит и расширение, и путь загрузки */
  const resolveStream = async (auth) => {
    const candidates = [];
    if (track.streamUrl) candidates.push({ url: track.streamUrl, hls: false });
    if (track.hlsUrl) candidates.push({ url: track.hlsUrl, hls: true });
    for (const c of candidates) {
      const res = await window.electronAPI.scFetch(c.url, auth.token, auth.clientId);
      const url = res?.data?.url;
      if (typeof url === 'string' && url.startsWith('http')) return { url, hls: c.hls };
    }
    return null;
  };

  const start = async () => {
    /* dir — проп из прошлого рендера: после await он не обновится, поэтому
       выбор папки кладём в локальную переменную, иначе нативный диалог
       выскочил бы дважды подряд */
    let target = dir;
    if (!target) { target = await onPickDir?.(); if (!target) return }
    if (!scAuth?.token) { setErr(t('dl_no_auth')); return }
    if (!track?.streamUrl && !track?.hlsUrl) { setErr(t('dl_no_stream')); return }
    setBusy(true); setErr(null); setErrDetail(null); setProg(null);
    idRef.current = track.id;
    try {
      const resolved = await resolveStream(scAuth);
      if (!resolved) { setBusy(false); setErr(t('dl_resolve')); return }
      setProg({ got: 0, total: 0 });
      const res = await window.electronAPI.scDownloadTrack({
        id: track.id,
        /* в теги идёт то, что человек поправил в диалоге, а не исходник:
           именно ради этого поля и сделаны */
        title: title.trim(),
        artist: artist.trim(),
        comment: meta.comment,
        coverUrl: track.coverUrl,
        streamUrl: resolved.url,
        hls: resolved.hls,
        baseName: name.replace(/\.(mp3|m4a)$/i, ''),
        dir: target,
        token: scAuth.token,
      });
      setBusy(false);
      if (res?.error) { setErr(t(DL_ERR[res.error] || 'dl_err')); setErrDetail(res.error); return }
      setProg(null);
      onSaved?.(res);
    } catch (e) {
      setBusy(false);
      setErr(t('dl_err'));
      setErrDetail(String(e?.message || e));
    }
  };

  const pct = prog && prog.total ? Math.min(99, Math.round(prog.got / prog.total * 100)) : null;
  const mb = n => (n / 1048576).toFixed(1);

  return createPortal(
    <AnimatePresence>
      {track && (
        <motion.div key="dl" className="download-dialog-overlay"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.16 }}>
          <motion.div data-motion-spatial=""
            initial={{ scale: 0.97, y: 10, opacity: 0 }}
            animate={{ scale: 1, y: 0, opacity: 1 }}
            exit={{ scale: 0.98, y: 6, opacity: 0, transition: { duration: 0.13, ease: [0.22, 1, 0.36, 1] } }}
            transition={{ type: 'spring', stiffness: 420, damping: 32, mass: 0.7 }}
            style={{ width: 384, background: 'var(--popup-background)',
              border: '1px solid var(--popup-border, rgba(255,255,255,0.055))', borderRadius: 14, padding: 16,
              boxShadow: '0 24px 60px rgba(0,0,0,0.5)' }}>

            {/* трек: обложка + разобранные метаданные */}
            <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
              <div style={{ width: 56, height: 56, borderRadius: 9, flexShrink: 0, overflow: 'hidden',
                background: '#111116', position: 'relative',
                boxShadow: '0 0 0 1px rgba(255,255,255,0.055)' }}>
                <div className="cover-art-layer">
                  {track.coverUrl
                    ? <img data-cover-image="" src={track.coverUrl} style={{ position: 'absolute', inset: 0, width: '100%',
                        height: '100%', objectFit: 'cover' }}/>
                    : <img src="../assets/note.png" style={{ position: 'absolute', inset: 0, margin: 'auto',
                        width: 14, height: 14, filter: 'brightness(0) invert(1)', opacity: 0.2 }}/>}
                  <CoverTint/>
                </div>
              </div>
              {/* название и автор — редактируемые плашки. в теги уйдёт ровно
                  то, что здесь написано, поэтому отдельного превью нет:
                  иначе в диалоге было бы по два одинаковых значения */}
              <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: 5 }}>
                <input value={title} onChange={e => changeTitle(e.target.value)} disabled={busy}
                  spellCheck={false} placeholder={t('dl_title')} aria-label={t('dl_title')}
                  onFocus={e => { e.currentTarget.style.background = 'rgba(var(--accent-rgb),0.1)' }}
                  onBlur={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.045)' }}
                  style={{
                    width: '100%', boxSizing: 'border-box', minWidth: 0,
                    background: 'rgba(255,255,255,0.045)', border: 'none', borderRadius: 8,
                    padding: '5px 9px', outline: 'none', fontFamily: 'inherit',
                    fontSize: 'var(--fs-md)', fontWeight: 600, color: 'rgba(255,255,255,0.88)',
                    transition: 'background 0.15s ease',
                  }}/>
                <input value={artist} onChange={e => changeArtist(e.target.value)} disabled={busy}
                  spellCheck={false} placeholder={t('dl_artist')} aria-label={t('dl_artist')}
                  onFocus={e => { e.currentTarget.style.background = 'rgba(var(--accent-rgb),0.1)' }}
                  onBlur={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.045)' }}
                  style={{
                    width: '100%', boxSizing: 'border-box', minWidth: 0,
                    background: 'rgba(255,255,255,0.045)', border: 'none', borderRadius: 8,
                    padding: '4px 9px', outline: 'none', fontFamily: 'inherit',
                    fontSize: 'var(--fs-xs)', color: 'rgba(255,255,255,0.55)',
                    transition: 'background 0.15s ease',
                  }}/>
                {meta.comment && (
                  <div style={{ fontSize: 'var(--fs-xs)', color: 'rgba(255,255,255,0.26)', marginTop: 1,
                    paddingLeft: 9, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{meta.comment}</div>
                )}
              </div>
            </div>

            {/* папка */}
            <div style={{ fontSize: 'var(--fs-eyebrow)', letterSpacing: '0.13em', textTransform: 'uppercase',
              fontWeight: 600, color: 'rgba(255,255,255,0.26)', marginBottom: 7 }}>{t('dl_folder')}</div>
            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 14 }}>
              <div style={{ flex: 1, minWidth: 0, padding: '7px 10px', borderRadius: 9,
                background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)',
                fontSize: 'var(--fs-xs)', color: dir ? 'rgba(255,255,255,0.62)' : 'rgba(255,80,60,0.75)',
                overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                {/* хвост пути informative важнее начала, поэтому режем слева
                   тем же приёмом, что и в настройках, а не через rtl */}
                {!dir ? t('dl_no_dir') : (dir.length > 40 ? '…' + dir.slice(-40) : dir)}
              </div>
              <div onClick={() => !busy && onPickDir?.()} style={{
                padding: '0 11px', height: 30, borderRadius: 9, flexShrink: 0, cursor: busy ? 'default' : 'pointer',
                display: 'flex', alignItems: 'center', fontSize: 'var(--fs-xs)', color: 'rgba(255,255,255,0.6)',
                background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.07)',
                transition: 'background 0.15s' }}>{t('dl_change')}</div>
            </div>

            {/* имя файла */}
            <div style={{ fontSize: 'var(--fs-eyebrow)', letterSpacing: '0.13em', textTransform: 'uppercase',
              fontWeight: 600, color: 'rgba(255,255,255,0.26)', marginBottom: 7 }}>{t('dl_name')}</div>
            <div style={{ display: 'flex', alignItems: 'center', borderRadius: 9,
              background: 'rgba(255,255,255,0.04)', border: '1px solid rgba(255,255,255,0.07)',
              paddingLeft: 10 }}>
              <input value={name} onChange={e => { setName(e.target.value); setNameTouched(true); }} disabled={busy}
                spellCheck="false"
                style={{ flex: 1, minWidth: 0, background: 'none', border: 'none', outline: 'none',
                  padding: '8px 0', color: 'rgba(255,255,255,0.82)',
                  fontSize: 'var(--fs-xs)', fontFamily: 'inherit' }}/>
            </div>

            {/* прогресс. prog === null при busy = идёт фаза резолва URL,
                байты ещё не пошли — поэтому indeterminate-бар и отдельный текст */}
            {busy && (
              <div style={{ marginTop: 12 }}>
                <div style={{ height: 3, borderRadius: 999, background: 'rgba(255,255,255,0.07)', overflow: 'hidden' }}>
                  <div style={{ height: '100%', borderRadius: 999,
                    width: pct != null ? pct + '%' : '35%',
                    background: 'var(--accent)',
                    opacity: pct == null ? 0.5 : 1, transition: 'width 0.18s linear' }}/>
                </div>
                <div style={{ fontSize: 'var(--fs-xs)', color: 'rgba(255,255,255,0.32)', marginTop: 6,
                  fontVariantNumeric: 'tabular-nums' }}>
                  {!prog ? t('dl_resolving')
                    : pct != null ? `${pct}% · ${mb(prog.got)} / ${mb(prog.total)} МБ`
                    : `${mb(prog.got)} МБ · ${t('dl_wait')}`}
                </div>
              </div>
            )}

            {err && (
              <div style={{ marginTop: 12, fontSize: 'var(--fs-xs)', color: 'rgba(255,110,95,0.9)' }}>
                {err}
                {/* причина от main — мелким и тусклым: она для разбора, а не
                    для чтения, но без неё любой сбой выглядит одинаково */}
                {errDetail && (
                  <span style={{ color: 'rgba(255,255,255,0.26)' }}> · {errDetail}</span>
                )}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
              <div onClick={() => !busy && onClose()} style={{
                padding: '0 14px', height: 32, borderRadius: 9, display: 'flex', alignItems: 'center',
                cursor: busy ? 'default' : 'pointer', fontSize: 'var(--fs-sm)', color: 'rgba(255,255,255,0.4)',
                border: '1px solid rgba(255,255,255,0.075)', transition: 'color 0.15s' }}
                onMouseEnter={e => { if (!busy) e.currentTarget.style.color = 'rgba(255,255,255,0.8)' }}
                onMouseLeave={e => { if (!busy) e.currentTarget.style.color = 'rgba(255,255,255,0.4)' }}>
                {t('cancel')}
              </div>
              <div onClick={() => !busy && start()} style={{
                padding: '0 16px', height: 32, borderRadius: 9, display: 'flex', alignItems: 'center',
                cursor: busy ? 'default' : 'pointer', fontSize: 'var(--fs-sm)', fontWeight: 600,
                color: '#0a0a0c', background: 'rgba(var(--accent-rgb),0.9)', opacity: busy ? 0.6 : 1,
                transition: 'background 0.15s' }}
                onMouseEnter={e => { if (!busy) e.currentTarget.style.background = 'var(--accent)' }}
                onMouseLeave={e => { if (!busy) e.currentTarget.style.background = 'rgba(var(--accent-rgb),0.9)' }}>
                {/* подпись не меняем: прогресс-баром выше идёт обратная связь,
                   смена текста дёргала бы ширину кнопки */}
                {t('dl_save')}
              </div>
            </div>
          </motion.div>
        </motion.div>
      )}
    </AnimatePresence>, document.body
  );
}

function VirtualTrackList({ items, pinned, revealKey, activeId, loadingId, errorId, onClickItem, onContextMenuItem, scrollToActive, scrollTargetId, horizontal = false }) {
  const t = useLang();
  const reduced = useReducedMotion();
  const ROW_H = 50;
  const BUFFER = 5;
  const step = horizontal ? 208 : ROW_H;
  const axis = horizontal ? 'scrollLeft' : 'scrollTop';
  const viewport = horizontal ? 'clientWidth' : 'clientHeight';
  const ref = useRef(null);
  const scrollRafRef = useRef(null);
  const stopWheelRef = useRef(null);
  const offsetRef = useRef(0);
  const axisRef = useRef(axis);
  const [range, setRange] = useState({ start: 0, end: 30 });
  const highlightRef = useRef(null);
  const highlightFlight = useRef(null);
  const activeIndex = useMemo(() => activeId == null ? -1 : items.findIndex(track => track.id === activeId), [items, activeId]);
  const showHighlight = activeIndex >= range.start && activeIndex < range.end;

  useLayoutEffect(() => {
    const highlight = highlightRef.current;
    const flight = highlightFlight.current;
    if (!highlight) {
      flight?.cancel();
      highlightFlight.current = null;
      return;
    }
    const previous = highlight.style.transform;
    const from = flight?.playState === 'running' ? getComputedStyle(highlight).transform : previous;
    const to = `translate${horizontal ? 'X' : 'Y'}(${activeIndex * step}px)`;
    flight?.cancel();
    highlightFlight.current = null;
    highlight.style.transform = to;
    if (!reduced && from && previous !== to && previous.startsWith(horizontal ? 'translateX' : 'translateY')) {
      highlightFlight.current = highlight.animate?.([{ transform:from }, { transform:to }], {
        duration:240, easing:PARTY_PLAYER_EASE,
      });
    }
  }, [activeIndex, showHighlight, horizontal, step, reduced, revealKey]);

  useLayoutEffect(() => () => highlightFlight.current?.cancel(), []);

  const updateRange = useCallback(() => {
    const el = ref.current;
    if (!el) return;
    if (!el[viewport]) return;
    const scroll = el[axis];
    offsetRef.current = scroll / step;
    const visibleStart = Math.floor(offsetRef.current);
    const visibleEnd = Math.ceil((scroll + el[viewport]) / step);
    const start = Math.max(0, visibleStart - BUFFER);
    const end = Math.min(items.length, visibleEnd + BUFFER);
    setRange(prev => (prev.start === start && prev.end === end) ? prev : { start, end });
  }, [items.length, axis, viewport, step]);

  const updateRangeRef = useRef(updateRange);
  updateRangeRef.current = updateRange;

  useLayoutEffect(() => {
    const el = ref.current;
    if (el && axisRef.current !== axis) {
      stopSmoothScroll(el);
      stopWheelRef.current?.();
      axisRef.current = axis;
      el[axis] = offsetRef.current * step;
    }
    updateRange();
  }, [updateRange, axis, step]);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const onScroll = () => {
      if (scrollRafRef.current) return;
      scrollRafRef.current = requestAnimationFrame(() => {
        scrollRafRef.current = null;
        updateRangeRef.current?.();
      });
    };
    el.addEventListener('scroll', onScroll, { passive: true });
    const unbind = bindScrollInterrupt(el);   /* колесо прерывает автоскролл */
    const ro = new ResizeObserver(() => updateRangeRef.current?.());
    ro.observe(el);
    return () => {
      el.removeEventListener('scroll', onScroll);
      unbind();
      ro.disconnect();
      cancelAnimationFrame(scrollRafRef.current);
    };
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    let frame = null;
    let target;
    let position;
    let lastTime;
    const extent = horizontal ? 'scrollWidth' : 'scrollHeight';
    const limit = () => Math.max(0, el[extent] - el[viewport]);
    const stop = () => {
      if (frame != null) cancelAnimationFrame(frame);
      frame = null;
      lastTime = undefined;
    };
    const tick = now => {
      target = Math.min(limit(), target);
      const elapsed = lastTime == null ? 16 : Math.min(40, now - lastTime);
      lastTime = now;
      position += (target - position) * (1 - Math.exp(-elapsed / 44));
      const settled = Math.abs(target - position) < .75;
      el[axis] = settled ? target : position;
      frame = settled ? null : requestAnimationFrame(tick);
      if (settled) lastTime = undefined;
    };
    const onWheel = event => {
      if (event.ctrlKey || event.shiftKey) { stop(); return; }
      const delta = horizontal ? event.deltaX || event.deltaY : event.deltaY;
      const max = limit();
      if (!delta || !max) return;
      const pixels = delta * (event.deltaMode === 1 ? 16 : event.deltaMode === 2 ? el[viewport] : 1);
      event.preventDefault();
      const current = el[axis];
      if (frame == null) position = target = current;
      else if ((pixels > 0 && target < current) || (pixels < 0 && target > current)) target = current;
      target = Math.max(0, Math.min(max, target + pixels));
      if (reduced) { stop(); el[axis] = target; return; }
      if (frame == null) frame = requestAnimationFrame(tick);
    };
    stopWheelRef.current = stop;
    el.addEventListener('wheel', onWheel, { passive:false });
    el.addEventListener('pointerdown', stop);
    el.addEventListener('touchstart', stop, { passive:true });
    return () => {
      stop();
      stopWheelRef.current = null;
      el.removeEventListener('wheel', onWheel);
      el.removeEventListener('pointerdown', stop);
      el.removeEventListener('touchstart', stop);
    };
  }, [horizontal, axis, viewport, reduced]);

  useEffect(() => {
    if (!scrollToActive || !ref.current) return;
    const targetId = scrollTargetId ?? activeId;
    const index = items.findIndex(track => track.id === targetId);
    if (index < 0) return;
    const el = ref.current;
    stopWheelRef.current?.();
    smoothScroll(el, Math.max(0, index * step - el[viewport] / 2 + step / 2), 420, undefined, axis);
  }, [scrollToActive]);

  const visibleItems = items.slice(range.start, range.end);
  return (
    <div className="player-track-list" data-horizontal={horizontal || undefined} role="region" aria-label={t('nav_tracks')}
      style={{'--player-library-row-height': `${ROW_H}px`, '--player-track-step': `${step}px`}}>
      {/* A track from outside this list stays visible while the library scrolls. */}
      {pinned && (
        <div className="player-pinned-track">
          <TrackRow track={pinned} isActive
            isLoading={pinned.id === loadingId} isError={pinned.id === errorId}
            onClick={onClickItem} onContextMenu={onContextMenuItem}/>
        </div>
      )}
      <div ref={ref} className="player-track-scroll scroll-thin">
        {!items.length && !pinned && (
          <p className="player-list-empty">{t(revealKey ? 'not_found' : 'player_library_empty')}</p>
        )}
        <div className="player-track-results" style={{ [horizontal ? 'width' : 'height']:items.length * step }}>
          {showHighlight && <div ref={highlightRef} className="player-track-highlight" aria-hidden="true"/>}
          <div className="player-track-window" style={{transform:`translate${horizontal ? 'X' : 'Y'}(${range.start * step}px)`}}>
            {visibleItems.map(track => (
              <TrackRow key={track.id} track={track} isActive={track.id === activeId}
                isLoading={track.id === loadingId} isError={track.id === errorId}
                onClick={onClickItem} onContextMenu={onContextMenuItem}/>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}


/* ── LyricsPanel ──────────────────────────────────────────────────────────── */
/* панель текста песни: перекрывает библиотеку в колонке 260px и уезжает
   вместе с ней. всегда смонтирована — видимостью управляет `open`
   (крестфейд + сдвиг), иначе на первом открытии был бы мгновенный
   переход вместо анимации.
   `state` = { status:'loading'|'ready'|'empty', lines, synced, source }.
   Подсветка приходит из подписки на позицию текста.

   ⚠️ `onRefresh` и `onRetry` — это ОДНО И ТО ЖЕ действие (перезапуск
   поиска). Смысла в двух кнопках нет: у `onRetry` меняется только подпись
   («попробовать снова») и он виден лишь в аварийных состояниях, а
   «перечитать» нужно и на обычном тексте — например, когда песня найдена,
   но это перезалив из другого региона. Поэтому шапка получила
   ненавязчивую кнопку, работающую всегда.

   ❌ рядом была кнопка «жалоба» (писала разбор в файл) — удалена по решению
   пользователя, вместе со сборщиком отчёта и ipc записи. подробности в
   `renderer/index.md`.

   ✏️ кнопка «вернуться к трекам» на этом месте заменена карандашом: из панели
   чаще нужно не выйти, а переискать текст руками — когда в файле битые теги
   («3.mp3 (2022)») или трек известен под другим названием. карандаш открывает
   маленькую форму «артист / название», введённая пара закрепляется за треком
   (settings.lyricsQueries) и подставляется в поиск в следующий раз. сама панель
   по-прежнему закрывается Escape и кнопкой текста в управлении плеером. */
function lyricOpeningWordRect(line) {
  if (!line?.isConnected) return null;
  const doc = line.ownerDocument;
  const walker = doc.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const word = /\S+/.exec(node.data);
    if (!word) continue;
    const range = doc.createRange();
    range.setStart(node, word.index);
    range.setEnd(node, word.index + word[0].length);
    return range.getClientRects()[0] || null;
  }
  return null;
}

function lyricsMetadataAnchor(container) {
  if (!container) return null;
  return ['artist', 'title'].map(label => {
    const element = container.querySelector(`[data-lyrics-meta-anchor="${label}"]`);
    const rect = element?.getBoundingClientRect();
    const word = lyricOpeningWordRect(element);
    if (!rect?.width || !word?.height) return null;
    return { element, x:word.left, y:word.top + word.height / 2, height:word.height,
      origin:`${word.left - rect.left}px ${word.top + word.height / 2 - rect.top}px` };
  });
}

function lyricsFlightSource(list, line, lines) {
  if (!list) return null;
  const rect = list.getBoundingClientRect();
  const width = list.offsetWidth || parseFloat(list.style.width);
  if (!rect.width || !rect.height || !width) return null;
  const scale = rect.width / width;
  const style = getComputedStyle(list);
  const top = rect.top + (parseFloat(style.getPropertyValue('--lyrics-edge-top')) || 0) * scale;
  const bottom = rect.bottom - (parseFloat(style.getPropertyValue('--lyrics-edge-bottom')) || 0) * scale;
  let word = lyricOpeningWordRect(line);
  if (!word || word.top >= bottom || word.bottom <= top) {
    const center = (top + bottom) / 2;
    let distance = Infinity;
    line = null;
    for (const candidate of lines) {
      if (!candidate) continue;
      const bounds = candidate.getBoundingClientRect();
      if (bounds.top >= bottom || bounds.bottom <= top) continue;
      const offset = Math.abs(bounds.top + bounds.height / 2 - center);
      if (offset < distance) {
        line = candidate;
        distance = offset;
      }
    }
    word = lyricOpeningWordRect(line);
  }
  const font = line ? parseFloat(getComputedStyle(line).fontSize) : 0;
  const layer = list.cloneNode(true);
  layer.setAttribute('aria-hidden', 'true');
  layer.classList?.add('lyrics-flight-layer');
  Object.assign(layer.style, {
    position:'fixed', left:`${rect.left}px`, top:`${rect.top}px`, right:'auto', bottom:'auto',
    width:`${width}px`, height:`${list.offsetHeight || parseFloat(list.style.height) || rect.height / scale}px`,
    padding:style.padding, fontFamily:style.fontFamily, visibility:'visible',
  });
  // The moving copy lives outside the panel's container queries.
  const row = line || lines.find(Boolean);
  if (row) {
    const metrics = getComputedStyle(row);
    layer.style.setProperty('--lyrics-flight-font', metrics.fontSize);
    layer.style.setProperty('--lyrics-flight-leading', metrics.lineHeight);
  }
  // Hold visible highlights at the sampled frame if the playback line just changed.
  const viewTop = list.scrollTop, viewBottom = viewTop + list.clientHeight;
  for (let i = 0; i < (layer.children?.length || 0); i++) {
    const row = lines[i];
    if (!row || row.offsetTop + row.offsetHeight <= viewTop || row.offsetTop >= viewBottom) continue;
    const { color, opacity, translate, textShadow } = getComputedStyle(row);
    Object.assign(layer.children[i].style, { color, opacity, translate, textShadow });
  }
  for (const edge of ['top', 'bottom', 'feather']) {
    const property = `--lyrics-edge-${edge}`;
    layer.style.setProperty(property, style.getPropertyValue(property));
  }
  return { layer, rect, scale, line, word, scrollTop:list.scrollTop, font, opacity:Number(style.opacity ?? 1),
    clip:style.clipPath === 'none' ? null : style.clipPath };
}

const playbackCaptureTaps = new WeakMap();

function connectPlaybackAnalyser(audio, { beforeVolume = false, refreshCapture = false } = {}) {
  const useMixedOutput = !beforeVolume && _afx?.decks.has(audio) && _afx.bus;
  if (!useMixedOutput && !refreshCapture) {
    const shared = playbackCaptureTaps.get(audio);
    if (shared) return shared.acquire();
  }

  let source, analyser, stream, captureContext;
  const dispose = () => {
    if (source && analyser) {
      try { source.disconnect(analyser); } catch { /* already disconnected */ }
    }
    stream?.getTracks().forEach(track => track.stop());
    captureContext?.close().catch(() => {});
  };

  try {
    // Read a parallel branch of the output. Leave all playback connections intact.
    if (useMixedOutput) {
      source = _afx.bus.input;
    } else {
      // Element capture follows the track before the player's volume and mute.
      if (!audio.captureStream) return null;
      stream = audio.captureStream();
      if (!stream.getAudioTracks().length) { dispose(); return null; }
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      captureContext = new AudioCtx();
      source = captureContext.createMediaStreamSource(stream);
      captureContext.resume().catch(() => {});
    }
    analyser = source.context.createAnalyser();
    analyser.fftSize = 1024;
    analyser.smoothingTimeConstant = 0.68;
    source.connect(analyser);
    if (useMixedOutput) return { analyser, dispose };

    // Share capture between visualizers. A refreshed branch can replace it while old readers finish.
    let readers = 0;
    const shared = {
      acquire() {
        readers++;
        let released = false;
        return { analyser, dispose() {
          if (released) return;
          released = true;
          if (--readers > 0) return;
          if (playbackCaptureTaps.get(audio) === shared) playbackCaptureTaps.delete(audio);
          dispose();
        } };
      },
    };
    playbackCaptureTaps.set(audio, shared);
    return shared.acquire();
  } catch {
    dispose();
    return null;
  }
}

const LYRIC_METER_BANDS = [65, 150, 330, 720, 1600, 4500];
const QUEUE_METER_BANDS = [45, 230, 1600, 6500];

function AudioMeter({ audioRef, playing, reduced, trackId, bands = LYRIC_METER_BANDS, className = 'lyrics-search-meter' }) {
  const meterRef = useRef(null);
  useEffect(() => {
    const bars = meterRef.current?.querySelectorAll('i');
    if (!playing || reduced || !audioRef || !bars) return;

    let audio, mediaSource, tap, bins, edges;
    let frame = 0;
    let retryAt = 0;
    let last = -Infinity;
    const draw = now => {
      if (document.hidden) return;
      if (now - last >= 32) {
        last = now;
        const nextAudio = audioRef.current;
        const nextSource = nextAudio?.currentSrc;
        if (nextAudio !== audio || nextSource !== mediaSource) {
          tap?.dispose();
          tap = null;
          audio = nextAudio;
          mediaSource = nextSource;
          retryAt = 0;
        }
        const hasSignal = audio && !audio.paused && !audio.ended && !audio.seeking && audio.readyState >= 2;
        if (hasSignal && !tap && now >= retryAt) {
          tap = connectPlaybackAnalyser(audio);
          retryAt = now + 1000;
          if (tap) {
            const { analyser } = tap;
            bins = new Uint8Array(analyser.frequencyBinCount);
            edges = bands.map(hz => Math.max(1, Math.round(hz * analyser.fftSize / analyser.context.sampleRate)));
          }
        }
        if (hasSignal && tap) tap.analyser.getByteFrequencyData(bins);
        for (let i = 0; i < bars.length; i++) {
          let peak = 0;
          if (hasSignal && tap) {
            for (let j = edges[i]; j < edges[i + 1]; j++) peak = Math.max(peak, bins[j] || 0);
          }
          bars[i].style.transform = `scaleY(${0.12 + 0.88 * peak / 255})`;
        }
      }
      frame = requestAnimationFrame(draw);
    };
    const stop = () => {
      cancelAnimationFrame(frame);
      tap?.dispose();
      tap = null;
      for (const bar of bars) bar.style.transform = '';
    };
    const syncVisibility = () => {
      if (document.hidden) {
        stop();
      } else {
        cancelAnimationFrame(frame);
        retryAt = 0;
        last = -Infinity;
        frame = requestAnimationFrame(draw);
      }
    };
    document.addEventListener('visibilitychange', syncVisibility);
    syncVisibility();
    return () => {
      document.removeEventListener('visibilitychange', syncVisibility);
      stop();
    };
  }, [audioRef, playing, reduced, trackId, bands]);

  return <span ref={meterRef} className={className} aria-hidden="true">
    {bands.slice(0, -1).map(edge => <i key={edge}/>)}
  </span>;
}

const LyricWords = React.memo(function LyricWords({ row, preview }) {
  return row?.parts.map(({ text, word }, index) => word < 0 ? text : (
    <span key={index} data-lyric-word=""
      style={preview ? { '--lyric-word-progress':word === 0 ? '100%' : word === 1 ? '52%' : '0%' } : undefined}>{text}</span>
  ));
});

function LyricsPanel({ open, inPlayer, state, lyricLine, onSeek, onRetry, onRefresh, sources, audioRef, clockRef, detached, placementRef, inline,
                       fullscreenRequest, onOpenFullscreen, onOpenExternalFullscreen, lyricsMotionRef,
                       presentation = DEFAULT_LYRICS_PRESENTATION,
                       query, pinned, onFindLyrics, onUnpin, onPickSource, track,
                       coverTrack: coverTrackProp, isPlaying, coverInstant, coverVisible, onCoverReady, artEntranceRef, entryHero, exitHero,
                       playerInfoRef, fullPlayerCover,
                       onEntryCoverFlightStart, onEntryCoverFlightComplete, onExitCoverFlightComplete }) {
  const activeLine = useSyncExternalStore(lyricLine.subscribe, lyricLine.getSnapshot);
  const t = useLang();
  const reduced = useReducedMotion();
  const { effect, align, size, follow, shortcut, sync } = presentation;
  const bodyRef  = useRef(null);
  const lineRefs = useRef([]);
  const userScrollRef = useRef(null);
  /* форма ручного поиска (карандаш). поля живут отдельно от `query`: пока
     идёт поиск по прошлой паре, набранное в них не должно меняться под рукой */
  const [editOpen, setEditOpen] = useState(false);
  const [fullScreen, setFullScreen] = useState(false);
  const [fullscreenFlightStart, setFullscreenFlightStart] = useState(null);
  const [sharedCoverMotion, setSharedCoverMotion] = useState(null);
  const [fullscreenFlightReady, setFullscreenFlightReady] = useState(false);
  const sharedCoverRef = useRef(null);
  const [sharedCoverHost] = useState(() => {
    const host = document.createElement('div');
    host.className = 'player-cover-host';
    return host;
  });
  const [readyCoverKey, setReadyCoverKey] = useState(null);
  const fullscreenTransitionRef = useRef(false);
  const fullscreenClosingRef = useRef(false);
  const fullscreenTrackIdRef = useRef(null);
  const fullscreenArtRef = useRef(null);
  const fullscreenMetaRef = useRef(null);
  const fullscreenTitleBlendRef = useRef(null);
  const fullscreenLinesSlotRef = useRef(null);
  const compactLinesSlotRef = useRef(null);
  const [lyricsLinesHost] = useState(() => {
    const host = document.createElement('div');
    host.className = 'lyrics-lines-host';
    return host;
  });
  useLayoutEffect(() => () => lyricsLinesHost.remove(), [lyricsLinesHost]);
  const [panelHost] = useState(() => {
    if (!placementRef) return null;
    const host = document.createElement('div');
    host.className = 'lyrics-lines-host';
    return host;
  });
  useLayoutEffect(() => {
    if (panelHost && placementRef.current) placementRef.current.append(panelHost);
  }, [panelHost, placementRef]);
  useLayoutEffect(() => () => panelHost?.remove(), [panelHost]);
  const lyricsLayoutRef = useRef(null);
  const lyricsFlightRef = useRef(null);
  const lyricsSourceRef = useRef(null);
  const captureLyrics = useRef(null);
  const activeLyricsLineRef = useRef(activeLine);
  activeLyricsLineRef.current = activeLine;
  const coverInFlight = !!sharedCoverMotion;
  const playerCoverSlotId = fullPlayerCover ? 'player-full-cover' : 'player-album-art';
  const sharedCoverRadius = sharedCoverMotion?.kind === 'player-exit' ? sharedCoverMotion.targetRadius
    : fullPlayerCover && !fullScreen && !coverInFlight ? 0 : 16;
  // Move the portal host, so the decoded artwork and its crossfade survive every handoff.
  useLayoutEffect(() => {
    const target = coverInFlight ? document.getElementById('app-shell') || document.body
      : fullScreen ? fullscreenArtRef.current : document.getElementById(playerCoverSlotId);
    if (target && sharedCoverHost.parentNode !== target) target.appendChild(sharedCoverHost);
  }, [coverInFlight, fullScreen, sharedCoverHost, playerCoverSlotId]);
  useLayoutEffect(() => () => sharedCoverHost.remove(), [sharedCoverHost]);
  const setSharedCoverNode = useCallback(node => {
    sharedCoverRef.current = node;
    if (artEntranceRef) artEntranceRef.current = node;
  }, [artEntranceRef]);
  const coverTrack = coverTrackProp || track;
  const coverKey = `${coverTrack?.id ?? ''}:${coverTrack?.coverUrl ?? ''}`;
  const showSharedCover = (inPlayer && (coverVisible || sharedCoverMotion?.kind === 'player-entry'))
    || (exitHero && sharedCoverMotion?.kind === 'player-exit');
  const handleSharedCoverReady = useCallback(() => {
    setReadyCoverKey(coverKey);
    onCoverReady?.();
  }, [coverKey, onCoverReady]);
  const [qArtist,  setQArtist]  = useState('');
  const [qTitle,   setQTitle]   = useState('');
  lineRefs.current = [];

  /* порядок — из массива настроек, не из реестра (см. LyricsSettings) */
  const _on = cleanLyricsSources(sources);
  const enabled = _on.map(id => LYRICS_SOURCES.find(s => s.id === id)).filter(Boolean);
  const lines   = state?.status === 'ready' ? state.lines : null;
  /* `state.synced` панели всё-таки нужен: подпись «без таймкодов» убрана, но
     по нему решается, каким серым рисовать текст. У синхронного рядом с
     активной строкой есть светлые соседи, поэтому сам «фон» можно утопить;
     у обычного подсветки нет вовсе, и ровный серый должен читаться сам —
     он чуть светлее. */
  const synced  = state?.status === 'ready' && !!state.synced;
  const lyricWords = useMemo(() => prepareLyricWords(lines, track?.duration), [lines, track?.duration]);
  let previousLine = activeLine - 1;
  let nextLine = activeLine + 1;
  while (lines?.[previousLine]?.section) previousLine--;
  while (lines?.[nextLine]?.section) nextLine++;
  const manuallyScrolled = () => {
    const scroll = userScrollRef.current;
    return scroll && scroll.lines === lines && (scroll.line === activeLyricsLineRef.current || Date.now() - scroll.time < 4000);
  };
  useLayoutEffect(() => {
    if ((!fullScreen && !fullscreenFlightStart) || fullscreenTrackIdRef.current === track?.id) return;
    lyricsSourceRef.current = null;
    setSharedCoverMotion(null);
    setFullscreenFlightStart(null);
    setFullScreen(false);
    fullscreenTransitionRef.current = false;
    fullscreenClosingRef.current = false;
  }, [track?.id, fullScreen, fullscreenFlightStart]);
  useLayoutEffect(() => {
    if (detached || reduced) return;
    const shell = document.getElementById('app-shell');
    shell?.classList.add('lyrics-fullscreen-motion');
    return () => shell?.classList.remove('lyrics-fullscreen-motion');
  }, [detached, reduced]);
  useLayoutEffect(() => {
    if (detached || !fullScreen) return;
    const shell = document.getElementById('app-shell');
    const waitForIncomingCover = fullscreenFlightStart?.direction === 'in' && !fullscreenFlightReady;
    if (!shell || waitForIncomingCover) return;
    const background = Array.from(shell.querySelectorAll(':scope > :is(#root, #titlebar):not([inert])'));
    background.forEach(element => element.setAttribute('inert', ''));
    shell.classList.add('lyrics-fullscreen-open');
    return () => {
      shell.classList.remove('lyrics-fullscreen-open');
      background.forEach(element => element.removeAttribute('inert'));
    };
  }, [detached, fullScreen, fullscreenFlightStart, fullscreenFlightReady]);
  useLayoutEffect(() => {
    if (fullScreen || fullscreenFlightStart) return;
    fullscreenTransitionRef.current = false;
    fullscreenClosingRef.current = false;
  }, [fullScreen, fullscreenFlightStart]);
  const requestFullscreenClose = useCallback(() => {
    if (!fullScreen || fullscreenClosingRef.current) return;
    fullscreenClosingRef.current = true;
    fullscreenTransitionRef.current = true;
    const source = sharedCoverRef.current?.getBoundingClientRect() || fullscreenArtRef.current?.getBoundingClientRect();
    const target = document.getElementById(playerCoverSlotId)?.getBoundingClientRect();
    const trackId = track?.id;
    if (fullscreenTrackIdRef.current !== trackId) {
      setFullScreen(false);
      fullscreenTransitionRef.current = false;
      fullscreenClosingRef.current = false;
      return;
    }
    lyricsSourceRef.current = reduced ? null : captureLyrics.current?.();
    if (!reduced && source && target) {
      setFullscreenFlightStart({
        direction:'out', trackId,
        rect:{left:source.left, top:source.top, width:source.width, height:source.height},
        metaSource:lyricsMetadataAnchor(fullscreenMetaRef.current),
        titleOpacity:fullscreenTitleBlendRef.current?.(),
      });
    } else {
      setSharedCoverMotion(null);
      setFullscreenFlightStart(null);
    }
    /* Плеер и полноэкранный текст переключаются сразу; один и тот же
       AlbumArt остаётся поверх обеих сцен и физически перемещается между
       измеренными позициями. */
    setFullScreen(false);
  }, [fullScreen, reduced, track?.id, playerCoverSlotId]);
  useLayoutEffect(() => {
    if (!fullscreenFlightStart) {
      // Track changes are common while entering the player. Only clear a
      // stale fullscreen flight here; clearing player-entry cancels the live
      // cover after its source card has already been hidden.
      setSharedCoverMotion(current => current?.kind === 'fullscreen' ? null : current);
      return;
    }
    if (fullscreenFlightStart.trackId !== track?.id) return;
    const targetEl = fullscreenFlightStart.direction === 'out'
      ? document.getElementById(playerCoverSlotId)
      : fullscreenArtRef.current;
    if (!targetEl) {
      setFullscreenFlightReady(true);
      setFullscreenFlightStart(null);
      fullscreenTransitionRef.current = false;
      fullscreenClosingRef.current = false;
      return;
    }
    const target = targetEl.getBoundingClientRect();
    const targetRect = { left:target.left, top:target.top, size:target.width, height:target.height };
    if (reduced) {
      setFullscreenFlightReady(true);
      setFullscreenFlightStart(null);
      fullscreenTransitionRef.current = false;
      fullscreenClosingRef.current = false;
      return;
    }
    setSharedCoverMotion({
      kind:'fullscreen',
      direction:fullscreenFlightStart.direction,
      startRect: fullscreenFlightStart.rect,
      targetRect,
    });
    setFullscreenFlightReady(true);
  }, [fullscreenFlightStart, track?.id, reduced, playerCoverSlotId]);
  useLayoutEffect(() => {
    if (!sharedCoverMotion || sharedCoverMotion.kind === 'player-entry' || sharedCoverMotion.kind === 'player-exit') return;
    const el = sharedCoverRef.current;
    const complete = () => {
      setSharedCoverMotion(current => current === sharedCoverMotion ? null : current);
      setFullscreenFlightStart(null);
      fullscreenTransitionRef.current = false;
      fullscreenClosingRef.current = false;
    };
    if (!el?.animate) { complete(); return; }
    const { startRect, targetRect } = sharedCoverMotion;
    const animation = el.animate(sharedCoverFlightFrames(startRect, targetRect),
      { duration:HERO_DUR_MS, easing:HERO_EASE, fill:'forwards' });
    animation.onfinish = complete;
    return () => { animation.onfinish = null; animation.cancel(); };
  }, [sharedCoverMotion]);
  const completedEntryFlightRef = useRef(null);
  const completeEntryCoverFlight = useCallback(owner => {
    if (completedEntryFlightRef.current === owner) return;
    completedEntryFlightRef.current = owner;
    onEntryCoverFlightComplete?.();
  }, [onEntryCoverFlightComplete]);
  useLayoutEffect(() => {
    if (!entryHero || completedEntryFlightRef.current === entryHero || !inPlayer || fullScreen || fullscreenFlightStart
      || String(entryHero.track?.id) !== String(coverTrack?.id) || readyCoverKey !== coverKey) return;
    if (reduced) {
      setSharedCoverMotion(current => current?.kind === 'player-entry' ? null : current);
      completeEntryCoverFlight(entryHero);
      return;
    }
    const target = document.getElementById(playerCoverSlotId)?.getBoundingClientRect();
    if (!target?.width || !target.height) {
      completeEntryCoverFlight(entryHero);
      return;
    }
    const targetRect = { left:target.left, top:target.top, size:target.width, height:target.height };
    setSharedCoverMotion({
      kind:'player-entry', owner:entryHero, startRect:entryHero.startRect, targetRect,
    });
  }, [entryHero, inPlayer, reduced, fullScreen, fullscreenFlightStart, coverTrack?.id, readyCoverKey, coverKey, completeEntryCoverFlight, playerCoverSlotId]);
  useLayoutEffect(() => {
    if (sharedCoverMotion?.kind !== 'player-entry') return;
    const el = sharedCoverRef.current;
    if (!el?.animate) {
      setSharedCoverMotion(current => current === sharedCoverMotion ? null : current);
      completeEntryCoverFlight(sharedCoverMotion.owner);
      return;
    }
    const { startRect, targetRect } = sharedCoverMotion;
    const animation = el.animate(sharedCoverFlightFrames(startRect, targetRect),
      { duration:HERO_DUR_MS, easing:HERO_EASE, fill:'forwards' });
    onEntryCoverFlightStart?.();
    const complete = () => {
      if (animation.onfinish !== complete) return;
      animation.onfinish = null;
      setSharedCoverMotion(current => current === sharedCoverMotion ? null : current);
      completeEntryCoverFlight(sharedCoverMotion.owner);
    };
    animation.onfinish = complete;
    return () => { animation.onfinish = null; animation.cancel(); };
  }, [sharedCoverMotion, onEntryCoverFlightStart, completeEntryCoverFlight]);
  useLayoutEffect(() => {
    if (!exitHero || fullscreenFlightStart) return;
    if (String(exitHero.track?.id) !== String(coverTrack?.id) || reduced) {
      setSharedCoverMotion(current => current?.kind === 'player-exit' ? null : current);
      onExitCoverFlightComplete?.();
      return;
    }
    const { startRect, targetRect } = exitHero;
    if (!startRect?.width || !targetRect?.size) {
      onExitCoverFlightComplete?.();
      return;
    }
    setSharedCoverMotion({ kind:'player-exit', startRect, targetRect,
      scrollAnchor:exitHero.scrollAnchor,
      targetRadius:16 * targetRect.size / startRect.width });
  }, [exitHero, fullscreenFlightStart, coverTrack?.id, reduced, onExitCoverFlightComplete]);
  useLayoutEffect(() => {
    if (entryHero || sharedCoverMotion?.kind !== 'player-entry') return;
    setSharedCoverMotion(null);
  }, [entryHero, sharedCoverMotion]);
  useLayoutEffect(() => {
    if (sharedCoverMotion?.kind !== 'player-exit') return;
    const el = sharedCoverRef.current;
    if (!el?.animate) {
      setSharedCoverMotion(current => current === sharedCoverMotion ? null : current);
      onExitCoverFlightComplete?.();
      return;
    }
    const { startRect, targetRect } = sharedCoverMotion;
    const animation = el.animate(sharedCoverFlightFrames(startRect, targetRect),
      { duration:HERO_DUR_MS, easing:HERO_EASE, fill:'forwards' });
    const anchor = sharedCoverMotion.scrollAnchor;
    const originalTranslate = el.style.translate;
    let scrollFrame = 0;
    const followCard = progress => {
      if (!anchor) return;
      const offset = (anchor.top - anchor.element.scrollTop) * progress;
      el.style.translate = offset ? `0px ${offset}px` : originalTranslate;
    };
    const tick = () => {
      scrollFrame = 0;
      followCard(animation.effect.getComputedTiming().progress ?? 0);
      if (anchor.element.scrollTop !== anchor.top) scrollFrame = requestAnimationFrame(tick);
    };
    const startFollowing = () => {
      if (!scrollFrame) scrollFrame = requestAnimationFrame(tick);
    };
    if (anchor) {
      anchor.element.addEventListener('scroll', startFollowing, { passive:true });
      if (anchor.element.scrollTop !== anchor.top) startFollowing();
    }
    const complete = () => {
      if (animation.onfinish !== complete) return;
      animation.onfinish = null;
      anchor?.element.removeEventListener('scroll', startFollowing);
      cancelAnimationFrame(scrollFrame);
      followCard(1);
      setSharedCoverMotion(current => current === sharedCoverMotion ? null : current);
      onExitCoverFlightComplete?.();
    };
    animation.onfinish = complete;
    return () => {
      anchor?.element.removeEventListener('scroll', startFollowing);
      cancelAnimationFrame(scrollFrame);
      animation.onfinish = null;
      animation.cancel();
      if (anchor) el.style.translate = originalTranslate;
    };
  }, [sharedCoverMotion, onExitCoverFlightComplete]);
  useLayoutEffect(() => {
    if (!fullScreen) return;
    if (!synced || !inPlayer) {
      lyricsSourceRef.current = null;
      setFullScreen(false);
      setFullscreenFlightStart(null);
    } else if (!open) requestFullscreenClose();
  }, [fullScreen, synced, inPlayer, open]);
  useEffect(() => {
    if (!fullScreen) return;
    const closeOnEscape = e => {
      if (e.key !== 'Escape' || e.target.closest?.('.app-update-dialog')) return;
      e.stopImmediatePropagation();
      requestFullscreenClose();
    };
    window.addEventListener('keydown', closeOnEscape, true);
    return () => window.removeEventListener('keydown', closeOnEscape, true);
  }, [fullScreen, requestFullscreenClose]);
  useLayoutEffect(() => {
    const source = fullscreenFlightStart?.metaSource;
    const meta = fullscreenMetaRef.current;
    if (!fullscreenFlightStart || !meta || reduced) return;
    const info = playerInfoRef?.current;
    const rest = lyricsMetadataAnchor(meta);
    const returning = fullscreenFlightStart.direction === 'out';
    const target = returning
      ? info && getComputedStyle(info).visibility !== 'hidden' && lyricsMetadataAnchor(info) : rest;
    if (!source || !target || !info) {
      const fade = meta.animate?.(returning ? [{ opacity:1 }, { opacity:0 }] : [{ opacity:0 }, { opacity:1 }],
        { duration:200, easing:HERO_EASE, fill:'both' });
      return () => fade?.cancel();
    }
    const compactTitle = (returning ? target : fullscreenFlightStart.compactSource ?? source)[1];
    const compactText = compactTitle?.element.querySelector?.('.player-track-title');
    const titleOverlay = meta.closest?.('.lyrics-fullscreen');
    let titleCopy;
    if (compactText && rest[1]?.element.animate && source[1] && target[1] && titleOverlay) {
      const bounds = compactText.getBoundingClientRect();
      const style = getComputedStyle(compactText);
      if (bounds.height - parseFloat(style.paddingBottom) > parseFloat(style.lineHeight) + 1) {
        titleCopy = document.createElement('div');
        titleCopy.className = 'lyrics-title-flight-copy';
        titleCopy.setAttribute('aria-hidden', 'true');
        titleCopy.textContent = compactText.textContent;
        Object.assign(titleCopy.style, {
          left:`${bounds.left}px`, top:`${bounds.top}px`, width:`${bounds.width}px`, height:`${bounds.height}px`,
          fontFamily:style.fontFamily, fontSize:style.fontSize, fontWeight:style.fontWeight,
          lineHeight:style.lineHeight, letterSpacing:style.letterSpacing, textAlign:style.textAlign,
          padding:style.padding, whiteSpace:style.whiteSpace, overflowWrap:style.overflowWrap,
          WebkitLineClamp:style.webkitLineClamp, color:style.color,
        });
        titleOverlay.append(titleCopy);
      }
    }
    const flights = rest.flatMap((anchor, index) => {
      const from = source[index], to = target[index];
      if (!anchor?.element.animate || !from || !to) return [];
      const frame = point => ({
        transformOrigin:anchor.origin,
        transform:`translate3d(${point.x - anchor.x}px, ${point.y - anchor.y}px, 0) scale(${point.height / anchor.height})`,
      });
      const motion = anchor.element.animate([frame(from), frame(to)], {
        duration:HERO_DUR_MS, easing:HERO_EASE, fill:'both',
      });
      if (index !== 1 || !titleCopy) return [motion];
      const copyFrame = point => ({
        transformOrigin:compactTitle.origin,
        transform:`translate3d(${point.x - compactTitle.x}px, ${point.y - compactTitle.y}px, 0) scale(${point.height / compactTitle.height})`,
      });
      const copyMotion = titleCopy.animate([copyFrame(from), copyFrame(to)], {
        duration:HERO_DUR_MS, easing:HERO_EASE, fill:'both',
      });
      const startOpacity = fullscreenFlightStart.titleOpacity ?? (returning ? 1 : 0);
      const endOpacity = returning ? 0 : 1;
      const fade = (element, start, end) => element.animate([
        { opacity:start }, { opacity:start, offset:.28, easing:'ease-in-out' },
        { opacity:end, offset:.72 }, { opacity:end },
      ], { duration:HERO_DUR_MS, fill:'both' });
      fullscreenTitleBlendRef.current = () => Number(getComputedStyle(anchor.element).opacity);
      return [motion, copyMotion, fade(anchor.element, startOpacity, endOpacity),
        fade(titleCopy, 1 - startOpacity, 1 - endOpacity)];
    });
    if (!flights.length) return;

    // Keep only the fullscreen labels visible until the flight lands.
    const visibility = info.style.visibility;
    info.style.visibility = 'hidden';
    return () => {
      flights.forEach(flight => flight.cancel());
      titleCopy?.remove();
      if (titleCopy) fullscreenTitleBlendRef.current = null;
      info.style.visibility = visibility;
    };
  }, [fullscreenFlightStart, reduced, playerInfoRef]);

  /* панель закрыли — форма ручного поиска уезжает вместе с ней, чтобы при
     следующем открытии не всплывала поверх нового трека */
  useEffect(() => { if (!open) setEditOpen(false); }, [open]);

  const lyricsVisible = !!lines && (fullScreen || inPlayer && open && !editOpen);
  useLayoutEffect(() => {
    const list = bodyRef.current;
    const compactSlot = compactLinesSlotRef.current;
    const slot = fullScreen ? fullscreenLinesSlotRef.current : compactSlot;
    if (!list || !slot) return;
    let flight;
    const compactStyle = fullScreen && compactSlot?.clientWidth ? getComputedStyle(compactSlot) : null;
    const previousLayout = lyricsLayoutRef.current;
    const compactFont = parseFloat(compactStyle?.fontSize);
    const compactTextWidth = compactSlot?.clientWidth
      - parseFloat(compactStyle?.paddingLeft) - parseFloat(compactStyle?.paddingRight) - 10;
    const measure = fullScreen && previousLayout?.fullScreen ? previousLayout.measure
      : compactFont > 0 && compactTextWidth > 0 ? compactTextWidth / compactFont : 0;
    const applyLayout = rect => {
      list.classList.toggle('is-fullscreen', fullScreen);
      if (fullScreen && measure > 0) {
        const fullStyle = getComputedStyle(list);
        const fullTextWidth = rect.width - parseFloat(fullStyle.paddingLeft) - parseFloat(fullStyle.paddingRight);
        if (fullTextWidth > 0) {
          list.style.setProperty('--lyrics-wrap-width', measure + 'em');
          list.style.setProperty('--lyrics-fit-font', fullTextWidth / measure + 'px');
        }
      } else {
        list.style.removeProperty('--lyrics-wrap-width');
        list.style.removeProperty('--lyrics-fit-font');
      }
      if (synced && follow && list.lastElementChild) {
        const { paddingBottom } = getComputedStyle(list);
        const trailing = (rect.height - list.lastElementChild.offsetHeight) / 2 - parseFloat(paddingBottom);
        list.style.setProperty('--lyrics-trailing', `${Math.max(0, trailing)}px`);
      } else {
        list.style.removeProperty('--lyrics-trailing');
      }
      lyricsLayoutRef.current = { list, fullScreen, visible:lyricsVisible, measure };
    };
    const activeRow = () => lineRefs.current[activeLyricsLineRef.current];
    const center = (line, fraction = .5) => line.offsetTop + line.offsetHeight / 2 - list.clientHeight * fraction;
    const capture = () => {
      if (!lyricsVisible && !flight) return null;
      const rect = slot.getBoundingClientRect();
      const rows = Array.from(list.children);
      const activeIndex = rows.indexOf(list.querySelector('[aria-current="true"]'));
      const visibleLayers = lyricsVisible ? [list, ...(flight?.copies || [])] : flight.copies;
      const layers = visibleLayers.flatMap(element => {
        const oldRows = element === list ? rows : Array.from(element.children);
        const source = lyricsFlightSource(element, oldRows[activeIndex], oldRows);
        if (!source) return [];
        const panel = element === list && !fullScreen && compactSlot.closest('.player-lyrics-panel');
        if (panel) source.opacity *= Number(getComputedStyle(panel).opacity);
        if (source.opacity <= .02) return [];
        source.line = rows[oldRows.indexOf(source.line)];
        return [source];
      }).sort((a, b) => b.opacity - a.opacity).slice(0, 2);
      return layers.length ? { layers, rect, list, lines } : null;
    };
    const cancelFlight = () => {
      if (!flight) return;
      flight.completion.onfinish = null;
      flight.animations.forEach(animation => animation.cancel());
      flight.copies.forEach(copy => copy.remove());
      flight = null;
      lyricsFlightRef.current = null;
    };
    const play = (snapshot, duration, easing, reflow = false) => {
      if (!snapshot || snapshot.list !== list || snapshot.lines !== lines || !list.animate) return;
      const rect = slot.getBoundingClientRect();
      const { layers } = snapshot;
      const source = layers[0];
      if (reflow && lyricsVisible && ['left', 'top', 'width', 'height'].every(key => Math.abs(snapshot.rect[key] - rect[key]) < .5)
        && (!source.line || Math.abs(source.font - parseFloat(getComputedStyle(source.line).fontSize)) < .1)) return;
      cancelFlight();
      stopSmoothScroll(list);
      if (reflow) applyLayout(rect);
      const line = source.line && list.contains(source.line) ? source.line : activeRow();
      const arriving = lyricsVisible && rect.width > 0 && rect.height > 0;
      if (arriving && line) {
        const word = (!follow || manuallyScrolled()) && source.word && lyricOpeningWordRect(line);
        if (word && source.rect.height) {
          const relative = (source.word.top + source.word.height / 2 - source.rect.top) / source.rect.height;
          list.scrollTop += word.top + word.height / 2 - rect.top - rect.height * Math.max(0, Math.min(1, relative));
        } else list.scrollTop = center(line);
      }
      const target = { rect, word:lyricOpeningWordRect(line),
        font:line ? parseFloat(getComputedStyle(line).fontSize) : 0 };
      const animations = [];
      const copies = [];
      const options = { duration:arriving ? duration : 160, fill:'both' };
      for (const copy of layers) {
        document.body.append(copy.layer);
        copy.layer.scrollTop = copy.scrollTop;
        copies.push(copy.layer);
        if (!arriving) {
          const transform = `scale(${copy.scale})`;
          animations.push(copy.layer.animate([{ opacity:copy.opacity, transform, clipPath:copy.clip || 'inset(0px)' },
            { opacity:0, transform, clipPath:copy.clip || 'inset(0px)' }], { ...options, easing }));
          continue;
        }
        const frames = lyricsListFlight(copy, copy.line === line ? target : {
          ...target, word:lyricOpeningWordRect(copy.line),
        }, easing, reflow ? 'reflow' : inline ? 'inline-fullscreen' : undefined);
        animations.push(copy.layer.animate(frames.travel, options), copy.layer.animate(frames.fade, options));
        if (copy === source) animations.push(list.animate(frames.arrive, options), list.animate(frames.reveal, options));
      }
      const completion = animations.at(-1);
      flight = { completion, animations, copies };
      lyricsFlightRef.current = completion;
      completion.onfinish = () => {
        cancelFlight();
        applyLayout(slot.getBoundingClientRect());
        const current = activeRow();
        if (arriving && follow && current && current !== line && !manuallyScrolled()) {
          followLyricRow(list, current, reduced);
        }
      };
    };

    const previous = lyricsLayoutRef.current?.list === list ? lyricsLayoutRef.current : null;
    const switching = previous && previous.fullScreen !== fullScreen;
    const openingCompact = lyricsVisible && !fullScreen && !previous?.visible && !switching;
    const source = switching && !reduced ? lyricsSourceRef.current : null;
    lyricsSourceRef.current = null;
    if (lyricsLinesHost.parentNode !== slot) slot.append(lyricsLinesHost);
    applyLayout(slot.getBoundingClientRect());
    if (source) play(source, HERO_DUR_MS, HERO_EASE);
    else if (!previous || switching || openingCompact) {
      const line = activeRow() || lineRefs.current.find(Boolean);
      stopSmoothScroll(list);
      if (follow && line && switching && !manuallyScrolled()) list.scrollTop = center(line);
    }
    const reveal = switching && fullScreen && !source && !reduced ? list.animate?.(
      [{ opacity:0 }, { opacity:1 }], { duration:200, easing:PARTY_PLAYER_EASE },
    ) : null;
    captureLyrics.current = capture;
    if (lyricsMotionRef) {
      lyricsMotionRef.current = {
        capture:() => inline && !fullScreen ? capture() : null,
        play:(snapshot, duration) => {
          if (!snapshot) cancelFlight();
          else if (inline && !fullScreen && !reduced) play(snapshot, duration, PARTY_PLAYER_EASE, true);
        },
      };
    }

    const sync = () => {
      if (!flight) applyLayout(slot.getBoundingClientRect());
    };
    const observer = new ResizeObserver(sync);
    observer.observe(slot);
    const onSlotTransition = event => {
      if (event.propertyName === 'transform' && event.target.contains(slot)) sync();
    };
    window.addEventListener('transitionend', onSlotTransition, true);
    window.addEventListener('resize', sync);
    return () => {
      observer.disconnect();
      reveal?.cancel();
      cancelFlight();
      captureLyrics.current = null;
      if (lyricsMotionRef) lyricsMotionRef.current = null;
      window.removeEventListener('transitionend', onSlotTransition, true);
      window.removeEventListener('resize', sync);
    };
  }, [fullScreen, reduced, lyricsVisible, lyricsLinesHost, placementRef, inline, lines, lyricsMotionRef, follow, size, synced]);

  useEffect(() => {
    const list = bodyRef.current;
    if (!lyricsVisible || !list) return;
    const unbind = follow ? bindScrollInterrupt(list) : null;
    return () => { unbind?.(); stopSmoothScroll(list); };
  }, [lyricsVisible, follow]);

  useEffect(() => {
    const list = bodyRef.current;
    const line = lineRefs.current[activeLine];
    if (follow && lyricsVisible && list && line && !lyricsFlightRef.current && !manuallyScrolled()) {
      followLyricRow(list, line, reduced);
    }
  }, [activeLine, lyricsVisible, reduced, lines, fullScreen, follow]);

  const onLyricsScrollInput = useCallback(() => {
    const list = bodyRef.current;
    if (list) stopSmoothScroll(list);
    userScrollRef.current = { lines, line:activeLyricsLineRef.current, time:Date.now() };
  }, [lines]);
  const seekToLyricRow = (time, index) => {
    if (!Number.isFinite(time)) return;
    userScrollRef.current = null;
    onSeek(time);
    if (follow && index === activeLine && bodyRef.current && lineRefs.current[index] && !lyricsFlightRef.current) {
      followLyricRow(bodyRef.current, lineRefs.current[index], reduced);
    }
  };

  useLayoutEffect(() => {
    const timing = lyricWords[activeLine]?.timing;
    const row = lineRefs.current[activeLine];
    if (!lyricsVisible || sync !== 'word' || !timing?.length || !row) return;
    const words = row.querySelectorAll('[data-lyric-word]');
    const progress = [];
    let frame;
    const paint = () => {
      const clock = clockRef?.current;
      const audio = audioRef?.current;
      const time = audio?.currentTime ?? (clock ? clock.time + Math.max(0, Date.now() - clock.at) * clock.rate / 1000 : timing[0].start);
      timing.forEach((interval, index) => {
        const value = lyricWordProgress(time, interval);
        if (value === progress[index]) return;
        progress[index] = value;
        words[index]?.style.setProperty('--lyric-word-progress', `${value}%`);
      });
    };
    const tick = () => {
      paint();
      frame = requestAnimationFrame(tick);
    };
    paint();
    const audio = audioRef?.current;
    if (isPlaying || detached) frame = requestAnimationFrame(tick);
    else audio?.addEventListener('timeupdate', paint);
    return () => {
      cancelAnimationFrame(frame);
      audio?.removeEventListener('timeupdate', paint);
      words.forEach(word => word.style.removeProperty('--lyric-word-progress'));
    };
  }, [activeLine, lyricsVisible, sync, lyricWords, audioRef, clockRef, detached, isPlaying]);


  /* поля формы карандаша. без рамок-разделителей, как и всё остальное:
     границу даёт сама подложка карточки */
  const FIELD = {
    width:'100%', boxSizing:'border-box',
    background:'rgba(255,255,255,0.05)',
    border:'1px solid rgba(255,255,255,0.06)',
    borderRadius:8, padding:'7px 9px', outline:'none',
    fontSize:'var(--fs-sm)', fontFamily:'inherit',
    color:'rgba(255,255,255,0.86)',
  };

  const openEditor = () => {
    if (!editOpen) {
      /* предзаполняем тем, чем ищем ПРЯМО СЕЙЧАС: закреплённая пара, иначе
         метаданные трека. обычно правят одно поле, а не пишут оба с нуля */
      setQArtist(query?.artist || '');
      setQTitle(query?.title || '');
    }
    setEditOpen(v => !v);
  };

  const submitEditor = () => {
    if (!qTitle.trim()) return;          /* без названия искать нечего */
    onFindLyrics?.(qArtist, qTitle);
    setEditOpen(false);
  };

  /* Escape закрывает ТОЛЬКО форму: панель под ней уезжать не должна.
     stopPropagation обязателен — App слушает Escape на window и иначе
     закроет панель целиком вместе с формой */
  const onEditorKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); setEditOpen(false); }
    if (e.key === 'Enter')  { e.stopPropagation(); submitEditor(); }
  };

  const openFullscreen = useCallback(() => {
    const reversing = fullscreenClosingRef.current && sharedCoverMotion?.kind === 'fullscreen';
    if (!synced || fullScreen || (!reversing && (fullscreenTransitionRef.current || sharedCoverMotion))) return false;
    fullscreenClosingRef.current = false;
    fullscreenTransitionRef.current = true;
    fullscreenTrackIdRef.current = track?.id;
    const source = takePartyCoverMotion(sharedCoverRef.current);
    const trackId = track?.id;
    lyricsSourceRef.current = reduced ? null : captureLyrics.current?.();
    const info = playerInfoRef?.current;
    const compactSource = info && (reversing || getComputedStyle(info).visibility !== 'hidden')
      ? lyricsMetadataAnchor(info) : null;
    setFullscreenFlightReady(false);
    setFullscreenFlightStart(!reduced && source ? {
      direction:'in', trackId,
      rect:{ left:source.left, top:source.top, width:source.width, height:source.height },
      metaSource:reversing ? lyricsMetadataAnchor(fullscreenMetaRef.current) : compactSource,
      compactSource,
      titleOpacity:fullscreenTitleBlendRef.current?.(),
    } : null);
    setFullScreen(true);
    if (reduced || !source) fullscreenTransitionRef.current = false;
    return true;
  }, [synced, fullScreen, sharedCoverMotion, track?.id, reduced, playerInfoRef]);

  const handledFullscreenRequest = useRef(0);
  useEffect(() => {
    if (!fullscreenRequest || fullscreenRequest === handledFullscreenRequest.current) return;
    if (!inPlayer || !open || fullScreen || openFullscreen()) {
      handledFullscreenRequest.current = fullscreenRequest;
    }
  }, [fullscreenRequest, inPlayer, open, fullScreen, openFullscreen]);

  useEffect(() => {
    const hasVisibleLyrics = open && inPlayer;
    if (!shortcut || !synced || (!fullScreen && (editOpen || !hasVisibleLyrics && !onOpenExternalFullscreen))) return;
    const handleKey = event => {
      if (!isLyricsFullscreenShortcut(event)) return;
      if (fullScreen) requestFullscreenClose();
      else if (detached) onOpenFullscreen?.();
      else if (hasVisibleLyrics) {
        if (!openFullscreen()) return;
      } else if (!onOpenExternalFullscreen?.()) return;
      event.preventDefault();
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [shortcut, synced, editOpen, fullScreen, open, inPlayer, detached, openFullscreen,
    requestFullscreenClose, onOpenFullscreen, onOpenExternalFullscreen]);

  const panel = (
    <div className="player-lyrics-panel" data-inline={inline || undefined} data-open={inPlayer && open || undefined}
      data-has-lyrics={!!lines?.length || undefined}
      style={{ '--lyrics-type-scale':size / 100 }}
      inert={!open || !inPlayer ? '' : undefined}>
      <div className="player-lyrics-controls" data-editing={editOpen || undefined}>
        <div className="player-lyrics-sources" aria-live="polite">
          {enabled.map(source => {
            const status = lyricsSourceStatus(state, source.id);
            const variant = state?.alts?.find(alt => alt.source === source.id);
            const format = variant && t(variant.synced ? 'lyrics_source_timed' : 'lyrics_source_plain');
            const caption = t(status === 'active' && state.cached ? 'lyrics_source_cached' : `lyrics_source_${status}`);
            const content = <><span>{source.label}</span><small>{caption}</small></>;
            const props = { className:'player-lyrics-source', 'data-status':status, title:format || undefined };
            return status === 'available' ? (
              <button key={source.id} type="button" {...props} data-no-sidebar-drag=""
                aria-label={`${source.label} · ${caption}${format ? ` · ${format}` : ''}`}
                onClick={() => onPickSource?.(source.id)}>{content}</button>
            ) : <span key={source.id} {...props} aria-current={status === 'active' || undefined}>{content}</span>;
          })}
          {state?.status === 'ready' && !state.source && <small>{t('lyrics_source_unknown')}</small>}
        </div>
        <div className="player-lyrics-toolbar">
          {synced && <button type="button" onClick={detached ? onOpenFullscreen : openFullscreen}
            title={shortcut ? `${t('lyrics_fullscreen')} (F)` : t('lyrics_fullscreen')}
            aria-label={t('lyrics_fullscreen')} aria-keyshortcuts={shortcut ? 'F' : undefined}>
            <MotionIcon name="lyrics/fullscreen" size={12}/>
          </button>}
          <button type="button" onClick={onRefresh} title={t('lyrics_refresh')} aria-label={t('lyrics_refresh')}>
            <MotionIcon name="lyrics/refresh" size={12}/>
          </button>
          <button type="button" onClick={openEditor} title={t('lyrics_edit')} aria-label={t('lyrics_edit')} aria-expanded={editOpen}>
            <MotionIcon name="lyrics/edit" size={12}/>
          </button>
        </div>
      </div>

      {(fullScreen || fullscreenFlightStart?.direction === 'out') && synced && lines && createPortal(
        <div className="lyrics-fullscreen" role="dialog" aria-modal={fullScreen || undefined} aria-hidden={!fullScreen}
          style={{pointerEvents:fullScreen ? undefined : 'none'}}>
          <motion.button type="button" className="lyrics-fullscreen-back" onClick={requestFullscreenClose}
            disabled={!fullScreen} aria-label={t('lyrics_close')} aria-keyshortcuts={shortcut ? 'F Escape' : 'Escape'}
            initial={{opacity:0}} animate={{opacity:fullScreen ? 1 : 0}}
            transition={{duration:reduced ? 0 : 0.12, ease:[0.23,1,0.32,1]}}>
            <MotionIcon name="lyrics/fullscreen-back" size={18}/>
          </motion.button>
          <div className="lyrics-fullscreen-content">
            <div className="lyrics-fullscreen-artwork">
              <div ref={fullscreenMetaRef} className="lyrics-fullscreen-meta">
                <div className="lyrics-fullscreen-artist" data-lyrics-meta-anchor="artist">{formatArtistDisplay(coverTrack?.artist)}</div>
                <div className="lyrics-fullscreen-track" data-lyrics-meta-anchor="title">
                  <MarqueeText
                    text={coverTrack?.title || ''}
                    style={{fontSize:'clamp(18px, 2.6vw, 28px)', fontWeight:600, letterSpacing:'-0.022em', marginInline:'auto'}}
                    maxWidth="100%"
                  />
                </div>
              </div>
              <div ref={fullscreenArtRef} className="lyrics-fullscreen-art" aria-hidden="true"/>
            </div>
            <div ref={fullscreenLinesSlotRef} className="lyrics-fullscreen-lines-slot"/>
          </div>
        </div>, document.getElementById('app-shell') || document.body)}
      {lines && createPortal(
        <div ref={bodyRef} className="shared-lyrics-lines scroll-none" onWheel={onLyricsScrollInput} onTouchMove={onLyricsScrollInput}
          data-lyrics-effect={effect} data-lyrics-align={align} data-lyrics-sync={synced ? sync : undefined}
          style={{ '--lyrics-type-scale':size / 100, visibility:!fullScreen && editOpen ? 'hidden' : undefined }}>
          {lines.map((line, i) => line.section ? null : (
            <div key={i} ref={el => { lineRefs.current[i] = el; }}
              className={'lyrics-fullscreen-line' + (i === activeLine ? ' is-active' : activeLine >= 0 && i === previousLine ? ' is-previous' : activeLine >= 0 && i === nextLine ? ' is-next' : '')}
              aria-current={i === activeLine ? 'true' : undefined}
              style={{cursor:line.t != null ? 'pointer' : 'default'}}
              onClick={() => seekToLyricRow(line.t, i)}>
              <LyricWords row={lyricWords[i]}/>
            </div>
          ))}
        </div>, lyricsLinesHost)}
      {!detached && createPortal(<div ref={setSharedCoverNode} className="player-shared-cover" data-cover-flight={coverInFlight || undefined}
        data-party-shared-art={!fullPlayerCover && !fullScreen && !fullscreenFlightStart && !sharedCoverMotion ? 'true' : undefined}
        aria-hidden="true" style={{
        ...(sharedCoverMotion && {
          left:sharedCoverMotion.targetRect.left, top:sharedCoverMotion.targetRect.top,
          width:sharedCoverMotion.targetRect.size,
          height:sharedCoverMotion.targetRect.height ?? sharedCoverMotion.targetRect.size,
          ...sharedCoverFlightFrames(sharedCoverMotion.startRect, sharedCoverMotion.targetRect)[0],
          zIndex:sharedCoverMotion.kind === 'fullscreen' ? 10001 : sharedCoverMotion.kind === 'player-exit' ? 960 : 2,
        }),
        visibility:showSharedCover ? 'visible' : 'hidden',
        opacity:showSharedCover ? 1 : 0,
        overflow:'hidden', borderRadius:sharedCoverRadius,
      }}>
        <AlbumArt track={coverTrack} isPlaying={isPlaying} instant={coverInstant} fitFrame
          radius={sharedCoverRadius}
          onReady={handleSharedCoverReady}/>
      </div>, sharedCoverHost)}

      {/* форма ручного поиска. всплывает под шапкой, а не занимает место в
          колонке: текст под ней остаётся виден, и после «найти» список
          просто перезагружается на месте */}
      {editOpen && (
        <>
          {/* клик мимо формы закрывает её — иначе карточка висела бы поверх
              текста, пока её не закроют карандашом ещё раз */}
          <div data-no-sidebar-drag="" onClick={() => setEditOpen(false)} style={{position:'absolute', inset:0, zIndex:5}}/>
          <div className="lyrics-editor-anchor">
          <div style={{
            position:'absolute', top:0, right:10, left:10, zIndex:6,
            display:'flex', flexDirection:'column', gap:6,
            background:'var(--popup-background)',
            borderRadius:11, padding:'9px 9px 8px',
            boxShadow:'0 14px 40px rgba(0,0,0,0.6), 0 0 0 1px var(--popup-border, rgba(255,255,255,0.05))',
            animation:'setIn 0.2s cubic-bezier(0.22,1,0.36,1)',
          }}>
            <input autoFocus value={qArtist} onChange={e => setQArtist(e.target.value)}
              onKeyDown={onEditorKey} spellCheck={false}
              placeholder={t('lyrics_edit_artist')} style={FIELD}/>
            <input value={qTitle} onChange={e => setQTitle(e.target.value)}
              onKeyDown={onEditorKey} spellCheck={false}
              placeholder={t('lyrics_edit_title')} style={FIELD}/>
            <div style={{display:'flex', alignItems:'center', gap:6, marginTop:2}}>
              <div onClick={submitEditor} style={{
                flex:1, textAlign:'center', cursor: qTitle.trim() ? 'pointer' : 'default',
                fontSize:'var(--fs-xs)', fontWeight:600, padding:'6px 0', borderRadius:7,
                color: qTitle.trim() ? 'rgba(var(--accent-rgb),0.95)' : 'rgba(255,255,255,0.22)',
                background: qTitle.trim() ? 'rgba(var(--accent-rgb),0.14)' : 'rgba(255,255,255,0.04)',
                transition:'background 0.15s, color 0.15s',
              }}>{t('lyrics_edit_find')}</div>
              {/* сброс виден только когда за треком закреплена ручная пара —
                  иначе сбрасывать нечего */}
              {pinned && (
                <div onClick={() => { onUnpin?.(); setEditOpen(false); }} data-no-sidebar-drag=""
                  style={{
                    flexShrink:0, cursor:'pointer', padding:'6px 9px', borderRadius:7,
                    fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.32)',
                    background:'rgba(255,255,255,0.04)', transition:'background 0.15s, color 0.15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.08)'; e.currentTarget.style.color='rgba(255,255,255,0.7)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.04)'; e.currentTarget.style.color='rgba(255,255,255,0.32)'; }}
                >{t('lyrics_edit_unpin')}</div>
              )}
            </div>
          </div>
          </div>
        </>
      )}

      {/* обёртка ради слоёв градиента по краям, скроллер внутри без маски */}
      <div style={{position:'relative', flex:1, minHeight:0, display:'flex', flexDirection:'column'}}>
      <div className="lyrics-lines-slot scroll-none" ref={compactLinesSlotRef}
        style={{
          flex:1, minHeight:0, overflowY:'auto',
          display:'flex', flexDirection:'column',
          padding:inline ? '0 4px 10px' : '0 14px 10px', marginTop:inline ? 5 : 12,
          fontSize:inline ? 'var(--lyrics-inline-size)' : 'var(--lyrics-compact-size)',
        }}>
        {/* Раньше здесь была строка «без таймкодов — подсветки не будет».
            Убрана: она съедала 12px сверху текста на каждом треке без
            синхронизации, а в колонке 260px это ощутимый кусок первого
            экрана. Отсутствие подсветки теперь видно и без подписи — просто
            ни одна строка не подсвечивается. */}
        {/* Загрузка. Скелетон строк тут был плохой идеей: он изображал
            строки текста, которых ещё нет, и в узкой колонке 260px читался
            как кривые полосы. Вместо него — эквалайзер: трек-то играет, и
            motion честный («идёт работа»), и не выдаёт несуществующий текст.
            Та же анимация .st-eq, что в чипе станции. */}
        {state?.status === 'loading' && (
          <div style={{
            flex:1, display:'flex', flexDirection:'column',
            alignItems:'center', justifyContent:'center', gap:inline ? 5 : 16, padding:inline ? '0 6px' : '0 20px 60px',
          }}>
            <AudioMeter audioRef={audioRef} playing={open && inPlayer && isPlaying} reduced={reduced} trackId={track?.id}/>
            <div style={{
              fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.26)',
              textAlign:'center', lineHeight:1.5,
            }}>{t('lyrics_loading')}</div>
          </div>
        )}

        {/* «не нашлось» и «источник упал» — разные вещи, и раньше они
            выглядели одинаково. error показываем явно + причину в title */}
        {(state?.status === 'empty' || state?.status === 'error') && (
          <div style={{
            display:'flex', flexDirection:'column', alignItems:'center',
            gap:inline ? 4 : 11, padding:inline ? '8px 4px 0' : '54px 8px 0', textAlign:'center',
          }}>
            {!inline && <img src="../assets/textt.png" style={{width:22, height:22, filter:'brightness(0) invert(1)', opacity:0.15, display:'block'}}/>}
            <div style={{fontSize:'var(--fs-md)', fontWeight:500, color:'rgba(255,255,255,0.38)', lineHeight:1.45}}>
              {state.status === 'error' ? t('lyrics_err') : t('lyrics_notfound')}
            </div>
            <div style={{fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.2)', lineHeight:1.5}}>
              {!enabled.length ? t('lyrics_all_off')
                : state.status === 'error' ? t('lyrics_err_sub')
                : !state.tried?.length ? t('lyrics_missing_query')
                : state.tried.some(entry => entry.result === 'error') ? t('lyrics_partial_failure')
                : t('lyrics_notfound_sub')}
            </div>
            <div onClick={onRetry} style={{
              marginTop:4, fontSize:'var(--fs-xs)', fontWeight:500, cursor:'pointer',
              color:'rgba(255,255,255,0.4)', background:'rgba(255,255,255,0.055)',
              borderRadius:7, padding:'5px 13px', transition:'background 0.15s, color 0.15s',
            }}
              onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.09)'; e.currentTarget.style.color='rgba(255,255,255,0.7)'; }}
              onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.055)'; e.currentTarget.style.color='rgba(255,255,255,0.4)'; }}
            >{t('lyrics_retry')}</div>
          </div>
        )}

        {/* Раньше здесь была вторая полоса чипов источников снизу. Теперь они
            в верхней строке (вместо бывшей плашки «ТЕКСТ ПЕСНИ»), здесь
            ничего — иначе один и тот же список рисовался дважды. */}
      </div>
      </div>
    </div>
  );
  return panelHost ? createPortal(panel, panelHost) : panel;
}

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

/* Позиция непрерывна даже при дискретном шаге значения. Один критически
   затухающий spring для настроек, эквалайзера и скорости. Двигается DOM,
   а не React, поэтому анимация не пересобирает плеер каждым кадром. */
function useSmoothPosition(value, min, max, dragging) {
  const reduced = useReducedMotion();
  const target = useMotionValue(sliderFraction(value, min, max));
  const spring = useSpring(target, { stiffness: 700, damping: 38, mass: 0.45 });
  useLayoutEffect(() => {
    if (!dragging.current) target.set(sliderFraction(value, min, max));
  }, [value, min, max, target, dragging]);
  useLayoutEffect(() => { if (reduced) spring.jump(target.get()); }, [reduced, spring, target]);
  return { target, position: reduced ? target : spring };
}

/* Звук получает округлённое значение раз в кадр; ручка следует всем
   событиям указателя, не прыгая по ступенькам 0.5 дБ. */
function useRail({ value, min, max, step, vertical, onChange }) {
  const ref = useRef(null);
  const dragging = useRef(false);
  const { target, position } = useSmoothPosition(value, min, max, dragging);
  const live = useRef(onChange);
  live.current = onChange;
  const pending = useRef(null);
  const frame = useRef(0);
  const committed = useRef(value);
  if (!dragging.current && pending.current === null) committed.current = value;
  const flush = useCallback(() => {
    frame.current = 0;
    if (pending.current !== null) {
      const v = pending.current;
      pending.current = null;
      committed.current = v;
      live.current(v);
    }
  }, []);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);
  /* от чего считать шаг стрелками: от ещё не применённого значения, иначе
     быстрые нажатия считались бы от одного и того же props.value */
  const base = () => (pending.current !== null ? pending.current : committed.current);
  /* округление через *100: шаг 0.05 — это 0.05000000000000001 в двоичной
     дроби, и без него ползунок выдаёт значения вида 1.3000000000000003,
     которые потом не сравниваются ни с пресетом, ни с дефолтом */
  const apply = v => {
    pending.current = sliderValue(sliderFraction(v, min, max), min, max, step);
    if (!frame.current) frame.current = requestAnimationFrame(flush);
  };
  const pick = e => {
    const r = ref.current?.getBoundingClientRect();
    if (!r || !r.height || !r.width) return;
    const fraction = pointerFraction(e, r, vertical);
    target.set(fraction);
    apply(min + fraction * (max - min));
  };
  const finish = () => {
    cancelAnimationFrame(frame.current);
    const final = pending.current ?? committed.current;
    flush();
    dragging.current = false;
    target.set(sliderFraction(final, min, max));
  };
  return {
    ref, position,
    onPointerDown: e => {
      if (e.button) return;                     /* правый клик — не наше дело */
      e.currentTarget.setPointerCapture(e.pointerId);
      dragging.current = true;
      pick(e);
    },
    onPointerMove: e => { if (e.currentTarget.hasPointerCapture(e.pointerId)) pick(e); },
    onPointerUp: e => {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
      finish();
    },
    onPointerCancel: finish,
    onLostPointerCapture: () => { if (dragging.current) finish(); },
    /* мгновенный сброс (двойной клик по полосе). отменяем ещё не применённое
       значение от клика: иначе кадр после сброса вернул бы его обратно */
    reset: v => {
      pending.current = null;
      cancelAnimationFrame(frame.current);
      frame.current = 0;
      committed.current = v;
      target.set(sliderFraction(v, min, max));
      live.current(v);
    },
    onKeyDown: e => {
      const dir = e.key === 'ArrowUp' || e.key === 'ArrowRight' ? 1
                : e.key === 'ArrowDown' || e.key === 'ArrowLeft' ? -1 : 0;
      if (!dir) return;
      e.preventDefault();                       /* иначе стрелка крутит панель */
      apply(base() + dir * step * (e.shiftKey ? 5 : 1));
      target.set(sliderFraction(pending.current, min, max));
    },
  };
}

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

function applyFxChange(settings, change, partyActive) {
  switch (change?.type) {
    case 'gain': {
      const { band, value } = change;
      if (!Number.isInteger(band) || band < 0 || band >= EQ_BANDS.length || !Number.isFinite(value)) return settings;
      const eqGains = (settings.eqOn && Array.isArray(settings.eqGains) && settings.eqGains.length === EQ_BANDS.length
        ? settings.eqGains : EQ_FLAT).slice();
      eqGains[band] = clampNum(value, -EQ_GAIN_MAX, EQ_GAIN_MAX);
      return { ...settings, eqGains, eqOn:true };
    }
    case 'preset':
      if (!Object.hasOwn(EQ_PRESETS, change.preset)) return settings;
      return { ...settings, eqGains:EQ_PRESETS[change.preset].slice(), eqOn:change.preset !== 'flat' };
    case 'spatial': {
      const spatial = updateSpatialSettings(settings.spatial, change);
      return spatial === settings.spatial ? settings : { ...settings, spatial };
    }
    case 'speed':
      if (partyActive || !Number.isFinite(change.value)) return settings;
      return { ...settings, speed:clampNum(Math.round(change.value * 100) / 100, SPEED_MIN, SPEED_MAX) };
    default:
      return settings;
  }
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

const EXTERNAL_PANEL_CHANNEL = 'sewer-external-panels';
const ARTIST_PROFILE_CACHE_LIMIT = 128;

function isPlayerPanelsShortcut(event) {
  return event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && !event.isComposing
    && (event.code === 'KeyS' || /^[sы]$/i.test(event.key));
}

export function ExternalPanelWindow({ kind }) {
  const [snapshot, setSnapshot] = useState(null);
  const [lyricLine] = useState(createLyricLine);
  const lyricClockRef = useRef(null);
  const channelRef = useRef(null);
  const triggerRef = useRef(null);
  const send = (type, ...args) => channelRef.current?.postMessage({ kind, type, args });
  useEffect(() => {
    const channel = new BroadcastChannel(EXTERNAL_PANEL_CHANNEL);
    channelRef.current = channel;
    const requestState = () => channel.postMessage({ kind, type:'ready' });
    channel.onmessage = ({ data }) => {
      if (data?.kind === kind) {
        if (data.type === 'state') {
          if (kind === 'lyrics') {
            lyricClockRef.current = data.snapshot.lyricClock ?? null;
            lyricLine.set(data.snapshot.activeLine ?? -1);
          }
          setSnapshot(data.snapshot);
        } else if (kind === 'lyrics' && data.type === 'lyric-line') {
          lyricLine.set(data.line);
        } else if (kind === 'lyrics' && data.type === 'lyric-clock') {
          lyricClockRef.current = data.clock;
        }
      } else if (data?.type === 'request-ready') requestState();
    };
    requestState();
    const handleKey = event => {
      if (event.defaultPrevented) return;
      if (event.key === 'Escape') channel.postMessage({ kind, type:'close' });
      if (isPlayerPanelsShortcut(event)) {
        event.preventDefault();
        if (!event.repeat) channel.postMessage({ kind, type:'toggle-player-panels' });
      }
    };
    window.addEventListener('focus', requestState);
    window.addEventListener('keydown', handleKey);
    return () => {
      window.removeEventListener('focus', requestState);
      window.removeEventListener('keydown', handleKey);
      channelRef.current = null;
      channel.close();
    };
  }, [kind, lyricLine]);

  const { lang = 'ru', accent, background, image, radius, effect, content, coverOpacity } = snapshot ?? {};
  useInterfaceFont(snapshot?.interfaceFont);
  useInterfaceFontSize(snapshot?.interfaceFontSize);
  return (
    <LangContext.Provider value={lang}>
      <main className="fx-window" data-window-effect={effect} data-player-active="true"
        data-cover-acrylic={coverOpacity == null ? undefined : ''} style={{
        '--accent':accent && `rgb(${accent})`, '--accent-rgb':accent, '--bg':background,
        '--bg-image':image, '--radius':radius, '--cover-image-opacity':coverOpacity,
      }}>
        {content && kind === 'equalizer' && <FxPanel open inPlayer {...content}
          onChange={change => send('change', change)} onOpenCrossfade={() => send('crossfade')}/>}
        {content && kind === 'lyrics' && <LyricsPanel detached open inPlayer {...content} lyricLine={lyricLine} clockRef={lyricClockRef}
          onOpenFullscreen={() => send('fullscreen')}
          onSeek={time => send('seek', time)} onRetry={() => send('refresh')} onRefresh={() => send('refresh')}
          onPickSource={id => send('source', id)} onFindLyrics={(artist, title) => send('find', artist, title)}
          onUnpin={() => send('unpin')}/>}
        {content && kind === 'party' && <ListeningParty visible instant {...content} locale={lang}
          dispatch={action => send('dispatch', action)} onClose={() => send('close')} triggerRef={triggerRef}
          onCreate={() => send('create')} onJoin={() => send('join')} onLeave={() => send('leave')}
          onRetry={() => send('retry')} onLogin={() => send('login')}
          onTransferHost={id => send('transfer', id)} onPlaySuggestion={item => send('play', item.id)}
          onRemoveSuggestion={id => send('remove', id)}
          onMoveSuggestion={(item, target, offset) => send('move', item.id, target.id, offset)}/>}
      </main>
    </LangContext.Provider>
  );
}

/* ── HomeCard ────────────────────────────────────────────────────────────── */
// Загружаем обложки немного заранее с обеих сторон области прокрутки.
// За пределами этого запаса браузер может освободить изображения.
const homeArtworkListeners = new WeakMap();
const homeArtworkObservers = new WeakMap();

function openTrackContext(event, track, onContextMenu) {
  if (!onContextMenu) return;
  event.preventDefault();
  event.stopPropagation();
  const anchor = event.currentTarget.getBoundingClientRect();
  const keyboard = event.button !== 2;
  onContextMenu(track, keyboard ? anchor.left + 8 : event.clientX, keyboard ? anchor.bottom : event.clientY, keyboard);
}

const HomeCard = React.memo(function HomeCard({ track, onSelect, onContextMenu, artHidden, showArtwork, isLiked, onLike, coverRadius = '3%' }) {
  const handleClick = useCallback(() => onSelect(track), [onSelect, track]);
  const [popKey, setPopKey] = useState(0);
  const [artNearViewport, setArtNearViewport] = useState(false);
  const artworkNode = useRef(null);
  const cover = useTrackCover(track, showArtwork && artNearViewport);
  const hasArtwork = !!cover;
  useEffect(() => {
    const node = artworkNode.current;
    const root = node?.closest('.scroll-home');
    if (!root) return;
    let observer = homeArtworkObservers.get(root);
    if (!observer) {
      observer = new IntersectionObserver(entries => {
        for (const entry of entries) homeArtworkListeners.get(entry.target)?.(entry.isIntersecting);
      }, { root, rootMargin: '350px 0px' });
      homeArtworkObservers.set(root, observer);
    }
    homeArtworkListeners.set(node, setArtNearViewport);
    observer.observe(node);
    return () => {
      observer.unobserve(node);
      homeArtworkListeners.delete(node);
    };
  }, []);
  const showDetails = showArtwork && artNearViewport;
  return (
    /* Появление — css-анимацией, а не framer: в библиотеке сотни карточек, и
       при поиске список пересобирается на каждую букву. `initial/animate/exit`
       на каждой карточке означали сотни одновременных пружин (а exit ещё и
       держал удалённые карточки в DOM) — именно это и лагало.
       css-анимация считается один раз и не тянет js на кадр; появляются только
       реально новые карточки, оставшиеся не перезапускаются. Задержка каскада
       живёт в css по nth-child — так проп index не нужен, и memo не ломается
       на каждом изменении фильтра. Возврат из плеера переключает отдельный
       opacity-keyframe, чтобы сетка проявлялась волной без сдвига слота обложки. */
    <div className="home-card home-card-anim" onClick={handleClick}
      onContextMenu={event => openTrackContext(event, track, onContextMenu)}
      style={{ borderRadius:16, cursor:'pointer' }}>
      <div style={{
        padding:'8px 8px 7px', textAlign:'center',
        background:'rgba(255,255,255,0.05)',
        borderRadius:'16px 16px 0 0',
      }}>
        <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.3)', marginBottom:2,
          whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'}}>{formatArtistDisplay(track.artist)}</div>
        <div style={{fontSize: 'var(--fs-sm)', fontWeight:500, color:'rgba(255,255,255,0.88)',
          whiteSpace:'nowrap', overflow:'hidden', textOverflow:'ellipsis'}}>{track.title}</div>
      </div>
      <div ref={artworkNode} data-sewer-art={track.id} style={{
        opacity: artHidden ? 0 : 1,
        width:'100%', aspectRatio:'1', position:'relative',
        background:'#111116',
        borderRadius:`0 0 ${coverRadius} ${coverRadius}`, overflow:'hidden',
        display:'flex', alignItems:'center', justifyContent:'center',
      }}>
        <div className="cover-art-layer">
          {hasArtwork ? (showDetails &&
            <img data-cover-image="" key={cover} src={cover} decoding="async" style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',clipPath:`inset(0 round 0 0 ${coverRadius} ${coverRadius})`,display:'block'}}
              onError={e=>{e.currentTarget.hidden = true}}/>
          ) : showDetails && (
            <img src="../assets/note.png" style={{width:24,height:24,filter:'brightness(0) invert(1)',opacity:0.13}}/>
          )}
          {showDetails && <CoverTint/>}
        </div>
        {showDetails && <>
        <div className="home-card-overlay" style={{
          position:'absolute', inset:0, background:'rgba(0,0,0,0.32)',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <div className="home-card-play" style={{
            width:46, height:46, borderRadius:'50%',
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>
            <svg width="26" height="26" fill="#fff" viewBox="0 0 24 24" style={{marginLeft:3}}><polygon points="6,4 20,12 6,20"/></svg>
          </div>
        </div></>}
        {onLike && showDetails && (
          <div className="home-card-like" onClick={e=>{ e.stopPropagation(); if (!isLiked) setPopKey(k=>k+1); onLike(track); }} style={{
            position:'absolute', right:7, bottom:7, zIndex:2,
            background:'rgba(0,0,0,0.60)', borderRadius:'50%',
            width:26, height:26, display:'flex', alignItems:'center', justifyContent:'center',
            color: isLiked ? 'var(--accent)' : 'rgba(255,255,255,0.75)',
          }}>
            <LikeHeart key={popKey} liked={isLiked} size={13}
              className={popKey ? 'like-pop like-glow' : undefined}/>
          </div>
        )}
      </div>
    </div>
  );
});

/* Сетка главного экрана — ОТДЕЛЬНЫЙ мемоизированный компонент.
   🚨 инлайн она была причиной ~150ms блокировки на КАЖДЫЙ клик (INP 264ms).
   список лайков — это сотни карточек, и каждое состояние App (клик по треку,
   смена тома, открытие меню) пересоздавало их элементы заново: React
   проходил по всем, плюс `AnimatePresence` со `PresenceChild` на каждой
   карточке (хук на карточку) — всё это заново на каждый рендер App.
   теперь список/лайки/коллбеки стабильны (useMemo/useCallback), а
   artHidden приходит ПРИМИТИВАМИ (heroId/reverseId), а не выражением с
   замыканием — иначе React.memo сравнивал бы по ссылке на новый объект
   и пропускал бы всегда. Мемоизация работает только когда ВСЕ пропы
   стабильны: список, Set лайков, три коллбека и два примитива. */
const HomeGrid = React.memo(function HomeGrid({ list, visible, likedIds, onLike, onSelect, onContextMenu, heroId, reverseId, returnKey = 0, coverRadius = '3%' }) {
  const [keepArtwork, setKeepArtwork] = useState(visible);
  useEffect(() => {
    if (visible) {
      setKeepArtwork(true);
      return;
    }
    // Обложки остаются на месте до конца затухания главной страницы.
    const timer = setTimeout(() => setKeepArtwork(false), 320);
    return () => clearTimeout(timer);
  }, [visible]);
  return (
    <div className={returnKey ? `home-grid-return-${returnKey % 2 ? 'a' : 'b'}` : undefined}
      style={{display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(128px, 1fr))', gap:18}}>
      {list.map(t => (
        <HomeCard key={t.id} track={t}
          onSelect={onSelect} onContextMenu={onContextMenu}
          coverRadius={coverRadius}
          showArtwork={visible || keepArtwork}
          artHidden={(reverseId != null && t.id === reverseId) || (heroId != null && t.id === heroId)}
          isLiked={likedIds ? likedIds.has(t.id) : false}
          onLike={onLike}/>
      ))}
    </div>
  );
});

/* ── Hero clone ──────────────────────────────────────────────────────────── */
const HERO_DUR_MS  = 430;
/* ⚠️ Фейд начинается ПОСЛЕ посадки, а не за 80мс до неё. Раньше `heroExiting`
   ставился на 350мс, то есть последние 80мс полёта обложка уже растворялась:
   визуально она «не долетала» — гасла в паре процентов от цели, а под ней
   проступала неподвижная обложка плеера. читалось как рывок перед концом.
   теперь клон доезжает до цели в полной непрозрачности, и только потом
   коротко гаснет — уже ровно поверх такой же обложки, поэтому сам фейд
   не виден, он лишь страхует от пиксельного шва при подмене. */
const HERO_FADE_MS = 140;
/* ⚠️ было `expo.inOut` — и это была ровно та резкость, на которую жаловались.
   expo.inOut держит пол пути в середине: между 25% и 75% времени проходит
   ~97% дистанции. обложка будто стоит на месте, потом резко пролетает
   экран, потом снова стоит — «хлёсткий» перелёт.
   easeInOutCubic в той же середине проходит ~87%, и он симметричен, поэтому
   разгон и торможение читаются плавно. `ease-in-out` мягче ещё, но на
   длинной дистанции обложка начинает «плыть» — если покажется вяло,
   двигать сюда, а не трогать остальное.

   Это css-кривая, а не gsap-строка: полёт теперь идёт через Web Animations
   (см. HeroClone), а не через js-тикер. */
const HERO_EASE    = 'cubic-bezier(0.65, 0, 0.35, 1)';
/* 4 радиуса углов элемента [tl,tr,br,bl] из computed style */
function cssCorners(el) {
  try {
    const nums = getComputedStyle(el).borderRadius.split('/')[0].trim().split(/\s+/).map(parseFloat);
    if (!nums.length || nums.some(isNaN)) return [16,16,16,16];
    if (nums.length === 1) return [nums[0],nums[0],nums[0],nums[0]];
    if (nums.length === 2) return [nums[0],nums[1],nums[0],nums[1]];
    if (nums.length === 3) return [nums[0],nums[1],nums[2],nums[1]];
    return nums.slice(0,4);
  } catch { return [16,16,16,16]; }
}
function HeroClone({ hero, exiting, reverse = false, portalTarget = document.body, zIndex = 960, onFlightStart, onFlightReady }) {
  const cloneRef = useRef(null);
  const imageRef = useRef(null);
  const [imageReady, setImageReady] = useState(!hero.track.coverUrl);
  /* внутренний элемент: скругление и обрезка. transform живёт на внешнем —
     см. комментарий у эффекта ниже */
  const clipRef  = useRef(null);
  const { left: tLeft, top: tTop, size } = hero.targetRect;
  const { left: sLeft, top: sTop, width: sW, height: sH } = hero.startRect;

  const dx = (sLeft + sW/2) - (tLeft + size/2);
  const dy = (sTop + sH/2) - (tTop + size/2);
  const sc = sW / size;
  /* углы карточки-цели [tl,tr,br,bl]; на конце полёта клон уменьшен через scale,
     поэтому радиусы анимируем до corners/sc — визуально приезжаем ровно в углы
     карточки, приземление без щелчка */
  const corners = hero.corners || [16,16,16,16];
  const BR4     = '16px 16px 16px 16px';
  const BR_END  = corners.map(c => (c / sc) + 'px').join(' ');
  const DUR = HERO_DUR_MS / 1000;

  /* ⚠️ Полёт — через Web Animations, а НЕ через gsap, и это главное про
     плавность. gsap тикает из rAF на главном потоке: каждый кадр полёта —
     это js-работа. А летит обложка ровно в тот момент, когда монтируется
     плеер (раскладка, canvas под обложку, блюры) и библиотека программно
     скроллится к играющему треку (420мс rAF-цикла + пересборка
     виртуализированных строк). Любой длинный таск в эти 430мс = пропущенный
     кадр полёта, то есть ровно та дёрганность, на которую жаловались.
     `element.animate` с transform уходит на композитор: он тикает в
     compositor-потоке и продолжает идти, даже если главный поток занят.

     Раньше здесь ещё ждали `loadGsap().then(...)`: пока ленивый чанк грузился
     (первый полёт за сессию), клон тупо висел на стартовой точке, а потом
     стартовал — это читалось как рывок. Теперь анимация стартует синхронно,
     в том же кадре, что и коммит.

     transform и border-radius — на РАЗНЫХ элементах, и это тоже про
     плавность: border-radius некомпозитный, его перерисовка не должна
     мешать композитору вести transform. Внешний div везёт transform,
     внутренний — скругление и обрезку картинки.

     Радиус морфим только первые 55% полёта: к посадке он уже равен
     целевому, а остаток — чистый композиционный transform без перерисовки.
     (Раньше здесь было ручное округление до целых пикселей — с WAAPI оно
     не нужно: интерполяцию ведёт движок анимаций, а не наш onUpdate.) */
  useLayoutEffect(() => {
    const el = cloneRef.current, clip = clipRef.current;
    if (!el || !clip) return;
    const from = reverse
      ? { x: 0, y: 0, scale: 1, br: BR4 }
      : { x: dx, y: dy, scale: sc, br: BR_END };
    const to = reverse
      ? { x: dx, y: dy, scale: sc, br: BR_END }
      : { x: 0, y: 0, scale: 1, br: BR4 };
    let alive = true, stopFlight = null;
    const start = () => {
      if (!alive) return;
      setImageReady(true);
      onFlightReady?.();
      onFlightStart?.();
      stopFlight = animateHeroFlight(el, clip, from, to,
        { duration: DUR * 1000, easing: HERO_EASE, fill: 'forwards' });
    };
    const img = imageRef.current;
    if (!hero.track.coverUrl || img?.complete && img.naturalWidth > 0) {
      Promise.resolve(img?.decode?.()).catch(() => {}).then(start);
    } else if (img) {
      const loaded = () => Promise.resolve(img.decode?.()).catch(() => {}).then(start);
      img.addEventListener('load', loaded, { once:true });
      img.addEventListener('error', start, { once:true });
      return () => {
        alive = false;
        img.removeEventListener('load', loaded);
        img.removeEventListener('error', start);
        stopFlight?.();
      };
    } else start();
    return () => { alive = false; stopFlight?.(); };
  }, [hero, reverse, onFlightStart, onFlightReady]);

  /* ❌ Раньше гашение клона было gsap-твином в useEffect: `exiting` ставился
     таймером, эффект ждал ленивый gsap и только потом начинал фейд — клон
     успевал лишний кадр простоять полностью непрозрачным. Теперь это css-
     transition по opacity: свойство композитное, живёт на композиторе, и
     стартует ровно в тот кадр, когда пришёл `exiting`. */

  // pre-paint inline transform — clone is born already in its starting position
  const initialTransform = reverse
    ? 'translate3d(0,0,0) scale(1)'
    : `translate3d(${dx}px, ${dy}px, 0) scale(${sc})`;

  return createPortal(
    <div ref={cloneRef} style={{
      position:'fixed',
      left: tLeft, top: tTop,
      width: size, height: size,
      zIndex, pointerEvents:'none',
      transformOrigin:'center center',
      transform: initialTransform,
      /* фон и обрезка — на внутреннем элементе: у внешнего не должно быть
         ни фона, ни скругления, иначе за скруглёнными углами внутреннего
         проступал бы тёмный прямоугольник */
      willChange:'transform, opacity',
      backfaceVisibility:'hidden',
      contain:'layout style paint',
      opacity: exiting || !imageReady ? 0 : 1,
      transition: `opacity ${HERO_FADE_MS / 1000}s ease-out`,
    }}>
      <div ref={clipRef} style={{
        position:'absolute', inset:0,
        borderRadius: reverse ? BR4 : BR_END,
        overflow:'hidden',
        background:'#111116',
      }}>
      <div className="cover-art-layer">
        {hero.track.coverUrl ? (
          /* без clip-path: обрезает родитель (overflow:hidden + borderRadius).
             ⚠️ `-1px / +2px` — НЕ косметика, а подгонка кадра под реальную
             обложку. `CoverLayer.draw` рисует картинку в битмапе с запасом
             `w + 2*dpr` (защита от волосяной щели на прямых краях), т.е.
             картинка на 2 css-px шире бокса, по 1px за каждую сторону.
             клон раньше был `inset:0, width:100%` — то есть кадр на 2px
             мельче, и в момент подмены кадр прыгал: обложка «обрезалась»
             сразу после прилёта. здесь ровно тот же кадр, что у AlbumArt;
             лишний px срезает overflow:hidden родителя. */
          <img data-cover-image="" ref={imageRef} src={hero.track.coverUrl}
            loading="eager" decoding="sync"
            style={{
              position:'absolute', left:-1, top:-1,
              width:'calc(100% + 2px)', height:'calc(100% + 2px)',
              objectFit:'cover', display:'block',
            }}
            onError={e=>{e.currentTarget.hidden = true}}/>
        ) : (
          <div style={{
            position:'absolute', inset:0,
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none">
              <path d="M9 18V5l12-2v13" stroke="rgba(255,255,255,0.13)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              <circle cx="6" cy="18" r="3" stroke="rgba(255,255,255,0.13)" strokeWidth="1.5"/>
              <circle cx="18" cy="16" r="3" stroke="rgba(255,255,255,0.13)" strokeWidth="1.5"/>
            </svg>
          </div>
        )}
        {/* тонировка и на клоне: он летит в плеер и подменяется обложкой
            AlbumArt, и без слоя цвет на полёте «прыгал» бы */}
        <CoverTint/>
      </div>
      </div>
    </div>,
    portalTarget
  );
}

/* ── TopBar ──────────────────────────────────────────────────────────────── */
/* навигация в тайтлбаре: слева настройки→главная→миниплеер, по центру
   (абсолютно на окно) сегмент Плейлисты|Треки|Плеер|Поиск с горизонтальным
   пиллом, справа комнаты и collapse библиотеки (только в плеере). рендерится порталами в
   #topbar-slot и #titlebar (тайтлбар — статический html вне react-root) */
function TopBar({ navActive, onNav, libCollapsed, librarySide, onToggleLib, inPlayer, hideMiniPlayer,
  hideHistory, hidePlaylists, hideParty,
  track, hasTrack, isPlaying, onPrev, onTogglePlayback, onNext, partyOpen, partyActive, onToggleParty, partyTriggerRef, partyLocked }) {
  const t = useLang();
  const showMiniPlayer = hasTrack && !inPlayer && !hideMiniPlayer;
  const navIcon = name => <MotionIcon name={`topbar/${name}`} size="var(--topbar-icon-size)"/>;
  const NAV = [
    { id:"playlists", label:t('nav_playlists'), icon: navIcon('playlists') },
    { id:"home",    label:t('nav_tracks'),  icon: navIcon('tracks')  },
    { id:"library", label:t('nav_player'),  icon: navIcon('player') },
    { id:"search",  label:t('nav_search'),  icon: navIcon('search')  },
    { id:"history", label:t('nav_history'), icon:navIcon('history') },
  ];

  const navRefs = useRef({});
  const navWrapRef = useRef(null);
  const [pillRect, setPillRect] = useState({ left: 0, width: 0, visible: false });
   /* вкладка «Плеер» стоит ровно по центру окна: сегмент смещается так,
      чтобы центр library-кнопки попал на 50% ширины (по две вкладки с краёв) */
  const [navShift, setNavShift] = useState(0);

  useLayoutEffect(() => {
    const el = navRefs.current[navActive];
    if (!el) {
      setPillRect(p => ({ ...p, visible: false }));
      return;
    }
    setPillRect({ left: el.offsetLeft, width: el.offsetWidth, visible: true });
  }, [navActive, hideHistory, hidePlaylists]);

  useLayoutEffect(() => {
    const bar = document.getElementById('titlebar');
    const measure = () => {
      const wrap = navWrapRef.current, el = navRefs.current['library'];
      if (!wrap || !el || !bar) return;
      const playerCenter = el.offsetLeft + el.offsetWidth / 2;
      setNavShift(wrap.offsetWidth / 2 - playerCenter);
      /* Reserve the actual space BEFORE navigation. Covers and text collapse
         inside this lane, so playback controls cannot push the middle tabs. */
      bar.style.setProperty('--topbar-left-width', `${Math.max(0, bar.clientWidth / 2 - playerCenter - 10)}px`);
    };
    measure();
    const observer = new ResizeObserver(measure);
    if (bar) observer.observe(bar);
    if (navWrapRef.current) observer.observe(navWrapRef.current);
    return () => { observer.disconnect(); bar?.style.removeProperty('--topbar-left-width'); };
  }, []);

  const slot = document.getElementById('topbar-slot');
  const visual = document.getElementById('topbar-visual');
  if (!slot || !visual) return null;

  /* Центрированный сегмент движется вместе с визуальным слоем шапки. */
  const nav = (
    <div className="topbar-tabs" ref={navWrapRef} style={{transform:`translateX(${navShift}px)`}}>
      <div className="topbar-selection" aria-hidden="true" data-motion-position="" style={{
        position:'absolute', top:0, bottom:0, left:0,
        width: pillRect.width,
        transform:`translateX(${pillRect.left}px)`,
        opacity: pillRect.visible ? 1 : 0,
        transition:'transform 0.34s cubic-bezier(0.45,0,0.55,1), opacity 0.18s ease',
        pointerEvents:'none', zIndex:0,
      }}/>
      {NAV.filter(n => !(n.id === 'history' && hideHistory) && !(n.id === 'playlists' && hidePlaylists)).map(n => (
        <div className="topbar-box" key={n.id} ref={el => navRefs.current[n.id] = el} style={{position:'relative', zIndex:1}}>
          <NavIcon icon={n.icon} label={n.label} active={navActive===n.id} onClick={()=>onNav(n.id)} noActiveBg={true}/>
        </div>
      ))}
    </div>
  );

  return (
    <>
      {createPortal(
        <div style={{display:'flex', alignItems:'center', width:'100%', height:'100%'}}>
          {/* миниплеер остаётся на месте и при паузе; навигация не смещается */}
          <div className="topbar-left">
            <div className="topbar-box">
              <NavIcon label={t('nav_settings')} active={navActive==='settings'} onClick={()=>onNav('settings')}
                icon={<SettingsNavIcon name="system"/>}/>
            </div>
            <div className="topbar-box">
              <NavIcon label={t('nav_discovery')} active={navActive==='discovery'} onClick={()=>onNav('discovery')}
                icon={<DiscoveryIcon/>}/>
            </div>
            <MiniPlayer visible={showMiniPlayer} track={track} isPlaying={isPlaying} transportLocked={partyLocked}
              onPrev={onPrev} onToggle={onTogglePlayback} onNext={onNext} onOpen={()=>onNav('library')}
              labels={{ player:t('mini_player'), previous:t('playback_previous'), next:t('playback_next'),
                play:t('playback_play'), pause:t('playback_pause'), untitled:t('track_untitled'),
                openPlayer:t('mini_player_open') }}/>
          </div>

          {/* комнаты перед collapse списка и системными кнопками, во всех разделах */}
          <div className="topbar-right" data-in-player={inPlayer}>
            {!hideParty && <div className="topbar-box topbar-party-slot">
              <button type="button" className="party-trigger" ref={partyTriggerRef} onClick={onToggleParty}
                aria-label={t('nav_party')} aria-expanded={!!partyOpen}
                aria-controls="listening-party-stage" data-room={partyActive ? 'true' : 'false'}>
                <MotionIcon name="topbar/party" size="var(--topbar-icon-size)"/>
              </button>
            </div>}
            <div className="topbar-box topbar-sidebar-slot" data-visible={inPlayer}>
              <button type="button" className="topbar-sidebar-toggle"
                onClick={onToggleLib} disabled={!inPlayer}
                aria-label={t(libCollapsed ? 'show_player_sidebar' : 'hide_player_sidebar')}
                id="player-library-toggle" aria-controls="player-library-panel" aria-expanded={!libCollapsed} data-side={librarySide}>
                <MotionIcon name="topbar/sidebar-toggle" size={16}/>
              </button>
            </div>
          </div>
        </div>, slot)}
      {createPortal(nav, visual)}
    </>
  );
}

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

function HappProxyRow({ settings, onSettings }) {
  const t = useLang();
  const [status, setStatus] = useState(null);
  const checkId = useRef(0);
  useEffect(() => () => { ++checkId.current; }, []);
  const enabled = settings.scLocalProxy === true;
  const checking = status === 'sc_proxy_checking';

  async function connect() {
    const request = ++checkId.current;
    setStatus('sc_proxy_checking');
    let result;
    try {
      result = await window.electronAPI.findHappProxy();
    } catch { /* Treat an unavailable native connection check as a failure. */ }
    if (request !== checkId.current) return;
    if (!result?.port) {
      setStatus(result?.error || 'sc_proxy_discovery_failed');
      return;
    }
    onSettings(current => ({ ...current, scLocalProxy:true, scLocalProxyPort:result.port }));
    setStatus(result.activePort === result.port ? 'sc_proxy_verified' : 'sc_proxy_ready');
  }

  return (
    <Row label={t('sc_local_proxy')} sub={<>
      {t('sc_local_proxy_sub')}
      <span className="settings-proxy-status" role="status">{status ? t(status) : enabled ? t('sc_proxy_saved') : ''}</span>
    </>} last wrap>
      <Btn onClick={connect} disabled={checking}>
        {t(checking ? 'sc_proxy_checking' : enabled ? 'sc_proxy_check' : 'sc_proxy_connect')}
      </Btn>
      {enabled && <Btn onClick={() => {
        onSettings(current => ({ ...current, scLocalProxy:false }));
        setStatus('sc_proxy_off');
      }} disabled={checking}>{t('sc_proxy_disconnect')}</Btn>}
    </Row>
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

/* ── примитивы редактора темы ─────────────────────────────────────────────
   Четыре контрола на весь раздел. Раньше здесь не было ничего, кроме пяти
   кружков: произвольный цвет, число и фон произвольной формы нечем было
   задать, поэтому всё это пришлось бы писать руками в каждом режиме. */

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

function Switch({ on, onChange, disabled, label }) {
  return (
    <button type="button" className="settings-switch" role="switch" aria-checked={!!on}
      aria-label={label} disabled={disabled} onClick={() => onChange(!on)}>
      <span className="settings-switch-thumb" aria-hidden="true"/>
    </button>
  );
}
/* Каждая подложка живёт у своего пункта. Никаких общих layoutId:
   активный чип только проявляется на месте, в том числе при входе в раздел. */
function SelectionFill({ active, className = '', style }) {
  return <div aria-hidden="true" className={`selection-fill ${className}`}
    data-active={String(!!active)} style={style}/>;
}

function Segmented({ value, options, onChange, disabled, stretch, label: groupLabel }) {
  return (
    <div className="settings-segmented" role={groupLabel ? 'group' : undefined} aria-label={groupLabel}
      data-stretch={stretch || undefined} data-disabled={disabled || undefined}>
      {options.map(({ v, label, icon }) => {
        const active = value === v;
        return (
          <button type="button" key={v} className="settings-segment" data-segment-value={v}
            aria-pressed={active} disabled={disabled} onClick={() => { if (!active) onChange(v); }}>
            <SelectionFill active={active} className="settings-segment-fill"/>
            <span className="settings-segment-label">{icon}{label}</span>
          </button>
        );
      })}
    </div>
  );
}

function Btn({ children, tone = 'quiet', onClick, disabled }) {
  return <button type="button" className="settings-action" data-tone={tone}
    disabled={disabled} onClick={onClick}>{children}</button>;
}

function SoundCloudLoginButton({ onClick, pending, again }) {
  const t = useLang();
  return (
    <button type="button" className="sc-login-button" onClick={onClick} disabled={pending}>
      <span aria-hidden="true"><SoundCloudIcon size={18}/></span>
      {t(pending ? 'opening_browser' : again ? 'sc_login_again' : 'login_browser')}
    </button>
  );
}

function SoundCloudLikesNotice({ error, login, loading, onLogin, onRetry }) {
  const t = useLang();
  const expired = error === 'expired';
  return (
    <div className="sc-likes-notice" data-expired={expired}>
      <svg className="sc-likes-notice-icon" aria-hidden="true" width="20" height="20" viewBox="0 0 24 24"
        fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round">
        <circle cx="12" cy="12" r="9"/><path d="M12 7.75v4.75m0 3.75h.01"/>
      </svg>
      <div className="sc-likes-notice-copy" role="status">
        <strong>{t(expired ? 'sc_err_expired' : 'sc_likes_error')}</strong>
        {expired && <span>{t(login.error || 'sc_expired_hint')}</span>}
      </div>
      {expired ? <SoundCloudLoginButton onClick={onLogin} pending={login.pending} again/> : (
        <button type="button" className="sc-likes-retry" onClick={onRetry} disabled={loading}>{t('sc_likes_retry')}</button>
      )}
    </div>
  );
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

/* ── ClearCacheCard ───────────────────────────────────────────────────────── */
function ClearCacheCard({ onClearCoversCache, onClearLikesCache }) {
  const t = useLang();
  const reduced = useReducedMotion();
  const [confirm, setConfirm] = useState(null);
  /* один confirm на оба кэша вместо двух: подтверждение относится к строке,
     а не к карточке, и два независимых флага держали в состоянии то, что
     всегда нужно не больше одного */
  const row = (label, sub, key, action, last) => (
    <Row label={label} sub={sub} last={last}>
      <Disclosure inline open={confirm === key} style={{ marginLeft: confirm === key ? 0 : -7 }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
          <Btn onClick={() => setConfirm(null)}>{t('cancel')}</Btn>
          <Btn tone="danger" onClick={() => { action(); setConfirm(null); }}>{t('del')}</Btn>
        </div>
      </Disclosure>
      <Disclosure inline open={confirm !== key} style={{ marginLeft: confirm === key ? -7 : 0 }}>
        <Btn onClick={() => setConfirm(key)}>{t('clear')}</Btn>
      </Disclosure>
    </Row>
  );
  return (
    <DisclosureLayout motionKey={confirm} reduced={reduced}>
      <Card title={t('cache')}>
        {row(t('covers_cache'), t('covers_cache_sub'), 'covers', onClearCoversCache)}
        {row(t('likes_cache'), t('likes_cache_sub'), 'likes', onClearLikesCache, true)}
      </Card>
    </DisclosureLayout>
  );
}

/* ── LyricsSettings ───────────────────────────────────────────────────────── */
/* пара «стрелки приоритета» у строки источника. на краях списка стрелка
   гаснет и не кликается. на модульном уровне — вложенный компонент
   пересоздавался бы на каждом рендере (см. TrackContextMenu) */
function SourceArrows({ i, count, onMove, upTitle, downTitle }) {
  return (
    <div className="lyr-arrows" style={{ display: 'flex', flexDirection: 'column', gap: 1, flexShrink: 0 }}>
      {[-1, 1].map(dir => {
        const edge = i + dir < 0 || i + dir >= count;
        return (
          <div key={dir} onClick={() => { if (!edge) onMove(i, dir); }}
            role="button" aria-label={dir < 0 ? upTitle : downTitle}
            style={{
              width: 18, height: 12, borderRadius: 4,
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              cursor: edge ? 'default' : 'pointer',
              color: edge ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.45)',
              transition: 'color 0.15s, background 0.15s',
            }}
            onMouseEnter={e => { if (!edge) e.currentTarget.style.color = 'rgba(255,255,255,0.85)'; }}
            onMouseLeave={e => { e.currentTarget.style.color = edge ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.45)'; }}>
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round"
              style={{ transform: dir < 0 ? 'none' : 'rotate(180deg)' }}>
              <path d="m6 15 6-6 6 6"/>
            </svg>
          </div>
        );
      })}
    </div>
  );
}

function LyricsPlacementRow({ placement, onChange, describe }) {
  const t = useLang();
  const value = placement === 'player' || placement === 'window' ? placement : 'sidebar';
  const detail = value === 'window' ? 'external_panel_sub' : value === 'player' ? 'lyrics_placement_player_sub' : 'lyrics_placement_inline_sub';
  return <Row label={t('placement_lyrics')} sub={describe ? t(detail) : undefined} wrap>
    <Segmented label={t('placement_lyrics')} value={value} onChange={onChange} options={[
      { v:'player', label:t('placement_inline') },
      { v:'sidebar', label:t('placement_tracks') },
      { v:'window', label:t('placement_window') },
    ]}/>
  </Row>;
}

function LyricsSettings({ settings, onSettings }) {
  const t = useLang();
  const on = cleanLyricsSources(settings.lyricsSources);
  const { effect, align, size, follow, shortcut, sync } = settings.lyricsPresentation ?? DEFAULT_LYRICS_PRESENTATION;
  const positions = ['previous', 'active', 'next'];
  const preview = useMemo(() => prepareLyricWords(
    positions.map(position => ({ text:t(`lyrics_preview_${position}`) })),
  ), [t]);
  const setPresentation = (key, value) => onSettings(s => ({
    ...s, lyricsPresentation:{ ...s.lyricsPresentation, [key]:value },
  }));
  /* порядок берётся из МАССИВА НАСТРОЕК, а не из реестра LYRICS_SOURCES.
     `LYRICS_SOURCES.filter(s => on.includes(s.id))` всегда возвращает порядок
     реестра, и стрелки «ничего не меняют»: массив перезаписывался правильно,
     но рендер снова сортировал его по исходному. сортируем по позиции в `on` */
  const byOrder = ids => ids
    .map(id => LYRICS_SOURCES.find(s => s.id === id))
    .filter(Boolean);
  const enabled  = byOrder(on);
  const disabled = byOrder(LYRICS_SOURCE_IDS.filter(id => !on.includes(id)));
  const line = HIDE_DIVIDERS ? 'none' : `1px solid ${SN.line}`;

  const write  = next => onSettings(s => ({ ...s, lyricsSources: next }));
  const toggle = id => write(on.includes(id) ? on.filter(x => x !== id) : [...on, id]);
  const move = (i, dir) => {
    const j = i + dir;
    if (j < 0 || j >= on.length) return;   /* на границе списка — no-op */
    const next = on.slice();
    [next[i], next[j]] = [next[j], next[i]];
    write(next);
  };

  return (<>
    <Card title={t('lyrics_display_title')}>
      <LyricsPlacementRow placement={settings.lyricsPlacement}
        onChange={placement => onSettings(s => ({ ...s, lyricsPlacement:placement }))}/>
      <Row label={t('lyrics_sync')} wrap>
        <Segmented label={t('lyrics_sync')} value={sync} onChange={value => setPresentation('sync', value)}
          options={['line', 'word'].map(value => ({ v:value, label:t(`lyrics_sync_${value}`) }))}/>
      </Row>
      <Row label={t('lyrics_effect')} wrap>
        <Segmented label={t('lyrics_effect')} value={effect} onChange={value => setPresentation('effect', value)}
          options={LYRICS_EFFECTS.map(value => ({ v:value, label:t(`lyrics_effect_${value}`) }))}/>
      </Row>
      <Row label={t('lyrics_align')} wrap>
        <Segmented label={t('lyrics_align')} value={align} onChange={value => setPresentation('align', value)}
          options={['start', 'center'].map(value => ({ v:value, label:t(`lyrics_align_${value}`) }))}/>
      </Row>
      <MiniSlider label={t('lyrics_size')} value={size} {...LYRICS_SIZE} display={`${size}%`}
        onChange={value => setPresentation('size', value)}/>
      <div className="lyrics-appearance-preview" data-lyrics-effect={effect} data-lyrics-align={align} data-lyrics-sync={sync}
        role="img" aria-label={t('lyrics_preview')} style={{ '--lyrics-type-scale':size / 100 }}>
        {positions.map((position, index) => (
          <div key={position} className={`lyrics-fullscreen-line is-${position}`}>
            <LyricWords row={preview[index]} preview/>
          </div>
        ))}
      </div>
      <Row label={t('lyrics_follow')}>
        <Switch label={t('lyrics_follow')} on={follow} onChange={value => setPresentation('follow', value)}/>
      </Row>
      <Row label={t('lyrics_shortcut')} last>
        <Switch label={t('lyrics_shortcut')} on={shortcut} onChange={value => setPresentation('shortcut', value)}/>
      </Row>
    </Card>
    <Card title={t('lyrics_sources_title')}>
      <div style={{
        padding: '14px 16px 13px', fontSize: 'var(--fs-xs)', color: SN.dim, lineHeight: 1.45,
      }}>{t('lyrics_sources_sub')}</div>

      {enabled.map((s, i) => (
        <div key={s.id} className="lyr-row" style={{
          display: 'flex', alignItems: 'center', gap: 12, padding: '10px 16px 10px 12px',
          borderBottom: (disabled.length || i === enabled.length - 1) ? line : 'none',
        }}>
          <SourceArrows i={i} count={enabled.length} onMove={move}
            upTitle={t('lyrics_up')} downTitle={t('lyrics_down')}/>
          <div style={{ flex: 1, minWidth: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{ fontSize: 'var(--fs-md)', color: SN.hi }}>{s.label}</span>
            {s.synced && <Badge>{t('lyrics_synced')}</Badge>}
          </div>
          <Switch on onChange={() => toggle(s.id)} label={s.label}/>
        </div>
      ))}

      <Disclosure open={enabled.length === 0}>
        <div style={{
          padding: '2px 16px 15px', fontSize: 'var(--fs-xs)', color: SN.faint, lineHeight: 1.45,
        }}>{t('lyrics_all_off')}</div>
      </Disclosure>

      <Disclosure open={disabled.length > 0}>
          <div style={{
            padding: '12px 16px 5px',
            fontSize: 'var(--fs-eyebrow)', letterSpacing: '0.1em', textTransform: 'uppercase',
            color: SN.faint,
          }}>{t('lyrics_off')}</div>
          {disabled.map((s, i) => (
            <div key={s.id} style={{
              display: 'flex', alignItems: 'center', gap: 12, padding: '9px 16px',
              borderBottom: i === disabled.length - 1 ? 'none' : line,
            }}>
              {/* место под стрелки, чтобы названия выключенных не съезжали влево */}
              <div style={{ width: 18, flexShrink: 0 }}/>
              <span style={{ flex: 1, minWidth: 0, fontSize: 'var(--fs-md)', color: SN.mid }}>
                {s.label}
              </span>
              <Switch on={false} onChange={() => toggle(s.id)} label={s.label}/>
            </div>
          ))}
      </Disclosure>
    </Card>
  </>);
}

function AppUpdateDialog({ version, status, onInstall, onDismiss }) {
  const t = useLang();
  const dialogRef = useRef(null);
  const titleId = useId();
  const versionId = useId();
  const busy = status === 'downloading' || status === 'installing';
  const message = busy || status === 'installFailed' ? t(`update_${status}`) : t('update_dialog_restart');

  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);

  return (
    <dialog ref={dialogRef} className="app-update-dialog" aria-labelledby={titleId} aria-describedby={versionId}
      onKeyDown={e => e.stopPropagation()}
      onCancel={e => { e.preventDefault(); if (!busy) onDismiss(); }}>
      <div className="app-update-heading">
        <span className="app-update-symbol" aria-hidden="true">↑</span>
        <div>
          <h2 id={titleId}>{t('update_available')}</h2>
          <p id={versionId}>seWer {version}</p>
        </div>
      </div>
      <p className="app-update-message" role="status">{message}</p>
      {busy && <progress aria-label={message}/>}
      <div className="app-update-actions">
        <button type="button" disabled={busy} onClick={onDismiss}>{t('update_later')}</button>
        <button type="button" disabled={busy} className="app-update-primary" onClick={onInstall}>
          {t('update_dialog_install')}
        </button>
      </div>
    </dialog>
  );
}

const STUDIO_V2_RELEASE = '1.2.5';
const ACRYLIC_RELEASE = '1.2.8';

function WhatsNewDialog({ version, notes, onDismiss, onTry, tryLabel }) {
  const t = useLang();
  const dialogRef = useRef(null);
  const titleId = useId();
  useLayoutEffect(() => {
    const dialog = dialogRef.current;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return (
    <dialog ref={dialogRef} className="app-update-dialog" aria-labelledby={titleId}
      onKeyDown={event => event.stopPropagation()}
      onCancel={event => { event.preventDefault(); onDismiss(); }}>
      <div className="app-update-heading">
        <div><h2 id={titleId}>{t('update_whats_new')}</h2><p>seWer {version}</p></div>
      </div>
      <div className="app-update-message app-release-notes" tabIndex={0}>{notes || t('update_notes_empty')}</div>
      <div className="app-update-actions">
        <button type="button" className={onTry ? undefined : 'app-update-primary'} onClick={onDismiss}>{t('close')}</button>
        {onTry && <button type="button" className="app-update-primary" onClick={onTry}>{tryLabel}</button>}
      </div>
    </dialog>
  );
}

/* ── SettingsView ─────────────────────────────────────────────────────────── */
/* ── что можно спрятать в интерфейсе ──────────────────────────────────────────
   Оформление → «Элементы интерфейса». Один объект вместо отдельных полей
   настроек: все ключи читаются одним смыслом («этот кусок скрыт»), и
   «вернуть всё» получается одной записью. */
const UI_HIDDEN_NONE = { miniPlayer:false, history:false, playlists:false, party:false };
const uiHiddenOf = s => ({
  miniPlayer:s?.uiHidden?.miniPlayer === true,
  history:s?.uiHidden?.history === true,
  playlists:s?.uiHidden?.playlists === true,
  party:s?.uiHidden?.party === true,
});
const playerLayoutOf = settings => settings.playerLayout === 'v1' ? 'v1' : 'v2';
const fxPlacementOf = settings => settings.fxPlacement === 'window' ? 'window' : 'sidebar';

function SettingsView({ settings, onSettings, visible, onScanTracks, onClearFolder, onClearCoversCache, onClearLikesCache, appAccent, coverAccent, scAuth, scSessionExpired, scLogin, onScLogin, onScLogout, onOpenRepository, onOpenWebsite, sec, setSec, discordStatus, winAccent, appUpdate, crossfadeFocus = 0, acrylicFocus = 0, currentTrack }) {
  const t = useLang();
  const lang = useLangCode();
  const reduced = useReducedMotion();
  const reduceMotion = useSyncExternalStore(subscribeReducedMotion, appReducedMotionNow);
  const settingsScrollRef = useRef(null);
  const [appearanceSection, setAppearanceSection] = useState('theme');
  const subsection = sec === 'appearance' ? appearanceSection : '';
  const { status: updateStatus, availableVersion } = appUpdate;
  const updateBusy = ['checking', 'downloading', 'installing'].includes(updateStatus);
  useLayoutEffect(() => {
    if (settingsScrollRef.current) settingsScrollRef.current.scrollTop = 0;
  }, [sec, subsection]);
  const crossfadeTargetRef = useRef(null);
  const acrylicTargetRef = useRef(null);
  const handledCrossfadeFocus = useRef(0);
  const handledAcrylicFocus = useRef(0);
  useEffect(() => {
    if (!visible) return;
    const acrylic = sec === 'appearance' && acrylicFocus > handledAcrylicFocus.current;
    const crossfade = sec === 'playback' && crossfadeFocus > handledCrossfadeFocus.current;
    if (!acrylic && !crossfade) return;
    if (acrylic && subsection !== 'theme') {
      setAppearanceSection('theme');
      return;
    }
    let highlight, stopScroll;
    const frame = requestAnimationFrame(() => {
      const target = (acrylic ? acrylicTargetRef : crossfadeTargetRef).current;
      const scroller = settingsScrollRef.current;
      if (!target || !scroller) return;
      if (acrylic) handledAcrylicFocus.current = acrylicFocus;
      else handledCrossfadeFocus.current = crossfadeFocus;
      const focusTarget = acrylic ? target.querySelector('[data-segment-value="acrylic"]') : target;
      (focusTarget ?? target).focus({ preventScroll: true });
      const top = target.getBoundingClientRect().top - scroller.getBoundingClientRect().top + scroller.scrollTop - 18;
      const targetTop = Math.max(0, top);
      scroller.scrollTo({ top: targetTop, behavior: reduced ? 'instant' : 'smooth' });
      stopScroll = () => scroller.scrollTo({ top: reducedMotionNow() ? targetTop : scroller.scrollTop, behavior: 'instant' });
      highlight = target.querySelector('.settings-target-highlight')?.animate?.([
        { opacity: 0 }, { opacity: 0.2, offset: 0.12 },
        { opacity: 0.12, offset: 0.65 }, { opacity: 0 },
      ], { duration: 1600, delay: reduced ? 0 : 180, easing: 'ease-out' });
    });
    return () => { cancelAnimationFrame(frame); stopScroll?.(); highlight?.cancel(); };
  }, [visible, sec, subsection, crossfadeFocus, acrylicFocus, reduced]);
  /* Материал окна выключает подсветку акцента — см. карточку акцента */
  const windowEffect = windowEffectOf(settings.windowEffect);
  const materialOn = windowEffect !== 'off';
  const set = (k, v) => onSettings(current => ({ ...current, [k]: v }));
  /* Транспорт: битые настройки не должны давать ползунок с NaN. */
  const speed = clampNum(Number(settings.speed) || 1, SPEED_MIN, SPEED_MAX);
  const pitch = Math.round(clampNum(Number(settings.pitch) || 0, -PITCH_MAX, PITCH_MAX));
  const holdPitch = settings.shiftPitch === false;

  /* «Элементы интерфейса»: что из хрома спрятано. Пишем функциональной формой
     onSettings, а не {...settings}: тумблеры пишут один объект, и
     замыкание из прошлого рендера теряло бы соседнюю правку */
  const uiHidden  = uiHiddenOf(settings);
  /* цвет тонирования обложек; пустое/битое значение из старого файла → чёрный */
  const tintColor = settings.coverTintColor || '#000000';
  const tintMode  = ['off', 'color', 'accent'].includes(settings.coverTintMode)
    ? settings.coverTintMode : 'cover';
  const coverAcrylic = settings.coverEffect === 'acrylic';
  const anyHidden = Object.values(uiHidden).some(Boolean);
  const setHidden = (k, v) => onSettings(s => ({
    ...s,
    uiHidden: k === null ? { ...UI_HIDDEN_NONE } : { ...uiHiddenOf(s), [k]: v },
  }));
  const fontInput = useRef(null);
  const [fontImport, setFontImport] = useState('idle');
  const fontSelection = settings.interfaceFont === 'custom' && settings.customInterfaceFont
    ? 'custom' : INTERFACE_FONTS.includes(settings.interfaceFont) ? settings.interfaceFont : INTERFACE_FONTS[0];
  const chooseFont = async event => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setFontImport('loading');
    try {
      const customInterfaceFont = await importInterfaceFont(file);
      onSettings(current => ({ ...current, interfaceFont:'custom', customInterfaceFont }));
      setFontImport('idle');
    } catch {
      setFontImport('error');
    }
  };
  /* Тема. Значение нормализуется на КАЖДОМ чтении, а не только на записи:
     мусор из старого settings.json (или из чужой вставки) обязан молча
     чиниться, иначе любой потребитель ниже получил бы NaN в градиенте.
     Сама запись — через setTh, и он же гасит метку пресета, если правка
     пришла мимо карточки: иначе подсветка осталась бы на наборе, которого
     в теме уже нет. */
  const th = cleanTheme(settings.theme, settings.userThemes);
  const currentPreset = THEME_PRESETS.find(p => p.id === th.preset);
  const setTh = patch => onSettings(s => {
    const next = { ...(s.theme || THEME_DEFAULT), ...patch };
    if (!Object.prototype.hasOwnProperty.call(patch, 'preset')) next.preset = null;
    return { ...s, theme: cleanTheme(next) };
  });
  /* Свои темы. Читаются через cleanUserThemes на каждом рендере — как и
     theme: список лежит на диске и может прийти мусорным. */
  const userThemes = cleanUserThemes(settings.userThemes);
  const [themeEditor, setThemeEditor] = useState(null);
  const setUserThemes = fn => onSettings(s => ({
    ...s, userThemes: cleanUserThemes(fn(cleanUserThemes(s.userThemes))),
  }));
  const applyTheme = preset => onSettings(s => applyThemePreset(s, preset));
  const previewTheme = (preset, active) => active ? { ...settings, theme:th } : applyThemePreset(settings, preset);
  const SECS = [
    { id:'playback', label:t('sec_playback'), icon:'playback' },
    { id:'account', label:t('sec_library'), icon:'library' },
    { id:'lyrics', label:t('sec_lyrics'), icon:'lyrics' },
    { id:'appearance', label:t('sec_appearance'), icon:'appearance' },
    { id:'discord', label:t('sec_discord') },
    { id:'system', label:t('sec_system'), icon:'system' },
    { id:'about', label:t('sec_about'), icon:'about' },
  ];

  const content = {
    account: (<>
      <Card title="SoundCloud">
        {scAuth && !scSessionExpired ? (
          <div style={{ display:'flex', alignItems:'center', gap:13, padding:'14px 16px' }}>
            <div style={{
              width: 40, height: 40, borderRadius: 13, flexShrink: 0, overflow: 'hidden',
              background: 'rgba(255,255,255,0.05)',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: SN.dim,
            }}>
              {scAuth.avatarUrl
                ? <img src={scAuth.avatarUrl} style={{ width:'100%', height:'100%', objectFit:'cover' }}/>
                : <svg width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.6" viewBox="0 0 24 24"><circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/></svg>
              }
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <div style={{
                fontSize: 'var(--fs-md)', fontWeight: 600, color: 'rgba(255,255,255,0.88)',
                whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis',
              }}>{scAuth.username || t('unknown')}</div>
            </div>
            <Btn onClick={onScLogout}>{t('logout')}</Btn>
          </div>
        ) : (
          <div className="sc-account-sign-in">
            <div className="sc-account-sign-in-copy" role="status">
              <strong>{t(scSessionExpired ? 'sc_err_expired' : 'sc_not_connected')}</strong>
              {scLogin.error && <span>{t(scLogin.error)}</span>}
            </div>
            <div className="sc-account-sign-in-actions">
              {scSessionExpired && <Btn onClick={onScLogout} disabled={scLogin.pending}>{t('logout')}</Btn>}
              <SoundCloudLoginButton onClick={onScLogin} pending={scLogin.pending} again={scSessionExpired}/>
            </div>
          </div>
        )}
        <Disclosure open={!!scAuth}>
          <Row label={t('source_label')} sub={t('source_sub')}>
            <Segmented id="segSource" value={settings.sourceMode === 'sc' ? 'sc' : 'local'}
              onChange={v => set('sourceMode', v)}
              options={[{ v:'local', label:t('source_local') }, { v:'sc', label:t('source_sc') }]}/>
          </Row>
        </Disclosure>
        <HappProxyRow settings={settings} onSettings={onSettings}/>
      </Card>
      <Card title={t('card_local')}>
        <Row label={t('music_folder')}
          sub={settings.musicFolder
            ? settings.musicFolder.length > 42
              ? '...' + settings.musicFolder.slice(-42)
              : settings.musicFolder
            : t('no_folder')}>
          <Disclosure inline open={!!settings.musicFolder} style={{ marginLeft: settings.musicFolder ? 0 : -7 }}>
            <Btn tone="danger" onClick={() => onClearFolder()}>{t('remove')}</Btn>
          </Disclosure>
          <Btn onClick={async () => {
            const folder = await window.electronAPI.selectMusicFolder();
            if (folder) { set('musicFolder', folder); onScanTracks(folder); }
          }}>{t('choose')}</Btn>
        </Row>
        <Row label={t('min_dur')} sub={t('min_dur_sub')} last>
          <Stepper value={settings.minDuration ?? 30} min={0}
            onChange={v => set('minDuration', v)}
            label={`${settings.minDuration ?? 30} ${t('secs')}`}/>
        </Row>
      </Card>
      <ClearCacheCard onClearCoversCache={onClearCoversCache} onClearLikesCache={onClearLikesCache}/>
    </>),
    playback: (<>
      <div ref={crossfadeTargetRef} className="settings-crossfade-target" tabIndex={-1}
        role="group" aria-label={t('crossfade')}>
        <CrossfadeControls settings={settings} onSettings={onSettings}/>
      </div>
      <Card title={t('speed_pitch')}>
        <MiniSlider label={t('speed')} value={speed} min={SPEED_MIN} max={SPEED_MAX} step={0.01}
          display={`${speed.toFixed(2)}×`}
          onChange={v => set('speed', Math.round(v * 100) / 100)}/>
        {/* «горит» = высота не едет, то есть по умолчанию он выключен:
            скорость меняет и темп, и тон, как у магнитофона. кому это мешает
            (подкаст, вокал) — включает и получает чистый тайм-стретч */}
        <Row label={t('hold_pitch')} sub={t('hold_pitch_sub')}>
          <Switch label={t('hold_pitch')} on={holdPitch} onChange={v => set('shiftPitch', !v)}/>
        </Row>
        <MiniSlider label={t('pitch')} value={pitch} min={-PITCH_MAX} max={PITCH_MAX} step={1}
          display={`${pitch > 0 ? '+' : ''}${pitch} ${t('semitones')}`}
          onChange={v => set('pitch', v)}/>
      </Card>
    </>),
    lyrics: (
      <LyricsSettings settings={settings} onSettings={onSettings}/>
    ),
    appearance: appearanceSection === 'theme' ? (<>

      <Card title={t('card_themes')}>
        <div className="settings-theme-presets">
          {THEME_PRESETS.map(p => {
            const active = th.preset === p.id && (windowEffect === 'hyperglass' || windowEffect === (p.fx?.windowEffect ?? 'off'));
            return (
              <ThemeTile key={p.id} label={t(p.label)} settings={previewTheme(p, active)}
                coverUrl={currentTrack?.coverUrl} coverAccent={coverAccent} winAccent={winAccent}
                active={active} onClick={() => applyTheme(p)}/>
            );
          })}
        </div>
        {/* Свои темы. Отдельная строка, а не вперемешку с наборами: свои
            можно удалить, и перемешивать их с вечными наборами значило бы
            показывать крестик то на одной, то на другой карточке. */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          padding: '12px 16px', borderTop: `1px solid ${SN.line}`,
        }}>
          <span style={{ fontSize: 'var(--fs-xs)', color: SN.faint }}>{t('theme_mine_list')}</span>
          <Btn tone="quiet" disabled={userThemes.length >= MAX_USER_THEMES}
            onClick={() => setThemeEditor({ id:null, name:themeHueName(th.accent, lang), theme:{ ...th, preset:null } })}>
            {t('theme_save')}
          </Btn>
        </div>
        {themeEditor && <form className="theme-name-form" onSubmit={event => {
          event.preventDefault();
          const name = themeEditor.name.trim();
          if (!name) return;
          setUserThemes(list => themeEditor.id
            ? list.map(item => item.id === themeEditor.id ? { ...item, name } : item)
            : [...list, { id:newThemeId(), name, v:themeEditor.theme }]);
          setThemeEditor(null);
        }}>
          <input key={themeEditor.id ?? 'new'} autoFocus onFocus={event => event.currentTarget.select()}
            maxLength={24} aria-label={t('theme_name')} placeholder={t('theme_name')} value={themeEditor.name}
            onChange={event => setThemeEditor(current => ({ ...current, name:event.target.value }))}
            onKeyDown={event => { if (event.key === 'Escape') { event.stopPropagation(); setThemeEditor(null); } }}/>
          <button type="submit" className="settings-action" disabled={!themeEditor.name.trim()}>{t('theme_name_save')}</button>
          <button type="button" onClick={() => setThemeEditor(null)}>{t('cancel')}</button>
        </form>}
        <Disclosure open={userThemes.length > 0}>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8, padding: '0 16px 14px' }}>
            {userThemes.map(u => {
              const active = th.preset === u.id && ['off', 'hyperglass'].includes(windowEffect);
              return <ThemeTile key={u.id} label={u.name} settings={previewTheme(u, active)}
                coverUrl={currentTrack?.coverUrl} coverAccent={coverAccent} winAccent={winAccent}
                active={active} deleteTitle={t('theme_delete')}
                renameTitle={t('theme_rename')} onRename={() => setThemeEditor({ id:u.id, name:u.name })}
                onClick={() => applyTheme(u)} onDelete={() => setUserThemes(list => list.filter(x => x.id !== u.id))}/>;
            })}
          </div>
        </Disclosure>
        {/* Нижний ряд навыков. «Удиви меня» собирает тему из новых цветов и
            заодно снимает метку пресета: получившееся ни с чем не совпадёт,
            и подсветка осталась бы на чужой карточке. */}
        <div style={{
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10,
          padding: '11px 16px', borderTop: `1px solid ${SN.line}`,
        }}>
          <span style={{ fontSize: 'var(--fs-xs)', color: SN.faint }}>
            {currentPreset ? t(currentPreset.label) : userThemes.find(p => p.id === th.preset)?.name ?? t('theme_mine')}
          </span>
          <div style={{ display: 'flex', gap: 7 }}>
            <Btn tone="accent" onClick={() => {
              /* фон тёмный и в тон акценту: тот же оттенок, светлота убита.
                 Иначе случайный светлый фон выбивал бы белый текст интерфейса,
                 который написан фиксированными белыми прозрачностями */
              setTh({
                accent: randomVividHex(), accent2: randomVividHex(),
                bgColor: randomDeepHex(), bgColor2: randomDeepHex(),
                bgAngle: Math.round(Math.random() * 360),
                radius: [0, 8, 12, 16, 20, 26][Math.floor(Math.random() * 6)],
              });
            }}>{t('theme_random')}</Btn>
            <Btn onClick={() => applyTheme(THEME_PRESETS[0])}>{t('theme_reset')}</Btn>
          </div>
        </div>
      </Card>

      <Card title={t('appearance_accent')}>
        <div style={{ padding: '14px 16px 0', fontSize: 'var(--fs-xs)', color: SN.dim, lineHeight: 1.45 }}>
          {t('accent_sub')}
        </div>
        <Disclosure open={materialOn}>
          <div style={{
            display:'flex', gap:8, margin:'12px 16px 0', padding:'8px 11px',
            borderRadius:9, background:'rgba(255,255,255,0.028)',
            fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.34)', lineHeight:1.45,
          }}>
            <div style={{
              width:6, height:6, borderRadius:'50%', marginTop:5, flexShrink:0,
              background:'var(--accent)', opacity:0.7,
            }}/>
            <div>{t('mica_accent_lock')}</div>
          </div>
        </Disclosure>
        {(() => {
          const mode = settings.accentMode || 'color';
          const segIcon = paths => (
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">{paths}</svg>
          );
          const SEGS = [
            ['off',   t('accent_seg_off'),   segIcon(<><path d="M12 3v9"/><path d="M18.4 6.6a9 9 0 1 1-12.8 0"/></>)],
            ['color', t('accent_seg_color'), segIcon(<path d="M12 2.7s6.3 6.8 6.3 11.1a6.3 6.3 0 1 1-12.6 0C5.7 9.5 12 2.7 12 2.7z"/>)],
            ['cover', t('accent_cover'),     segIcon(<><rect x="3" y="4" width="18" height="16" rx="3"/><circle cx="8.5" cy="9.5" r="1.6"/><path d="m21 16-5-5-4.5 4.5"/></>)],
          ];
          return (
            <>
              {/* сегмент Выкл | Цвет | От обложки. Тот же Segment, что у
                  таймстампа discord и у языка: раньше сегменты, чипсы и
                  кнопки языка были тремя разными контролами с разными
                  радиусами и отступами. Пилл ездит по layoutId и переезжает
                  между опциями, `stretch` растягивает их на ширину колонки. */}
              <div style={{ padding:'14px 16px 0' }}>
                <Segmented stretch id="accentSegPill" value={mode} disabled={materialOn}
                  onChange={id => onSettings(s => ({ ...s, accentMode: id }))}
                  options={SEGS.map(([v, label, icon]) => ({ v, label, icon }))}/>
              </div>
              {/* Режимы остаются смонтированными: открытие и закрытие
                  продолжаются от текущего кадра даже при быстрых кликах. */}
              <div style={{ padding: '16px 16px 0' }}>
                <Disclosure open={mode === 'color'}>
                  <div style={{ display: 'flex', gap: 14 }}>
                    <ColorPad hex={th.accent} onChange={hex => setTh({ accent: hex })}/>
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <ColorField value={th.accent} onChange={hex => setTh({ accent: hexOr(hex, th.accent) })}/>
                      <div style={{ marginTop: 9 }}>
                        <Btn tone="quiet" onClick={() => setTh({ accent: randomVividHex() })}>
                          {t('accent_random')}
                        </Btn>
                      </div>
                      {/* Второй цвет. Дергает не весь интерфейс, а одну
                          полосу у верхнего края окна — и именно поэтому
                          включается одиноким кубиком, а не сегментом режима */}
                      <div style={{
                        marginTop: 13, display: 'flex', alignItems: 'center',
                        justifyContent: 'space-between', gap: 10,
                      }}>
                        <span style={{ fontSize: 'var(--fs-xs)', color: SN.mid }}>{t('accent_second')}</span>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 7 }}>
                          <Switch label={t('accent_second')} on={th.accentGrad}
                            onChange={value => setTh({ accentGrad: value })}/>
                          {/* Пикер показываем только когда второй цвет реально
                              на что-то влияет: выключенный кубик с полем рядом
                              читался как «уже задано», но не влияло ни на что */}
                           <Disclosure inline open={th.accentGrad} style={{ marginLeft: th.accentGrad ? 0 : -7 }}>
                             <ColorField value={th.accent2} onChange={hex => setTh({ accent2: hexOr(hex, th.accent2) })}/>
                           </Disclosure>
                        </div>
                      </div>
                    </div>
                  </div>
                </Disclosure>
                {/* Пять образцов остались как шорткаты: свой цвет теперь
                    можно задать чем угодно, а эти — то, что хочется достать в
                    одно нажатие. Набор цветов теперь в THEME_PRESETS и
                    ACCENT_PRESETS, а список подписей — тут единственный. */}
                <Disclosure open={mode === 'color'}>
                  <div style={{ marginTop: 14 }}>
                    <div style={{
                      fontSize: 'var(--fs-eyebrow)', letterSpacing: '0.1em',
                      textTransform: 'uppercase', color: SN.faint, marginBottom: 8,
                    }}>{t('accent_quick')}</div>
                    <div style={{ display: 'flex', gap: 8 }}>
                      {[
                        ['default',  t('accent_default')],
                        ['lavender', t('accent_lavender')],
                        ['mint',     t('accent_mint')],
                        ['rose',     t('accent_rose')],
                        ['amber',    t('accent_amber')],
                      ].map(([key, label]) => {
                        const c = ACCENT_PRESETS[key];
                        const hex = rgbToHex(c.r, c.g, c.b);
                        /* активен тот, с которым в themes.accent совпадает
                           ЦВЕТ, а не запись пресета: иначе подсветка слетела
                           бы с кнопки при любой ручной правке цвета */
                        const active = th.accent.toLowerCase() === hex;
                        return (
                          <div key={key} role="button" aria-label={label} data-motion-spatial=""
                            onClick={() => setTh({ accent: hex })}
                            style={{
                              width: 26, height: 26, borderRadius: '50%', cursor: 'pointer', flexShrink: 0,
                              background: hex,
                              display:'grid', placeItems:'center',
                              transition: 'transform 0.18s ease',
                            }}
                            onPointerEnter={e => { if (!active && !reduced && isFineHover(e)) e.currentTarget.style.transform = 'scale(1.12)'; }}
                            onPointerLeave={e => { e.currentTarget.style.transform = 'none'; }}
                          >
                            {active && <svg width="14" height="14" viewBox="0 0 16 16" aria-hidden="true">
                              <path d="m3.5 8 3 3 6-6" fill="none" stroke="#18181e" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                            </svg>}
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </Disclosure>
                {/* «От обложки» и «Выкл» раньше показывали карточку с
                    заголовком, который просто повторял уже выбранный
                    сегмент. Осталось по одной строке: живой образец цвета
                    либо объяснение, что именно выключено. */}
                <Disclosure open={mode === 'cover'}>
                  <div style={{ display:'flex', alignItems:'center', gap:11 }}>
                    <div style={{
                      width:26, height:26, borderRadius:8, flexShrink:0,
                      background:'conic-gradient(from 0deg, #ff8fb1, #ffb164, #ffeb6b, #82dcc3, #9b7dff, #ff8fb1)',
                      boxShadow:`0 0 16px rgba(${appAccent.r},${appAccent.g},${appAccent.b},0.45)`,
                      transition:'box-shadow 0.4s',
                    }}/>
                    <div style={{ fontSize:'var(--fs-xs)', color: SN.dim, lineHeight:1.45 }}>
                      {t('accent_cover_sub')}
                    </div>
                  </div>
                </Disclosure>
                <Disclosure open={mode === 'off'}>
                  <div style={{ fontSize:'var(--fs-xs)', color: SN.dim, lineHeight:1.45 }}>
                    {t('accent_off_sub')}
                  </div>
                </Disclosure>
              </div>
            </>
          );
        })()}

        {/* Тумблер пятна за обложкой — в этой же карточке, а не в «Интерфейсе».
            Полноширинная строка: он отделяет блок выбора режима от края
            карточки, а не висит на общей подложке с палитрой. */}
        <Row label={t('art_glow')} sub={t('art_glow_sub')} last
          dim={settings.accentMode === 'off'}>
          <Switch label={t('art_glow')} on={!!settings.ambientGlow} disabled={settings.accentMode === 'off'}
            onChange={v => set('ambientGlow', v)}/>
        </Row>
      </Card>

      <div ref={acrylicTargetRef} className="settings-crossfade-target" tabIndex={-1}
        role="group" aria-label={t('window_material')}>
      <Card title={t('window_material')}>
        <div className="settings-target-highlight" aria-hidden="true"/>
        <Row label={t('window_effect')} wrap last={!['acrylic', 'hyperglass'].includes(windowEffect)}>
          <Segmented label={t('window_effect')} value={windowEffect}
            options={[
              { v:'off', label:t('window_effect_off') },
              { v:'acrylic', label:t('window_effect_acrylic') },
              { v:'mica', label:t('window_effect_mica') },
              { v:'hyperglass', label:t('window_effect_hyperglass') },
            ]}
            onChange={value => onSettings(s => ({
              ...s, windowEffect:value, accentMode:value === 'off' ? s.accentMode : 'off',
            }))}/>
        </Row>
        <Disclosure open={windowEffect === 'acrylic'}>
          <MiniSlider label={t('window_transparency')} value={acrylicTransparencyOf(settings)} min={0} max={MAX_ACRYLIC_TRANSPARENCY}
            display={`${acrylicTransparencyOf(settings)}%`} onChange={v => set('acrylicTransparency', v)}/>
        </Disclosure>
        <Disclosure open={windowEffect === 'hyperglass'}>
          <MiniSlider label={t('hyperglass_frost')} value={hyperglassFrostOf(settings)} min={0} max={100}
            display={`${hyperglassFrostOf(settings)}%`} onChange={v => set('hyperglassFrost', v)}/>
          <MiniSlider label={t('hyperglass_tint')} value={hyperglassTintOf(settings)} min={0} max={100}
            display={`${hyperglassTintOf(settings)}%`} onChange={v => set('hyperglassTint', v)}/>
        </Disclosure>
      </Card>
      </div>

      <Card title={t('card_bg')}>
        <div style={{ padding: '13px 16px 12px', fontSize: 'var(--fs-xs)', color: SN.dim, lineHeight: 1.45 }}>
          {materialOn ? t('bg_sub_mica')
            : th.bgMode === 'cover' ? t('bg_sub_cover')
            : th.bgMode === 'default' ? t('bg_sub_default') : t('bg_sub_custom')}
        </div>
        <div style={{ padding: '0 16px 14px' }}>
          <Segmented stretch id="bgSegPill" value={materialOn ? 'default' : th.bgMode} disabled={materialOn}
            onChange={v => setTh({ bgMode: v })}
            options={[
              { v: 'default',  label: t('bg_seg_default') },
              { v: 'color',    label: t('bg_seg_color') },
              { v: 'gradient', label: t('bg_seg_gradient') },
              { v: 'cover',    label: t('bg_seg_cover') },
            ]}/>
        </div>
        {/* Режим «под обложку» без живого акцента бессмысленен: фон
            считается от --accent-rgb, а при фиксированном цвете он был бы
            просто одноцветной подложкой. Поэтому включая его, мы включаем
            и акцент от обложки — обратно выбор акцента пользователь
            делает сам, а фон просто перестанет за ним следовать. */}
        <Disclosure open={th.bgMode === 'cover' && settings.accentMode !== 'cover'}>
          <div style={{ padding: '0 16px 14px' }}>
            <Btn onClick={() => onSettings(s => ({ ...s, accentMode: 'cover' }))}>
              {t('bg_cover_turn_on')}
            </Btn>
          </div>
        </Disclosure>
        {/* Поля каждого режима. Базовый цвет у «цвета» и «градиента» общий:
            у градиента он же один из его концов. */}
        <Disclosure open={!materialOn && ['color', 'gradient'].includes(th.bgMode)}>
          <ThRow label={t('bg_from')}>
            <ColorField value={th.bgColor} onChange={hex => setTh({ bgColor: hexOr(hex, th.bgColor) })}/>
          </ThRow>
        </Disclosure>
        <Disclosure open={!materialOn && th.bgMode === 'gradient'}>
          <ThRow label={t('bg_to')}>
            <ColorField value={th.bgColor2} onChange={hex => setTh({ bgColor2: hexOr(hex, th.bgColor2) })}/>
          </ThRow>
          <div style={{ padding: '4px 16px 14px' }}>
            <MiniSlider label={t('bg_angle')} value={th.bgAngle} min={0} max={360} step={1}
              display={`${th.bgAngle}°`} onChange={v => setTh({ bgAngle: v })}/>
          </div>
        </Disclosure>
      </Card>

      <Card title={t('card_look')}>
        <MiniSlider label={t('ui_radius')} value={th.radius} min={0} max={28} step={1}
          display={`${th.radius}px`} onChange={v => setTh({ radius: v })}/>
        <div style={{ padding: '0 16px 11px', fontSize: 'var(--fs-xs)', color: SN.dim, lineHeight: 1.45 }}>
          {t('ui_radius_sub')}
        </div>
      </Card>

    </>) : appearanceSection === 'covers' ? (<>
      <Card title={t('player_cover_mode')}>
        <div style={{ padding:'14px 16px' }}>
          <Segmented label={t('player_cover_mode')} value={settings.playerCoverMode === 'full' ? 'full' : 'square'}
            onChange={value => set('playerCoverMode', value)}
            options={[
              { v:'square', label:t('player_cover_square') },
              { v:'full', label:t('player_cover_full') },
            ]}/>
        </div>
      </Card>
      {/* Тонировка использует один цвет для всех обложек приложения. */}
      <Card title={t('cover_recolor')}>
        <div style={{ padding: '14px 16px 0' }}>
          <Segmented stretch id="coverTintPill" label={t('cover_recolor')} value={tintMode}
            onChange={v => set('coverTintMode', v)}
            options={[
              { v: 'off', label: t('cover_recolor_none') },
              { v: 'cover', label: t('cover_tint_by_cover') },
              { v: 'accent', label: t('cover_tint_by_accent') },
              { v: 'color', label: t('cover_tint_by_color') },
            ]}/>
          <p style={{ marginTop:8, paddingBottom:10, color:SN.mid, fontSize:'var(--fs-sm)' }}>{t(`cover_recolor_${tintMode}_desc`)}</p>
        </div>
        <Disclosure open={tintMode === 'color'}>
          <div style={{ padding: '14px 16px 0', display: 'flex', gap: 14, alignItems: 'flex-start' }}>
            <ColorPad hex={tintColor} onChange={hex => set('coverTintColor', hex)}/>
            <div style={{ flex: 1, minWidth: 0 }}>
              <ColorField value={tintColor} onChange={hex => set('coverTintColor', hexOr(hex, tintColor))}/>
            </div>
          </div>
        </Disclosure>
        {tintMode !== 'off' && <MiniSlider label={t('cover_tint')} value={settings.coverTint ?? 0} min={0} max={1} step={0.02}
          display={settings.coverTint > 0 ? `${Math.round(settings.coverTint * 100)}%` : t('cover_tint_off')}
          onChange={v => set('coverTint', v)}/>}
        <div className="settings-cover-preview">
          <AlbumArt track={currentTrack} radius={12} instant={reduced}/>
          <div className="settings-cover-preview-caption">
            <div>{t('cover_preview')}</div>
            <span>{currentTrack?.coverUrl ? currentTrack.title : t('cover_preview_empty')}</span>
          </div>
        </div>
      </Card>
      <Card title={t('cover_effect')}>
        <Row label={t('window_effect')} wrap last={!coverAcrylic}>
          <Segmented label={t('cover_effect')} value={coverAcrylic ? 'acrylic' : 'off'}
            options={[
              { v:'off', label:t('window_effect_off') },
              { v:'acrylic', label:t('window_effect_acrylic') },
            ]}
            onChange={value => onSettings(s => ({ ...s, coverEffect:value }))}/>
        </Row>
        <Disclosure open={coverAcrylic}>
          <MiniSlider label={t('window_transparency')} value={coverTransparencyOf(settings)} min={0} max={MAX_ACRYLIC_TRANSPARENCY}
            display={`${coverTransparencyOf(settings)}%`} onChange={v => onSettings(s => ({ ...s, coverTransparency:v }))}/>
        </Disclosure>
      </Card>

    </>) : (<>
      {/* Элементы интерфейса. Не «спрятать всё», а конкретный хром, без
          которого приложение остаётся рабочим: источник переключается в
          «Библиотеке», громкость живёт в микшере Windows, подпись и чипсы —
          чистое оформление. Обратная связь мгновенная: шапка видна и отсюда,
          так что спрятанный переключатель исчезает прямо на глазах. */}
      <Card title={t('player_appearance')}>
        <Row label={t('player_layout')} wrap>
          <Segmented label={t('player_layout')} value={playerLayoutOf(settings)}
            onChange={value => set('playerLayout', value)}
            options={[
              { v:'v1', label:t('player_layout_v1') },
              { v:'v2', label:t('player_layout_v2') },
            ]}/>
        </Row>
        <Row label={t('progress_bar_style')} wrap last>
          <Segmented label={t('progress_bar_style')} value={settings.progressBarStyle}
            onChange={value => set('progressBarStyle', value)}
            options={[
              { v:'classic', label:t('progress_bar_classic') },
              { v:'waveform', label:t('progress_bar_waveform') },
              { v:'live', label:t('progress_bar_signal') },
            ]}/>
        </Row>
      </Card>
      <Card title={t('panel_placement')}>
        <LyricsPlacementRow describe placement={settings.lyricsPlacement} onChange={value => set('lyricsPlacement', value)}/>
        {['eq', 'party'].map(kind => {
          const key = kind === 'eq' ? 'fxPlacement' : `${kind}Placement`;
          const value = settings[key] === 'window' ? 'window' : 'sidebar';
          const label = t(`placement_${kind}`);
          const options = [
            { v:'sidebar', label:t(kind === 'party' ? 'party_placement_inline' : 'placement_tracks') },
            { v:'window', label:t('placement_window') },
          ];
          const detail = value === 'window' ? 'external_panel_sub'
            : kind === 'eq' ? 'eq_placement_sidebar_sub' : `${kind}_placement_inline_sub`;
          return <Row key={key} label={label} sub={t(detail)} wrap last={kind === 'party'}>
            <Segmented label={label} value={value} onChange={next => set(key, next)} options={options}/>
          </Row>;
        })}
      </Card>
      <Card title={t('card_ui')}>
        <Row label={t('auto_hide_topbar')}>
          <Switch on={settings.autoHideTopbar !== false} onChange={v => set('autoHideTopbar', v)} label={t('auto_hide_topbar')}/>
        </Row>
        <Row label={t('ui_hide_mini_player')} sub={t('ui_hide_mini_player_sub')}>
          <Switch on={!uiHidden.miniPlayer} onChange={v => setHidden('miniPlayer', !v)} label={t('ui_hide_mini_player')}/>
        </Row>
        {['history', 'playlists', 'party'].map(key => {
          const label = t(`ui_show_${key}`);
          return <Row key={key} label={label} last={key === 'party' && !anyHidden}>
            <Switch on={!uiHidden[key]} onChange={v => setHidden(key, !v)} label={label}/>
          </Row>;
        })}
        <Disclosure open={anyHidden}>
          <div style={{ padding: '2px 16px 14px' }}>
            <Btn onClick={() => setHidden(null)}>{t('ui_show_all')}</Btn>
          </div>
        </Disclosure>
      </Card>
      <Card>
        <Row label={t('interface_font')} wrap>
          <select className="settings-font-select" aria-label={t('interface_font')} value={fontSelection}
            disabled={fontImport === 'loading'} onChange={event => {
              setFontImport('idle');
              set('interfaceFont', event.target.value);
            }}>
            {INTERFACE_FONTS.map(name => <option key={name} value={name}>{name}</option>)}
            {settings.customInterfaceFont && <option value="custom">
              {settings.customInterfaceFont.name || t('interface_font_custom')}
            </option>}
          </select>
          <input ref={fontInput} type="file" accept=".ttf" hidden onChange={chooseFont}/>
          <Btn disabled={fontImport === 'loading'} onClick={() => fontInput.current?.click()}>
            {t(fontImport === 'loading' ? 'interface_font_loading' : 'interface_font_import')}
          </Btn>
        </Row>
        {fontImport === 'error' && <p className="settings-font-error" role="alert">{t('interface_font_error')}</p>}
        <MiniSlider label={t('interface_font_size')} value={interfaceFontSize(settings.interfaceFontSize)}
          min={INTERFACE_FONT_SIZE.min} max={INTERFACE_FONT_SIZE.max}
          display={`${interfaceFontSize(settings.interfaceFontSize)}%`}
          onChange={value => set('interfaceFontSize', interfaceFontSize(value))}/>
      </Card>

    </>),
    /* секция discord вынесена из оформления: это интеграция, а не вид */
    discord: (
      <Card>
        <Row label={t('discord_rpc')} sub={t('discord_rpc_sub')} lead last={!settings.discordRpc}>
          <Switch label={t('discord_rpc')} on={!!settings.discordRpc} onChange={v => set('discordRpc', v)}/>
        </Row>
        <Disclosure open={settings.discordRpc}>
        <div>
          {/* статус подключения. без него «RPC включён, но ничего не видно»
             и «Discord не запущен» выглядят одинаково — а это разные вещи,
             и чинить их надо по-разному (перезапустить клиент vs ждать) */}
          {(() => {
            const map = {
              connected:   { c:'#4ade80', t:t('discord_st_connected')   },
              connecting:  { c:'#fbbf24', t:t('discord_st_connecting')  },
              disconnected:{ c:'#fbbf24', t:t('discord_st_lost')        },
              off:         { c:'rgba(255,255,255,0.25)', t:t('discord_st_off') },
            }[discordStatus] || { c:'rgba(255,255,255,0.25)', t:t('discord_st_off') };
            const live = discordStatus === 'connected';
            return (
              <div style={{
                display:'flex', alignItems:'center', gap:9, padding:'11px 16px',
              }}>
                <div style={{
                  width:6, height:6, borderRadius:'50%', background:map.c, flexShrink:0,
                  boxShadow: live ? '0 0 0 3px rgba(74,222,128,0.14)' : 'none',
                  transition:'background-color 160ms ease, box-shadow 160ms ease',
                }}/>
                <div style={{ fontSize:'var(--fs-xs)', color: live ? SN.mid : SN.dim }}>{map.t}</div>
              </div>
            );
          })()}
          <Row label={t('discord_timestamp')}>
            <Segmented id="segDiscordTs" value={settings.discordTimestamp||'progress'}
              onChange={v => set('discordTimestamp', v)}
              options={[
                { v:'progress', label:t('discord_ts_progress') },
                { v:'elapsed',  label:t('discord_ts_elapsed') },
                { v:'none',     label:t('discord_ts_none') },
              ]}/>
          </Row>
          <Row label={t('discord_on_pause')}>
            <Segmented id="segDiscordPause" value={settings.discordPause||'show'}
              onChange={v => set('discordPause', v)}
              options={[
                { v:'show', label:t('discord_pause_show') },
                { v:'hide', label:t('discord_pause_hide') },
              ]}/>
          </Row>
          <Row label={t('discord_cover')} sub={t('discord_cover_sub')} last>
            <Switch on={!!settings.discordCover} onChange={v => set('discordCover', v)} label={t('discord_cover')}/>
          </Row>
        </div>
        </Disclosure>
      </Card>
    ),
    system: (<>
      <Card title={t('card_language')}>
        {/* без пояснения: подпись «Язык» и пояснение «Язык элементов управления»
           говорили одно и то же двумя строками */}
        <Row label={t('language_label')} last>
          <Segmented id="segLang" value={settings.language||'RU'}
            onChange={v => set('language', v)}
            options={[{ v:'RU', label:'RU' }, { v:'EN', label:'EN' }]}/>
        </Row>
      </Card>
      <Card title={t('card_startup')}>
        <Row label={t('start_windows')}>
          <Switch on={!!settings.startWithWindows} onChange={v => set('startWithWindows', v)} label={t('start_windows')}/>
        </Row>
        <Row label={t('minimize_tray')} last>
          <Switch on={!!settings.minimizeToTray} onChange={v => set('minimizeToTray', v)} label={t('minimize_tray')}/>
        </Row>
      </Card>
      <Card>
        <Row label={t('reduce_motion')} sub={t('reduce_motion_sub')} last>
          <Switch on={reduceMotion} onChange={setAppReducedMotion} label={t('reduce_motion')}/>
        </Row>
      </Card>
    </>),
    about: (<>
      <Card>
        <div className="settings-about-header">
          <AboutEmblem label={t('about_emblem')} reduced={reduced}/>
          <div className="settings-about-copy">
            <h2 className="settings-about-name">seWer</h2>
            <div className="settings-about-version" style={{ color: SN.mid }}>
              {t('version')} {appUpdate.currentVersion ?? '—'}
            </div>
          </div>
          <div className="settings-about-links">
            <Btn onClick={onOpenWebsite}>{t('website')}</Btn>
            <Btn onClick={onOpenRepository}>GitHub</Btn>
          </div>
        </div>
        {appUpdate.enabled && (
          <Row wrap last label={<span role="status">{t(`update_${updateStatus}`)}{updateStatus === 'available' && ` · ${availableVersion}`}</span>}>
            <button type="button" className="settings-action" data-tone="accent" disabled={updateBusy}
              onClick={availableVersion ? appUpdate.install : () => appUpdate.checkNow(true)}>
              {t(availableVersion ? 'update_install' : 'update_check')}
            </button>
          </Row>
        )}
      </Card>
      <Card>
        <ReleaseHistory currentVersion={appUpdate.currentVersion} language={settings.language || 'RU'}
          title={t('update_history')} installedLabel={t('update_installed_version')} reduced={reduced}/>
      </Card>
    </>),
  };

  return (
    <div className="settings-view" data-surface-style={th.surfaceStyle} style={{
      ...stackRoot(visible, 0.28),
      display:'flex',
      /* Только прозрачность, БЕЗ translateY. Панель — предок `layoutId`-пилла
         сегментов, а framer меряет его бокс через getBoundingClientRect, то
         есть вместе с transform предка. Пока предок едет на translateY, пилл
         перепроецируется и на первом входе в настройки дёргается. Подъём на
         8px того не стоил: эффект давали одни layout-анимации внутри.
         visibility/pointerEvents — из stackRoot: скрытая панель не должна
         ловить клики у видимой вкладки. */
    }}>
      <div className="settings-sidebar">
        <div className="settings-sidebar-title">{t('settings_title')}</div>
        <nav className="settings-nav scroll-thin" aria-label={t('settings_title')}>
          {SECS.map(({ id, label, icon }) => (
            <button type="button" key={id} className="settings-nav-button"
              aria-current={sec === id ? 'page' : undefined} onClick={() => setSec(id)}>
              <span className="settings-nav-icon" aria-hidden="true">
                {icon
                  ? <SettingsNavIcon name={icon}/>
                  : <MotionIcon name="settings/discord" size="var(--settings-nav-icon-size)"/>}
              </span>
              <span className="settings-nav-label">{label}</span>
            </button>
          ))}
        </nav>
      </div>

      {/* правый контент */}
      <div ref={settingsScrollRef} className="scroll-thin" style={{ flex:1, minWidth:0, overflowY:'auto', padding:'34px 36px 40px' }}>
        {/* Заголовок раздела над контентом удалён: он дублировал название
           слева в навигации, и оба менялись синхронно — при переключении
           раздела читались два одинаковых слова подряд.
           Содержимое держим в одной колонке, чтобы подписи легко сканировались. */}
        {sec === 'appearance' && (
          <div className="settings-appearance-switch">
            <Segmented stretch label={t('sec_appearance')} value={appearanceSection} onChange={setAppearanceSection}
              options={[
                { v:'theme', label:t('card_themes') },
                { v:'interface', label:t('appearance_interface') },
                { v:'covers', label:t('card_covers') },
              ]}/>
          </div>
        )}
        <DisclosureLayout key={sec + subsection} reduced={reduced}
          motionKey={[windowEffect, settings.accentMode, th.accentGrad, th.bgMode, tintMode, coverAcrylic,
            anyHidden, settings.discordRpc, crossfadeSettings(settings).seconds > 0,
            !!scAuth, !!settings.musicFolder, userThemes.length,
            cleanLyricsSources(settings.lyricsSources).join(',')].join('|')}
          style={{ maxWidth:580, animation:reduced ? 'none' : 'setIn 0.24s ease' }}>
          {content[sec]}
        </DisclosureLayout>
      </div>
    </div>
  );
}

/* ── SearchTrackRow ──────────────────────────────────────────────────────── */
/* ── skeletons (shimmer) ──────────────────────────────────────────────────── */
/* детерминированный «случайный» размер, чтобы блоки не выглядели копипастой */
const skelW = (i, base, spread) => `${base + (i * 13) % spread}%`;
const skelDelay = i => `${((i * 0.13) % 1.1).toFixed(2)}s`;

function TrackRowSkeleton({ i }) {
  return (
    /* геометрия 1:1 с SearchTrackRow: обложка 44, прослушивания 48, год 32,
       длительность 34, лайк 58. скелетон должен занимать ровно то же место,
       что и содержимое, иначе при подстановке списка вся правая часть
       дёргается */
    <div style={{display:'flex', alignItems:'center', gap:12, padding:'7px 0',
      borderBottom:'1px solid rgba(255,255,255,0.032)'}}>
      <div className="skel" style={{width:44, height:44, borderRadius:8, flexShrink:0, '--skel-delay':skelDelay(i)}}/>
      <div style={{flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:6}}>
        <div className="skel" style={{height:11, borderRadius:4, width:skelW(i, 46, 30), '--skel-delay':skelDelay(i + 3)}}/>
        <div className="skel" style={{height:9,  borderRadius:4, width:skelW(i, 24, 22), '--skel-delay':skelDelay(i + 7)}}/>
      </div>
      <div style={{display:'flex', alignItems:'center', gap:15, flexShrink:0}}>
        <div className="skel" style={{width:48, height:9, borderRadius:4, '--skel-delay':skelDelay(i + 4)}}/>
        <div className="skel" style={{width:32, height:9, borderRadius:4, '--skel-delay':skelDelay(i + 8)}}/>
        <div className="skel" style={{width:34, height:9, borderRadius:4, '--skel-delay':skelDelay(i + 6)}}/>
      </div>
      <div className="skel" style={{width:58, height:13, borderRadius:4, flexShrink:0, '--skel-delay':skelDelay(i + 5)}}/>
    </div>
  );
}

/* скелет строки редактора плейлиста. геометрия 1:1 с реальной строкой
   (обложка 36, gap 12, padding 6+6 → 48px высоты) — иначе при переходе
   skeleton → список высота прыгала бы и всё ниже съезжало.
   на модульном уровне: компонент, объявленный внутри PlaylistEditor,
   пересоздавался бы каждый рендер (см. TrackContextMenu) */
function PlEditorRowSkeleton({ i }) {
  return (
    <div style={{display:'flex', alignItems:'center', gap:12, padding:'6px 8px', height:48}}>
      <div className="skel" style={{width:6, height:14, borderRadius:3, flexShrink:0, '--skel-delay':skelDelay(i + 1)}}/>
      <div className="skel" style={{width:36, height:36, borderRadius:8, flexShrink:0, '--skel-delay':skelDelay(i)}}/>
      <div style={{flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:6}}>
        <div className="skel" style={{height:11, borderRadius:4, width:skelW(i, 44, 32), '--skel-delay':skelDelay(i + 3)}}/>
        <div className="skel" style={{height:9,  borderRadius:4, width:skelW(i, 22, 24), '--skel-delay':skelDelay(i + 7)}}/>
      </div>
      <div className="skel" style={{width:28, height:9, borderRadius:4, flexShrink:0, '--skel-delay':skelDelay(i + 5)}}/>
    </div>
  );
}

/* скелет блока «Лучшее»: та же геометрия, что у SearchTopCard (обложка 76 +
   две строки текста + строка чисел), иначе при подстановке результата всё
   правее обложки дёргалось бы */
function SearchTopSkeleton() {
  return (
    <div style={{
      display:'flex', alignItems:'center', gap:16,
      padding:'10px 14px 10px 10px', borderRadius:16, background:'rgba(255,255,255,0.03)',
    }}>
      <div className="skel" style={{width:76, height:76, borderRadius:12, flexShrink:0, '--skel-delay':skelDelay(2)}}/>
      <div style={{flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:7, justifyContent:'center'}}>
        <div className="skel" style={{height:12, borderRadius:4, width:skelW(2, 42, 26), '--skel-delay':skelDelay(3)}}/>
        <div className="skel" style={{height:9,  borderRadius:4, width:skelW(3, 24, 20), '--skel-delay':skelDelay(6)}}/>
        <div style={{display:'flex', gap:14, marginTop:5}}>
          <div className="skel" style={{height:8, borderRadius:4, width:36}}/>
          <div className="skel" style={{height:8, borderRadius:4, width:24, '--skel-delay':skelDelay(8)}}/>
          <div className="skel" style={{height:8, borderRadius:4, width:28, '--skel-delay':skelDelay(11)}}/>
        </div>
      </div>
      <div className="skel" style={{width:26, height:26, borderRadius:'50%', flexShrink:0, '--skel-delay':skelDelay(13)}}/>
    </div>
  );
}

function SearchArtistSkeleton({ i }) {
  return (
    <div style={{display:'flex', alignItems:'center', gap:12, padding:'9px 12px', minWidth:0}}>
      <div className="skel" style={{width:44, height:44, borderRadius:'50%', flexShrink:0, '--skel-delay':skelDelay(i + 6)}}/>
      <div style={{flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:6}}>
        <div className="skel" style={{height:10, borderRadius:4, width:skelW(i, 48, 26)}}/>
        <div className="skel" style={{height:8, borderRadius:4, width:'36%', '--skel-delay':skelDelay(i + 9)}}/>
      </div>
    </div>
  );
}

function SearchSkeleton() {
  return (
    <div>
      {/* «Лучшее» */}
      <div style={{marginBottom:28}}>
        <div className="skel" style={{height:8, width:46, borderRadius:4, marginBottom:13}}/>
        <SearchTopSkeleton/>
      </div>
      {/* исполнители */}
      <div style={{marginBottom:28}}>
        <div className="skel" style={{height:8, width:58, borderRadius:4, marginBottom:13}}/>
        <div style={{display:'grid', gridTemplateColumns:'repeat(4, minmax(0, 1fr))', gap:6}}>
          {[0,1,2,3].map(i => <SearchArtistSkeleton key={i} i={i}/>)}
        </div>
      </div>
      {/* треки */}
      <div>
        <div className="skel" style={{height:8, width:52, borderRadius:4, marginBottom:13}}/>
        {[0,1,2,3,4].map(i => <TrackRowSkeleton key={i} i={i}/>)}
      </div>
    </div>
  );
}

function HomeGridSkeleton({ coverRadius = '3%' }) {
  return (
    <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(128px, 1fr))', gap:18}}>
      {Array.from({length: 15}, (_, i) => (
        <div key={i} style={{borderRadius:16, overflow:'hidden'}}>
          <div style={{padding:'8px 8px 7px'}}>
            <div className="skel" style={{height:8, borderRadius:4, width:'45%', margin:'0 auto 6px', '--skel-delay':skelDelay(i)}}/>
            <div className="skel" style={{height:9, borderRadius:4, width:'70%', margin:'0 auto', '--skel-delay':skelDelay(i + 4)}}/>
          </div>
          <div className="skel" style={{width:'100%', aspectRatio:'1', borderRadius:`0 0 ${coverRadius} ${coverRadius}`, '--skel-delay':skelDelay(i + 2)}}/>
        </div>
      ))}
    </div>
  );
}

function SearchTrackRow({ track, isLiked, onLike, onClick, onCoverClick, onContextMenu, isLoading, isError, hideDividers, artHidden }) {
  const [hov, setHov] = useState(false);
  const [popKey, setPopKey] = useState(0);
  const lc = fmtCount(track.likesCount);
  const pc = fmtCount(track.playCount);
  const yr = fmtYear(track.releasedAt);
  return (
    <div onPointerEnter={e => { if (isFineHover(e)) setHov(true); }} onPointerLeave={()=>setHov(false)}
      onContextMenu={event => openTrackContext(event, track, onContextMenu)}
      /* Строка ничего не анимирует при появлении: список меняется целиком,
         и плавность делает один общий фейд контейнера (см. ArtistView /
         SearchView). Здесь только дешёвое приглушение недоступного трека —
         opacity, без пересчёта раскладки. */
      style={{
        display:'flex', alignItems:'center', gap:12, padding:'7px 0',
        borderBottom: hideDividers ? 'none' : '1px solid rgba(255,255,255,0.032)',
        overflow:'hidden',
        opacity: isError ? 0.55 : 1,
        transition: 'opacity 0.18s ease',
      }}>
      {/* data-sewer-art — точка старта общего AlbumArt, когда трек
          открывают в плеере из этой строки. */}
      <div data-sewer-art={track.id} onClick={e=>{e.stopPropagation(); if(!isLoading) onCoverClick();}} style={{
        width:44, height:44, borderRadius:8, flexShrink:0,
        background:'#111116', overflow:'hidden', position:'relative',
        cursor: isLoading ? 'default' : 'pointer',
        /* Пока общий AlbumArt летит к плееру, прячем исходную миниатюру,
           чтобы на экране оставалось только одно изображение. */
        opacity: artHidden ? 0 : 1, transition:'opacity 0.14s ease',
      }}>
        <div className="cover-art-layer">
          {track.coverUrl && <img data-cover-image="" src={track.coverUrl} loading="lazy" decoding="async" style={{position:'absolute',inset:0,width:'100%',height:'100%',objectFit:'cover',clipPath:'inset(0 round 8px)',display:'block'}}
            onError={e=>{e.currentTarget.hidden = true}}/>}
          <CoverTint/>
        </div>
        {isLoading
          ? <div style={{position:'absolute',inset:0,background:'rgba(0,0,0,0.55)',display:'flex',alignItems:'center',justifyContent:'center'}}>
              <div style={{width:14,height:14,border:'2px solid rgba(255,255,255,0.15)',borderTopColor:'rgba(255,255,255,0.6)',borderRadius:'50%',animation:'spin 0.75s linear infinite'}}/>
            </div>
          : <div style={{
              position:'absolute', inset:0, background:'rgba(0,0,0,0.5)',
              display:'flex', alignItems:'center', justifyContent:'center',
              opacity: hov ? 1 : 0, transition:'opacity 0.15s',
            }}>
              <svg width="13" height="13" fill="white" viewBox="0 0 24 24" style={{marginLeft:2}}><polygon points="5,3 19,12 5,21"/></svg>
            </div>
        }
      </div>
      {/* title + artist. строки чистим той же чисткой, что и запрос: в
          списке артиста треки приходят сырыми из api-v2, и «(archive)»,
          эмодзи-простыни и #хэштеги читались там как есть */}
      <div style={{flex:1, minWidth:0, cursor:'pointer'}} onClick={onClick}>
        <div style={{fontSize: 'var(--fs-md)', color:'rgba(255,255,255,0.86)', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{squeezeScTitle(track.title) || track.title}</div>
        <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.3)', marginTop:2, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{formatArtistDisplay(tidyScArtist(track.artist))}</div>
      </div>
      {/* ── числа ─────────────────────────────────────────────────────────────
          Четыре колонки фиксированной ширины, дальше — сердце со счётчиком.

          Раньше лайк был пилюлей с заливкой и рамкой, а рядом стояли голые
          цифры. Пилюля была единственным элементом строки с обводкой, и на
          тёмном фоне читалась как кнопка в интерфейсе — при том, что
          лайкнуть трек можно и в самом плеере, и по правому клику. Убрали
          и рамку, и заливку: сердце теперь просто тише проступает при
          наведении, а состояние «лайкнуто» держит цвет акцента.

          Ширины фиксированные не для красоты: без них «1.2K» и «61.2K»
          давали колонке разную длину, и при вертикальной прокрутке счётчики
          прыгали влево-вправо друг относительно друга. Пустые ячейки
          держат заглушку той же ширины — иначе трек без прослушиваний
          сдвинул бы всё, что правее. */}
      <div style={{
        display:'flex', alignItems:'center', gap:15, flexShrink:0,
        opacity: hov ? 1 : 0.82, transition:'opacity 0.18s ease',
      }}>
        {/* прослушивания. при нуле fmtCount отдаёт null, и раньше ячейка
            просто исчезала — теперь иконка и тире остаются на месте,
            приглушённые, чтобы колонка не схлопывалась */}
        <div style={{
          display:'flex', alignItems:'center', justifyContent:'flex-end', gap:5,
          width:48, color:'rgba(255,255,255,0.34)',
        }}>
          <img src="../assets/vosproizvedenie.png" width="9" height="9"
            style={{display:'block', filter:'brightness(0) invert(1)',
              opacity: pc ? 0.55 : 0.22, flexShrink:0}}/>
          <span style={{
            fontSize: 'var(--fs-xs)', fontVariantNumeric:'tabular-nums',
            opacity: pc ? 1 : 0.28,
          }}>{pc || '—'}</span>
        </div>
        {/* год выхода. при отсутствии даты — пусто, а не тире: тире
            читалось бы как «нет данных» о треке, который тут может и не
            быть вовсе (акустика с чужого канала) */}
        <div style={{
          width:32, textAlign:'right', flexShrink:0,
          fontSize: 'var(--fs-xs)', fontVariantNumeric:'tabular-nums',
          color:'rgba(255,255,255,0.3)',
        }}>{yr || ''}</div>
        {/* длительность / недоступен. само слово «недоступен» убрано — в
            колонке шириной 34px оно не влезало */}
        <div style={{
          width:34, textAlign:'right', flexShrink:0,
          fontSize: 'var(--fs-xs)', fontVariantNumeric:'tabular-nums',
          color: isError ? 'rgba(255,80,80,0.7)' : 'rgba(255,255,255,0.34)',
        }}>{isError ? '—' : fmt(track.duration)}</div>
      </div>

      {/* like — сердце и число, без рамки. число прижато вправо, поэтому
          колонка лайков тоже не дёргается при смене разрядности */}
      {onLike && (
        <div onClick={e=>{e.stopPropagation(); if (!isLiked) setPopKey(k=>k+1); onLike();}}
          /* отступы по вертикали — минимальная зона нажатия: сердце 13px
             на тач-экране мелкая цель. по горизонтали место не растёт,
             ширина зафиксирована */
          style={{
            marginLeft:4, flexShrink:0,
            display:'flex', alignItems:'center', gap:6,
            width:58, justifyContent:'flex-end',
            padding:'6px 0', cursor:'pointer',
          }}>
          <div data-motion-spatial="" style={{
            display:'flex', alignItems:'center', justifyContent:'flex-end',
            width: lc ? 38 : 12, flexShrink:0,
            color: isLiked ? 'var(--accent)' : 'rgba(255,255,255,0.3)',
            transform: hov ? 'scale(1.12)' : 'scale(1)',
            transition:'transform 0.16s cubic-bezier(0.34,1.56,0.64,1), color 0.18s ease',
          }}>
            <LikeHeart key={popKey} liked={isLiked} size={13}
              className={popKey ? 'like-pop like-glow' : undefined}/>
          </div>
          <span style={{
            fontSize: 'var(--fs-xs)', fontVariantNumeric:'tabular-nums',
            color: isLiked ? 'rgba(255,255,255,0.72)' : 'rgba(255,255,255,0.28)',
            transition:'color 0.18s ease',
          }}>{lc || '—'}</span>
        </div>
      )}
    </div>
  );
}

/* ── SearchView ──────────────────────────────────────────────────────────── */
/* ── PlaylistCard ─────────────────────────────────────────────────────────── */
/* карточка плейлиста — скелет как у HomeCard: полоска-заголовок (владелец /
   название) + квадратная обложка + hover-оверлей с play. ✎ — только на своих
   плейлистах (SC не даёт редактировать чужие), трек-каунт — бейдж на обложке */
function PlaylistCard({ playlist, onOpen, onEdit }) {
  const reduced = useReducedMotion();
  const [hovered, setHovered] = useState(false);
  const t = useLang();
  const pl_edit_title = t('pl_edit');
  const cover = (
    <>
      <div className="cover-art-layer">
        {playlist.coverUrl
          ? <img data-cover-image="" src={playlist.coverUrl} loading="lazy" decoding="async"
              style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover',
                clipPath:'inset(0 round 0 0 16px 16px)', display:'block'}}
              onError={e => { e.currentTarget.hidden = true; }}/>
          : <img src="../assets/note.png" style={{width:24, height:24, filter:'brightness(0) invert(1)', opacity:0.13}}/>}
        <CoverTint/>
      </div>
      {/* трек-каунт бейдж */}
      <div style={{
        position:'absolute', left:7, bottom:7,
        display:'flex', alignItems:'center', gap:4,
        padding:'3px 8px', borderRadius:999,
        background:'rgba(0,0,0,0.45)', backdropFilter:'blur(4px)', WebkitBackdropFilter:'blur(4px)',
        fontSize: 'var(--fs-eyebrow)', fontWeight:600, color:'rgba(255,255,255,0.8)',
        fontVariantNumeric:'tabular-nums', pointerEvents:'none',
      }}>{playlist.trackCount}</div>
      {/* hover: затемнение + play (оверлей абсолютный на всю обложку, как HomeCard) */}
      <div className="home-card-overlay" style={{
        position:'absolute', inset:0, background:'rgba(0,0,0,0.32)',
        display:'flex', alignItems:'center', justifyContent:'center',
      }}>
        <div className="home-card-play" style={{
          width:46, height:46, borderRadius:'50%',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <svg width="26" height="26" fill="#fff" viewBox="0 0 24 24" style={{marginLeft:2}}><polygon points="6,4 20,12 6,20"/></svg>
        </div>
      </div>
      {playlist.isOwn && (
        <div className="home-card-like" style={{position:'absolute', right:6, bottom:6,
          width:26, height:26, display:'flex', alignItems:'center', justifyContent:'center'}}
          role="button" aria-label={pl_edit_title}
          onClick={e => { e.stopPropagation(); onEdit(playlist); }}>
          {/* ассет чёрный на прозрачном → инвертим в белый, как note.png.
              100x100 → 14px, object-fit:contain чтобы не обрезало наконечник */}
          <img src="../assets/edit.png" alt="" draggable="false"
            style={{width:14, height:14, objectFit:'contain', opacity:0.75,
              filter:'brightness(0) invert(1)', transition:'opacity 0.15s'}}
            onMouseEnter={e => e.currentTarget.style.opacity = '0.95'}
            onMouseLeave={e => e.currentTarget.style.opacity = '0.75'}/>
        </div>
      )}
    </>
  );
  return (
    <motion.div className="home-card" data-motion-spatial=""
      onClick={() => onOpen(playlist)}
      initial={{ opacity: 0, scale: 0.92 }} animate={{ opacity: 1, scale: !reduced && hovered ? 1.03 : 1 }}
      onPointerEnter={event => { if (isFineHover(event)) setHovered(true); }}
      onPointerLeave={() => setHovered(false)}
      exit={{ opacity: 0, scale: 0.88 }}
      transition={{ type:'spring', stiffness: 380, damping: 32, mass: 0.6 }}
      style={{borderRadius:16, cursor:'pointer'}}>
      <div style={{padding:'8px 8px 7px', background:'rgba(255,255,255,0.05)', borderRadius:'16px 16px 0 0'}}>
        <div style={{fontSize: 'var(--fs-xs)', opacity:0.3, overflow:'hidden', textOverflow:'ellipsis',
          whiteSpace:'nowrap', marginBottom:2}}>{playlist.ownerName}</div>
        <div style={{fontSize: 'var(--fs-sm)', fontWeight:500, opacity:0.88, overflow:'hidden',
          textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{playlist.title}</div>
      </div>
      <div style={{width:'100%', aspectRatio:'1', position:'relative', background:'#111116',
        borderRadius:'0 0 16px 16px', display:'flex', alignItems:'center', justifyContent:'center',
        overflow:'hidden'}}>
        {cover}
      </div>
    </motion.div>
  );
}

/* ── PlaylistsView ────────────────────────────────────────────────────────── */
/* вкладка плейлистов: лайкнутые + свои SC-плейлисты, сетка как в home.
   ✎ на карточке / «✎» в чипе сайдбара → редактор; клик → плеер с плейлистом */
function PlaylistsView({ visible, scAuth, playlists, loading, error, creating,
                         onOpen, onEdit, onCreate, onRetry, onLogin }) {
  const t = useLang();
  return (
    <div style={{
      ...stackRoot(visible),
    }}>
      <div className="scroll-thin scroll-home" style={{
        position:'absolute', top:0, left:0, right:10, bottom:0,
        overflowY:'auto', padding:'32px 4px 32px 36px',
      }}>
        {!scAuth ? (
          /* не залогинен — подсказка со входом */
          <div style={{
            display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
            minHeight:'calc(100vh - 180px)', gap:22, textAlign:'center',
          }}>
            <div style={{
              width:72, height:72, borderRadius:20,
              background:'rgba(255,255,255,0.035)',
              display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0,
            }}>
              <img src="../assets/playlists.png" style={{width:32, height:32, display:'block',
                filter:'brightness(0) invert(1)', opacity:0.4}}/>
            </div>
            <div style={{fontSize: 'var(--fs-md)', color:'rgba(255,255,255,0.32)', lineHeight:1.6, maxWidth:340}}>
              {t('pl_login_hint').split('\n').map((l,i) => <span key={i}>{l}{i===0 && <br/>}</span>)}
            </div>
            <button onClick={onLogin} style={{
              display:'flex', alignItems:'center', gap:8,
              background:'rgba(255,85,0,0.1)', border:'none', borderRadius:10,
              padding:'9px 18px', fontSize: 'var(--fs-md)', fontWeight:500,
              color:'rgba(255,130,60,0.85)', cursor:'pointer', fontFamily:'inherit',
              transition:'background 0.15s',
            }}
              onMouseEnter={e => { e.currentTarget.style.background='rgba(255,85,0,0.17)'; }}
              onMouseLeave={e => { e.currentTarget.style.background='rgba(255,85,0,0.1)'; }}>
              <SoundCloudIcon size={14} fill="rgba(255,130,60,0.9)"/>
              {t('login_sc')}
            </button>
          </div>
        ) : (
          <>
            <div style={{display:'flex', alignItems:'center', gap:16, marginBottom:24}}>
              <div style={{fontSize: 'var(--fs-sm)', fontWeight:500, color:'rgba(255,255,255,0.22)',
                letterSpacing:'0.06em', textTransform:'uppercase', flexShrink:0}}>
                {t('nav_playlists')}
              </div>
              {loading && <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.32)'}}>{t('loading_dots')}</div>}
              {!loading && playlists && playlists.length > 0 && (
                <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.16)'}}>{playlists.length}</div>
              )}
              {error && (
                <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,80,60,0.75)', maxWidth:320, lineHeight:1.5, wordBreak:'break-all'}}>
                  {t('load_failed')} — <span style={{cursor:'pointer', textDecoration:'underline'}}
                    onClick={onRetry}>{t('retry')}</span>
                </div>
              )}
              {/* создать плейлист */}
              <div onClick={() => !creating && onCreate()} role="button" aria-label={t('pl_new_title')} style={{
                marginLeft:'auto', width:28, height:28, borderRadius:9, flexShrink:0,
                display:'flex', alignItems:'center', justifyContent:'center',
                color:'rgba(255,255,255,0.35)', cursor:creating ? 'default' : 'pointer',
                background:'rgba(255,255,255,0.045)', transition:'background 0.15s, color 0.15s',
                opacity: creating ? 0.5 : 1,
              }}
                onMouseEnter={e => { if (!creating) { e.currentTarget.style.background='rgba(255,255,255,0.08)'; e.currentTarget.style.color='rgba(255,255,255,0.8)'; } }}
                onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.045)'; e.currentTarget.style.color='rgba(255,255,255,0.35)'; }}>
                {creating
                  ? <div style={{width:11, height:11, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                  : <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>}
              </div>
            </div>
            {loading && (!playlists || playlists.length === 0) ? (
              <HomeGridSkeleton/>
            ) : playlists && playlists.length === 0 && !error ? (
              <div style={{
                display:'flex', alignItems:'center', justifyContent:'center',
                padding:'80px 20px', fontSize: 'var(--fs-md)', color:'rgba(255,255,255,0.32)', textAlign:'center',
              }}>{t('playlists_empty')}</div>
            ) : (
              <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(128px, 1fr))', gap:18}}>
                <AnimatePresence initial={false}>
                  {playlists && playlists.map(pl => (
                    <PlaylistCard key={pl.id} playlist={pl} onOpen={onOpen} onEdit={onEdit}/>
                  ))}
                </AnimatePresence>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

/* ── PlaylistAddRow ───────────────────────────────────────────────────────── */
/* строка-кандидат добавления (поиск/рекомендации редактора): обложка кликабельна —
   превью-прослушивание через основной плеер (как обложки в поиске), справа + / ✓ */
function PlaylistAddRow({ tr, added, onAdd, onPlay, isLoading, isError }) {
  const [hov, setHov] = useState(false);
  return (
    <div style={{
      display:'flex', alignItems:'center', gap:12, padding:'7px 0',
      borderBottom:'1px solid rgba(255,255,255,0.032)',
    }}>
      <div onClick={e => { e.stopPropagation(); if (!isLoading) onPlay(tr); }}
        onMouseEnter={() => setHov(true)} onMouseLeave={() => setHov(false)}
        style={{width:36, height:36, borderRadius:8, flexShrink:0, background:'#111116',
          overflow:'hidden', position:'relative',
          cursor: isLoading ? 'default' : 'pointer',
          outline: isError ? '1px solid rgba(255,80,60,0.55)' : 'none'}}>
        <div className="cover-art-layer">
          {tr.coverUrl
            ? <img data-cover-image="" src={tr.coverUrl} loading="lazy" style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', clipPath:'inset(0 round 8px)', display:'block'}}
                onError={e => { e.currentTarget.hidden = true; }}/>
            : <img src="../assets/note.png" style={{width:10, height:10, filter:'brightness(0) invert(1)', opacity:0.2, position:'absolute', inset:0, margin:'auto'}}/>}
          <CoverTint/>
        </div>
        {isLoading
          ? <div style={{position:'absolute', inset:0, background:'rgba(0,0,0,0.55)', display:'flex', alignItems:'center', justifyContent:'center'}}>
              <div style={{width:12, height:12, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
            </div>
          : <div style={{
              position:'absolute', inset:0,
              background: isError ? 'rgba(120,20,20,0.45)' : 'rgba(0,0,0,0.5)',
              display:'flex', alignItems:'center', justifyContent:'center',
              opacity: (hov || isError) ? 1 : 0, transition:'opacity 0.15s',
            }}>
              {isError
                ? <svg width="11" height="11" fill="none" stroke="rgba(255,120,110,0.95)" strokeWidth="2.4" strokeLinecap="round" viewBox="0 0 24 24"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                : <svg width="11" height="11" fill="white" viewBox="0 0 24 24" style={{marginLeft:1}}><polygon points="6,4 20,12 6,20"/></svg>}
            </div>}
      </div>
      <div style={{flex:1, minWidth:0}}>
        <div style={{fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.85)', fontWeight:500,
          overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{tr.title}</div>
        <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.32)',
          overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{tr.artist}</div>
      </div>
      <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.28)', fontVariantNumeric:'tabular-nums', flexShrink:0}}>
        {fmt(tr.duration)}
      </div>
      <div onClick={() => !added && onAdd(tr)} style={{
        width:26, height:26, borderRadius:8, flexShrink:0,
        display:'flex', alignItems:'center', justifyContent:'center',
        cursor: added ? 'default' : 'pointer',
        color: added ? 'var(--accent)' : 'rgba(255,255,255,0.55)',
        background: added ? 'rgba(255,255,255,0.05)' : 'transparent',
        border: added ? '1px solid rgba(255,255,255,0.06)' : '1px solid rgba(255,255,255,0.08)',
        transition:'background 0.15s, color 0.15s',
      }}
        onMouseEnter={e => { if (!added) e.currentTarget.style.background='rgba(255,255,255,0.08)'; }}
        onMouseLeave={e => { if (!added) e.currentTarget.style.background='transparent'; }}>
        {added
          ? <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>
          : <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><line x1="12" y1="5" x2="12" y2="19"/><line x1="5" y1="12" x2="19" y2="12"/></svg>}
      </div>
    </div>
  );
}

/* ── PlaylistEditor ───────────────────────────────────────────────────────── */
/* полноэкранный редактор своего плейлиста: Reorder-лист треков (drag, delete),
   панель добавления (Поиск / Рекомендации), автосейв в SC через ~1с */
const PlaylistEditor = React.forwardRef(function PlaylistEditor({ visible, playlist, scAuth, onClose, onUpdated, onDelete, fallbackTracks,
                         onPlayTrack, playingTrackId, loadingTrackId, errorTrackId }, ref) {
  const t = useLang();
  const [tracks, setTracks] = useState([]);
  const [loaded, setLoaded]   = useState(false);
  const [status, setStatus]   = useState('idle');   /* idle | saving | saved | error */
  const savedFeedbackRef = useSuccessFeedback(status, 180);
  const [tab, setTab]         = useState('recs');   /* recs | search */
  const addSearchRef          = useRef(null);       /* для focusSearch() сверху */
  const [query, setQuery]     = useState('');
  const [results, setResults] = useState([]);
  const [recs, setRecs]       = useState(null);
  const [recsLoading, setRecsLoading] = useState(false);
  const [searching, setSearching]     = useState(false);
  const debounceRef = useRef(null);
  const queryRef    = useRef('');
  const dirtyRef    = useRef(false);
  const tracksRef   = useRef([]);
  const plObjRef    = useRef(null); /* кэш сырого объекта плейлиста для PUT —
                                       GET один раз за сессию, меньше запросов
                                       (DataDome не любит частые) */
  tracksRef.current = tracks;
  const inList = useMemo(() => new Set(tracks.map(x => x.id)), [tracks]);
  /* название: инлайн-правка в шапке; коммит по Enter/blur → dirty */
  const [titleVal, setTitleVal]       = useState('');
  const [titleEditing, setTitleEditing] = useState(false);
  const titleRef = useRef('');
  titleRef.current = titleVal;
  const commitTitle = () => {
    setTitleEditing(false);
    const v = titleVal.trim().slice(0, 100);
    if (!v || v === (playlist?.title ?? '')) { setTitleVal(playlist?.title ?? ''); return; }
    setTitleVal(v); touch();
  };
  /* выбранная обложка: превью сразу, отправка — при «Сохранить».
     dataUrl — для превью, b64/mime/filename — для multipart PUT */
  const [pendingArt, setPendingArt] = useState(null);
  const [artErr, setArtErr]         = useState(false);
  const pendingArtRef = useRef(null);
  pendingArtRef.current = pendingArt;
  const pickArtwork = async () => {
    const picked = await window.electronAPI.selectImage?.();
    if (!picked?.dataUrl) return;
    const art = await prepareArtwork(picked); /* квадратный jpeg ≤1600px */
    if (!art) return;
    setPendingArt(art);
    touch();
  };

  /* сброс + загрузка полного списка треков при открытии */
  useEffect(() => {
    if (!visible || !playlist || !scAuth) return;
    let cancelled = false;
    setLoaded(false); setStatus('idle'); dirtyRef.current = false;
    setConfirmDel(false); setDeleting(false);
    setExitGuard(false); setGuardSaving(false);
    plObjRef.current = null;
    setTitleVal(playlist?.title ?? ''); setTitleEditing(false);
    setPendingArt(null); setArtErr(false);
    setQuery(''); queryRef.current = ''; setResults([]);
    setRecs(null); setTab('recs');
    (async () => {
      let list = playlist.tracks || [];
      if (list.length < (playlist.trackCount || 0)) {
        const full = await fetchPlaylistTracks(playlist.id, scAuth, t('no_title'));
        if (!cancelled && full.length) list = full;
      }
      if (cancelled) return;
      setTracks(list);
      setLoaded(true);
    })();
    return () => { cancelled = true; };
  }, [visible, playlist?.id, scAuth]);

  /* автосейв: debounce 1с после правки → PUT /playlists/{id}. формат — как у
     сайта (HAR): ПОЛНЫЙ объект плейлиста с tracks = голые id. сырой объект
     берём из кэша (GET один раз за сессию — беречь лимиты DataDome), запасной
     формат — только tracks. после PUT одна сверка порядка, без ретраев */
  /* сохранение вручную (автосейва НЕТ — беречь лимиты DataDome). порядок:
     1) если выбрана обложка — multipart PUT (фолбэк POST) с artwork_data;
        в тело дублируем title+tracks, чтобы ничего не потерялось
     2) JSON PUT как у веб-клиента (HAR): полный объект с tracks = голые id,
        + обновлённый title. после — одна сверка порядка, без ретраев */
  const saveNow = useCallback(async () => {
    if (!scAuth || !playlist) return;
    const snapshot = tracksRef.current;
    setStatus('saving'); setArtErr(false);
    const ids = snapshot.map(x => x.id);
    let newCover;
    let artFailed = false;
    const art = pendingArtRef.current;
    if (art) {
      /* обложка — ОТДЕЛЬНЫЙ json-PUT на .../artwork с base64-строкой
         (формат взят из HAR веб-клиента). не multipart: SC на этом пути
         всегда пытается json.parse и на multipart отвечает 400
         «Unable to parse JSON». urn плейлиста — soundcloud:playlists:{id},
         а не голый id. POST на /playlists/{id} не существует (404) */
      const res = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/playlists/soundcloud:playlists:${playlist.id}/artwork`,
        scAuth.token, scAuth.clientId, 'PUT',
        { image_data: art.b64 }
      );
      if (res.error) {
        console.error('[seWer] playlist artwork (PUT)', res);
        artFailed = true;
        setArtErr(true);          /* обложка не залилась — но треки/название ещё уйдут */
      } else {
        if (res.data?.id) plObjRef.current = res.data;
        const au = res.data?.artwork_url || res.data?.playlist?.artwork_url;
        if (au) newCover = au.replace('-large', '-t500x500');
        setPendingArt(null);
      }
    }
    if (!plObjRef.current) {
      const cur = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/playlists/${playlist.id}`, scAuth.token, scAuth.clientId);
      if (!cur.error && cur.data?.id) plObjRef.current = cur.data;
    }
    const newTitle = (titleRef.current && titleRef.current !== playlist.title) ? titleRef.current : null;
    const attempts = [];
    if (plObjRef.current) {
      attempts.push({ playlist: { ...plObjRef.current,
        ...(newTitle ? { title: newTitle } : {}),
        tracks: ids, track_count: ids.length } });
    }
    attempts.push({ playlist: { ...(newTitle ? { title: newTitle } : {}), tracks: ids } });
    const verify = async () => {
      /* Проверять надо GET /playlists/{id}: он отдаёт плейлист сразу со всеми
         треками. Эндпоинт /playlists/{id}/tracks у soundcloud на этот
         playlist отвечает 404 (проверено curl'ом на живой учётке), и раньше
         проверка на нём всегда падала. Хуже: при ошибке она возвращала
         true, то есть «не смогли проверить» выдавалось за «сохранено» —
         редактор радостно закрывался, ничего не изменив. */
      const check = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/playlists/${playlist.id}`,
        scAuth.token, scAuth.clientId);
      if (check.error) return false;
      const col = check.data?.tracks;
      if (!Array.isArray(col)) return false;
      return col.length === snapshot.length && snapshot.every((x, k) => col[k]?.id === x.id);
    };
    for (let i = 0; i < attempts.length; i++) {
      const res = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/playlists/${playlist.id}`,
        scAuth.token, scAuth.clientId, 'PUT', attempts[i]
      );
      if (res.error) {
        console.error(`[seWer] playlist PUT (формат ${i + 1})`, res);
        continue;
      }
      if (!(await verify())) {
        console.error(`[seWer] playlist PUT: 200, но порядок не применился (формат ${i + 1})`);
        if (i < attempts.length - 1) continue;
        setStatus('error');
        return;
      }
      dirtyRef.current = false;
      /* треки/название сохранены даже если обложка не залилась: показываем
         ошибку обложки с retry, но из редактора выпускаем (dirty снят) */
      setStatus(artFailed ? 'error' : 'saved');
      onUpdated?.(playlist.id, snapshot, { title: newTitle || undefined, coverUrl: newCover });
      return;
    }
    setStatus('error');
  }, [playlist, scAuth, onUpdated]);

  /* правка помечает несохранённость; сохранение — вручную (кнопка в шапке
     или при выходе), никакого автосейва — беречь лимиты анти-бота */
  const touch = () => {
    dirtyRef.current = true;
    setStatus('dirty');
  };

  /* рекомендации: station-эндпоинт по плейлисту → фолбэк station случайного
     трека из плейлиста (⟳ крутит выборку) → фолбэк последние лайкнутые
     (единственный вариант для пустого нового плейлиста) */
  const loadRecs = useCallback(async () => {
    if (!scAuth || !playlist || recsLoading) return;
    setRecsLoading(true);
    const noTitle = t('no_title');
    const mapped = arr => (arr || []).map(x => mapScTrack(x, noTitle));
    let items = [];
    const plRes = await window.electronAPI.scFetch(plRecsUrl(playlist.id), scAuth.token, scAuth.clientId);
    if (!plRes.error) items = mapped(plRes.data?.collection);
    if (items.length === 0 && tracksRef.current.length > 0) {
      const seed = tracksRef.current[Math.floor(Math.random() * tracksRef.current.length)];
      const trRes = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/stations/soundcloud:track-stations:${seed.id}/tracks?limit=50`,
        scAuth.token, scAuth.clientId
      );
      if (!trRes.error) items = mapped(trRes.data?.collection);
    }
    if (items.length === 0 && fallbackTracks && fallbackTracks.length > 0) {
      items = fallbackTracks.slice(0, 30); /* уже в mapScTrack-формате */
    }
    setRecs(items);
    setRecsLoading(false);
  }, [playlist, scAuth, recsLoading, fallbackTracks]);
  useEffect(() => {
    if (visible && tab === 'recs' && recs === null && !recsLoading && playlist && scAuth) loadRecs();
  }, [visible, tab, recs, playlist, scAuth]);

  /* поиск треков для добавления */
  const doSearch = useCallback(async (q) => {
    if (!q.trim() || !scAuth) { setResults([]); setSearching(false); return; }
    setSearching(true);
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(scQueryFor(q))}&limit=20`,
      scAuth.token, scAuth.clientId
    );
    if (queryRef.current !== q) return;
    setResults((res.data?.collection || []).map(x => mapScTrack(x, t('no_title'))));
    setSearching(false);
  }, [scAuth]);
  const handleInput = e => {
    const q = e.target.value;
    setQuery(q); queryRef.current = q;
    clearTimeout(debounceRef.current);
    if (!q.trim()) { setResults([]); return; }
    debounceRef.current = setTimeout(() => doSearch(q), 380);
  };

  const addTrack = tr => {
    if (inList.has(tr.id)) return;
    setTracks(prev => [...prev, tr]);
    touch();
  };
  const removeTrack = id => {
    setTracks(prev => prev.filter(x => x.id !== id));
    touch();
  };
  const close = () => {
    if (dirtyRef.current) { setExitGuard(true); return; } /* предупреждение */
    onClose();
  };
  /* выход с несохранёнными изменениями: сохранить и выйти / не сохранять */
  const [exitGuard, setExitGuard] = useState(false);
  const [guardSaving, setGuardSaving] = useState(false);
  const guardSaveExit = async () => {
    if (guardSaving) return;
    setGuardSaving(true);
    await saveNow();
    setGuardSaving(false);
    if (!dirtyRef.current) { onClose(); return; } /* сохранилось — выходим */
    setExitGuard(false); /* ошибка — остаёмся, статус-пилюля покажет retry */
  };
  React.useImperativeHandle(ref, () => ({
    /* App зовёт это при выходе мышиной кнопкой «назад» / через вкладки */
    requestClose: () => { if (dirtyRef.current) setExitGuard(true); else onClose(); },
    /* ctrl+f должен приезжать сюда: редактор — полноэкранный оверлей, и без
       этого хоткей уводил фокус в невидимый поиск под ним. вкладку
       переключаем явно: иначе фокус уедет в поле, которого ещё нет в dom */
    focusSearch: () => {
      setTab('search');
      requestAnimationFrame(() => addSearchRef.current?.focus());
    },
  }), []);
  /* удаление плейлиста: подтверждение инлайном (🗑 → «удалить? ✓ ✕») */
  const [confirmDel, setConfirmDel] = useState(false);
  const [deleting, setDeleting]   = useState(false);
  const doDelete = async () => {
    if (!playlist || deleting) return;
    setDeleting(true);
    const ok = await onDelete?.(playlist);
    setDeleting(false);
    setConfirmDel(false); /* при неудаче App покажет тост, редактор остаётся */
  };
  /* плюрализация: 1 трек / 2 трека / 5 треков (en — track/tracks) */
  const countLabel = n =>
    (n % 10 === 1 && n % 100 !== 11) ? t('pl_count_1')
    : ([2,3,4].includes(n % 10) && ![12,13,14].includes(n % 100)) ? t('pl_count_2')
    : t('pl_count_5');

  const STATUS = {
    idle:   null,
    dirty:  { text: t('ed_dirty'), color: 'rgba(255,185,90,0.8)' },
    saving: { text: t('ed_saving'), color: 'rgba(255,255,255,0.4)' },
    saved:  { text: t('ed_saved'),  color: 'rgba(255,255,255,0.5)' },
    error:  { text: artErr ? t('ed_art_err') : t('ed_save_err'), color: 'rgba(255,80,60,0.85)', retry: true },
  }[status];

  return (
    <div style={{
      ...stackRoot(visible, 0.18),
      zIndex:60,
      background:'var(--bg)',
    }}>
      <div className="scroll-thin" style={{
        width:'100%', height:'100%', overflowY:'auto',
        padding:'28px 24px 48px',
        display:'flex', justifyContent:'center',
      }}>
        <div style={{width:'100%', maxWidth:560}}>
          {/* шапка — ОДНА строка: [выход] [обложка] [название / N ТРЕКА] [сохранить].
              раньше это были две строки (название отдельно, обложка+счётчик ниже),
              а до того — три зоны в шапке и ~200px до контента. иконка выхода —
              тот же ассет back.png, что в ArtistView; круглый оверлей с blur оттуда
              намеренно не перенесён — он сделан для поверхности-героя, на фоне
              страницы только шумит, здесь тихая иконка без подложки */}
          <div style={{display:'flex', alignItems:'center', gap:14, marginBottom:24}}>
            <div onClick={close} role="button" aria-label={t('back')} style={{
              width:28, height:28, borderRadius:9, flexShrink:0,
              display:'flex', alignItems:'center', justifyContent:'center',
              background:'transparent', cursor:'pointer', transition:'background 0.15s',
            }}
              onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.06)'; }}
              onMouseLeave={e => { e.currentTarget.style.background='transparent'; }}>
              <img src="../assets/back.png" alt="" draggable="false"
                style={{width:15, height:15, objectFit:'contain', opacity:0.55,
                  filter:'brightness(0) invert(1)', transition:'opacity 0.15s'}}
                onMouseEnter={e => e.currentTarget.style.opacity='0.95'}
                onMouseLeave={e => e.currentTarget.style.opacity='0.55'}/>
            </div>
            {/* обложка (клик → выбор файла) — 112px, по схеме пользователя:
                одна строка [выход][обложка][название/счётчик][сохранить].
                высотой строка всё равно меряется по обложке, так что размер
                не съедает контент, а identity-блок читается увереннее */}
            <div onClick={pickArtwork} role="button" aria-label={t('ed_art_pick')} style={{
              width:112, height:112, borderRadius:12, flexShrink:0, position:'relative',
              overflow:'hidden', cursor:'pointer', background:'#111116',
              boxShadow:'0 0 0 1px rgba(255,255,255,0.055)',
            }}>
              <div className="cover-art-layer">
                {pendingArt ? (
                  <img data-cover-image="" src={pendingArt.dataUrl} style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', display:'block'}}/>
                ) : playlist?.coverUrl ? (
                  <img data-cover-image="" src={playlist.coverUrl} style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', display:'block'}}/>
                ) : (
                  <img src="../assets/note.png" style={{position:'absolute', inset:0, margin:'auto', width:22, height:22, filter:'brightness(0) invert(1)', opacity:0.16}}/>
                )}
                <CoverTint/>
              </div>
              <div className="pl-art-hover" style={{
                position:'absolute', inset:0, display:'flex',
                alignItems:'center', justifyContent:'center',
                background:'rgba(8,8,12,0.6)',
                opacity:0, transition:'opacity 0.16s ease',
              }}>
                <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.9)"
                  strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M23 19a2 2 0 0 1-2 2H3a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h4l2-3h6l2 3h4a2 2 0 0 1 2 2z"/>
                  <circle cx="12" cy="13" r="4"/>
                </svg>
              </div>
            </div>
            <div style={{flex:1, minWidth:0}}>
              {titleEditing ? (
                <input
                  autoFocus
                  onFocus={e => e.target.select()}
                  value={titleVal}
                  onChange={e => setTitleVal(e.target.value)}
                  onBlur={commitTitle}
                  onKeyDown={e => {
                    if (e.key === 'Enter') commitTitle();
                    if (e.key === 'Escape') { setTitleVal(playlist?.title ?? ''); setTitleEditing(false); }
                  }}
                  maxLength={100}
                  placeholder={t('ed_title_ph')}
                  style={{
                    width:'100%', background:'none', outline:'none',
                    border:'none', borderBottom:'1.5px solid var(--accent)',
                    padding:'2px 0 6px', color:'rgba(255,255,255,0.92)',
                    fontSize: 'var(--fs-display)', fontWeight:700, letterSpacing:'-0.02em',
                    fontFamily:'inherit',
                  }}/>
              ) : (
                <div className="pl-title-edit" onClick={() => { setTitleVal(playlist?.title ?? ''); setTitleEditing(true); }}
                  style={{display:'flex', alignItems:'center', gap:8, cursor:'text', padding:'2px 0 4px'}}>
                  <span style={{
                    fontSize: 'var(--fs-display)', fontWeight:700, letterSpacing:'-0.02em', color:'rgba(255,255,255,0.92)',
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap', minWidth:0}}>
                    {titleVal || playlist?.title || ''}
                  </span>
                  <svg className="pl-title-pencil" width="13" height="13" viewBox="0 0 24 24" fill="none"
                    stroke="rgba(255,255,255,0.35)" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"
                    style={{flexShrink:0, opacity:0, transition:'opacity 0.15s'}}>
                    <path d="M17 3a2.85 2.83 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5Z"/>
                  </svg>
                </div>
              )}
              {/* счётчик треков под названием, обычным регистром через
                  countLabel (1 трек / 2 трека / 5 треков) — не капсом */}
              <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.32)', marginTop:2, fontVariantNumeric:'tabular-nums'}}>
                {tracks.length} {countLabel(tracks.length)}
                {!loaded && ' · …'}
              </div>
            </div>
            {/* сохранить вручную — появляется только когда есть изменения.
                заливка акцентом, а не рамка: рамка + серая заливка на ховере
                давали грязь, и при accentMode='cover' рамка вообще кричала */}
            {status === 'dirty' && (
              <motion.div data-motion-spatial="" onClick={saveNow}
                initial={{ opacity: 0, scale: 0.94 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ duration: 0.15, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  display:'flex', alignItems:'center', gap:6, flexShrink:0,
                  height:28, padding:'0 13px', borderRadius:8,
                  cursor:'pointer', userSelect:'none',
                  background:'rgba(var(--accent-rgb),0.9)', color:'#0a0a0c',
                  fontSize: 'var(--fs-xs)', fontWeight:600, letterSpacing:'0.01em',
                  transition:'background 0.15s',
                }}
                onMouseEnter={e => e.currentTarget.style.background='var(--accent)'}
                onMouseLeave={e => e.currentTarget.style.background='rgba(var(--accent-rgb),0.9)'}>
                {t('ed_save_btn')}
              </motion.div>
            )}
            {/* при dirty плашку не показываем — состояние уже читается по кнопке */}
            {STATUS && status !== 'dirty' && (
              <div onClick={STATUS.retry ? saveNow : undefined} style={{
                display:'flex', alignItems:'center', gap:6, flexShrink:0,
                fontSize: 'var(--fs-xs)', fontWeight:500, color: STATUS.color,
                cursor: STATUS.retry ? 'pointer' : 'default',
                userSelect:'none',
              }}>
                {status === 'saving' && <div style={{width:9, height:9, border:'1.5px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>}
                <span ref={savedFeedbackRef} role="status">{STATUS.text}</span>
              </div>
            )}
          </div>

          {/* треки: Reorder-лист (drag за строку, ✕ удалить).
              ПОКА loaded=false — скелет на реальную высоту строки, причём
              число строк берётся из trackCount. раньше здесь был просто ноль
              высоты, и когда список наконец приезжал, панель добавления под ним
              прыгала вниз на всю его высоту. рекомендации приходят быстрее
              треков, из-за этого скачок и был таким резким */}
          {!loaded ? (
            <div>
              {Array.from({ length: Math.min(Math.max(playlist?.trackCount ?? 0, 3), 10) })
                .map((_, i) => <PlEditorRowSkeleton key={i} i={i}/>)}
            </div>
          ) : (
          <>
          {tracks.length === 0 && (
            /* empty-state с рамкой и иконкой: раньше был серый текст по центру
               на всю ширину контента — на 500px это выглядело потерянным.
               правило: либо рамка, либо иконка, либо ничего */
            <div style={{
              padding:'32px 24px', borderRadius:14, textAlign:'center',
              border:'1px dashed rgba(255,255,255,0.08)', background:'rgba(255,255,255,0.015)',
            }}>
              <img src="../assets/note.png" alt=""
                style={{width:22, height:22, filter:'brightness(0) invert(1)', opacity:0.18, marginBottom:10}}/>
              <div style={{fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.34)'}}>{t('ed_empty')}</div>
            </div>
          )}
          <Reorder.Group axis="y" values={tracks} onReorder={val => { setTracks(val); touch(); }}
            style={{listStyle:'none', margin:0, padding:0}}>
            {tracks.map(tr => {
              /* активная строка = то, что сейчас играет. это редактор
                 существующего плейлиста, а не абстрактный список: подсветка
                 даёт точку опоры и отличает «играет» от «просто есть» */
              const isPlaying = playingTrackId != null && tr.id === playingTrackId;
              return (
              <Reorder.Item key={tr.id} value={tr}
                whileDrag={{ scale: 1.015, boxShadow: '0 8px 28px rgba(0,0,0,0.45)', background: 'rgba(255,255,255,0.045)', zIndex: 2, borderRadius: 10 }}
                transition={{ type:'spring', stiffness: 500, damping: 40 }}
                style={{
                  display:'flex', alignItems:'center', gap:12, padding:'6px 8px',
                  borderRadius:10, cursor:'grab', userSelect:'none', position:'relative',
                  touchAction:'none',
                  background: isPlaying ? 'rgba(var(--accent-rgb),0.07)' : 'transparent',
                }}>
                {/* drag-хендл */}
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor"
                  style={{flexShrink:0, color: isPlaying ? 'var(--accent)' : 'rgba(255,255,255,0.22)'}}>
                  <circle cx="9" cy="6" r="1.6"/><circle cx="15" cy="6" r="1.6"/>
                  <circle cx="9" cy="12" r="1.6"/><circle cx="15" cy="12" r="1.6"/>
                  <circle cx="9" cy="18" r="1.6"/><circle cx="15" cy="18" r="1.6"/>
                </svg>
                <div style={{width:36, height:36, borderRadius:8, flexShrink:0, background:'#111116',
                  overflow:'hidden', position:'relative', pointerEvents:'none',
                  /* играющий трек обведён акцентом, обложка чуть ярче */
                  boxShadow: isPlaying ? '0 0 0 1.5px rgba(var(--accent-rgb),0.75)' : 'none'}}>
                  <div className="cover-art-layer">
                    {tr.coverUrl
                      ? <img data-cover-image="" src={tr.coverUrl} loading="lazy" style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', clipPath:'inset(0 round 8px)', display:'block', opacity: isPlaying ? 1 : 0.88}}
                          onError={e => { e.currentTarget.hidden = true; }}/>
                      : <img src="../assets/note.png" style={{width:10, height:10, filter:'brightness(0) invert(1)', opacity:0.2, position:'absolute', inset:0, margin:'auto'}}/>}
                    <CoverTint/>
                  </div>
                </div>
                <div style={{flex:1, minWidth:0}}>
                  <div style={{fontSize: 'var(--fs-sm)', color: isPlaying ? 'var(--accent)' : 'rgba(255,255,255,0.85)',
                    fontWeight: isPlaying ? 600 : 500,
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{tr.title}</div>
                  <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.32)',
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{tr.artist}</div>
                </div>
                <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.28)', fontVariantNumeric:'tabular-nums', flexShrink:0}}>
                  {fmt(tr.duration)}
                </div>
                <div onClick={() => removeTrack(tr.id)} role="button" aria-label={t('ed_track_del')} style={{
                  width:26, height:26, borderRadius:8, flexShrink:0,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  color:'rgba(255,255,255,0.25)', cursor:'pointer',
                  transition:'color 0.15s, background 0.15s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.color='rgba(255,255,255,0.7)'; e.currentTarget.style.background='rgba(255,255,255,0.06)'; }}
                  onMouseLeave={e => { e.currentTarget.style.color='rgba(255,255,255,0.25)'; e.currentTarget.style.background='transparent'; }}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
                    <line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/>
                  </svg>
                </div>
              </Reorder.Item>
              );
            })}
          </Reorder.Group>
          </>
          )}

          {/* панель добавления — ОТДЕЛЬНЫЙ ВИЗУАЛЬНЫЙ СЛОЙ.
              раньше: marginTop 26, та же полупрозрачность и хайрлайн, что у
              строк списка → читалась как продолжение списка, и два фокуса на
              экране конкурировали (перетаскиваемый список vs поиск). теперь
              отступ 32 (ритм 8/12/16/24/32), плотная поверхность, своя тень —
              это «инструмент», а не контент */}
          <div style={{
            marginTop:32, borderRadius:16,
            background:'rgba(255,255,255,0.04)',
            border:'1px solid rgba(255,255,255,0.08)',
            padding:16,
            boxShadow:'0 8px 24px rgba(0,0,0,0.24)',
          }}>
            <div style={{display:'flex', alignItems:'center', justifyContent:'space-between', marginBottom:12}}>
              <div style={{fontSize: 'var(--fs-xs)', fontWeight:600, letterSpacing:'0.05em', textTransform:'uppercase',
                color:'rgba(255,255,255,0.35)'}}>
                {t('ed_add')}
              </div>
              <LayoutGroup>
                <div style={{display:'flex', gap:3, padding:3, borderRadius:10, background:'rgba(255,255,255,0.035)'}}>
                  {[['recs', t('ed_add_recs')], ['search', t('ed_add_search')]].map(([id, label]) => {
                    const active = tab === id;
                    return (
                      <div key={id} onClick={() => setTab(id)} style={{
                        position:'relative', padding:'5px 13px', borderRadius:8, cursor:'pointer', userSelect:'none',
                        fontSize: 'var(--fs-xs)', fontWeight: active ? 600 : 500,
                        color: active ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.38)',
                        transition:'color 0.18s ease',
                      }}>
                        <SelectionFill active={active}
                          style={{position:'absolute', inset:0, borderRadius:8, background:'rgba(255,255,255,0.07)'}}/>
                        <span style={{position:'relative'}}>{label}</span>
                      </div>
                    );
                  })}
                </div>
              </LayoutGroup>
            </div>

            {tab === 'search' ? (
              <>
                <div style={{
                  position:'relative',
                  background:'rgba(255,255,255,0.04)', borderRadius:10,
                }}>
                  <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2"
                    viewBox="0 0 24 24" style={{position:'absolute', left:12, top:'50%', translate:'0 -50%', pointerEvents:'none', color:'rgba(255,255,255,0.22)'}}>
                    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                  </svg>
                  <input ref={addSearchRef} value={query} onChange={handleInput}
                    placeholder={t('search_hinted')}
                    style={{width:'100%', background:'none', border:'none', outline:'none',
                      padding:'8px 14px 8px 32px', color:'rgba(255,255,255,0.78)',
                      fontSize: 'var(--fs-sm)', fontFamily:'inherit'}}/>
                </div>
                <div style={{minHeight:40, maxHeight:320, overflowY:'auto', marginTop:6}} className="scroll-thin">
                  {searching && results.length === 0 && (
                    <div style={{display:'flex', justifyContent:'center', padding:'12px 0'}}>
                      <div style={{width:14, height:14, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                    </div>
                  )}
                  {!searching && query.trim() && results.length === 0 && (
                    <div style={{padding:'12px 0', fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.3)', textAlign:'center'}}>{t('not_found')}</div>
                  )}
                  {results.map(tr => (
                    <PlaylistAddRow key={tr.id} tr={tr} added={inList.has(tr.id)} onAdd={addTrack}
                      onPlay={() => onPlayTrack(tr, results)}
                      isLoading={loadingTrackId === tr.id} isError={errorTrackId === tr.id}/>
                  ))}
                </div>
              </>
            ) : (
              /* maxHeight+скролл: список рекомендаций не должен расти без
                 границ — иначе приезд станции снова раздвигает страницу */
              <div style={{minHeight:40, maxHeight:280, overflowY:'auto'}} className="scroll-thin">
                {recsLoading && (
                  <div style={{padding:'12px 0', fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.32)', textAlign:'center', display:'flex', alignItems:'center', justifyContent:'center', gap:8}}>
                    <div style={{width:12, height:12, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                    {t('ed_rec_loading')}
                  </div>
                )}
                {!recsLoading && recs !== null && recs.length === 0 && (
                  <div style={{padding:'12px 0', fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.3)', textAlign:'center'}}>{t('ed_recs_empty')}</div>
                )}
                {!recsLoading && recs !== null && recs.length > 0 && (
                  <>
                    <div style={{display:'flex', justifyContent:'flex-end', marginBottom:2}}>
                      <div onClick={loadRecs} style={{
                        fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.3)', cursor:'pointer',
                        padding:'3px 10px', borderRadius:999, userSelect:'none',
                        border:'1px solid rgba(255,255,255,0.05)', transition:'color 0.15s, border-color 0.15s',
                      }}
                        onMouseEnter={e => { e.currentTarget.style.color='rgba(255,255,255,0.6)'; e.currentTarget.style.borderColor='rgba(255,255,255,0.12)'; }}
                        onMouseLeave={e => { e.currentTarget.style.color='rgba(255,255,255,0.3)'; e.currentTarget.style.borderColor='rgba(255,255,255,0.05)'; }}>
                        ⟳ {t('retry')}
                      </div>
                    </div>
                    {recs.map(tr => (
                      <PlaylistAddRow key={tr.id} tr={tr} added={inList.has(tr.id)} onAdd={addTrack}
                        onPlay={() => onPlayTrack(tr, recs)}
                        isLoading={loadingTrackId === tr.id} isError={errorTrackId === tr.id}/>
                    ))}
                  </>
                )}
              </div>
            )}
          </div>

          {/* удаление плейлиста — внизу, под списком, тихой текстовой кнопкой.
              было в правом верхнем углу в 30px от «Сохранить»: два
              несовместимых намерения рядом, и постоянный розовый hover.
              здесь до него надо дочитать, и он не спорит с сохранением */}
          <div style={{
            marginTop:32, paddingTop:16, display:'flex', justifyContent:'center',
            borderTop:'1px solid rgba(255,255,255,0.055)',
          }}>
            {confirmDel ? (
              <div style={{display:'flex', alignItems:'center', gap:8}}>
                <span style={{fontSize: 'var(--fs-xs)', color:'rgba(255,80,60,0.8)'}}>{t('pl_del_sure')}</span>
                <div onClick={doDelete} role="button" aria-label={t('pl_del')} style={{
                  width:24, height:24, borderRadius:8,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  background:'rgba(255,80,60,0.14)', color:'rgba(255,105,90,0.95)',
                  cursor:deleting ? 'default' : 'pointer',
                }}>
                  {deleting
                    ? <div style={{width:10, height:10, border:'1.5px solid rgba(255,105,90,0.3)', borderTopColor:'rgba(255,105,90,0.9)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                    : <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>}
                </div>
                <div onClick={() => setConfirmDel(false)} style={{
                  width:24, height:24, borderRadius:8,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  background:'rgba(255,255,255,0.05)', color:'rgba(255,255,255,0.5)', cursor:'pointer',
                }}>
                  <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
                </div>
              </div>
            ) : (
              <div onClick={() => setConfirmDel(true)} style={{
                display:'flex', alignItems:'center', gap:6, padding:'6px 10px', borderRadius:8,
                cursor:'pointer', userSelect:'none',
                color:'rgba(255,255,255,0.28)', fontSize: 'var(--fs-xs)',
                transition:'color 0.15s, background 0.15s',
              }}
                onMouseEnter={e => { e.currentTarget.style.color='rgba(255,105,90,0.9)'; e.currentTarget.style.background='rgba(255,80,60,0.07)'; }}
                onMouseLeave={e => { e.currentTarget.style.color='rgba(255,255,255,0.28)'; e.currentTarget.style.background='transparent'; }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <polyline points="3 6 5 6 21 6"/>
                  <path d="M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2"/>
                </svg>
                {t('pl_del')}
              </div>
            )}
          </div>

          {/* запас снизу: панель добавления не должна упираться в край —
              спейсер внутри колонки скроллится гарантированно */}
          <div style={{height:48}}/>
        </div>
      </div>

      {/* выход с несохранёнными изменениями: карточка с вертикальными
          полноразмерными кнопками — русские подписи влезают всегда */}
      <AnimatePresence>
        {exitGuard && visible && (
          <motion.div key="plExitGuard" initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}}
            transition={{duration:0.16}}
            style={{position:'absolute', inset:0, zIndex:10, background:'rgba(4,4,8,0.55)',
              display:'flex', alignItems:'center', justifyContent:'center'}}>
            <motion.div
              initial={{scale:0.97, y:10, opacity:0}}
              animate={{scale:1, y:0, opacity:1}}
              data-motion-spatial=""
              exit={{scale:0.98, y:6, opacity:0, transition:{duration:0.13, ease:[0.22,1,0.36,1]}}}
              transition={{type:'spring', stiffness:420, damping:32, mass:0.7}}
              style={{width:272,
                background:'var(--popup-background)',
                border:'1px solid var(--popup-border, rgba(255,255,255,0.055))', borderRadius:11,
                padding:'16px 12px 12px', transformOrigin:'center',
                boxShadow:'0 16px 44px rgba(0,0,0,0.6), 0 2px 8px rgba(0,0,0,0.32)'}}>
              <div style={{padding:'0 4px'}}>
                <div style={{fontSize: 'var(--fs-eyebrow)', letterSpacing:'0.13em', textTransform:'uppercase',
                  fontWeight:600, color:'rgba(255,255,255,0.26)', marginBottom:7}}>
                  {t('ed_dirty')}
                </div>
                <div style={{fontSize: 'var(--fs-md)', fontWeight:500, letterSpacing:'-0.01em',
                  lineHeight:1.36, color:'rgba(255,255,255,0.84)'}}>
                  {t('ed_unsaved')}
                </div>
                {playlist?.title && (
                  <div style={{fontSize: 'var(--fs-xs)', color:'rgba(255,255,255,0.25)',
                    marginTop:4, overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
                    {playlist.title}
                  </div>
                )}
              </div>
              {/* три ОДИНАКОВЫЕ кнопки: без акцента, без заливок, только хайрлайн.
                  единственный цвет — красный на hover у деструктивного */}
              <div style={{display:'flex', flexDirection:'column', gap:6, marginTop:14}}>
                <div onClick={guardSaveExit} style={{
                  display:'flex', alignItems:'center', justifyContent:'center', gap:7,
                  height:32, borderRadius:9, cursor:guardSaving ? 'default' : 'pointer',
                  background:'transparent', border:'1px solid rgba(255,255,255,0.075)',
                  color:'rgba(255,255,255,0.62)', fontSize: 'var(--fs-sm)', fontWeight:500,
                  userSelect:'none', transition:'background 0.14s, color 0.14s, border-color 0.14s',
                  opacity: guardSaving ? 0.55 : 1,
                }}
                  onMouseEnter={e => { if (!guardSaving) {
                    e.currentTarget.style.background='rgba(255,255,255,0.045)';
                    e.currentTarget.style.borderColor='rgba(255,255,255,0.13)';
                    e.currentTarget.style.color='rgba(255,255,255,0.92)'; } }}
                  onMouseLeave={e => { if (!guardSaving) {
                    e.currentTarget.style.background='transparent';
                    e.currentTarget.style.borderColor='rgba(255,255,255,0.075)';
                    e.currentTarget.style.color='rgba(255,255,255,0.62)'; } }}>
                  {guardSaving
                    ? <div style={{width:11, height:11, border:'1.5px solid rgba(255,255,255,0.6)', borderTopColor:'transparent', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
                    : null}
                  {t('ed_save_exit')}
                </div>
                <div onClick={() => { setExitGuard(false); onClose(); }} style={{
                  display:'flex', alignItems:'center', justifyContent:'center',
                  height:32, borderRadius:9, cursor:'pointer',
                  background:'transparent', border:'1px solid rgba(255,255,255,0.075)',
                  color:'rgba(255,255,255,0.45)', fontSize: 'var(--fs-sm)', fontWeight:500,
                  userSelect:'none', transition:'background 0.14s, color 0.14s, border-color 0.14s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.background='rgba(255,80,60,0.07)';
                                       e.currentTarget.style.borderColor='rgba(255,80,60,0.2)';
                                       e.currentTarget.style.color='rgba(255,130,115,0.95)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background='transparent';
                                       e.currentTarget.style.borderColor='rgba(255,255,255,0.075)';
                                       e.currentTarget.style.color='rgba(255,255,255,0.45)'; }}>
                  {t('ed_discard')}
                </div>
                <div onClick={() => setExitGuard(false)} style={{
                  display:'flex', alignItems:'center', justifyContent:'center',
                  height:32, borderRadius:9, cursor:'pointer',
                  background:'transparent', border:'1px solid rgba(255,255,255,0.075)',
                  color:'rgba(255,255,255,0.32)', fontSize: 'var(--fs-sm)', fontWeight:500,
                  userSelect:'none', transition:'background 0.14s, color 0.14s, border-color 0.14s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.045)';
                                       e.currentTarget.style.borderColor='rgba(255,255,255,0.13)';
                                       e.currentTarget.style.color='rgba(255,255,255,0.8)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background='transparent';
                                       e.currentTarget.style.borderColor='rgba(255,255,255,0.075)';
                                       e.currentTarget.style.color='rgba(255,255,255,0.32)'; }}>
                  {t('cancel')}
                </div>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );
});

/* ── recent searches ─────────────────────────────────────────────────────────
   Живут в localStorage, а не в settings: это не настройка, а личная история
   вкладки, и тащить её в settings.json (который переписывается целиком при
   каждом сохранении) незачем. Ключ читается один раз при монтировании —
   вкладка перерисовывается на каждый кадр лерпа акцента, а список запросов
   за это время не меняется. */
const RECENT_KEY  = 'sewer.search.recent';
const RECENT_MAX  = 6;
function loadRecent() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(x => typeof x === 'string' && x.trim()).slice(0, RECENT_MAX) : [];
  } catch { return []; }
}
function saveRecent(list) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch {}
}

/* ── SearchTopResult ───────────────────────────────────────────────────────
   «Лучшее» — первый результат крупной карточкой над списком. Приём взят с
   главной: тот же hover-оверлей с play (классы .home-card-*), то же сердце
   с пружинным pop, и то же пятно цвета обложки, каким AmbientGlow светит
   в плеере — цвет берём из самой картинки тем же extractAccentColor
   (кэш по url + один кадр 32×32). Без filter:blur — мягкость даёт сам
   градиент, ровно как в ArtistView.

   Смысл не только в украшении: первый результат — самый релевантный, и
   раньше он ничем не отличался от остальных строк, поэтому его приходилось
   искать глазами по первому месту в списке. */
function SearchTopResult({ track, isLiked, onLike, onPlay, onSelect, onContextMenu, isLoading, isError, artHidden, glowOff }) {
  const t = useLang();
  const [popKey, setPopKey] = useState(0);
  const [glow, setGlow] = useState(null);

  useEffect(() => {
    if (!track.coverUrl) { setGlow(null); return; }
    let dead = false;
    extractAccentColor(track.coverUrl).then(c => {
      if (!dead && c) setGlow(`${c.r}, ${c.g}, ${c.b}`);
    });
    return () => { dead = true; };
  }, [track.coverUrl]);

  const pc = fmtCount(track.playCount);
  const yr = fmtYear(track.releasedAt);

  return (
    /* className="home-card" — не для вида, а ради `.home-card:hover
       .home-card-overlay`: оверлей с play и сердце проявляются на карточке
       целиком, ровно как на главной. Сама карточка тут широкая, поэтому
       её фон и рамка заданы инлайном, а не классом. */
    <div className="home-card" onClick={onSelect}
      onContextMenu={event => openTrackContext(event, track, onContextMenu)}
      style={{
        position:'relative', display:'flex', alignItems:'center', gap:18,
        padding:'13px 16px 13px 13px', borderRadius:16, overflow:'hidden', cursor:'pointer',
        background:'rgba(255,255,255,0.045)', border:'1px solid rgba(255,255,255,0.045)',
        transition:'background 0.18s ease, border-color 0.18s ease',
      }}
      onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.075)';
                           e.currentTarget.style.borderColor='rgba(255,255,255,0.08)'; }}
      onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.045)';
                           e.currentTarget.style.borderColor='rgba(255,255,255,0.045)'; }}>
      {/* пятно цвета обложки — прижато к обложке и обрезано карточкой,
          поэтому уезжает наружу ровно настолько, насколько хватает
          скруглённого угла, и не ложится пятном на весь блок.
          glowOff — тот же тумблер, что у AmbientGlow в плеере и у пятна за
          аватаром артиста: выключенные свечения должны гаснуть везде */}
      <div style={{
        position:'absolute', left:-26, top:'-50%', width:180, height:'200%',
        background: glow && !glowOff
          ? `radial-gradient(ellipse closest-side at center, rgba(${glow},0.20) 0%, rgba(${glow},0.08) 48%, transparent 100%)`
          : 'none',
        opacity: glow && !glowOff ? 1 : 0, transition:'opacity 0.5s ease', pointerEvents:'none',
      }}/>
      {/* data-sewer-art — точка старта общей обложки при переходе
          из выдачи в плеер (см. findArtEl и openSearchTrack). */}
      <div data-sewer-art={track.id} onClick={e => { e.stopPropagation(); if (!isLoading) onPlay(); }} style={{
        position:'relative', width:92, height:92, borderRadius:14, flexShrink:0,
        background:'#111116', overflow:'hidden',
        cursor: isLoading ? 'default' : 'pointer',
        opacity: artHidden ? 0 : 1, transition:'opacity 0.14s ease',
      }}>
        <div className="cover-art-layer">
          {track.coverUrl
            ? <img data-cover-image="" src={track.coverUrl} loading="lazy" decoding="async"
                style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', clipPath:'inset(0 round 14px)', display:'block'}}
                onError={e => { e.currentTarget.hidden = true; }}/>
            : <img src="../assets/note.png" alt="" style={{width:24, height:24, filter:'brightness(0) invert(1)', opacity:0.13}}/>}
          <CoverTint/>
        </div>
        <div className="home-card-overlay" style={{
          position:'absolute', inset:0, background:'rgba(0,0,0,0.36)',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <div className="home-card-play" style={{
            width:44, height:44, borderRadius:'50%',
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>
            <svg width="24" height="24" fill="#fff" viewBox="0 0 24 24" style={{marginLeft:2}}><polygon points="6,4 20,12 6,20"/></svg>
          </div>
        </div>
        {isLoading && <div style={{position:'absolute', inset:0, background:'rgba(0,0,0,0.55)',
          display:'flex', alignItems:'center', justifyContent:'center'}}>
          <div style={{width:15, height:15, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
        </div>}
      </div>
      {/* название / исполнитель / числа */}
      <div style={{flex:1, minWidth:0, position:'relative'}}>
        <div style={{fontSize:'var(--fs-lg)', fontWeight:500, color:'rgba(255,255,255,0.9)',
          letterSpacing:'-0.01em', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
          {track.title}
        </div>
        <div style={{fontSize:'var(--fs-sm)', color:'rgba(255,255,255,0.42)', marginTop:3,
          overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
          {formatArtistDisplay(track.artist)}
        </div>
        <div style={{
          display:'flex', alignItems:'center', gap:15, marginTop:9,
          fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.3)', fontVariantNumeric:'tabular-nums',
        }}>
          {pc && <span style={{display:'flex', alignItems:'center', gap:5}}>
            <img src="../assets/vosproizvedenie.png" alt="" width="9" height="9"
              style={{display:'block', filter:'brightness(0) invert(1)', opacity:0.5, flexShrink:0}}/>
            {pc}
          </span>}
          {yr && <span>{yr}</span>}
          <span style={{color: isError ? 'rgba(255,80,80,0.7)' : undefined}}>{isError ? '—' : fmt(track.duration)}</span>
        </div>
      </div>
      {/* сердце — без цифры: у лучшего результата счётчики уже есть слева,
          а второе число читалось бы как «лайков столько-то» про то же самое.
          Видно всегда, а не по наведению, как на карточках главной: здесь
          карточка широкая, и без него вся правая половина пустует. Инлайновый
          opacity перебивает `.home-card-like { opacity:0 }` из стилей. */}
      {onLike && (
        <div onClick={e => { e.stopPropagation(); if (!isLiked) setPopKey(k => k + 1); onLike(); }}
          style={{
            position:'relative', width:36, height:36, flexShrink:0, borderRadius:'50%',
            display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer',
            opacity:1,
            color: isLiked ? 'var(--accent)' : 'rgba(255,255,255,0.36)',
            transition:'color 0.18s ease, background 0.15s ease',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
          <LikeHeart key={popKey} liked={isLiked} size={16}
            className={popKey ? 'like-pop like-glow' : undefined}/>
        </div>
      )}
    </div>
  );
}

/* ── SearchArtistCard ──────────────────────────────────────────────────────
   Исполнитель в результатах. Раньше это была клетка с заливкой И рамкой —
   единственное место на вкладке, где фон и граница стояли одновременно, и на
   общем тёмном фоне четыре такие клетки читались сеткой таблицы.

   Теперь это та же карточка, что на главной, только круглая: аватар сверху,
   имя под ним. Горизонтальный вариант в четырёх колонках не выжил — на
   ~165px на колонку от аватара и подписи оставалось меньше 80px, и имена
   обрезались до «aphex-…», а счётчики подписчиков — до «8 400 00…».
   Вертикальная карточка даёт имени всю ширину колонки. */
function SearchArtistCard({ user, onClick }) {
  const t = useLang();
  return (
    <div onClick={onClick}
      style={{
        display:'flex', flexDirection:'column', alignItems:'center',
        padding:'12px 8px 11px', borderRadius:14, cursor:'pointer', minWidth:0,
        transition:'background 0.16s ease',
      }}
      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
      {user.avatarUrl
        ? <div style={{position:'relative', isolation:'isolate', overflow:'hidden', width:'100%',
            maxWidth:124, aspectRatio:'1', borderRadius:'50%', background:'#111116'}}>
            <img src={user.avatarUrl} alt="" loading="lazy" decoding="async"
              style={{display:'block', width:'100%', height:'100%', objectFit:'cover'}}/>
            <CoverTint/>
          </div>
        : <div style={{width:'100%', maxWidth:124, aspectRatio:'1', borderRadius:'50%', background:'rgba(255,255,255,0.05)',
            display:'flex', alignItems:'center', justifyContent:'center'}}>
            <svg width="26" height="26" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.6" viewBox="0 0 24 24">
              <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
            </svg>
          </div>}
      <div style={{fontSize:'var(--fs-md)', fontWeight:500, color:'rgba(255,255,255,0.84)',
        marginTop:11, maxWidth:'100%', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
        {tidyScArtist(user.username)}
      </div>
      {user.followersCount > 0 && (
        <div style={{fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.3)', marginTop:2,
          maxWidth:'100%', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
          {/* fmtCount, а не toLocaleString: «8.4M» помещается в колонку,
              «8 400 000» — нет, и строка обрезалась на середине числа */}
          {fmtCount(user.followersCount)} {t('followers')}
        </div>
      )}
    </div>
  );
}

const SearchView = React.forwardRef(function SearchView({ visible, scAuth, likedIds, onLike, onPlayTrack, onSelectTrack, onTrackMenu, onResultsLoaded, onArtistClick, loadingTrackId, errorTrackId, hideDividers, heroId, glowOff, onLogin }, ref) {
  const T = useLang();
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [query,   setQuery]   = useState('');
  const [results, setResults] = useState([]);
  const [users,   setUsers]   = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [focused, setFocused] = useState(false);
  const [recent,  setRecent]  = useState(loadRecent);
  const debounceRef  = useRef(null);
  const queryRef     = useRef('');
  const loadingRef   = useRef(false);
  const hasMoreRef   = useRef(false);
  const offsetRef    = useRef(0);
  /* номер последнего запроса выдачи (см. doSearch) */
  const reqSeq       = useRef(0);
  const resultsQueryRef = useRef('');
  const playbackPageRef = useRef(null);
  hasMoreRef.current = hasMore;
  React.useImperativeHandle(ref, () => ({
    focus: () => { inputRef.current?.focus(); inputRef.current?.select(); },
    loadMore: expected => {
      if (expected !== queryRef.current || expected !== resultsQueryRef.current) return;
      return loadResultsPage(expected);
    },
    /* Обложка трека в этом списке — источник полёта в плеер. Ищем только
       ВНУТРИ своей вёрстки, а не по всему экрану: те же data-sewer-art стоят
       на строках экрана артиста и на карточках главной, и общий поиск отдал бы
       элемент из невидимой вкладки. */
    findArt: (id) => listRef.current?.querySelector(`[data-sewer-art="${CSS.escape(String(id))}"]`) || null,
  }));

  const hasResults = results.length > 0 || users.length > 0;
  /* состояние «пусто»: нечего искать, и поле стоит по центру крупным.
     Поле то же самое, что и с результатами — меняются только отступы и
     кегль, одним transition'ом (см. шапку ниже) */
  const idle = !query.trim() && !loading && !hasResults;

  const doSearch = async (q, off = 0) => {
    if (!q.trim() || !scAuth) return;
    const seq = ++reqSeq.current;
    /* в soundcloud уходит очищенный запрос: «lux aeterna (archive)» и
       «✞трек✞» там не находятся — скобок и крестов в индексе нет */
    const sq = scQueryFor(q);
    loadingRef.current = true;
    setLoading(true);
    try {
      const [tracksRes, usersRes] = await Promise.all([
        window.electronAPI.scFetch(
          `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(sq)}&limit=20&offset=${off}`,
          scAuth.token, scAuth.clientId
        ),
        off === 0
          ? window.electronAPI.scFetch(
              `https://api-v2.soundcloud.com/search/users?q=${encodeURIComponent(sq)}&limit=4`,
              scAuth.token, scAuth.clientId
            )
          : Promise.resolve(null),
      ]);
      /* ⚠️ Здесь был `queryRef.current !== q` и `return` — то есть устаревший
         ответ уходил, не погасив `loading`. Пока следующий запрос в пути, это
         незаметно, но если поле к тому моменту уже очистили, спиннер оставался
         крутиться в пустом поле навсегда, а вкладка — в состоянии «идёт
         поиск». Теперь запрос помечен номером: состояние правит только
         последний, а гашение `loading` — ниже, общим путём */
      if (seq !== reqSeq.current) return;
      const newTracks = (tracksRes?.data?.collection || []).map(raw => {
        const mapped = mapScTrack(raw, T('no_title'));
        /* переименованный вручную трек не чистим: это имя дал человек */
        return SC_TITLES.has(scTitleKey(mapped.id)) ? mapped : cleanScTrackForSearch(mapped);
      });
      if (off === 0) {
        resultsQueryRef.current = q;
        setResults(newTracks);
        if (Array.isArray(tracksRes?.data?.collection)) onResultsLoaded?.(newTracks, 'search', q, true);
        setUsers((usersRes?.data?.collection || []).map(u => ({
          id: u.id, username: u.username,
          avatarUrl: u.avatar_url,
          followersCount: u.followers_count,
          bannerUrl: u.visuals?.visuals?.[0]?.visual_url || null,
        })));
        /* запрос в историю — только когда он что-то нашёл. Иначе список
           забивался бы опечатками и пустыми результатами, а он для того
           и нужен, чтобы по нему возвращаться к удачному запросу */
        if (newTracks.length > 0 || usersRes?.data?.collection?.length > 0) pushRecent(q);
      } else {
        setResults(prev => [...prev, ...newTracks]);
        if (newTracks.length > 0) onResultsLoaded?.(newTracks, 'search', q);
      }
      setHasMore(!!tracksRes?.data?.next_href);
      hasMoreRef.current = !!tracksRes?.data?.next_href;
      offsetRef.current = off + 20;
    } catch {
      /* мост отказал (уходящее окно, не дошла команда): выдача остаётся
         прежней, но спиннер обязан погаснуть */
    }
    if (seq !== reqSeq.current) return;
    loadingRef.current = false;
    setLoading(false);
  };

  const loadResultsPage = query => {
    const pending = playbackPageRef.current;
    if (pending?.query === query && pending.seq === reqSeq.current) return pending.promise;
    if (!hasMoreRef.current || loadingRef.current) return;
    const promise = doSearch(query, offsetRef.current);
    const page = { query, seq:reqSeq.current, promise };
    playbackPageRef.current = page;
    promise.finally(() => { if (playbackPageRef.current === page) playbackPageRef.current = null; });
    return promise;
  };

  /* История запросов. Список без повторов (регистр не важен: «Travis» и
     «travis» — один и тот же запрос) и всегда свежие первыми. Запись
     делается здесь, а не в useEffect на results: апдейт-эффект сработал бы
     и при догрузке второй страницы, где запрос прежний.
     На диск пишем отдельным эффектом: localStorage внутри апдейтера —
     побочный эффект во время рендера, и StrictMode вызвал бы его дважды. */
  const pushRecent = (q) => {
    const s = q.trim();
    if (!s) return;
    setRecent(prev => [s, ...prev.filter(x => x.toLowerCase() !== s.toLowerCase())].slice(0, RECENT_MAX));
  };
  useEffect(() => { saveRecent(recent); }, [recent]);

  /* Уход со вкладки должен уводить и фокус. `pointerEvents:'none'` на корне
     блокирует мышь, но не фокус: поле остаётся активным элементом — курсор
     мигает в невидимом вводе, клавиатура (Enter, стрелки, Ctrl+F-состояния)
     продолжает жить в скрытой вкладке. blur здесь, а не в App: ref на поле
     живёт в этом компоненте. */
  useEffect(() => {
    if (!visible && document.activeElement === inputRef.current) inputRef.current?.blur();
  }, [visible]);

  /* Переезд поля сделан transform'ом, а не `top`. `top` в процентах ↔ `top`
     в пикселях — это layout на каждом кадре перехода, и в WebView2 поле
     дёргалось, а не ехало. transform уходит на композитор, layout не трогает.
     26% — та же точка покоя, что была у `top:26%`: высоту вкладки меряем
     ResizeObserver'ом, чтобы переезд оставался честным при ресайзе окна. */
  const rootRef = useRef(null);
  const [rootH, setRootH] = useState(0);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setRootH(el.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scAuth]);
  const idleShift = Math.max(0, rootH * 0.26 - 22);

  const applyRecent = (q) => {
    setQuery(q);
    queryRef.current = q;
    setResults([]); setUsers([]); offsetRef.current = 0;
    doSearch(q, 0);
    inputRef.current?.focus();
  };

  const clearRecent = () => { setRecent([]); saveRecent([]); };

  /* Поле опустело: всё, что «в пути», больше не нужно. Номер запроса
     сдвигаем — ответ, пришедший позже, уже не тронет ни выдачу, ни спиннер
     (раньше он возвращался по проверке queryRef и оставлял `loading`
     включённым: спиннер крутился в пустом поле до следующего поиска). */
  const resetSearch = () => {
    /* и таймер тоже: иначе отложенный поиск по прошлому запросу прилетит
       уже в очищенное поле — с номером запроса он станет «последним» и
       нарисует выдачу для стёртого запроса */
    clearTimeout(debounceRef.current);
    reqSeq.current++;
    loadingRef.current = false;
    setLoading(false);
    setResults([]); setUsers([]); offsetRef.current = 0; setHasMore(false);
  };

  const handleInput = e => {
    const q = e.target.value;
    setQuery(q);
    queryRef.current = q;
    clearTimeout(debounceRef.current);
    if (!q.trim()) { resetSearch(); return; }
    /* 150 мс: api-v2 отвечает за 200–500 мс, так что 380 мс дебаунса были
       самой большой задержкой на пути «отпустил клавишу → увидел выдачу» —
       больше, чем сам запрос. Устаревшие ответы отсекает queryRef ниже, а
       лишние запросы гасит сам дебаунс: печатают быстрее 6–7 символов в
       секунду редко */
    debounceRef.current = setTimeout(() => doSearch(q, 0), 150);
  };

  const clear = () => {
    setQuery(''); queryRef.current = '';
    resetSearch();
    inputRef.current?.focus();
  };

  const handleKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); if (query) clear(); }
    /* Enter отменяет дебаунс и ищет сразу — иначе пришлось бы ждать 380ms
       после того, как человек уже отпустил кнопку и начал нажимать трек */
    else if (e.key === 'Enter') {
      clearTimeout(debounceRef.current);
      if (query.trim()) doSearch(query.trim(), 0);
    }
  };

  const handleScroll = e => {
    if (!hasMore || loadingRef.current) return;
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) loadResultsPage(query.trim());
  };

  /* подложка-подсказка под полем в состоянии покоя. Раньше вместо неё
     стоял одинокий хайдрайвер «Ctrl+F» в плейсхолдере: подсказка исчезала
     на первом же напечатанном символе, то есть ровно тогда, когда она
     нужна. Здесь она живёт отдельно от поля и не конкурирует с текстом. */
  const keycap = (text) => (
    <span style={{
      display:'inline-block', padding:'2px 6px', margin:'0 2px', borderRadius:5,
      background:'rgba(255,255,255,0.055)', border:'1px solid rgba(255,255,255,0.05)',
      fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.32)', fontFamily:'inherit',
    }}>{text}</span>
  );

  const top = results[0];
  const rest = results.slice(1);

  /* ⚠️ `visibility` здесь не для анимации, а для hit-testing. В WebView2
     (как и в Chromium вообще) `opacity:0` НЕ исключает элемент из hit-test:
     он невидим, но клики по-прежнему ловит, если у потомков свой
     `pointerEvents`. `pointerEvents:'none'` на корне это чинит только пока
     потомок не переопределил его обратно ('auto' на результатах, на карточке
     пользователя). Вкладка поиска лежит в дереве ПОСЛЕ плеера, то есть
     выше его по порядку отрисовки — и её невидимые результаты перехватывали
     клики в плеере. Ровно жалоба «ушёл с поиска, а он всё ещё нажимается».
     `visibility:hidden` выключает hit-test гарантированно на всём поддереве,
     а transition на visibility возвращает элемент в поток мгновенно при
     появлении (задержка только на скрытие — чтобы не рубить анимацию opacity).
     Тот же приём теперь общий для всех вкладок — stackRoot; здесь остаётся
     короткий fade (0.14s), отличный от остальных. */
  const rootStyle = stackRoot(visible);

  /* Без входа в soundcloud искать нечем: doSearch выходит на первой строке,
     и вкладка выглядела как рабочая — можно было напечатать запрос и
     получить «ничего не найдено», то есть вины поиска, хотя запрос не
     уходил никуда. Показываем то же приглашение, что на вкладке
     плейлистов и на экране артиста: иконка, одна фраза, кнопка входа.
     Ранний return — хуков после useImperativeHandle в SearchView нет,
     так что порядок вызовов не ломается. */
  if (!scAuth) {
    return (
      <div style={rootStyle}>
        <div style={{
          display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
          minHeight:'calc(100vh - 180px)', gap:22, textAlign:'center', padding:'0 40px',
        }}>
          <div style={{
            width:72, height:72, borderRadius:20,
            background:'rgba(255,255,255,0.035)',
            display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0,
          }}>
            <svg width="32" height="32" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35" strokeLinecap="round"/>
            </svg>
          </div>
          <div style={{fontSize:'var(--fs-md)', color:'rgba(255,255,255,0.32)', lineHeight:1.6, maxWidth:340}}>
            {T('sc_hint').split('\n').map((l, i) => <span key={i}>{l}{i === 0 && <br/>}</span>)}
          </div>
          <button onClick={onLogin} style={{
            display:'flex', alignItems:'center', gap:8,
            background:'rgba(255,85,0,0.1)', border:'none', borderRadius:10,
            padding:'9px 18px', fontSize:'var(--fs-md)', fontWeight:500,
            color:'rgba(255,130,60,0.85)', cursor:'pointer', fontFamily:'inherit',
            transition:'background 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,85,0,0.17)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,85,0,0.1)'; }}>
            <SoundCloudIcon size={14} fill="rgba(255,130,60,0.9)"/>
            {T('login_sc')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={rootStyle} ref={rootRef}>
      {/* ── шапка ───────────────────────────────────────────────────────────
          Одно поле в обоих состояниях: в покое оно крупнее и стоит ниже,
          с результатами — прижато к верху, но остаётся читаемым: кегль
          опускается до --fs-lg, а ширина ограничена 560px, чтобы это не была
          растянутая на весь экран тонкая полоска. Переезжает не сам элемент,
          а контейнер — через transform, а не top: top в процентах и top в
          пикселях анимируются через layout, и поле дёргалось. */}
      <div data-motion-position="" style={{
        position:'absolute', left:0, right:0, top:22,
        transform: idle ? `translateY(${idleShift}px)` : 'translateY(0)',
        /* пока высота не измерена, переезда нет: иначе первый рендер даёт
           translateY(0) и браузер «доезжает» до правильной точки сам */
        transition: rootH ? 'transform 0.42s cubic-bezier(0.22,1,0.36,1)' : 'none',
        padding:'0 52px', zIndex:2, pointerEvents:'none',
      }}>
        <div data-motion-position="" style={{
          position:'relative', margin:'0 auto', width:'100%',
          maxWidth: idle ? 420 : 560,
          background: focused
            ? 'rgba(255,255,255,0.075)'
            : (hasResults || query.trim() ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.035)'),
          /* Рамки нет ни в одном состоянии, включая фокус. Акцентная обводка
             была единственной цветной линией на вкладке и читалась рамкой поля
             ввода из чужого интерфейса — ровно то, за что уже ругали кнопку
             лайка (см. комментарий в SearchTrackRow). Остаётся только фон:
             он и говорит «здесь печатают», но не диктует форму. */
          border:'1px solid transparent',
          borderRadius: idle ? 18 : 14,
          transition:'background 0.2s ease, border-radius 0.42s cubic-bezier(0.22,1,0.36,1), max-width 0.42s cubic-bezier(0.22,1,0.36,1)',
          pointerEvents:'auto',
        }}>
          <svg width={idle ? 18 : 16} height={idle ? 18 : 16} fill="none" stroke="currentColor"
            strokeWidth="2.2" viewBox="0 0 24 24"
            style={{
              position:'absolute', left: idle ? 22 : 18, top:'50%', translate:'0 -50%',
              pointerEvents:'none', flexShrink:0,
              color: focused ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.24)',
              transition:'color 0.2s ease',
            }}>
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35" strokeLinecap="round"/>
          </svg>
          <input data-motion-position=""
            ref={inputRef}
            value={query}
            onChange={handleInput}
            onKeyDown={handleKey}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={idle ? T('search_ph') : T('search_hinted')}
            style={{
              width:'100%', background:'transparent', border:'none', outline:'none',
              padding: idle ? '15px 52px' : '14px 48px 14px 46px',
              color: idle ? '#ededf4' : 'rgba(255,255,255,0.86)',
              fontSize: idle ? 'var(--fs-xl)' : 'var(--fs-lg)',
              fontFamily:'inherit', textAlign:'center',
              transition:'padding 0.42s cubic-bezier(0.22,1,0.36,1), font-size 0.42s cubic-bezier(0.22,1,0.36,1)',
            }}
          />
          {/* крестик и спиннер делят одно место: пока идёт запрос, крестик
              убирать нельзя — он отменяет ввод, а не запрос */}
          {loading
            ? <div style={{position:'absolute', right: idle ? 20 : 17, top:'50%', translate:'0 -50%',
                width:14, height:14, borderRadius:'50%', pointerEvents:'none',
                border:'2px solid rgba(255,255,255,0.14)', borderTopColor:'rgba(255,255,255,0.5)',
                animation:'spin 0.7s linear infinite'}}/>
            : query && (
              <div onClick={clear} role="button" aria-label={T('del')}
                style={{
                  position:'absolute', right: idle ? 18 : 15, top:'50%', translate:'0 -50%',
                  width: idle ? 20 : 19, height: idle ? 20 : 19, borderRadius:'50%',
                  display:'flex', alignItems:'center', justifyContent:'center',
                  color:'rgba(255,255,255,0.28)', cursor:'pointer',
                  transition:'background 0.15s, color 0.15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.08)'; e.currentTarget.style.color='rgba(255,255,255,0.6)'; }}
                onMouseLeave={e => { e.currentTarget.style.background='transparent'; e.currentTarget.style.color='rgba(255,255,255,0.28)'; }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2.4" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </div>
            )}
        </div>
      </div>

      {/* ── покой: поле по центру, под ним история запросов ─────────────────
          Раньше здесь была пустота до самого низа. Теперь то же пустое
          место занято историей — она и есть ответ на «что тут вообще
          делать», и она же убирает необходимость запоминать, что поиск
          существует. */}
      {idle && (
        <div data-motion-position="" style={{
          position:'absolute', left:0, right:0, top:'26%',
          marginTop: idle ? 96 : 0,
          padding:'0 52px', pointerEvents:'none',
          transition:'margin-top 0.42s cubic-bezier(0.22,1,0.36,1)',
        }}>
          {recent.length > 0 && (
            <div style={{maxWidth:420, margin:'0 auto', pointerEvents:'auto'}}>
              <div style={{display:'flex', alignItems:'center', gap:12, marginBottom:12}}>
                <div style={{fontSize:'var(--fs-eyebrow)', letterSpacing:'0.12em', textTransform:'uppercase',
                  color:'rgba(255,255,255,0.2)', fontWeight:500, flexShrink:0}}>
                  {T('search_recent')}
                </div>
                <div style={{flex:1, height:1, background:'rgba(255,255,255,0.05)'}}/>
                <div onClick={clearRecent}
                  style={{
                    fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.22)',
                    cursor:'pointer', padding:'3px 9px', borderRadius:999, flexShrink:0,
                    transition:'color 0.15s, background 0.15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.color='rgba(255,255,255,0.5)'; e.currentTarget.style.background='rgba(255,255,255,0.055)'; }}
                  onMouseLeave={e => { e.currentTarget.style.color='rgba(255,255,255,0.22)'; e.currentTarget.style.background='transparent'; }}>
                  {T('search_recent_clear')}
                </div>
              </div>
              <div style={{display:'flex', flexWrap:'wrap', gap:7}}>
                {recent.map(q => (
                  <div key={q} onClick={() => applyRecent(q)}
                    style={{
                      display:'flex', alignItems:'center', gap:7,
                      padding:'7px 13px', borderRadius:999,
                      background:'rgba(255,255,255,0.04)',
                      color:'rgba(255,255,255,0.6)',
                      fontSize:'var(--fs-sm)', cursor:'pointer',
                      transition:'background 0.15s, color 0.15s',
                      maxWidth:'100%',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.08)'; e.currentTarget.style.color='rgba(255,255,255,0.85)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.04)'; e.currentTarget.style.color='rgba(255,255,255,0.6)'; }}>
                    <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2"
                      strokeLinecap="round" style={{flexShrink:0, opacity:0.5}} viewBox="0 0 24 24">
                      <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                    </svg>
                    <span style={{overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{q}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div style={{
            marginTop: recent.length > 0 ? 30 : 0, textAlign:'center',
            fontSize:'var(--fs-md)', color:'rgba(255,255,255,0.24)', lineHeight:1.65,
          }}>
            {T('search_hint').split('\n').map((l, i) => <span key={i}>{l}{i === 0 && <br/>}</span>)}
          </div>
          <div style={{marginTop:16, textAlign:'center', fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.16)'}}>
            {keycap('Ctrl')} {keycap('F')}
          </div>
        </div>
      )}

      {/* скелет первой загрузки — до первых результатов */}
      {!idle && !hasResults && loading && (
        <div style={{position:'absolute', left:52, right:52, top:'calc(22px + 64px)'}}>
          <SearchSkeleton/>
        </div>
      )}

      {/* пустой результат */}
      {!idle && !hasResults && !loading && query.trim() && (
        <div style={{
          position:'absolute', left:0, right:0, top:'calc(22px + 100px)', textAlign:'center',
          padding:'0 52px',
        }}>
          <div style={{
            width:64, height:64, borderRadius:20, margin:'0 auto 16px',
            background:'rgba(255,255,255,0.03)',
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>
            <svg width="27" height="27" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.7" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35" strokeLinecap="round"/>
            </svg>
          </div>
          <div style={{fontSize:'var(--fs-md)', color:'rgba(255,255,255,0.3)'}}>{T('not_found')}</div>
          <div style={{
            marginTop:14, display:'inline-flex', alignItems:'center', gap:8,
            padding:'7px 14px', borderRadius:999, background:'rgba(255,255,255,0.04)',
            fontSize:'var(--fs-sm)', color:'rgba(255,255,255,0.55)', cursor:'pointer',
            transition:'background 0.15s, color 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.08)'; e.currentTarget.style.color='rgba(255,255,255,0.8)'; }}
            onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.04)'; e.currentTarget.style.color='rgba(255,255,255,0.55)'; }}
            onClick={clear}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.2" strokeLinecap="round">
              <polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>
            </svg>
            {T('search_ph')}
          </div>
        </div>
      )}

      {/* ── результаты ────────────────────────────────────────────────────
          Лучшее → исполнители → треки. Лучшее вынесено из списка треков,
          чтобы один и тот же результат не печатался дважды; список
          начинается со второго. */}
      {hasResults && (
        <div ref={listRef} onScroll={handleScroll}
          className="scroll-thin"
          style={{
            position:'absolute', left:0, right:10,
            top: idle ? 0 : 'calc(22px + 64px)', bottom:0,
            overflowY:'auto', padding:'16px 52px 32px',
            /* ❌ был `willChange:'transform'`, хотя transform у этого
               элемента НИКОГДА не меняется — он просто скроллится.
               подсказка браузеру «готовь слой под transform» тут
               бессмысленна: держала лишний слой на всю область
               результатов поиска на всё время её жизни. */
          }}>
          {/* «Лучшее» и исполнители стоят друг ПОД ДРУГОМ, а не рядом.
              Рядом они съедали бы ширину: карточке «лучшего» в колонке
              340px имя трека обрезалось на втором-третьем слове, а ради
              одного трека, который и так вынесен наверх, это плохой размен.
              Широкая полоса — та же, что была на главной, и заголовок читается. */}
          {top && (
            <div style={{marginBottom:28}}>
              <div style={{fontSize:'var(--fs-eyebrow)', letterSpacing:'0.12em', textTransform:'uppercase',
                color:'rgba(255,255,255,0.22)', fontWeight:500, marginBottom:11}}>
                {T('search_best')}
              </div>
              <SearchTopResult track={top}
                onContextMenu={onTrackMenu}
                isLiked={likedIds.has(top.id)}
                onLike={() => onLike(top)}
                onSelect={() => onSelectTrack(top, results, resultsQueryRef.current)}
                onPlay={() => onPlayTrack(top, results, resultsQueryRef.current)}
                isLoading={loadingTrackId === top.id}
                isError={errorTrackId === top.id}
                artHidden={heroId != null && top.id === heroId}
                glowOff={glowOff}/>
            </div>
          )}

          {users.length > 0 && (
            <div style={{marginBottom:28}}>
              <div style={{fontSize:'var(--fs-eyebrow)', letterSpacing:'0.12em', textTransform:'uppercase',
                color:'rgba(255,255,255,0.22)', fontWeight:500, marginBottom:9}}>
                {T('artists')}
              </div>
              {/* Ровно четыре колонки, а не auto-fill: исполнителей в выдаче
                  всегда ≤4, и при auto-fill на ~720px колонки выходили три —
                  четвёртый падал на вторую строку и висел в ней один.
                  Окно не изменяется размером (resizable:false), места хватает. */}
              <div style={{display:'grid', gridTemplateColumns:'repeat(4, minmax(0, 1fr))', gap:10}}>
                {users.slice(0, 4).map(u => (
                  <SearchArtistCard key={u.id} user={u} onClick={() => onArtistClick?.(u)}/>
                ))}
              </div>
            </div>
          )}

          {rest.length > 0 && (
            <div>
              <div style={{fontSize:'var(--fs-eyebrow)', letterSpacing:'0.12em', textTransform:'uppercase',
                color:'rgba(255,255,255,0.22)', fontWeight:500, marginBottom:8}}>
                {T('tracks_label')}
              </div>
              {rest.map(t => (
                <SearchTrackRow key={t.id} track={t}
                  onContextMenu={onTrackMenu}
                  isLiked={likedIds.has(t.id)}
                  onLike={() => onLike(t)}
                  onClick={() => onSelectTrack(t, results, resultsQueryRef.current)}
                  onCoverClick={() => onPlayTrack(t, results, resultsQueryRef.current)}
                  isLoading={loadingTrackId === t.id}
                  isError={errorTrackId === t.id}
                  artHidden={heroId != null && t.id === heroId}
                  hideDividers={hideDividers}/>
              ))}
              {loading && (
                <div style={{display:'flex', justifyContent:'center', padding:'20px 0'}}>
                  <div style={{width:15, height:15, borderRadius:'50%',
                    border:'2px solid rgba(255,255,255,0.14)', borderTopColor:'rgba(255,255,255,0.45)',
                    animation:'spin 0.7s linear infinite'}}/>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

/* ── ArtistView ──────────────────────────────────────────────────────────── */
const ArtistView = React.forwardRef(function ArtistView({ artist, visible, onClose, scAuth, likedIds, onLike, onPlayTrack, onSelectTrack, onTrackMenu,
                      loadingTrackId, errorTrackId, artistCacheRef, onFollow,
                      onTracksAppended, onLogin, hideDividers, glowOff }, ref) {
  const t = useLang();
  const [tab, setTab] = useState('popular');
  const [fetched, setFetched] = useState(null);
  const [artistTracks, setArtistTracks] = useState([]);
  const [tracksLoading, setTracksLoading] = useState(false);
  const [tracksError, setTracksError] = useState(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [nextHref, setNextHref] = useState(null);
  const nextHrefRef = useRef(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const tabCacheRef = useRef({});
  const scrollContainerRef = useRef(null);
  const tabReqRef = useRef(0);
  const [followStatus, setFollowStatus] = useState(null);
  const [followCheckVersion, setFollowCheckVersion] = useState(0);
  const [glowRgb, setGlowRgb] = useState(null);
  const [avatarBroken, setAvatarBroken] = useState(false);

  const mapTrack = tr => mapScTrack(tr);

  const TABS = [
    { id: 'popular', label: t('artist_popular') },
    { id: 'tracks',  label: t('artist_tracks')  },
  ];

  useEffect(() => {
    if (!artist) return;
    tabCacheRef.current = {};
    setTab('popular'); setFetched(null); setArtistTracks([]);
    setFollowStatus(null);
    setAvatarBroken(false); setGlowRgb(null);
  }, [artist?.id, artist?.username]);

  useEffect(() => {
    if (!visible || !scAuth || (!artist?.id && !artist?.username)) return;
    const cacheKey = artist.id ? String(artist.id) : artist.username?.toLowerCase();
    const cached = artistCacheRef?.current?.get(cacheKey);
    if (cached) {
      artistCacheRef.current.delete(cacheKey);
      artistCacheRef.current.set(cacheKey, cached);
      setFetched(cached);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        let userId = artist.id;
        if (!userId) {
          const s = await window.electronAPI.scFetch(
            `https://api-v2.soundcloud.com/search/users?q=${encodeURIComponent(softenScName(artist.username))}&limit=1`,
            scAuth.token, scAuth.clientId
          );
          if (cancelled) return;
          userId = s.data?.collection?.[0]?.id;
          if (!userId) return;
        }
        const res = await window.electronAPI.scFetch(
          `https://api-v2.soundcloud.com/users/${userId}`,
          scAuth.token, scAuth.clientId
        );
        if (cancelled) return;
        const u = res.data;
        if (!u) return;
        const data = {
          id: u.id,
          username: u.username,
          avatarUrl: u.avatar_url ? u.avatar_url.replace('-large', '-t500x500') : null,
          followersCount: u.followers_count,
          bannerUrl: u.visuals?.visuals?.[0]?.visual_url || null,
        };
        const cache = artistCacheRef?.current;
        if (cache) {
          cache.set(cacheKey, data);
          if (cache.size > ARTIST_PROFILE_CACHE_LIMIT) cache.delete(cache.keys().next().value);
        }
        setFetched(data);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [visible, artist?.id, artist?.username, scAuth, artistCacheRef]);

  const profileId = fetched?.id || artist?.id || null;
  const playbackKey = `${profileId}:${tab}`;
  const follow = followStatus?.profileId === profileId && followStatus.auth === scAuth ? followStatus : null;
  const isFollowing = follow?.following;

  useEffect(() => {
    if (!visible || !scAuth || !profileId) return;
    const controller = new AbortController();
    setFollowStatus(null);
    checkSoundCloudFollowing(window.electronAPI.scFetch, scAuth, profileId, controller.signal).then(following => {
      if (!controller.signal.aborted) setFollowStatus({ profileId, auth: scAuth, following });
    });
    return () => controller.abort();
  }, [visible, profileId, scAuth, followCheckVersion]);

  const handleSubscribeClick = async () => {
    if (typeof isFollowing !== 'boolean' || !onFollow || follow.busy) return;
    const pending = { ...follow, busy: true };
    setFollowStatus(pending);
    const result = await onFollow(profileId, isFollowing);
    setFollowStatus(current => current === pending ? { ...follow, following: result ?? isFollowing } : current);
  };

  useEffect(() => {
    if (!visible || !scAuth || !profileId) return;

    const cached = tabCacheRef.current[tab];
    if (cached) {
      setTracksLoading(false);
      setTracksError(null);
      setArtistTracks(cached.tracks);
      nextHrefRef.current = cached.nextHref;
      setNextHref(cached.nextHref);
      return;
    }

    const reqId = ++tabReqRef.current;
    setArtistTracks([]);
    setTracksError(null);
    nextHrefRef.current = null;
    setNextHref(null);
    setTracksLoading(true);
    const urls = {
      popular: `https://api-v2.soundcloud.com/users/${profileId}/toptracks?limit=20`,
      tracks:  `https://api-v2.soundcloud.com/users/${profileId}/tracks?limit=20`,
    };
    const url = urls[tab];
    if (!url) { setTracksLoading(false); return; }
    window.electronAPI.scFetch(url, scAuth.token, scAuth.clientId).then(res => {
      if (tabReqRef.current !== reqId) return;
      const items = res.data?.collection || [];
      const mapped = items.map(mapTrack);
      const nh = res.data?.next_href || null;
      tabCacheRef.current[tab] = { tracks: mapped, nextHref: nh };
      setArtistTracks(mapped);
      nextHrefRef.current = nh;
      setNextHref(nh);
    }).catch(() => {
      if (tabReqRef.current === reqId) setTracksError(t('error_retry') || 'Ошибка загрузки');
    }).finally(() => { if (tabReqRef.current === reqId) setTracksLoading(false); });
  }, [tab, profileId, visible, fetchKey]);

  useEffect(() => {
    if (tracksLoading || loadingMore || !nextHrefRef.current) return;
    const el = scrollContainerRef.current;
    if (!el || el.scrollHeight > el.clientHeight) return;
    loadMore();
  }, [tracksLoading, loadingMore]);

  const loadMore = async () => {
    if (!nextHrefRef.current || loadingMoreRef.current || !scAuth) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const href = nextHrefRef.current;
    const currentTab = tab;
    const request = tabReqRef.current;
    try {
      const res = await window.electronAPI.scFetch(href, scAuth.token, scAuth.clientId);
      if (request !== tabReqRef.current || href !== nextHrefRef.current) return;
      const newTracks = (res.data?.collection || []).map(mapTrack);
      const nh = res.data?.next_href || null;
      nextHrefRef.current = nh;
      setNextHref(nh);
      setArtistTracks(prev => {
        const updated = [...prev, ...newTracks];
        if (tabCacheRef.current[currentTab]) {
          tabCacheRef.current[currentTab] = { tracks: updated, nextHref: nh };
        }
        return updated;
      });
      /* очередью играет сам список артиста (см. onCoverClick ниже), поэтому
         догруженные треки надо в неё доставить — иначе next упрётся в
         конец снимка, сделанного в момент клика, и уйдёт в лайки */
      onTracksAppended?.(newTracks, 'artist', playbackKey);
    } catch {} finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };
  React.useImperativeHandle(ref, () => ({
    loadMore: expected => expected === playbackKey ? loadMore() : undefined,
  }));

  const profile = fetched ? { ...artist, ...fetched } : artist;
  const playbackOrigin = { kind:'artist', key:playbackKey };
  const avatarUrl = profile?.avatarUrl || null;

  /* мягкое пятно за аватаром — цвет берём из самой картинки тем же
     extractAccentColor, что и акцент обложки (кэш по url + один кадр
     32×32, размер пятна на работу не влияет). Без filter:blur() — мягкость
     даёт сам градиент, а блюр на боксе в три аватара это ровно тот
     полноэкранный фильтр, от которого отказались в AmbientGlow */
  useEffect(() => {
    if (!avatarUrl) { setGlowRgb(null); return; }
    let dead = false;
    extractAccentColor(avatarUrl).then(c => {
      if (dead || !c) return;
      setGlowRgb(`${c.r}, ${c.g}, ${c.b}`);
    });
    return () => { dead = true; };
  }, [avatarUrl]);

  const AV = 168;                                   /* аватар */
  /* что сейчас в колонке — вкладка + состояние. ключ меняется при
     переключении вкладки и при появлении списка после скелета, и вся колонка
     один раз коротко проявляется. это единственная анимация смены: строки
     сами ничего не анимируют, иначе двадцать отдельных анимаций на
     переключении и давали лаг */
  const contentKey = `${tab}|${tracksLoading ? 'load' : tracksError ? 'err' : artistTracks.length ? 'list' : 'empty'}`;
  const rise = (delay) => ({
    initial: false,
    animate: visible ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 },
    transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1], delay: visible ? delay : 0 },
  });
  const canPlay = !!(onPlayTrack && artistTracks.length && !tracksLoading);

  return (
    <div style={{
      ...stackRoot(visible, 0.18),
      display: 'flex', flexDirection: 'column',
      overflow: 'hidden',
    }}>
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <button type="button" className="artist-back" onClick={onClose} aria-label={t('back')}
          tabIndex={visible ? 0 : -1}>
          <img src="../assets/back.png" alt="" draggable="false"/>
        </button>
        <motion.div data-motion-spatial="" {...rise(0.02)} style={{
          display: 'flex', alignItems: 'center', gap: 24,
          width: 'calc(100% - 104px)', maxWidth: 760, margin: '0 auto', padding: '16px 0 14px',
        }}>
          {/* аватар в пятне своего цвета */}
          <div style={{ position: 'relative', flexShrink: 0, display: 'grid', placeItems: 'center' }}>
            {glowRgb && !glowOff && (
              <div style={{
                position: 'absolute',
                width: AV * 3.6, height: AV * 3.6, borderRadius: '50%',
                background: `radial-gradient(circle closest-side at center,
                  rgba(${glowRgb},0.20) 0%, rgba(${glowRgb},0.11) 30%, rgba(${glowRgb},0.045) 55%,
                  rgba(${glowRgb},0.012) 76%, rgba(${glowRgb},0) 100%)`,
                pointerEvents: 'none',
              }}/>
            )}
            <div style={{
              position: 'relative', isolation: 'isolate', width: AV, height: AV, borderRadius: 30, overflow: 'hidden',
              background: '#111116',
              boxShadow: '0 0 0 1px rgba(255,255,255,0.075), 0 18px 44px rgba(0,0,0,0.55)',
            }}>
              {avatarUrl && !avatarBroken
                ? <>
                    <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      onError={() => setAvatarBroken(true)}/>
                    <CoverTint/>
                  </>
                : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="56" height="56" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.3" viewBox="0 0 24 24">
                      <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
                    </svg>
                  </div>}

            </div>
          </div>

          <div style={{ position: 'relative', minWidth: 0 }}>
            <h1 style={{
              margin: '0 0 6px', fontSize: 'clamp(15px, 2vw, 22px)', fontWeight: 700,
              letterSpacing: '-0.022em', lineHeight: 1.12, color: 'var(--text)',
              overflowWrap: 'anywhere',
              display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
            }}>{tidyScArtist(profile?.username || artist?.username || '') || '—'}</h1>
            <div style={{
              fontSize: 'var(--fs-eyebrow)', letterSpacing: '0.19em', textTransform: 'uppercase',
              color: 'rgba(255,255,255,0.34)', fontWeight: 600,
            }}>{t('artist_label')}</div>

            {profile?.followersCount > 0 && (
              <div style={{
                marginTop: 8,
                fontSize: 'var(--fs-sm)', color: 'rgba(255,255,255,0.42)',
                fontVariantNumeric: 'tabular-nums',
              }}>
                {profile.followersCount.toLocaleString()} {t('followers')}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
              <button type="button" className="artist-play-all" disabled={!canPlay}
                onPointerDown={event => { if (canPlay && event.button === 0) event.currentTarget.dataset.pointerPressed = 'true'; }}
                onPointerUp={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onPointerCancel={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onPointerLeave={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onBlur={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onKeyDown={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onClick={() => canPlay && onPlayTrack(artistTracks[0], artistTracks, playbackOrigin)}
              >
                <svg width="9" height="10" viewBox="0 0 10 12" fill="currentColor" aria-hidden="true">
                  <polygon points="0,0 10,6 0,12"/>
                </svg>
                {t('artist_play_all')}
              </button>

              {isFollowing === null && (
                <button type="button" className="artist-follow" onClick={() => setFollowCheckVersion(v => v + 1)}>
                  {t('follow_check_retry')}
                </button>
              )}
              {typeof isFollowing === 'boolean' && (
                <button type="button" className="artist-follow" data-following={isFollowing}
                  disabled={follow.busy}
                  onClick={handleSubscribeClick}
                >
                  {isFollowing && (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  )}
                  {isFollowing ? t('subscribed') : t('subscribe')}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>

      {/* ── вкладки ─────────────────────────────────────────────────────────
          Не пилюли с заливкой, а подпись + волосок акцента, который едет за
          активной. Пилюля была отдельной формой на фоне и читалась как
          segmented control из другого приложения; здесь у вкладок нет
          рамок, только вес цветом и линия.

          Волосок и вкладки — в той же колонке 760, что и строки треков.
          раньше вкладки стояли по центру шапки, а список центрирован
          отдельно: на широком окне подписи уезжали влево от своих треков */}
      <div style={{ flexShrink: 0, padding: '0 34px' }}>
        <div style={{ width: '100%', maxWidth: 760, margin: '0 auto' }}>
        <div style={{ height: 1, background: 'rgba(255,255,255,0.055)' }}/>
        <LayoutGroup id="artistTabs">
          <div style={{ display: 'flex', gap: 26, alignItems: 'flex-end', height: 42 }}>
            {TABS.map(tb => (
              <button key={tb.id}
                onClick={() => setTab(tb.id)}
                style={{
                  position: 'relative',
                  background: 'none', border: 'none', padding: 0,
                  height: 42, lineHeight: '42px',
                  fontSize: 'var(--fs-sm)', fontWeight: 600, fontFamily: 'inherit',
                  letterSpacing: '0.015em',
                  color: tab === tb.id ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.34)',
                  cursor: 'pointer',
                  transition: 'color 0.18s ease',
                }}
                onMouseEnter={e => { if (tab !== tb.id) e.currentTarget.style.color = 'rgba(255,255,255,0.58)'; }}
                onMouseLeave={e => { if (tab !== tb.id) e.currentTarget.style.color = 'rgba(255,255,255,0.34)'; }}
              >
                {tb.label}
                <SelectionFill active={tab === tb.id} style={{
                  position: 'absolute', left: 0, right: 0, bottom: 0, height: 1.5,
                  background: 'var(--accent)', borderRadius: 2,
                }}/>
              </button>
            ))}
          </div>
        </LayoutGroup>
        </div>
      </div>

      {/* ── контент ─────────────────────────────────────────────────────────
          Колонка ограничена шириной и центрирована: на широком окне строки
          во всю ширину растягиваются, и промах по play/like становится
          неточным. Маска сверху — список растворяется под волоском, а не
          упирается в него. */}
      <div ref={scrollContainerRef} className="scroll-thin" style={{
        flex: 1, overflowY: 'auto', padding: '6px 34px 40px',
        maskImage: 'linear-gradient(to bottom, transparent 0, #000 18px)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 18px)',
      }}
        onScroll={e => {
          const el = e.currentTarget;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 180) loadMore();
        }}>
        <div key={contentKey} style={{
          width: '100%', maxWidth: 760, margin: '0 auto',
          animation: 'setIn 0.16s ease',
        }}>
        {!scAuth ? (
          /* без входа soundcloud треки не отдадут: раньше это выглядело как
             «ничего не найдено» — то есть как пустой артист, а не как
             «нечем смотреть» */
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            gap: 18, minHeight: 220, textAlign: 'center', padding: '0 20px',
          }}>
            <SoundCloudIcon size={26} fill="rgba(255,255,255,0.2)"/>
            <div style={{ fontSize: 'var(--fs-md)', color: 'rgba(255,255,255,0.34)', lineHeight: 1.6, maxWidth: 320 }}>
              {t('sc_hint').split('\n').map((l, i) => <span key={i}>{l}{i === 0 && <br/>}</span>)}
            </div>
            {onLogin && (
              <button onClick={onLogin} style={{
                display: 'flex', alignItems: 'center', gap: 8,
                background: 'rgba(255,85,0,0.1)', border: 'none', borderRadius: 10,
                padding: '9px 18px', fontSize: 'var(--fs-md)', fontWeight: 500,
                color: 'rgba(255,130,60,0.85)', cursor: 'pointer', fontFamily: 'inherit',
                transition: 'background 0.15s',
              }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,85,0,0.17)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,85,0,0.1)'; }}
              >
                <SoundCloudIcon size={14} fill="rgba(255,130,60,0.9)"/>
                {t('login_sc')}
              </button>
            )}
          </div>
        ) : tracksLoading ? (
          <div>{[0,1,2,3,4,5].map(i => <TrackRowSkeleton key={i} i={i}/>)}</div>
        ) : tracksError ? (
          <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:12, padding:'48px 0' }}>
            <div style={{ fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.3)' }}>{tracksError}</div>
            <button onClick={() => { delete tabCacheRef.current[tab]; setFetchKey(k => k + 1); }}
              style={{ background:'rgba(255,255,255,0.06)', border:'none', borderRadius:8, padding:'6px 16px',
                fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.55)', cursor:'pointer', fontFamily:'inherit',
                transition:'background 0.15s' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}>
              {t('retry') || 'Повторить'}
            </button>
          </div>
        ) : artistTracks.length === 0 ? (
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
            padding: '56px 0', textAlign: 'center',
          }}>
            <img src="../assets/note.png" alt="" style={{ width: 20, height: 20, opacity: 0.16, filter: 'brightness(0) invert(1)' }}/>
            <div style={{ fontSize: 'var(--fs-sm)', color: 'rgba(255,255,255,0.24)' }}>{t('not_found')}</div>
          </div>
        ) : (
          artistTracks.map(tr => (
            /* очередь = весь список артиста, а не один трек. Раньше
               onPlayTrack/onSelectTrack звались без второго аргумента,
               searchQueueRef оставался null, и next/prev после трека
               артиста уезжали в лайки — то есть в другой список */
            <SearchTrackRow key={tr.id} track={tr}
              onContextMenu={onTrackMenu}
              isLiked={likedIds?.has(tr.id) || false}
              onLike={onLike ? () => onLike(tr) : null}
              onClick={() => onSelectTrack?.(tr, artistTracks, playbackOrigin)}
              onCoverClick={() => onPlayTrack?.(tr, artistTracks, playbackOrigin)}
              isLoading={loadingTrackId === tr.id}
              isError={errorTrackId === tr.id}
              hideDividers={hideDividers}/>
          ))
        )}
        {loadingMore && (
          <div style={{ display:'flex', justifyContent:'center', padding:'16px 0' }}>
            <div style={{ width:20, height:20, border:'2px solid rgba(255,255,255,0.07)', borderTopColor:'rgba(255,255,255,0.22)', borderRadius:'50%', animation:'spin 1s linear infinite' }}/>
          </div>
        )}
        </div>
      </div>
    </div>
  );
});

/* ── App ─────────────────────────────────────────────────────────────────── */
/* заглушка «трека нет». раньше она была литералом прямо в выражении
   `const track = …`, то есть новый объект на каждом рендере; здесь она одна
   на всё приложение. Поля те же, что нужны потребителям: пустой путь — по
   нему эффект смены трека сбрасывает src вместо попытки грузить файл */
const BLANK_TRACK = { id: 0, title: '', artist: '', duration: 0, color: '#333' };

/* Разделители между пунктами и треками: тумблер «Отключить разделители»
   удалён по просьбе, поведение осталось включённым (разделителей нет).

   Именно константа, а не чтение настройки: ключ `hideDividers` остался бы в
   `%APPDATA%\sewer-tauri\settings.json` у всех, кто успел его получить, и
   `...saved` в загрузке настроек вернул бы `false` — разделители появились бы
   сами. Единственное место, где это можно перевернуть обратно. */
const HIDE_DIVIDERS = true;

function App() {
  const reduced = useReducedMotion();
  const [view, commitView] = useState('home');
  const navigationRef = useRef(null);
  if (!navigationRef.current) navigationRef.current = createNavigationOwner(commitView);
  const setView = useCallback(destination => navigationRef.current.commit(destination), []);
  useEffect(() => () => navigationRef.current.cancel(), []);
  const [tracks,        setTracks]        = useState([]);
  const [trackArtwork] = useState(() => createTrackArtwork(paths => window.electronAPI.getLocalCovers(paths)));
  const [trackIdx,      setTrackIdx]      = useState(-1);   /* -1 = трек не выбран */
  const [pendingPlayerTrack, setPendingPlayerTrack] = useState(null);
  const [isPlaying,     setIsPlaying]     = useState(false);
  const progressRef = useRef(0);
  const [shuffle,       setShuffle]       = useState(false);
  const [repeat,        setRepeat]        = useState('off');
  const [navActive,     setNavActive]     = useState('home');
  const [search,        setSearch]        = useState('');
  const [volume,        setVolume]        = useState(0.7);
  const [hero,               setHero]               = useState(null);
  const [playerVisible,      setPlayerVisible]      = useState(false);
  const [homeVisible,        setHomeVisible]        = useState(true);
  const [homeReturnKey,      setHomeReturnKey]      = useState(0);
  const [heroExiting,        setHeroExiting]        = useState(false);
  const [entryCoverFlightStarted, setEntryCoverFlightStarted] = useState(false);
  const [reverseHero,        setReverseHero]        = useState(null);
  const [artistView,         setArtistView]         = useState(null);
  const [libCollapsed,  setLibCollapsed]  = useState(false);
  const [libraryDockedBelow, setLibraryDockedBelow] = useState(false);
  const [partyOpen, setPartyOpen] = useState(false);
  const [partyInstant, setPartyInstant] = useState(false);
  const [partyState, partyDispatch] = useReducer(partyReducer, initialPartyState);
  const partyClientRef = useRef(null);
  const partySourceRef = useRef(null);
  const partyCallbacksRef = useRef(null);
  const partyActive = !!partyState.room;
  const partyLocked = partyState.busy || partyActive && (partyState.room.role === 'guest' || partyState.connection !== 'connected');
  const roomQueue = partyActive ? {
    locked:partyLocked,
    canEdit:item => partyState.connection === 'connected'
      && (partyState.room.role === 'host' || item.memberId === partyState.room.memberId),
  } : null;
  const partyTriggerRef = useRef(null);
  const closeParty = useCallback(event => {
    setPartyInstant(event?.detail === 0 || event?.key === 'Escape');
    setPartyOpen(false);
  }, []);
  /* текст песни: перекрывает библиотеку в колонке слева */
  const [lyricsOpen,   setLyricsOpen]   = useState(false);
  const playerLyricsSlotRef = useRef(null);
  const sidebarLyricsSlotRef = useRef(null);
  const lyricsMotionRef = useRef(null);
  const [lyricsFullscreenRequest, setLyricsFullscreenRequest] = useState(0);
  /* эффекты (эквалайзер, скорость, тон) — тоже в колонке слева. одновременно
     с текстом открытыми быть не могут: обе панели `inset:0` в одном
     контейнере, и вторая просто накрыла бы первую */
  const [fxOpen,       setFxOpen]       = useState(false);
  const externalPanelRequest = useRef(null);
  const playerPanelsSnapshot = useRef(null);
  const [externalOpen, setExternalOpen] = useState({});
  const lyricsRequested = lyricsOpen || !!externalOpen.lyrics;
  const focusPlayerSearch = useRef(false);
  const [lyrics,       setLyrics]       = useState(null);   /* { status, lines, synced, source, alts } */
  const [lyricLine] = useState(createLyricLine);
  const lyricClockRef = useRef(null);
  /* id источника, выбранного кликом по плашке в шапке панели. null — тот,
     что победил по приоритету. Живёт в App, а не в панели, потому что по
     выбранному тексту считаются и подсветка строки, и перемотка по строке. */
  const [lyricsAlt,    setLyricsAlt]    = useState(null);
  const [lyricsNonce,  setLyricsNonce]  = useState(0);      /* ретрай: тот же эффект заново */
  const lyricsReqRef = useRef(0);
  /* «найти заново» должен обходить кеш: иначе та же кнопка вернула бы ровно
     тот текст, который уже на экране, и выглядела бы сломанной */
  const lyricsBypassRef = useRef(false);
  const [settings,      setSettings]      = useState({
    autoplay:false, crossfade:0, crossfadeCurve:'power', crossfadeSmart:true, crossfadeIntro:0, defaultRepeat:false,
    startWithWindows:false, minimizeToTray:false, autoHideTopbar:true, musicFolder:'', downloadsFolder:'',
    customTitles: {}, scTitles: {}, minDuration: 30, soundcloudAuth: null,
    /* найденный текст по запросу и ручные пары «артист / название» по треку
       (см. lyricsQueryKey / lyricsTrackKey). и то и другое переживает
       перезапуск — ровно ради этого и живёт в настройках */
    lyricsCache: {}, lyricsQueries: {},
    listeningHistory: [],
    /* прокси для soundcloud (см. карточку аккаунта): пусто — напрямую */
    scProxy: '',
    sourceMode: 'local', discordRpc: true,
    playerLayout: 'v2', playerLibrarySide: 'right',
    discordTimestamp: 'progress', discordPause: 'show', discordCover: true,
    /* Акцент по умолчанию берётся с обложки, а не задаётся цветом: тема,
     которая едет за треком, и есть то, ради чего открывают плеер. До
     первого трека (или у трека без обложки) остаётся дефолтный серый —
     это осознанно, подставлять «что-нибудь цветное» было бы враньём. */
    accentMode: 'cover', accentPreset: 'default',
    /* тема — новый источник правды для цвета и фона. accentPreset остался
       только миграцией старых файлов настроек: в themes.accent живёт тот же
       цвет плюс всё остальное, и держать два места, где он записан, —
       значит гарантированно получить из них разные */
    /* дефолтная тема — «Обложка»: фон едет за треком, зерно выключено
       (см. набор). Раньше здесь был THEME_DEFAULT, то есть серый акцент и
       стоковый фон, и первый же запуск выглядел мёртвым */
    theme: defaultTheme(),
    themeDefaults: THEME_DEFAULTS_VERSION,
    userThemes: [],      /* сохранённые вручную темы: [{id, name, v}] */
    ambientGlow: true,   /* пятно за обложкой в плеере; false = не рисуем вовсе */
    /* «Обложки в цвет»: сила тонирования 0…1 (0 — выключено), источник цвета
       и сам цвет для ручного режима. `cover` (дефолт) — ОДИН цвет на всё
       приложение, взятый с текущей обложки: переключил трек — перекрасилось
       всё. `color` — ручной из колор-пикера (дефолт чёрный: цветной дефолт
       навязывал бы палитру, а ч/б читается как «выключить цвет», а не
       «покрасить в синий»). */
    coverTint: 0.45, coverTintMode: 'cover', coverTintColor: '#000000',
    coverEffect: 'off', coverTransparency: 35, playerCoverMode: 'square',
    uiHidden: uiHiddenOf(),
    interfaceFont: 'Proxima Soft',
    interfaceFontSize: INTERFACE_FONT_SIZE.default,
    progressBarStyle: 'classic',
    windowEffect: 'off',
    acrylicTransparency: 45,
    hyperglassFrost: 35,
    hyperglassTint: 54,
    lyricsSources: LYRICS_SOURCE_IDS.slice(),  /* включённые источники, сверху вниз */
    lyricsPresentation: DEFAULT_LYRICS_PRESENTATION,
    volume: 0.7,   /* gain 0..1 (не позиция ползунка) — переживает перезапуск */
    /* эквалайзер и транспорт (см. блок afx* выше). eqGains — дБ по полосам
       EQ_BANDS, порядок и длина заданы там; здесь только значения. speed —
       множитель, shiftPitch — высота едет вместе со скоростью (по умолчанию
       да, как у любой скорости на кассете), pitch — полутона поверх неё */
    eqOn: false, eqGains: EQ_FLAT.slice(),
    speed: 1, shiftPitch: true, pitch: 0,
  });
  const [sort,         setSort]         = useState('added');
  const [editingTitle, setEditingTitle] = useState(false);
  const [editValue,    setEditValue]    = useState('');
  const [scTracks,      setScTracks]      = useState([]);
  const [scLoading,     setScLoading]     = useState(false);
  const [scUpdating,    setScUpdating]    = useState(false);
  const [scError,       setScError]       = useState(null);
  const [scLogin,      setScLogin]       = useState({ pending: false, error: null });
  const [toast,         setToast]         = useState(null);
  const [toastExiting,  setToastExiting]  = useState(false);
  const [trackMenu,     setTrackMenu]     = useState(null);
  const [dlTrack,       setDlTrack]       = useState(null);   /* трек в диалоге скачивания */
  const [stationActive, setStationActive] = useState(null);
  const [discoveryLoading, setDiscoveryLoading] = useState(false);
  /* плейлисты: список во вкладке + активный (паттерн станции) + редактор */
  const [playlistActive, setPlaylistActive] = useState(null);
  const [playlists, setPlaylists]               = useState(null);
  const [playlistsLoading, setPlaylistsLoading] = useState(false);
  const [playlistsError,   setPlaylistsError]   = useState(null);
  const [creatingPlaylist, setCreatingPlaylist] = useState(false);
  const [editingPlaylist,  setEditingPlaylist]  = useState(null); /* { playlist, from } */
  /* состав плейлистов для чекбоксов в контекст-меню: { [plId]: Set<trackId> }.
     ref-версия не даёт плодить одинаковые запросы на каждый ре-рендер */
  const [plMembers, setPlMembers] = useState({});
  const plMembersRef = useRef({});
  const [accentRGB,     setAccentRGB]     = useState(null);
  /* Акцент Windows ('#rrggbb') — только для тонировки обложек «в цвет
     системы» и превью набора «Материал». null = ещё не спросили/система не
     отдала; тогда работает нейтральный серый. */
  const [winAccent,     setWinAccent]     = useState(null);
  const [loadingTrackId, setLoadingTrackId] = useState(null);
  const [errorTrackId,   setErrorTrackId]   = useState(null);
  const errorTimerRef = useRef(null);
  const [scPlayingTrack, setScPlayingTrack] = useState(null);
  const [scPlayingIdx,   setScPlayingIdx]   = useState(-1);
  const [libScrollTrigger,  setLibScrollTrigger]  = useState(0);
  const [libScrollTargetId, setLibScrollTargetId] = useState(null);
  const [searchFocused,    setSearchFocused]    = useState(false);
  const editCancelRef  = useRef(false);

  const lang = (settings.language || 'RU').toLowerCase();
  const langRef = useRef(lang);
  langRef.current = lang;
  const t = key => STRINGS[lang]?.[key] ?? STRINGS.ru[key] ?? key;

  /* ⚠️ подписи таитлбара назначаются ПО ИНДЕКСУ кнопки, а не по её
     смыслу. кнопки разворачивания больше нет, и если бы массив остался
     прежним, `titles[1]` достался бы кнопке «Свернуть» — она подписалась бы
     «Развернуть». при дальнейшем изменении набора кнопок править надо и
     сам набор, и этот массив — они связаны позицией. */
  useEffect(() => {
    const btns = document.querySelectorAll('#titlebar .win-btn');
    const titles = [t('minimize'), t('close')];
    btns.forEach((button, i) => {
      button.setAttribute('aria-label', titles[i]);
    });
  }, [lang]);

  useEffect(() => bindTopbarIconHover(document.getElementById('titlebar')), []);
  const autoHideTopbar = settings.autoHideTopbar !== false;
  useEffect(() => bindTopbarDock(document.getElementById('titlebar'), { autoHide:autoHideTopbar }), [autoHideTopbar]);

  const customTitlesRef = useRef({});
  customTitlesRef.current = settings.customTitles || {};

  const minDurationRef = useRef(30);
  minDurationRef.current = settings.minDuration ?? 30;

  const [libraryCoverRadius, setLibraryCoverRadius] = useState('3%');
  const playerArtRef  = useRef(null);
  useLayoutEffect(() => {
    const slot = playerArtRef.current;
    if (!slot) return;
    const measure = () => {
      const size = slot.getBoundingClientRect().width;
      if (!Number.isFinite(size) || size <= 0) return;
      // Match the library's radius ratio to the player's fixed 16px radius.
      const next = `${(1600 / size).toFixed(3)}%`;
      setLibraryCoverRadius(current => current === next ? current : next);
    };
    measure();
    let timer;
    const observer = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(measure, 120);
    });
    observer.observe(slot);
    return () => { clearTimeout(timer); observer.disconnect(); };
  }, []);
  const audioRef      = useRef(null);
  const hlsRef        = useRef(null);
  const handleNextRef  = useRef(null);
  const handlePrevRef  = useRef(null);
  /* для медиа-панели ОС: seek/позиция нужны вне рендера, из обработчиков
     setActionHandler, которые регистрируются ОДИН раз на пустой deps */
  const handleSeekRef  = useRef(null);
  const trackRef       = useRef(null);
  /* для History API: обработчик popstate читает ТЕКУЩИЙ view, чтобы понять,
     куда вообще возвращаемся. нужен ref, а не замыкание — эффект подписан
     один раз и не должен переподписываться на каждый view.
     ⚠️ само присваивание handleNavRef.current — НИЖЕ по файлу, сразу после
     определения handleNav: здесь он ещё в TDZ и чтение упало бы */
  const viewRef        = useRef('home');
  const handleNavRef   = useRef(null);
  /* в какой view нас должен был привести popstate. сверяется по ФАКТУ
     достижения, а не гасится флагом: handleNav умеет не переключить view
     (гард редактора плейлиста), и флаг в этом случае залипал бы навсегда,
     тихо отключив запись в истории навсегда */
  const popTargetRef   = useRef(null);
  /* монтирование ≠ переход: первый прогон эффекта истории запись не пушит */
  const histInitRef    = useRef(false);
  const artEntranceRef    = useRef(null);
  const playerInfoRef  = useRef(null);
  const isPlayingRef   = useRef(false);
  const homeScrollRef     = useRef(null);
  const scTracksRef       = useRef([]);
  const scAuthRef         = useRef(null);
  const signedOutAuthRef = useRef(null);
  const likesRequestRef = useRef(0);
  const coversGenerationRef = useRef(0);
  const likeWritesRef = useRef(new Map());
  const playlistsRequestRef = useRef(0);
  const openPlaylistRequestRef = useRef(0);
  const isScSessionCurrent = useCallback(auth => scAuthRef.current === auth && signedOutAuthRef.current !== auth, []);
  const scLoginPendingRef = useRef(false);
  const scFreshLoginRef   = useRef(null);
  const scCacheRef        = useRef([]);
  const scCacheMapRef     = useRef(new Map());
  const artistCacheRef    = useRef(new Map());
  const prevSearchRef     = useRef('');
  const prevViewRef       = useRef('search');
  const homeSearchRef     = useRef(null);
  const libSearchRef      = useRef(null);
  const searchViewRef     = useRef(null);
  const artistPlaybackViewRef = useRef(null);
  const discordTimerRef    = useRef(null);
  const discordScrubbingRef = useRef(false);
  const discordPushRef     = useRef(null);
  const discordLocalStartRef = useRef(null);
  const discordProgressRef = useRef(0);
  /* статус rpc приходит из main ('off'|'connecting'|'connected'|'disconnected').
     раньше ошибки подключения глотались пустым catch и в ui было видно ровно
     то же, что при «всё работает» — отличить нельзя было */
  const [discordStatus, setDiscordStatus] = useState('off');
  /* null = настройки ещё не прочитаны (см. эффект включения rpc ниже) */
  const [rpcWanted, setRpcWanted] = useState(null);
  const [startupReady, setStartupReady] = useState(false);
  const [startupFinished, setStartupFinished] = useState(false);
  const [appliedWindowEffect, setAppliedWindowEffect] = useState('off');
  const [startupMaterialReady, setStartupMaterialReady] = useState(false);
  const windowEffectRequest = useRef(Promise.resolve());
  const nativeWindowEffect = useRef(null);
  const acrylicBackground = acrylicTint(settings);
  const glassBackground = hyperglassBackground(settings);
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  const interfaceFont = settings.interfaceFont === 'custom' ? settings.customInterfaceFont : settings.interfaceFont;
  useInterfaceFont(interfaceFont);
  useInterfaceFontSize(settings.interfaceFontSize);
  const trackSwitchingRef  = useRef(false);
  const filteredRef       = useRef([]);
  const libraryScanRef    = useRef(0);
  const filteredScRef     = useRef([]);
  const searchRef         = useRef('');
  const searchQueueRef    = useRef(null);
  const stationRequestRef = useRef(null);
  const discoveryRequestRef = useRef(null);
  const queueEndRequestRef = useRef(null);
  const scPlaybackOriginRef = useRef(null);
  const localPlaybackQueueRef = useRef(null);
  /* токен текущей загрузки SC-трека: handleScTrackClick делает await'ы, и без
     guard'а два быстрых клика давали гонку — включался не тот трек */
  const scReqRef          = useRef(0);
  const deckLoadRef = useRef(null);
  function invalidateDeckLoad() {
    deckLoadRef.current?.abort();
    deckLoadRef.current = null;
    return ++scReqRef.current;
  }
  const stationQueueRef   = useRef(null);
  const autoplayStationRef = useRef(false);
  const playlistQueueRef  = useRef(null);
  const playlistsRef      = useRef(null);
  const membersBusyRef    = useRef({});   /* plId -> true, пока едет состав для чекбоксов */
  const albumKindLogged   = useRef(false); /* один лог playlist_kind за сессию */
  const playlistActiveRef = useRef(null); /* зеркало playlistActive для хендлеров вне рендера */
  /* Порядок перемешивания — перестановка + курсор внутри одного объекта (см.
     src/playback/shuffle.js). Раньше здесь были три отдельных ref'а: массив порядка,
     курсор и флаг «не пересобирай» для эффекта [shuffle]. Перестановку двигали
     руками десять мест, и все они должны были сходиться; теперь у движка есть
     peek() (ничего не меняет) и commit() (двигает). */
  const shuffleStateRef = useRef(null);
  const scPlayingTrackRef = useRef(null);
  const volumeRef         = useRef(0.7);
  const settingsRef       = useRef({});
  /* Две разные деки меняются ролями после каждого перехода. */
  const xfadeTimerRef   = useRef(null);   // цикл громкости двух дек, включая свёрнутое окно
  const deckBRef        = useRef(null);   // второй <audio> — «standby»
  const deckBHlsRef     = useRef(null);   // hls-инстанс второй деки
  const outgoingRef     = useRef(null);   // { audio, hls } — уходящая дека
  const xfadeRef        = useRef(null);   // { from, to, envelope } — идущее перекрытие
  const xfadePrimeRef   = useRef(null);   // предзагруженный следующий трек
  const xfadeTickRef    = useRef(null);
  const localTracksRef  = useRef([]);
  const [queuedTracks, setQueuedTracks] = useState([]);
  const [queueOpen, setQueueOpen] = useState(false);
  const [queueInstant, setQueueInstant] = useState(false);
  const queueDisplayRef = useRef({ entries: [], upcoming: [] });
  const queueToggleRef = useRef(null);
  const queueBackRef = useRef(null);
  const focusQueueToggleRef = useRef(false);
  function toggleQueue(event) {
    const keyboard = event.detail === 0 || event.key === 'Escape';
    focusQueueToggleRef.current = keyboard;
    setQueueInstant(keyboard);
    setQueueOpen(open => !open);
  }
  useLayoutEffect(() => {
    if (!focusQueueToggleRef.current) return;
    focusQueueToggleRef.current = false;
    (queueOpen ? queueBackRef : queueToggleRef).current?.focus({ preventScroll:true });
  }, [queueOpen]);
  const [, refreshPlaybackQueue] = useReducer(value => value + 1, 0);
  const queuedTracksRef = useRef(queuedTracks);
  const queuedTrackIdRef = useRef(0);
  const queueRunRef = useRef(null);
  /* очередь/режим нужны peek'у следующего трека, а он крутится из setInterval
     с пустым списком deps — читать state он не увидит, поэтому зеркалим */
  const shuffleOnRef      = useRef(false);
  const repeatRef       = useRef('off');
  /* Движок перемешивания один на приложение и создаётся один раз: он держит
     позицию, и пересоздание на каждом рендере обнуляло бы её. */
  if (!shuffleStateRef.current) {
    shuffleStateRef.current = new Shuffle({ repeat: () => repeatRef.current });
  }
  const localShuffleRef = useRef(null);
  if (!localShuffleRef.current) {
    localShuffleRef.current = new Shuffle({ repeat: () => repeatRef.current });
  }
  // Геометрия для полёта обложки берётся из текущей сетки при навигации.
  const findArtEl = useCallback((id) => {
    return homeScrollRef.current?.querySelector(`[data-sewer-art="${CSS.escape(String(id))}"]`) || null;
  }, []);
  scTracksRef.current = scTracks;
  searchRef.current   = search;
  scAuthRef.current   = settings.soundcloudAuth;
  isPlayingRef.current = isPlaying;
  volumeRef.current    = volume;
  scPlayingTrackRef.current = scPlayingTrack;
  playlistActiveRef.current = playlistActive;
  shuffleOnRef.current = shuffle;
  repeatRef.current  = repeat;
  settingsRef.current  = settings;
  localTracksRef.current = tracks;
  /* `trackIdx === -1` — «трек не выбран». Раньше индекс начинался с нуля, и
     `tracks[trackIdx]` отдавал первый файл папки ещё до всякого клика: в
     плеере сразу стоял первый трек каталога, и он же считался текущим для
     подсветки строк библиотеки и присутствия discord. Теперь выбор делает
     пользователь, а до выбора плеер пустой.

     ⚠️ `|| tracks[0]` из старого выражения убран СОЗНАТЕЛЬНО: именно он
     молча подставлял первый трек, даже когда индекс пуст. */
  const currentTrack = scPlayingTrack || (trackIdx >= 0 ? tracks[trackIdx] : null) || BLANK_TRACK;
  const currentCover = useTrackCover(currentTrack, true, trackArtwork);
  const track = useMemo(() => currentCover && currentCover !== currentTrack.coverUrl
    ? currentTrack.path ? { ...currentTrack, coverUrl: currentCover } : withScArtwork(currentTrack, currentCover)
    : currentTrack, [currentTrack, currentCover]);
  const progressBarStyle = settings.progressBarStyle;
  const classicProgressBar = progressBarStyle === 'classic';
  const soundCloudWaveform = useSoundCloudWaveform(scPlayingTrack, settings.soundcloudAuth, playerVisible && progressBarStyle === 'waveform');
  const playerDisplayTrack = pendingPlayerTrack || track;
  const playerLayout = playerLayoutOf(settings);
  useLayoutEffect(() => {
    const titlebar = document.getElementById('titlebar');
    if (titlebar) titlebar.dataset.playerLayout = playerLayout;
  }, [playerLayout]);
  const fxPlacement = fxPlacementOf(settings);
  const legacyPlayer = playerLayout === 'v1';
  const playerTitle = playerDisplayTrack.title || t('track_untitled');
  const playerArtist = formatArtistDisplay(playerDisplayTrack.artist);
  const playerArtistParts = scPlayingTrack || pendingPlayerTrack ? splitArtists(playerDisplayTrack.artist) : null;
  const librarySide = legacyPlayer || settings.playerLibrarySide === 'left' ? 'left' : 'right';
  const inlineLyrics = settings.lyricsPlacement === 'player';
  const lyricsInSidebar = lyricsOpen && !inlineLyrics;
  const libraryBelow = !legacyPlayer && libraryDockedBelow && !lyricsInSidebar && !fxOpen && !queueOpen;
  const sidebarCollapsed = libCollapsed && !fxOpen;
  const soloPlayer = sidebarCollapsed && !partyOpen && !lyricsOpen && !queueOpen
    && !Object.values(externalOpen).some(Boolean);
  const partySide = librarySide === 'left' ? 'right' : 'left';
  const compactSidebars = partyOpen && !sidebarCollapsed && !libraryBelow;
  /* есть ли что показывать в плеере. Имя и мысль совпадают с локальной
     проверкой в обработчике перетаскивания (строка ниже по файлу): она
     читает refs намеренно, чтобы не тащить себя в deps обработчика
     mouseup, — поэтому это отдельная переменная, а не эта */
  const hasTrack = !!pendingPlayerTrack || !!scPlayingTrack || (trackIdx >= 0 && !!tracks[trackIdx]);
  const fullPlayerCover = settings.playerCoverMode === 'full' && hasTrack;
  const lyricsInPlayer = inlineLyrics && lyricsOpen && hasTrack;
  const clearPendingPlayerTrack = id => setPendingPlayerTrack(current =>
    current && String(current.id) === String(id) ? null : current);

  useEffect(() => {
    if (!track?.coverUrl) { setAccentRGB(null); return; }
    let cancelled = false;
    extractAccentColor(track.coverUrl).then(c => {
      if (!cancelled) setAccentRGB(c);
    });
    return () => { cancelled = true; };
  }, [track?.id, track?.coverUrl]);

  // computed app-wide accent: cover-derived when mode='cover', preset when 'color',
  // дефолтный серый когда 'off' (и пока у cover-режима нет извлечённого цвета)
  const appAccent = useMemo(() => themeAccent(settings, accentRGB), [settings.accentMode, settings.theme, accentRGB]);

  /* Тема → css-переменные. Единственное место, где тема покидает react и
     попадает в документ: всё остальное читает `var(...)` и потому не знает,
     откуда взялось значение.

     Порядок важен. Переменные пишутся на :root инлайном, а `--bg` у
     материала окна переопределён на body — то есть НАСЛЕДУЕТСЯ вниз и
     перебивает наше. Поэтому при материале свои --bg/--bg-image снимаются
     совсем (removeProperty), а не пишутся «правильным» значением: иначе мы
     бы затирали полупрозрачность мики своим сплошным цветом.

     Второй момент: --accent и --accent-rgb лерпятся отдельным эффектом
     ниже, и --accent-line-b завязан на --accent2-rgb, а НЕ на --accent.
     Иначе при градиентном акценте левый край догонял бы правый по
     полсекунды — левая половина палочки была бы старым цветом, правая
     новым, и градиент выглядел бы как полоса смаза. */
  useLayoutEffect(() => {
    // Удерживаем прежний фон до переключения материала под подложкой.
    if (windowEffectOf(settings.windowEffect) !== appliedWindowEffect) return;
    const t = cleanTheme(settings.theme);
    const st = document.documentElement.style;
    const bgMode = appliedWindowEffect === 'off' ? t.bgMode : 'default';
    const solid = appliedWindowEffect === 'off' ? themeBackgroundColor(t) : THEME_DEFAULT.bgColor;
    if (bgMode !== 'default') st.setProperty('--bg', solid);
    else st.removeProperty('--bg');
    if (bgMode === 'color' || bgMode === 'default') st.removeProperty('--bg-image');
    else st.setProperty('--bg-image', themeBgImage({ ...t, bgMode }));
    if (bgMode === 'default') st.removeProperty('--startup-surface');
    else st.setProperty('--startup-surface', 'rgb(0 0 0 / .55)');
    /* Меню и диалоги используют реальную палитру активного фона. Для
       градиента берём середину двух цветов, для «Обложки» тонируем базовый
       фон живым акцентом, который уже обновляется при смене обложки. */
    const popBgColor = bgMode === 'cover'
      ? `color-mix(in srgb, ${THEME_DEFAULT.bgColor} 88%, var(--accent))`
      : bgMode === 'gradient' ? mixHex(t.bgColor, t.bgColor2)
        : solid;
    st.setProperty('--pop-bg', `color-mix(in oklch, ${popBgColor} 32%, var(--pop-surface))`);
    st.setProperty('--radius', `${t.radius}px`);
    /* Второй цвет полоски прогресса (см. #accent-fill в styles.css) отдельного
       класса не требует: правый край градиента ссылается на --accent2-rgb с
       fallback на --accent-rgb. Пока «второй цвет» выключен, переменная снята
       и градиент схлопывается в один цвет. */
    const a2 = t.accentGrad && hexToRgb(t.accent2);
    if (a2) {
      st.setProperty('--accent2',     `rgb(${a2.r}, ${a2.g}, ${a2.b})`);
      st.setProperty('--accent2-rgb', `${a2.r}, ${a2.g}, ${a2.b}`);
    } else {
      st.removeProperty('--accent2');
      st.removeProperty('--accent2-rgb');
    }
  }, [settings.theme, settings.windowEffect, appliedWindowEffect]);

  /* режим «Выкл»: глушим все свечения — body-класс для css-правил,
     --glow-opacity для inline-глоу, LIVE_GLOW для canvas; подписчики
     акцента дёргаются чтобы слайдер громкости перерисовался */
  useEffect(() => {
    const off = settings.accentMode === 'off';
    document.body.classList.toggle('glow-off', off);
    document.documentElement.style.setProperty('--glow-opacity', off ? '0' : '1');
    LIVE_GLOW.on = !off;
    _accentSubs.forEach(fn => fn());
  }, [settings.accentMode]);

  /* Акцент Windows. Спрашиваем сразу при старте, а не только при включении
     режима: превью набора «Материал» в настройках красится этим же цветом, и
     серое превью обещало бы не то. На focus перезапрашиваем: человек мог
     поменять акцент в параметрах Windows, не закрывая плеер. Один вызов DWM —
     цена нулевая. */
  useEffect(() => {
    let alive = true;
    const load = () => {
      window.electronAPI.systemAccent?.().then(hex => {
        if (alive && typeof hex === 'string' && hex) setWinAccent(hex);
      }).catch(() => {});
    };
    load();
    window.addEventListener('focus', load);
    return () => {
      alive = false;
      window.removeEventListener('focus', load);
    };
  }, []);

  /* «Обложки в цвет»: две css-переменные, которые читает CoverTint.
     Сила — прямо из настроек; ноль тоже валиден (слой просто прозрачный),
     поэтому отдельного «рендерить или нет» не нужно — и обложки в десяти
     местах не пришлось бы обвязывать условием.
     Цвет — один на всё приложение, см. эффект ниже. */
  useEffect(() => {
    document.documentElement.style.setProperty('--cover-tint', String(settings.coverTintMode === 'off' ? 0 : (settings.coverTint ?? 0)));
  }, [settings.coverTint, settings.coverTintMode]);
  useLayoutEffect(() => {
    const root = document.documentElement;
    root.toggleAttribute('data-cover-acrylic', settings.coverEffect === 'acrylic');
    root.style.setProperty('--cover-image-opacity', String(1 - coverTransparencyOf(settings) / 100));
  }, [settings.coverEffect, settings.coverTransparency]);

  /* цвет: ОДИН на всё приложение. В режиме «от обложки» это оттенок ТЕКУЩЕГО
     трека — переключил трек, и перекрасился весь список (переход делает
     css-транзишн на самом слое, см. CoverTint).
     оттенок берём из accentRGB, а не из appAccent: appAccent зависит от
     «режима акцента» (бывает фиксированным цветом) и поднят по светлоте ради
     читаемости текста, а обложкам нужен именно цвет картинки.
     насыщенность поднимаем: у средней по обложке она 30–40%, и бленд color с
     таким источником не дал бы цвета вовсе. ч/б обложку не трогаем — у серой
     картинки оттенка нет, принудительная насыщенность дала бы случайный
     красный. */
  useEffect(() => {
    const { r, g, b } = themeCoverTint(settings, accentRGB, winAccent);
    document.documentElement.style.setProperty('--cover-tint-rgb', [r, g, b].join(', '));
  }, [settings.coverTintMode, settings.coverTintColor, accentRGB, winAccent]);

  // push accent to CSS var so var(--accent) works everywhere
  // animated lerp: акцент плавно перетекает от текущего цвета к целевому
  const accentAnimRef = useRef({ r: 178, g: 178, b: 178 });
  const accentRafRef  = useRef(0);
  useEffect(() => {
    const target = appAccent;
    const from   = { ...accentAnimRef.current };
    const root   = document.documentElement.style;
    const DUR = 400;
    const t0  = performance.now();
    const ease = x => x < 0.5 ? 4*x*x*x : 1 - Math.pow(-2*x + 2, 3) / 2;
    cancelAnimationFrame(accentRafRef.current);
    /* ⚠️ CSS-ПЕРЕМЕННЫЕ пишутся НЕ каждый кадр, а раз в ACCENT_STEP_MS.
       каждый setProperty на :root инвалидирует стиль ВСЕХ 25 потребителей
       --accent-rgb, и крупнее всех — AmbientGlow (2× обложки). плюс
       _accentSubs дёргает перерисовку canvas-слайдера громкости с shadowBlur.
       400мс × 60 = 24 полных инвалидации, при шаге 40мс — их ~10.
       НО это НЕ причина затормозов: пользовательский тест с фиксированным
       цветом (вместо «от обложки») лерп вообще не запускает — и полёт
       всё равно дёргался. троттлинг остался просто как дешёвый выигрыш. */
    const ACCENT_STEP_MS = 40;
    let lastWrite = -1e9, lastKey = -1;
    const step = now => {
      const p = Math.min(1, (now - t0) / DUR);
      const e = ease(p);
      const c = {
        r: Math.round(from.r + (target.r - from.r) * e),
        g: Math.round(from.g + (target.g - from.g) * e),
        b: Math.round(from.b + (target.b - from.b) * e),
      };
      accentAnimRef.current = c;
      /* `p >= 1` — обязательное исключение: иначе последний
         кадр, где цвет доехал до цели, попадёт в окно троттлинга и
         целевой цвет просто не запишется. пропуск по key — второй
         предохранитель */
      if (now - lastWrite >= ACCENT_STEP_MS || p >= 1) {
        const key = (c.r << 16) | (c.g << 8) | c.b;
        if (key !== lastKey) {
          lastKey = key; lastWrite = now;
          LIVE_ACCENT.r = c.r; LIVE_ACCENT.g = c.g; LIVE_ACCENT.b = c.b;
          root.setProperty('--accent',     `rgb(${c.r}, ${c.g}, ${c.b})`);
          root.setProperty('--accent-rgb', `${c.r}, ${c.g}, ${c.b}`);
          _accentSubs.forEach(fn => fn());
        }
      }
      if (p < 1) accentRafRef.current = requestAnimationFrame(step);
    };
    accentRafRef.current = requestAnimationFrame(step);
    return () => cancelAnimationFrame(accentRafRef.current);
  }, [appAccent]);

  /* Полоска прогресса у верхнего края окна (вне плеера). Заполнение двигается
     на timeupdate, поэтому элемент держим в ref, а не в state: ререндер App на
     каждый тик не нужен. Ищем лениво — разметка живёт в index.html, вне React. */
  const miniFillRef = useRef(null);
  const setMiniProgress = useCallback((p) => {
    const el = miniFillRef.current || (miniFillRef.current = document.getElementById('accent-fill'));
    if (!el) return;
    const k = p < 0 ? 0 : p > 1 ? 1 : p;
    el.style.transform = `scaleX(${k.toFixed(4)})`;
  }, []);

  /* Видимость полоски: ВНЕ плеера и только пока трек играет. Раньше на этом
     месте была статичная палочка акцента, горевшая ровно в плеере — то есть
     там, где прогресс и так есть на слайдере. Теперь наоборот: ушёл в
     библиотеку/поиск — сверху едет тонкая акцентная полоска, и по ней видно,
     что трек идёт, не возвращаясь в плеер.
     Считаем по паре view + playerVisible, а не по одному view: при уходе в
     настройки setView отложен на 300мс, и полоска успела бы выехать поверх ещё
     видимого плеера. */
  useEffect(() => {
    const inPlayer = view === 'player' && playerVisible;
    /* трек проверяем по источнику, а не по `track`: он всегда объект (фолбэк
       BLANK_TRACK), и это условие было бы всегда истинным */
    const hasTrack = !!scPlayingTrack || trackIdx >= 0;
    const show = !inPlayer && !!isPlaying && hasTrack;
    document.body.classList.toggle('mini-progress', show);
    /* при показе подтягиваем текущую позицию: пока полоска была скрыта,
       timeupdate её не двигал, а после смены трека progressRef уже обнулён */
    if (show) setMiniProgress(progressRef.current);
  }, [view, playerVisible, isPlaying, trackIdx, scPlayingTrack, setMiniProgress]);

  /* ❌ УДАЛЁН эффект подсветки тайтлбара в плеере.
     Здесь стояло `tb.style.background = linear-gradient(90deg, var(--bg),
     rgba(accent) 9% в центре, var(--bg))` — горизонтальное свечение акцентом
     через всю ширину полосы.
     Почему это и было то самое «свечение, из-за которого создаётся граница
     тайтлбара»: заливка ставилась ИНЛАЙНО, то есть перебивала и `background`
     из css, и `background: transparent` — тайтлбар снова становился
     единственной непрозрачной полосой в окне.
     Осталось только это затирание инлайнового стиля (на случай, если он
     остался в разметке от прошлой сборки): ❌ свой фон тайтлбару больше не
     ставим, он обязан быть прозрачным. */
  useEffect(() => {
    const tb = document.getElementById('titlebar');
    if (tb) tb.style.background = '';
  }, [view, playerVisible]);

  /* загружаем настройки и треки при старте */
  useEffect(() => {
    (async () => {
      try {
        const saved = await window.electronAPI.loadSettings();
        /* решение на подключение принимаем только после чтения файла настроек.
           ВНУТРИ async: `saved` объявлен тут же, и снаружи это ReferenceError.
           сразу после чтения, а не в конце: до сканa папки и остальной разбор —
           упало бы что-то одно, а rpc не включился бы вовсе */
        setRpcWanted(!!(saved?.discordRpc !== false));
        if (saved && Object.keys(saved).length) {
          setSettings(s => {
            const m = { ...s, ...saved };
            m.windowEffect = windowEffectOf(m.windowEffect);
            m.acrylicTransparency = acrylicTransparencyOf(m);
            m.hyperglassFrost = hyperglassFrostOf(m);
            m.hyperglassTint = hyperglassTintOf(m);
            if (m.windowEffect !== 'off') m.accentMode = 'off';
            if (!['classic', 'waveform', 'live'].includes(m.progressBarStyle)) m.progressBarStyle = 'classic';
            /* миграция старого accentMode ('default'|'lavender'|...|'cover')
               на новую пару accentMode ('off'|'color'|'cover') + accentPreset */
            if (!['off','color','cover'].includes(m.accentMode)) {
              if (m.accentMode !== 'cover' && ACCENT_PRESETS[m.accentMode]) m.accentPreset = m.accentMode;
              m.accentMode = (saved.accentMode === 'cover') ? 'cover' : 'color';
            }
            if (!ACCENT_PRESETS[m.accentPreset]) m.accentPreset = 'default';
            /* Перенос пресета в тему. accentPreset живёт только для этого:
               после переноса цвет лежит в theme.accent, и правка пикера уже
               не должна зависеть от того, какой образец был выбран.

               Уже существующую тему НЕ трогаем: первый же запуск после
               обновления затирал бы всё, что набрано руками. Второй цвет
               тоже — при переносе он обязан совпасть с первым, иначе
               включение «второго цвета» дало бы оттенок, которого никто
               не выбирал. */
            if (!m.theme || typeof m.theme !== 'object') {
              const p = ACCENT_PRESETS[m.accentPreset] || ACCENT_PRESETS.default;
              const hex = rgbToHex(p.r, p.g, p.b);
              m.theme = { ...THEME_DEFAULT, accent: hex, accent2: hex };
            }
            /* свои темы: тот же фильтр, что у всего остального — мусор из
               старого файла не должен ни упасть в рендер, ни затереть id */
            m.userThemes = cleanUserThemes(m.userThemes);
            m.theme = cleanTheme(m.theme, m.userThemes);
            /* Одноразовая миграция дефолтов темы. Маркер берём из `saved`, а НЕ из
               слитого `m`: сливание идёт как `{...s, ...saved}`, и в нём
               marker уже стоял бы из начального состояния — то есть всегда
               текущей версии, и миграция не сработала бы НИКОГДА, молча
               выглядя как «дефолт применился». Тронуты только активная тема
               и режим акцента — папка музыки, логин, переименования и
               список своих тем остаются как были. */
            if (saved.themeDefaults !== THEME_DEFAULTS_VERSION) {
              m.theme = defaultTheme();
              m.accentMode = 'cover';
              m.themeDefaults = THEME_DEFAULTS_VERSION;
            }
            /* список источников текста: выкидываем мусор и дубли, отсутствие
               поля (старый файл настроек) → все источники по умолчанию */
            m.lyricsSources = cleanLyricsSources(m.lyricsSources);
            m.lyricsPresentation = cleanLyricsPresentation(m.lyricsPresentation);
            /* найденный текст и ручные пары из карандаша — тот же фильтр,
               что у scTitles: мусор из старого файла не должен попасть ни в
               панель, ни обратно на диск */
            m.lyricsCache   = cleanLyricsCache(m.lyricsCache);
            m.lyricsQueries = cleanLyricsQueries(m.lyricsQueries);
            /* те же ворота для rpc: без них мусорное значение из старого файла
               настроек уезжало в main как есть (см. cleanDiscordSettings) */
            cleanDiscordSettings(m);
            cleanCrossfadeSettings(m);
            /* булев гейт по образцу cleanDiscordSettings: мусор из старого
               файла настроек не должен превращать тумблер в «включено» */
            m.ambientGlow = m.ambientGlow !== false;
            m.scTitles = cleanScTitles(m.scTitles);
            m.listeningHistory = cleanListeningHistory(m.listeningHistory);
            return m;
          });
          /* SC_TITLES заполняем СРАЗУ и СИНХРОННО, до всего, что зовёт
             mapScTrack (лайки, папка, станция). mapScTrack — функция
             модуля и settings не видит, а подмена должна попасть в трек уже
             в момент его создания. берём из `saved`, а не из `settings`:
             в этом замыкании settings ещё старое состояние, слитое значение
             живёт только внутри апдейтера */
          SC_TITLES.clear();
          const st0 = cleanScTitles(saved.scTitles);
          for (const id in st0) SC_TITLES.set(scTitleKey(id), st0[id]);
          /* Гонка: лайки грузятся из кэша своим эффектом и могут прийти
             РАНЬШЕ, чем прочитается settings.json — оба ждут ipc. Тогда в
             момент вызова mapScTrack Map была пуста, и переименования
             не оказалось. Переподставляем по месту. Кэш на диске НЕ трогаем
             (там должен лежать оригинал, см. applyScTitles) */
          if (SC_TITLES.size) {
            setScTracks(prev => applyScTitles(prev));
            setScPlayingTrack(p => (p ? applyScTitles([p])[0] : p));
          }
          if (typeof saved.volume === 'number') {
            /* громкость живёт и отдельным state (её ест audio и кроссфейд), но
               хранится в settings — иначе каждый запуск сбрасывалась на 0.7 */
            const g = Math.max(0, Math.min(1, saved.volume));
            setVolume(g);
            volumeRef.current = g;  /* до первого кадра, иначе звук рванёт на дефолте */
          }
        }
        if (!saved || Object.keys(saved).length === 0) {
          setSettings(s => ({ ...s, studioV2NoticeSeen:true, acrylicNoticeSeen:true }));
        }
        setSettingsLoaded(true);
        setStartupReady(true);
        if (saved?.musicFolder && libraryScanRef.current === 0) {
          const scanId = ++libraryScanRef.current;
          const minDuration = Number.isSafeInteger(saved.minDuration) && saved.minDuration >= 0 ? saved.minDuration : 30;
          const local = await window.electronAPI.scanMusicFolder(saved.musicFolder, minDuration);
          if (libraryScanRef.current === scanId && local.length > 0) {
            const ct = saved.customTitles || {};
            const withCustom = local.map(t => ct[t.path] ? { ...t, title: ct[t.path] } : t);
            trackArtwork.replaceLibrary(withCustom);
            setTracks(withCustom);
          }
        }
      } catch { setStartupReady(true); }
    })();
  }, []);

  // The debounce, reload, updater and native close share one ordered writer.
  const saveTimerRef = useRef(0);
  const settingsWriter = useRef(null);
  if (!settingsWriter.current) settingsWriter.current = createSettingsWriter(data => window.electronAPI.saveSettings(data));
  const flushSettings = useCallback(() => {
    clearTimeout(saveTimerRef.current);
    return settingsWriter.current.flush();
  }, []);
  const reportSettingsError = error => console.error('[settings]', error);
  useLayoutEffect(() => {
    if (settingsLoaded) settingsWriter.current.update(settings);
  }, [settings, settingsLoaded]);
  useEffect(() => {
    if (!settingsLoaded) return;
    saveTimerRef.current = setTimeout(() => flushSettings().catch(reportSettingsError), 350);
    return () => clearTimeout(saveTimerRef.current);
  }, [settings, settingsLoaded, flushSettings]);
  useEffect(() => {
    const api = window.electronAPI;
    const flush = () => flushSettings().catch(reportSettingsError);
    const off = api?.onSettingsFlush?.(async requestId => {
      await flush();
      await api.finishSettingsFlush(requestId).catch(reportSettingsError);
    });
    let reloading = false;
    const reload = async event => {
      event.preventDefault();
      if (reloading) return;
      reloading = true;
      await flush();
      event.detail();
    };
    window.addEventListener('beforeunload', flush);
    window.addEventListener('sewer:reload-request', reload);
    return () => {
      off?.();
      window.removeEventListener('beforeunload', flush);
      window.removeEventListener('sewer:reload-request', reload);
    };
  }, [flushSettings]);

  useEffect(() => {
    if (!settingsLoaded) return;
    try { window.electronAPI.setLoginItem?.(settings.startWithWindows); } catch {}
  }, [settingsLoaded, settings.startWithWindows]);

  useEffect(() => {
    const finish = () => setStartupFinished(true);
    window.addEventListener('sewer:startup-finished', finish);
    if (document.getElementById('startup-splash')?.dataset.finished) finish();
    return () => window.removeEventListener('sewer:startup-finished', finish);
  }, []);
  // При обычном запуске это начинает ролик, при Ctrl+R завершает передачу темы.
  useEffect(() => {
    if (!startupReady || !startupMaterialReady) return;
    const id = requestAnimationFrame(() => window.dispatchEvent(new Event('sewer:startup-ready')));
    return () => cancelAnimationFrame(id);
  }, [startupReady, startupMaterialReady]);
  useLayoutEffect(() => {
    document.body.classList.toggle('effect-mica', appliedWindowEffect === 'mica');
    document.body.classList.toggle('effect-acrylic', appliedWindowEffect === 'acrylic');
    document.body.classList.toggle('effect-hyperglass', appliedWindowEffect === 'hyperglass');
    document.body.style.setProperty('--acrylic-tint', acrylicBackground);
    document.body.style.setProperty('--hyperglass-tint', glassBackground);
  }, [appliedWindowEffect, acrylicBackground, glassBackground]);

  useEffect(() => {
    if (!startupReady) return;
    const effect = windowEffectOf(settings.windowEffect);
    let stale = false;
    windowEffectRequest.current = windowEffectRequest.current.then(async () => {
      if (stale) return;
      const cover = document.getElementById('window-material-cover');
      const needsSwitch = nativeWindowEffect.current !== effect;
      if (needsSwitch && nativeWindowEffect.current !== null && cover && !reducedMotionNow()) {
        cover.classList.add('visible');
        // Сменить материал Windows, пока его закрывает непрозрачная подложка.
        getComputedStyle(cover).opacity;
        await Promise.allSettled(cover.getAnimations().map(animation => animation.finished));
        if (stale) return;
      }
      const frost = effect === 'hyperglass' ? hyperglassFrostOf(settingsRef.current) : undefined;
      const ok = !needsSwitch || await window.electronAPI.setWindowEffect(effect, frost).catch(() => false);
      let actual = ok ? effect : 'off';
      if (!ok && effect === 'hyperglass' && !stale) {
        actual = await window.electronAPI.setWindowEffect('acrylic').catch(() => false) ? 'acrylic' : 'off';
      }
      nativeWindowEffect.current = actual;
      if (stale) return;
      flushSync(() => {
        setAppliedWindowEffect(actual);
        setStartupMaterialReady(true);
      });
      cover?.classList.remove('visible');
      if (!ok && effect !== 'off') {
        setSettings(s => s.windowEffect === effect ? { ...s, windowEffect:actual } : s);
        showToast(t(effect === 'hyperglass' && actual === 'acrylic' ? 'hyperglass_fallback'
          : effect === 'mica' ? 'mica_unsupported' : 'acrylic_unsupported'));
      }
    });
    return () => { stale = true; };
  }, [startupReady, settings.windowEffect]);

  useEffect(() => {
    if (settings.windowEffect !== 'hyperglass' || appliedWindowEffect !== 'hyperglass') return;
    const canvas = document.getElementById('hyperglass-frame');
    const context = canvas?.getContext('2d');
    let active = true;
    let pending = false;
    let timer;
    const update = async () => {
      if (!active || document.hidden || pending) return;
      pending = true;
      try {
        if (!context) throw new Error('HyperGlass canvas is unavailable');
        const packet = await window.electronAPI.updateHyperGlass(hyperglassFrostOf(settingsRef.current));
        if (!active || document.hidden) return;
        if (!(packet instanceof ArrayBuffer)) throw new Error('Invalid HyperGlass frame');
        if (packet.byteLength) {
          const header = new DataView(packet);
          const width = header.getUint32(0, true);
          const height = header.getUint32(4, true);
          const pixels = new Uint8ClampedArray(packet, 8);
          if (canvas.width !== width) canvas.width = width;
          if (canvas.height !== height) canvas.height = height;
          context.putImageData(new ImageData(pixels, width, height), 0, 0);
        }
        timer = setTimeout(update, 45);
      } catch (error) {
        if (!active) return;
        console.error('[hyperglass]', error);
        setSettings(s => s.windowEffect === 'hyperglass' ? { ...s, windowEffect:'acrylic' } : s);
        showToast(t('hyperglass_fallback'));
      } finally {
        pending = false;
      }
    };
    const releaseFrame = () => {
      clearTimeout(timer);
      if (canvas) canvas.width = canvas.height = 0;
    };
    const syncVisibility = () => {
      if (document.hidden) releaseFrame();
      else update();
    };
    document.addEventListener('visibilitychange', syncVisibility);
    syncVisibility();
    return () => {
      active = false;
      document.removeEventListener('visibilitychange', syncVisibility);
      releaseFrame();
    };
  }, [settings.windowEffect, appliedWindowEffect, lang]);

  /* инициализация Audio */
  useEffect(() => {
    /* после hot-reload это ТОТ ЖЕ элемент, что играет прямо сейчас: новый дал
       бы тишину в интерфейсе, а старый остался бы в графе и продолжал играть
       мимо наших обработчиков, паузы и ползунков */
    const audio = audioRef.current || HOT_STORE.audio || new Audio();
    HOT_STORE.audio = audio;
    /* ⚠️ ДО первого `src` и всегда, даже если эквалайзер не включён.
       Как только элемент попадёт в AudioContext (createMediaElementSource),
       кросс-доменный поток без CORS-режима Chromium глушит целиком — трек
       просто замолкает. Поставить `crossOrigin` позже, чем присвоен `src`,
       уже бесполезно: запрос ушёл в no-cors, и лечится это только перезагрузкой
       трека. Проверено: CDN soundcloud отдаёт `access-control-allow-origin: *`,
       asset-протокол tauri — заголовок с origin окна, hls идёт через MSE
       (blob:), где CORS не участвует. */
    audio.crossOrigin = 'anonymous';
    audio.volume = volume;
    audioRef.current = audio;
    // React Refresh keeps refs. Settle an old transition without stopping the
    // current deck, then bind both elements to this version of the handlers.
    abortCrossfade();

    /* ⚠️ Обработчики общие для ОБЕИХ дек, а не только для первой. Проверка
       «эта дека вообще текущая» обязательна: уходящая дека во время
       перекрытия продолжает слать timeupdate, и без фильтра она перетирала
       progressRef у следующего трека — шкала и полоса в дискорде прыгали
       назад на каждом кадре кроссфейда. */
    const onTime  = handleDeckTime(audio);
    const onEnded = handleDeckEnded(audio);
    bindDeck(audio, onTime, onEnded, handleDeckPlayback(audio));
    const standby = deckBRef.current;
    if (standby && standby !== audio) bindDeck(standby, handleDeckTime(standby), handleDeckEnded(standby), handleDeckPlayback(standby));

    return () => {
      for (const deck of new Set([audioRef.current, deckBRef.current, outgoingRef.current?.audio, audio])) {
        if (!deck) continue;
        unbindDeck(deck);
        if (!hotSwapping && deck.__sewTransport) {
          deck.removeEventListener('loadstart', deck.__sewTransport);
          deck.__sewTransport = null;
        }
      }
      /* подмена модуля: элемент и граф продолжают жить, обработчики заново
         навесит следующий mount. всё, что ниже, оборвало бы трек — а значит
         обрывало бы музыку на каждой правке файла */
      if (hotSwapping) return;
      invalidateDeckLoad();
      clearTimeout(errorTimerRef.current);
      abortCrossfade();
      audioRef.current?.pause();
      if (audioRef.current) audioRef.current.src = '';
      destroyHls();
      /* вторая дека жила своей жизнью и про этот cleanup ничего не знала:
         на размонтировании оставался висящий hls и играющий <audio> */
      if (deckBRef.current) {
        deckBRef.current.pause();
        deckBRef.current.src = '';
      }
      if (deckBHlsRef.current) { try { deckBHlsRef.current.destroy(); } catch {} }
      if (outgoingRef.current?.hls) { try { outgoingRef.current.hls.destroy(); } catch {} }
      deckBRef.current = deckBHlsRef.current = outgoingRef.current = xfadeRef.current = null;
    };
  }, []);

  /* настройки → звуковой граф: эквалайзер, скорость, тон.

     Один эффект на всё, а не два: `afxAttach` умеет подключить деку и сразу
     применить уже сложившийся профиль, но порядок «включить полосы → потом
     подключить» пришлось бы держать вручную, и однажды он бы разъехался.
     Деки подключаются здесь на каждой правке просто потому, что `afxAttach`
     идемпотентен: уже подключённый элемент он возвращает из Map.

     Первые две деки создаются лениво (вторая — на первом кроссфейде), и
     `ensureDeckB` подключает себя сам: иначе она играла бы в обход фильтров. */
  const spatialEnabled = settings.spatial?.enabled === true;
  const spatialPreview = useRef(null);
  useEffect(() => {
    const gains = Array.isArray(settings.eqGains) && settings.eqGains.length === EQ_BANDS.length
      ? settings.eqGains.map(v => Math.max(-EQ_GAIN_MAX, Math.min(EQ_GAIN_MAX, Number(v) || 0)))
      : EQ_FLAT;
    const speed = partyActive ? 1 : Math.min(SPEED_MAX, Math.max(SPEED_MIN, Number(settings.speed) || 1));
    const pitch = partyActive ? 0 : Math.max(-PITCH_MAX, Math.min(PITCH_MAX, Math.round(Number(settings.pitch) || 0)));
    const eqOn  = !!settings.eqOn;
    const keep  = settings.shiftPitch === false;   /* false = высота едет со скоростью */

    if (!eqOn && speed === 1 && pitch === 0 && !spatialEnabled) {
      /* всё по умолчанию. Граф, если он уже поднят, не рвём: createMediaElementSource
         необратим, деки пришлось бы пересоздавать, а это потеря текущего
         воспроизведения ради нулевой экономии */
      afxApplyEq(false);
      afxTransport({ speed: 1, pitch: 0, preserve: keep });
      afxEnsureBus();
      return;
    }

    afx();
    afxEnsureBus();
    afxAttach(audioRef.current);
    afxAttach(deckBRef.current);
    afxApplyEq(eqOn, gains);
    afxTransport({ speed, pitch, preserve: keep });
    afxResume();     /* контекст мог родиться посреди уже играющего трека */
  }, [settings.eqOn, settings.eqGains, settings.speed, settings.pitch, settings.shiftPitch, partyActive, spatialEnabled]);
  useEffect(() => {
    afxApplySpatial(spatialSettings(settings.spatial), spatialPreview.current);
  }, [settings.spatial]);

  /* Автоплей-политика: контекст, созданный не в жесте, стартует suspended, а
     звук из media-элемента идёт ТОЛЬКО через граф — то есть играет трек и
     молчит. Один слушатель на документ дешевле, чем ловить каждый play. */
  useEffect(() => {
    const wake = () => afxResume();
    window.addEventListener('pointerdown', wake, true);
    window.addEventListener('keydown', wake, true);
    return () => {
      window.removeEventListener('pointerdown', wake, true);
      window.removeEventListener('keydown', wake, true);
    };
  }, []);

  /* смена трека — обновляем src */
  useEffect(() => {
    if (partyClientRef.current?.role === 'guest') return;
    const audio = audioRef.current;
    if (!audio || !track) return;
    if (scPlayingTrack) return; // SC-трек управляется через handleScTrackClick
    /* hot-reload: тот же src уже стоит, а повторный `load()` начал бы трек с
       нуля прямо посреди прослушивания */
    const want = track.path ? fileSrc(track.path) : '';
    if (HOT_STORE.trackSrc === want && audio.__sewTrackPath === track.path) return;
    abortCrossfade();
    invalidateDeckLoad(); // a pending SoundCloud URL must not replace this local track
    HOT_STORE.trackSrc = want;
    discordLocalStartRef.current = null;
    destroyHls(); // если был HLS — уничтожить при переключении на локальный трек
    if (track.path) {
      const load = new AbortController();
      deckLoadRef.current = load;
      const isCurrent = () => !load.signal.aborted && audioRef.current === audio && audio.__sewTrackPath === track.path;
      audio.__sewTrackPath = track.path;
      audio.addEventListener('loadedmetadata', () => {
        if (!isCurrent()) return;
        const dur = Math.floor(audio.duration);
        if (Number.isFinite(dur) && dur > 0) setTracks(prev => prev.map(t => t.path === track.path ? { ...t, duration: dur } : t));
      }, { once: true, signal: load.signal });
      audio.src = want;
      audio.load();
      if (isPlayingRef.current) {
        restorePlaybackVolume(audio);
        const start = audio.play();
        discordLocalStartRef.current = start;
        start.then(() => {
          if (isCurrent()) restorePlaybackVolume(audio);
        }).catch(() => {
          if (isCurrent()) setIsPlaying(false);
        }).finally(() => {
          if (discordLocalStartRef.current !== start) return;
          discordLocalStartRef.current = null;
          discordPushRef.current?.(0);
        });
      }
    } else {
      audio.src = '';
    }
    progressRef.current = 0;
    /* без этого в присутствие уезжал прогресс ПРЕДЫДУЩЕГО трека: если новый
       не играет (пауза, ошибка загрузки), timeupdate не придёт и не поправит */
    discordProgressRef.current = 0;
  }, [trackIdx, track?.path, scPlayingTrack]);

  /* play / pause */
  useEffect(() => {
    if (partyClientRef.current?.role === 'guest') return; // The room follower owns guest playback.
    const audio = audioRef.current;
    if (!audio) return;
    if (isPlaying) {
      const request = scReqRef.current;
      let active = true;
      restorePlaybackVolume(audio);
      audio.play().catch(() => {
        if (active && request === scReqRef.current && audioRef.current === audio && isPlayingRef.current) setIsPlaying(false);
      });
      return () => { active = false; };
    } else {
      /* Пауза посреди перекрытия: уходящая дека встаёт на паузу и
         выбрасывается, следующая остаётся текущей. Раньше её просто не
         трогали — она продолжала играть в наушниках после того, как
         кнопка показала паузу. */
      if (xfadeRef.current || outgoingRef.current || xfadePrimeRef.current) abortCrossfade();
      if (!trackSwitchingRef.current) audio.volume = volumeRef.current;
      audio.pause();
    }
  }, [isPlaying]);

  /* громкость */
  useEffect(() => {
    /* Во время перекрытия обе деки живут по своей кривой, и их громкость
       пересчитывает rAF из volumeRef на каждом кадре. Присваивать полную
       громкость audioRef здесь нельзя — входящая дека отсахнёт в тишину
       ровно на один кадр и щёлкнет. */
    const xf = xfadeRef.current;
    if (xf) {
      const g = xfadeGains(xf);
      if (xf.from) xf.from.volume = g.out * volume;
      xf.to.volume = g.in * volume;
    } else if (audioRef.current) {
      audioRef.current.volume = volume;
    }
  }, [volume]);

  /* live-применение громкости при драге слайдера — без ререндера App.
     state коммитится один раз на mouseup */
  const handleVolumeLive = useCallback((v) => {
    volumeRef.current = v;
    const xf = xfadeRef.current;
    if (xf) {
      const g = xfadeGains(xf);
      if (xf.from) xf.from.volume = g.out * v;
      xf.to.volume = g.in * v;
    } else if (audioRef.current) {
      audioRef.current.volume = v;
    }
  }, []);

  /* коммит (mouseup): state + запись в settings, чтобы громкость помнилась
     между запусками. файл переписывается раз за отпускание ползунка */
  const handleVolumeCommit = useCallback((v) => {
    setVolume(v);
    setSettings(s => (s.volume === v ? s : { ...s, volume: v }));
  }, []);

  /* медиаклавиши */
  useEffect(() => {
    const api = window.electronAPI;
    if (!api?.onMediaPlayPause) return;
    const offPlayPause = api.onMediaPlayPause(() => togglePlayback());
    const offNext = api.onMediaNext?.(() => handleNextRef.current?.());
    const offPrev = api.onMediaPrev?.(() => handlePrevRef.current?.());
    return () => { offPlayPause?.(); offNext?.(); offPrev?.(); };
  }, []);

  const taskbarEnabled = !partyLocked && Boolean(scPlayingTrack || track.path);
  useEffect(() => {
    window.electronAPI?.setTaskbarPlayback?.({
      enabled: taskbarEnabled,
      playing: isPlaying,
    })?.catch(console.error);
  }, [taskbarEnabled, isPlaying]);

  /* Карточка-источник остаётся скрыта, пока единственный AlbumArt не долетит
     до слота плеера. Ошибка или медленная загрузка не должны блокировать
     переключение бесконечно. */
  const ART_READY_WAIT_MS = 900;
  useEffect(() => {
    if (!hero || !heroExiting) return;
    let alive = true, raf = 0;
    const t0 = performance.now();
    const wait = () => {
      if (!alive) return;
      const elapsed = performance.now() - t0;
      if (entryCoverFlightRef.current === 'started'
        || (!artReadyRef.current && elapsed < ART_READY_WAIT_MS)) {
        raf = requestAnimationFrame(wait); return;
      }
      setHero(null); setHeroExiting(false);
    };
    raf = requestAnimationFrame(wait);
    return () => { alive = false; cancelAnimationFrame(raf); };
  }, [hero, heroExiting]);

  /* gsap грузится лениво (см. шапку модуля) для анимаций входа в плеер.
     Прогреваем чанк в простое, чтобы разбор модуля не
     приходился на анимацию. Полёт обложки от gsap больше не зависит
     (он на Web Animations), это страховка для остальных твинов. */
  useEffect(() => {
    const ric = window.requestIdleCallback;
    if (!ric) { const t = setTimeout(() => { loadGsap(); }, 1200); return () => clearTimeout(t); }
    const id = ric(() => { loadGsap(); }, { timeout: 2500 });
    return () => window.cancelIdleCallback?.(id);
  }, []);

  /* Готовность общего AlbumArt: карточка-источник ждёт новый canvas-слой,
     а полёт начинается только с актуальной картинкой трека. */
  const artReadyRef = useRef(true);
  const entryCoverFlightRef = useRef('idle');
  useLayoutEffect(() => { artReadyRef.current = false; }, [playerDisplayTrack?.id, playerDisplayTrack?.coverUrl]);
  const handleArtReady = useCallback(() => { artReadyRef.current = true; }, []);
  const handleEntryCoverFlightStart = useCallback(() => {
    entryCoverFlightRef.current = 'started';
    setEntryCoverFlightStarted(true);
  }, []);
  const handleEntryCoverFlightComplete = useCallback(() => {
    entryCoverFlightRef.current = 'complete';
    setEntryCoverFlightStarted(false);
    setHeroExiting(true);
  }, []);
  const beginHeroFlight = useCallback(nextHero => {
    entryCoverFlightRef.current = 'idle';
    setEntryCoverFlightStarted(false);
    setHeroExiting(false);
    setReverseHero(null);
    setHero(nextHero);
  }, []);
  const handleExitCoverFlightComplete = useCallback(() => {
    entryCoverFlightRef.current = 'idle';
    setEntryCoverFlightStarted(false);
    setHero(null);
    setHeroExiting(false);
    setReverseHero(null);
  }, []);

  // Release the source card when the shared artwork reports that it has landed.
  // The timeout is only a guard for missing DOM targets or failed image loads.
  useLayoutEffect(() => {
    if (!hero) return;
    let alive = true;
    const fallback = setTimeout(() => {
      if (alive && entryCoverFlightRef.current !== 'complete') {
        // A cancelled WAAPI flight must never leave both the source card and
        // player cover hidden. Reveal the shared cover at its player slot.
        entryCoverFlightRef.current = 'fallback';
        setEntryCoverFlightStarted(false);
        setHeroExiting(true);
      }
    }, ART_READY_WAIT_MS + HERO_DUR_MS + 250);
    return () => { alive = false; clearTimeout(fallback); };
  }, [hero]);

  const artEntranceTweenRef = useRef(null);
  const artEntranceViewRef = useRef(null);
  useEffect(() => {
    const entered = artEntranceViewRef.current !== view;
    artEntranceViewRef.current = view;
    if (reduced) {
      artEntranceTweenRef.current?.kill();
      if (view === 'player' && !hero && artEntranceRef.current) {
        artEntranceRef.current.style.opacity = '1';
        artEntranceRef.current.style.transform = 'none';
      }
      return;
    }
    if (entered && view === 'player' && !hero && artEntranceRef.current) {
      artEntranceTweenRef.current?.kill();
      let alive = true;
      loadGsap().then(gsap => {
        if (!alive || !artEntranceRef.current) return;
        artEntranceTweenRef.current = gsap.fromTo(artEntranceRef.current,
          { opacity: 0, y: 14 },
          { opacity: 1, y: 0, duration: 0.5, ease: 'power2.out' }
        );
      });
      return () => { alive = false; artEntranceTweenRef.current?.kill(); };
    }
  }, [view, reduced]);

  /* плавный ресайз — отключаем transitions пока тянут окно */
  useEffect(() => {
    let t;
    const onResize = () => {
      document.body.classList.add('resizing');
      clearTimeout(t);
      t = setTimeout(() => document.body.classList.remove('resizing'), 150);
    };
    window.addEventListener('resize', onResize);
    return () => { window.removeEventListener('resize', onResize); clearTimeout(t); };
  }, []);

  /* ctrl+f → фокус на поиск */
  useEffect(() => {
    const handler = (e) => {
      if (e.ctrlKey && (e.key === 'f' || e.key === 'а')) {
        e.preventDefault();
        /* редактор плейлиста — оверлей поверх всего, и его поиск единственный
           видимый: без этой ветки ctrl+f уводил фокус под оверлей */
        if (view === 'playlistEditor' && editingPlaylist) { plEditorRef.current?.focusSearch?.(); }
        else if (view === 'search') { searchViewRef.current?.focus(); }
        else if (view === 'player') {
          if (libCollapsed || fxOpen || lyricsInSidebar || queueOpen) {
            focusPlayerSearch.current = true;
            setLibCollapsed(false);
            setFxOpen(false);
            if (lyricsInSidebar) setLyricsOpen(false);
            setQueueOpen(false);
          } else {
            libSearchRef.current?.focus();
            libSearchRef.current?.select();
          }
        }
        else { homeSearchRef.current?.focus(); homeSearchRef.current?.select(); }
      }
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [view, editingPlaylist, libCollapsed, fxOpen, lyricsInSidebar, queueOpen]);

  useLayoutEffect(() => {
    if (!focusPlayerSearch.current) return;
    focusPlayerSearch.current = false;
    libSearchRef.current?.focus();
    libSearchRef.current?.select();
  }, [libCollapsed, fxOpen, lyricsInSidebar, queueOpen]);

  /* Один снимок текущей деки; backend хранит последний и доставляет его
     независимо от обложки, сети и переподключения Discord. */
  const pushDiscord = useCallback((delay) => {
    if (discordScrubbingRef.current) return;
    clearTimeout(discordTimerRef.current);
    discordTimerRef.current = setTimeout(() => {
      if (discordScrubbingRef.current) return;
      const s = settingsRef.current;
      const currentTrack = trackRef.current;
      if (!s.discordRpc) return;
      // Keep the last activity while the next track is starting.
      if (isPlayingRef.current && (trackSwitchingRef.current || discordLocalStartRef.current)) return;
      const snapshot = discordSnapshot({
        track: currentTrack,
        originalTrack: scPlayingTrackRef.current ? scCacheMapRef.current.get(currentTrack?.id) : null,
        audio: audioRef.current, settings: s, playing: isPlayingRef.current,
        switching: trackSwitchingRef.current, progress: discordProgressRef.current,
      });
      if (!snapshot) { window.electronAPI?.discordClear?.(); return; }
      window.electronAPI?.discordUpdate?.(snapshot)?.catch?.(error => console.warn('[discord]', error));
    }, delay);
  }, [track, scPlayingTrack]);
  discordPushRef.current = pushDiscord;

  /* deps по полям трека, а не по track?.id: coverUrl у локальных приезжает
     асинхронно (loadCovers), duration уточняется в loadedmetadata. при
     deps по id эффект не перезапускался, и дискорд весь трек показывал
     не ту длительность и без обложки — он сам activity не перерисовывает.
     pushDiscord в списке обязателен: он пересобирается на каждый новый объект
     трека, и без него переименование (commitEdit) меняло title в state, но
     эффект держал старое замыкание — присутствие оставалось с прежним названием */
  useEffect(() => { pushDiscord(0); },
    [pushDiscord, track?.id, track?.coverUrl, track?.duration, isPlaying, scPlayingTrack,
      rpcWanted, settings.discordRpc, settings.discordTimestamp, settings.discordPause, settings.discordCover]);

  useEffect(() => {
    const timer = setInterval(() => discordPushRef.current?.(0), 5000);
    const wake = () => discordPushRef.current?.(0);
    window.addEventListener('focus', wake);
    document.addEventListener('visibilitychange', wake);
    return () => {
      clearInterval(timer);
      clearTimeout(discordTimerRef.current);
      window.removeEventListener('focus', wake);
      document.removeEventListener('visibilitychange', wake);
    };
  }, []);

  /* ── Медиа-панель ОС (Windows «Сейчас играет» / громкость) ────────────────
     ⚠️ ЭТО НЕ ДУБЛИРУЕТ globalShortcut в main.js, а дополняет его.
     globalShortcut перехватывает клавиши громкости/плеера ВСЕЙ СИСТЕМЫ
     и рисует своё уведомление; панель ОС при этом остаётся пустой — там
     нет ни названия трека, ни обложки, ни полосы прогресса, и кнопки в ней
     не работают. `navigator.mediaSession` — штатный путь: ОС сама рисует
     карточку с обложкой/названием/временем и вызывает наши обработчики.
     mediaSession и globalShortcut умеют сосуществовать: аппаратные клавиши
     уходят обоим, но аппаратные события ОС (`navigator.mediaSession` с
     `setActionHandler`) обрабатываются ОС самой и globalShortcut их не
     дублирует — дублирование возможно только если ОС шлёт и то и другое,
     поэтому play/pause/next/prev здесь просто зовут те же ref-обёртки. */
  useEffect(() => {
    if (!navigator.mediaSession) return;
    const ms = navigator.mediaSession;
    /* ⚠️ setActionHandler бросает TypeError на действиях, которых текущая
       браузерная сборка не знает. каждый в try/catch, иначе один
       неподдерживаемый action (напр. seekto на старом Electron) роняет
       весь эффект и не ставит НИ ОДНОЙ кнопки */
    const set = (action, fn) => { try { ms.setActionHandler(action, fn); } catch {} };
    /* ⚠️ объявлено ДО регистрации обработчиков: колбэки сработали бы и
       после (они вызываются ОС позже), но полагаться на порядок инициализации
       здесь нельзя — при любой перестановке строк это молча падает в TDZ */
    const seekTarget = (dir, d) => {
      const a = audioRef.current;
      const dur = a?.duration || 0;
      if (!dur) return 0;
      const jump = Math.max(1, Number(d?.seekOffset) || 10);
      const base = a.currentTime || 0;
      return Math.max(0, Math.min(1, (base + (dir === 'backward' ? -jump : jump)) / dur));
    };
    set('play',          () => { if (partyCanControl()) setIsPlaying(true); });
    set('pause',         () => { if (partyCanControl()) setIsPlaying(false); });
    set('previoustrack', () => { handlePrevRef.current?.(); });
    set('nexttrack',     () => { handleNextRef.current?.(); });
    set('stop',          () => { if (partyCanControl()) setIsPlaying(false); });
    set('seekbackward',  d => handleSeekRef.current?.(seekTarget('backward', d)));
    set('seekforward',   d => handleSeekRef.current?.(seekTarget('forward',  d)));
    /* seekto принимает абсолютное время — прокручивать надо от currentTime */
    set('seekto', d => {
      const t = d?.seekTime;
      if (typeof t === 'number' && Number.isFinite(t)) {
        const a = audioRef.current;
        const dur = a?.duration || trackRef.current?.duration || 0;
        if (dur > 0) handleSeekRef.current?.(Math.max(0, Math.min(1, t / dur)));
      }
    });
  }, []);

  /* метаданные + позиция для панели ОС. duration нужен числом и >0, иначе
     панель показывает «--:--» и прячет полосу прогресса */
  useEffect(() => {
    if (!navigator.mediaSession) return;
    const ms = navigator.mediaSession;
    if (!track) { try { ms.metadata = null; } catch {} return; }

    const dur = Number(track.duration) > 0 ? Number(track.duration) : 0;
    const artwork = [];
    if (track.coverUrl) {
      /* ⚠️ Windows из panel'а не грузит локальные data-url и sc-кэш по
         http без расширения — такую картинку панель молча не рисует.
         отдаём то, что гарантированно распознаётся, и только если это
         реально URL. data-url оставляем: часть версий панели их берёт */
      const src = track.coverUrl;
      const usable = src.startsWith('http') || src.startsWith('data:image');
      if (usable) {
        artwork.push({ src, sizes: '512x512', type: src.startsWith('data:') ? src.slice(5, src.indexOf(';')) : 'image/jpeg' });
        artwork.push({ src, sizes: '256x256', type: src.startsWith('data:') ? src.slice(5, src.indexOf(';')) : 'image/jpeg' });
      }
    }
    try {
      ms.metadata = new MediaMetadata({
        title:   track.title   || '',
        artist:  track.artist  || '',
        album:   track.album   || '',
        artwork,
      });
      ms.playbackState = isPlaying ? 'playing' : 'paused';
    } catch {}

    /* setPositionState должен вызываться только с валидными значениями:
       исключение на duration<=0 или NaN ломает панель до перезагрузки */
    const a = audioRef.current;
    const aDur = Number(a?.duration);
    const useDur = Number.isFinite(aDur) && aDur > 0 ? aDur : dur;
    if (useDur > 0) {
      const ct = Math.max(0, Number(a?.currentTime) || 0);
      try {
        ms.setPositionState({
          duration: useDur,
          position: Math.min(ct, useDur),
          /* не 1: при скорости ≠ 1 панель ОС рисовала бы ползунок не там, где
             реально играет — позиция и duration считаются в медиа-времени,
             а отображаются в реальном */
          playbackRate: a?.playbackRate || 1,
        });
      } catch {}
    }
  }, [track?.id, track?.title, track?.artist, track?.album, track?.coverUrl, track?.duration, isPlaying]);

  /* ⚠️ позиция панели ОС обновляется раз в ~1с, а не каждый кадр:
     setPositionState дёргает IPC/браузерное событие наружу, и на 60fps
     это лишняя работа впустую — панель всё равно перерисовывается раз
     в секунду. тот же троттлинг по времени, что и у лерпа акцента */
  useEffect(() => {
    if (!navigator.mediaSession || !track) return;
    const id = setInterval(() => {
      const a = audioRef.current;
      const d = Number(a?.duration);
      if (!Number.isFinite(d) || d <= 0) return;
      try {
        navigator.mediaSession.setPositionState({
          duration: d,
          position: Math.min(Math.max(0, Number(a.currentTime) || 0), d),
          playbackRate: a.playbackRate || 1,
        });
      } catch {}
    }, 1000);
    return () => clearInterval(id);
  }, [track?.id, track?.duration]);

  /* тумблер = решение на подключение вообще. раньше initDiscord() дёргался
     из app.whenReady безусловно: rpc выключен — а сокет в дискорд уже открыт,
     и наоборот, включить его было нельзя, не перезапустив приложение.
     null = настройки ещё не прочитаны: дефолт discordRpc:true успевал увести
     main в connect, и пользователь с выключенным rpc получал лишний
     connect/disconnect на каждом запуске. реальное значение ставит
     загрузка настроек ниже (cleanDiscordSettings) */
  useEffect(() => {
    window.electronAPI?.discordSetEnabled?.(rpcWanted !== null && settings.discordRpc !== false);
  }, [rpcWanted, settings.discordRpc]);

  useEffect(() => {
    const off = window.electronAPI?.onDiscordStatus?.(setDiscordStatus);
    return () => { off?.(); };
  }, []);

  useEffect(() => () => window.electronAPI?.discordClear?.(), []);

  function togglePlaybackShuffle() {
    if (!partyCanControl()) return;
    if (shuffle) {
      shuffleStateRef.current.clear();
      localShuffleRef.current.clear();
    } else {
      const current = trackRef.current;
      const local = current?.path || (!scPlayingTrackRef.current && sourceMode === 'local');
      const engine = local ? localShuffleRef.current : shuffleStateRef.current;
      const base = queueBaseTrack(current);
      const list = activeQueueList();
      if (base && base !== BLANK_TRACK && list.some(track => track.id === base.id)) engine.start(list, base.id);
      else engine.prepare(list);
    }
    setShuffle(!shuffle);
  }

  /* список, из которого реально играет next/prev — тот же приоритет, что и
     везде: станция > плейлист > очередь поиска > лайки. нужен кнопке
     «случайно» в плеере, чтобы она перемешивала ИМЕННО то, что играет.
     режим берём из settingsRef, а не из замыкания: эффект [shuffle] не
     перезапускается на смене режима и держал бы старый */
  function activeQueueList() {
    if (trackRef.current?.path) return localQueueList();
    if (scPlayingTrackRef.current || sourceMode === 'sc') return scQueueList();
    return localQueueList();
  }

  /* переключатель режима, а не «перемешать ещё раз». второй клик ВЫКЛЮЧАЕТ
     shuffle: порядок сбрасывает эффект [shuffle], и дальше next идёт в обычном
     порядке. включение — как handleShuffleStart: случайный трек + переход в
     плеер. список приходит с места нажатия, потому что он у всех трёх кнопок
     разный (лайки / активная очередь / треки плейлиста) */
  function handleShuffleToggle(list, origin) {
    if (!partyCanControl()) return;
    if (shuffle) { togglePlaybackShuffle(); return; }
    handleShuffleStart(list, origin);
  }

  /* «случайно»: перемешать переданный список, включить первый случайный трек
     и уйти в плеер. список приходит снаружи — по нажатию не угадать, что
     имеется в виду: с главного экрана это лайки, в плеере — активная очередь,
     в чипе плейлиста — треки плейлиста */
  function handleShuffleStart(list, origin) {
    const pool = (list || []).filter(Boolean);
    if (!pool.length) { showToast(t('shuffle_empty')); return; }
    const local = !!pool[0].path;
    if (!partyCanSelect(local)) return;
    queueRunRef.current = null;
    setShuffle(true);
    const engine = local ? localShuffleRef.current : shuffleStateRef.current;
    if (local) {
      if (origin || !localPlaybackQueueRef.current) rememberLocalQueue(list);
    } else {
      if (origin) rememberScQueue(list, origin);
    }
    engine.start(list);
    const first = engine.track(engine.order[0]) || pool[0];
    if (local) startQueuedLocal(first);
    else handleScTrackClick(first, -1, true);
    /* уводим в плеер без hero-анимации: клика по карточке не было, и
       искать artRef для случайного трека незачем */
    setHomeVisible(false);
    setPlayerVisible(true);
    setView('player');
    setNavActive('library');
  }

  function updateQueuedTracks(entries) {
    queuedTracksRef.current = entries;
    setQueuedTracks(entries);
  }

  function clearPlaybackQueue() {
    if (queuePanelSource === 'local') {
      rememberLocalQueue([]);
    } else {
      scPlaybackOriginRef.current = null;
      if (discoveryRequestRef.current && stationRequestRef.current === discoveryRequestRef.current) {
        stationRequestRef.current = null;
      }
      if (stationActive?.wave) setStationActive(null);
      if (stationQueueRef.current) stationQueueRef.current = [];
      else if (playlistQueueRef.current) playlistQueueRef.current = [];
      else searchQueueRef.current = [];
    }
    queueRunRef.current = null;
    if (xfadePrimeRef.current) abortCrossfade();
    updateQueuedTracks(queuedTracksRef.current.filter(entry => queueSource(entry.track) !== queuePanelSource));
  }

  function addQueuedTrack(track, next) {
    const client = partyClientRef.current;
    if (client?.request) return;
    if (client?.active) { client.suggestTrack(track, next && client.role === 'host'); return; }
    const entry = { id: ++queuedTrackIdRef.current, track };
    const entries = queuedTracksRef.current;
    updateQueuedTracks(next ? [entry, ...entries] : [...entries, entry]);
    showToast(t(next ? 'queue_added_next' : 'queue_added'));
  }

  function removeQueuedTrack(entry) {
    updateQueuedTracks(queuedTracksRef.current.filter(item => item !== entry));
  }

  function firstQueuedTrack(current) {
    if (partyClientRef.current?.active || partyClientRef.current?.request) return null;
    const source = current?.path ? 'local' : scPlayingTrackRef.current ? 'sc' : sourceMode;
    return queuedTracksRef.current.find(entry => queueSource(entry.track) === source) || null;
  }

  function resolveQueuedTrack(entry) {
    const queued = entry.track;
    if (queued.path) return localTracksRef.current.find(item => item.path === queued.path);
    if (scAuthRef.current) {
      const cached = scCacheMapRef.current.get(Number(queued.id));
      if (cached?.streamUrl || cached?.hlsUrl) return cached;
      if (queued.streamUrl || queued.hlsUrl) return queued;
    }
  }

  function queueBaseTrack(current) {
    const run = queueRunRef.current;
    return run?.currentKey === queueTrackKey(current) ? run.anchor : current;
  }

  function commitQueuedTrack(entry, current) {
    const anchor = queueBaseTrack(current);
    queueRunRef.current = { anchor: anchor && anchor !== BLANK_TRACK && queueSource(anchor) === queueSource(entry.track) ? anchor : null,
      currentKey: queueTrackKey(entry.track) };
    removeQueuedTrack(entry);
  }

  function startQueuedLocal(track) {
    if (xfadeRef.current || xfadePrimeRef.current) abortCrossfade();
    invalidateDeckLoad();
    trackSwitchingRef.current = false;
    setLoadingTrackId(null);
    setPendingPlayerTrack(null);
    const index = localTracksRef.current.indexOf(track);
    if (scPlayingTrackRef.current) destroyHls();
    if (!scPlayingTrackRef.current && index === trackIdx && audioRef.current?.__sewTrackPath === track.path) {
      const audio = audioRef.current;
      const request = scReqRef.current;
      audio.currentTime = 0;
      restorePlaybackVolume(audio);
      audio.play().catch(() => {
        if (request === scReqRef.current && audioRef.current === audio) setIsPlaying(false);
      });
      discordProgressRef.current = 0;
      pushDiscord(0);
    }
    scPlayingTrackRef.current = null;
    setScPlayingTrack(null);
    setTrackIdx(index);
    trackRef.current = track;
    progressRef.current = 0;
    setIsPlaying(true);
  }

  function playQueuedTrack(entry, automatic = false) {
    if (partyClientRef.current?.active || partyClientRef.current?.request) return;
    if (!queuedTracksRef.current.includes(entry)) return;
    const current = trackRef.current;
    const next = resolveQueuedTrack(entry);
    if (!next) {
      removeQueuedTrack(entry);
      showToast(t('queue_unavailable'));
      return;
    }
    if (next.path) {
      if (!current?.path && shuffle) localShuffleRef.current.prepare(localQueueList());
      commitQueuedTrack(entry, current);
      startQueuedLocal(next);
    } else {
      handleScTrackClick(next, scTracksRef.current.findIndex(item => item.id === next.id), true, 0, 1, {
        pending: () => queuedTracksRef.current.includes(entry),
        start: () => {
          if (!scPlayingTrackRef.current && shuffle) shuffleStateRef.current.prepare(scQueueList());
          commitQueuedTrack(entry, current);
        },
        fail: () => {
          removeQueuedTrack(entry);
          showToast(t('queue_unavailable'));
        },
        resume: () => {
          if (automatic || audioRef.current?.ended) handleNextRef.current?.(false, true);
        },
      });
    }
  }

  function playSourceTrack(item) {
    const next = item.track;
    if (!partyCanSelect(!!next.path)) return;
    if (item.step) (next.path ? localShuffleRef.current : shuffleStateRef.current).commit(item.step);
    if (next.path) {
      queueRunRef.current = null;
      startQueuedLocal(next);
    } else {
      handleScTrackClick(next, scTracksRef.current.findIndex(track => track.id === next.id), true);
    }
  }

  function rememberLocalQueue(list) {
    localPlaybackQueueRef.current = { paths: list.map(track => track.path) };
  }

  function movePlaybackSourceTrack(from, to) {
    if (partyClientRef.current?.active || partyClientRef.current?.request || repeatRef.current === 'one') return;
    const current = trackRef.current;
    const local = !!current?.path;
    if (!local && !scPlayingTrackRef.current) return;
    if (shuffleOnRef.current) {
      if (from.step && to.step && playbackOrder(current).moveUpcoming(from.step, to.step)) refreshPlaybackQueue();
      return;
    }
    if (from.step || to.step) return;
    const list = local ? localQueueList() : scQueueList();
    const first = upcomingSourceTracks(current)[0]?.index;
    if (first == null || from.index < first || to.index < first
      || playbackKey(list[from.index]) !== playbackKey(from.track)
      || playbackKey(list[to.index]) !== playbackKey(to.track)) return;
    const reordered = moveQueueItem(list, from.index, to.index);
    if (reordered === list) return;
    if (local) rememberLocalQueue(reordered);
    else if (stationQueueRef.current) stationQueueRef.current = reordered;
    else if (playlistQueueRef.current) playlistQueueRef.current = reordered;
    else searchQueueRef.current = reordered;
    refreshPlaybackQueue();
  }

  function rememberScQueue(list, origin = null) {
    const room = partyClientRef.current;
    if (room?.active) {
      if (room.role === 'host') partySourceRef.current = list ?? scTracksRef.current;
      return;
    }
    if (room?.request) return;
    stationQueueRef.current = playlistQueueRef.current = null;
    searchQueueRef.current = list;
    scPlaybackOriginRef.current = origin;
    setStationActive(null);
    setPlaylistActive(null);
  }

  function loadMorePlaybackSource() {
    const origin = scPlaybackOriginRef.current;
    if (!searchQueueRef.current || !origin) return;
    if (origin.kind === 'search') return searchViewRef.current?.loadMore(origin.key);
    if (origin.kind === 'artist') return artistPlaybackViewRef.current?.loadMore(origin.key);
  }

  function handleNext(ended = false, skippingUnavailable = false) {
    if (!partyCanControl()) return;
    const room = partyClientRef.current;
    if (room?.active) {
      const playFromSource = () => {
        const cloud = scPlayingTrackRef.current;
        const list = partySourceRef.current ?? scQueueList();
        const index = cloud ? list.findIndex(item => String(item.id) === String(cloud.id)) : -1;
        if (index >= 0 && list[index + 1]) { room.selectTrack(list[index + 1]); return true; }
        if (ended === true) { pausePartyPlayback(); room.sync(); }
        return false;
      };
      if (!room.playQueue(null, playFromSource)) playFromSource();
      return;
    }
    /* Входящий трек уже текущий. Завершаем микс, не откатывая очередь. */
    if (xfadeRef.current || xfadePrimeRef.current) abortCrossfade();
    let queued = firstQueuedTrack(trackRef.current);
    if (repeat === 'one' && !skippingUnavailable && (!queued || ended === true)) {
      const audio = audioRef.current;
      if (audio) { audio.currentTime = 0; audio.play().catch(() => {}); }
      progressRef.current = 0;
      /* ⚠️ Здесь pushDiscord обязателен, иначе полоса в присутствии
         замирает на последней секунде. Трек не меняется (тот же id, та же
         длительность), поэтому НИ ОДИН dep эффекта обновления не меняется и
         update сам не уйдёт. А дискорд рисует полосу сам, по
         timestamps.start, и пересчитывает её на своей стороне каждую секунду:
         без свежего SET_ACTIVITY start остаётся от первого проигрывания, и
         на репите полоса доезжает до конца и навсегда встаёт на 100%.

         discordProgressRef обнуляем явно: timeupdate после currentTime = 0
         придёт уже после вызова pushDiscord и не успеет поправить ушедшую
         позицию. */
      discordProgressRef.current = 0;
      pushDiscord(0);
      return;
    }
    if (queued && trackSwitchingRef.current) return;
    while (queued && !resolveQueuedTrack(queued)) {
      removeQueuedTrack(queued);
      showToast(t('queue_unavailable'));
      queued = firstQueuedTrack(trackRef.current);
    }
    if (queued) {
      playQueuedTrack(queued, true);
      return;
    }
    const cloud = scPlayingTrackRef.current;
    if (cloud) {
      const list = scQueueList();
      const next = upcomingSourceTracks(cloud)[0];
      if (next) {
        if (shuffle ? shuffleStateRef.current.left() <= 3 : next.index >= list.length - 3) loadMorePlaybackSource();
        playSourceTrack(next);
      } else if ((ended === true || settingsRef.current.queueAutoplay || stationActive?.wave) && !skippingUnavailable && !trackSwitchingRef.current) {
        const request = { id:scReqRef.current, audio:audioRef.current };
        const pending = queueEndRequestRef.current;
        if (pending?.id === request.id && pending.audio === request.audio) return;
        queueEndRequestRef.current = request;
        Promise.resolve(loadMorePlaybackSource()).then(() => {
          if (request.id !== scReqRef.current || request.audio !== audioRef.current || (ended && !request.audio?.ended)
            || partyClientRef.current?.active || partyClientRef.current?.request) return;
          if (firstQueuedTrack(trackRef.current) || upcomingSourceTracks(cloud)[0] || repeatRef.current === 'one') {
            handleNextRef.current?.(false);
          } else {
            if (ended || request.audio?.ended) setIsPlaying(false);
            if (stationActive?.wave && stationQueueRef.current?.length && !autoplayStationRef.current) {
              return handleStartDiscovery(stationActive.wave, { continueFrom:cloud, seen:stationActive.seen });
            }
            if (settingsRef.current.queueAutoplay) return handleStartStation(cloud, true, ended);
          }
        }).catch(() => {}).finally(() => {
          if (queueEndRequestRef.current !== request) return;
          queueEndRequestRef.current = null;
          if (request.id === scReqRef.current && request.audio === audioRef.current && request.audio?.ended) setIsPlaying(false);
        });
      } else setIsPlaying(false);
      return;
    }
    /* Локальная ветка. В режиме sc сюда попадают только когда SC-трек ещё не
       играет — и тогда она молча двигала trackIdx по ЛОКАЛЬНОМУ списку, чего
       в режиме sc вообще не должно быть: пользователь жмёт «вперёд» и получает
       перемотку невидимого локального трека вместо следующего SC. Возвращаемся
       явно. */
    if (sourceMode === 'sc' && !trackRef.current?.path) { setIsPlaying(false); return; }
    const next = upcomingSourceTracks(trackRef.current)[0];
    if (!next) { setIsPlaying(false); return; }
    if (isPlayingRef.current || queueRunRef.current) {
      playSourceTrack(next);
    } else {
      if (next.step) localShuffleRef.current.commit(next.step);
      setTrackIdx(tracks.indexOf(next.track));
      progressRef.current = 0;
    }
  }
  handleNextRef.current = handleNext;

  function handlePrev() {
    if (!partyCanControl()) return;
    if (partyClientRef.current?.active && !scPlayingTrackRef.current) return;
    /* «Назад» считается относительно уже выбранного входящего трека. */
    if (xfadeRef.current || xfadePrimeRef.current) abortCrossfade();
    if (progressRef.current > 0.05) {
      progressRef.current = 0;
      if (audioRef.current) audioRef.current.currentTime = 0;
      /* тот же трек, тот же id — эффект обновления присутствия не
         сработает, поэтому двигаем его руками, как в ветке repeat === 'one' */
      discordProgressRef.current = 0;
      pushDiscord(0);
      return;
    }
    const current = trackRef.current;
    const anchor = queueBaseTrack(current);
    if (anchor !== current && anchor) {
      if (anchor.path) {
        const previous = localTracksRef.current.find(item => item.path === anchor.path);
        if (previous) {
          queueRunRef.current = null;
          startQueuedLocal(previous);
          return;
        }
      } else {
        handleScTrackClick(anchor, scTracksRef.current.findIndex(item => item.id === anchor.id), true, 0, -1);
        return;
      }
    }
    if (scPlayingTrack) {
      const list = scQueueList();
      if (shuffle) {
        /* Назад по перемешанному порядку. Раньше здесь курсор двигали руками
           прямо в обработчике; peek/commit делают то же, но позиция остаётся
           в движке, а не в ref'е на стороне. */
        const eng = shuffleStateRef.current;
        eng.sync(list);
        const step = eng.peek(-1);
        if (!step) return;
        eng.commit(step);
        const prevTrack = eng.track(step.id);
        if (prevTrack) handleScTrackClick(prevTrack, scTracksRef.current.indexOf(prevTrack), true, 0, -1);
        return;
      }
      const curIdx = list.findIndex(t => t.id === scPlayingTrack.id);
      const pi = curIdx - 1;
      if (pi >= 0) handleScTrackClick(list[pi], scTracksRef.current.indexOf(list[pi]), true, 0, -1);
      return;
    }
    /* тот же случай, что в handleNext: в режиме sc локальный список трогать
       нельзя, и пустой список делить на ноль нельзя */
    if (sourceMode === 'sc' && !current?.path) return;
    const list = localQueueList();
    if (!list.length) return;
    if (shuffle) {
      const engine = localShuffleRef.current;
      engine.sync(list);
      const step = engine.peek(-1);
      if (!step) return;
      engine.commit(step);
      setTrackIdx(tracks.indexOf(engine.track(step.id)));
      progressRef.current = 0;
      return;
    }
    const curIdx = list.indexOf(tracks[trackIdx]);
    /* curIdx === -1 бывает двух видов: трек не выбран (trackIdx -1, список
       пустой) или он отсеян поиском. Формула «назад» в обоих случаях
       молча давала предпоследний элемент — из пустого плеера «назад» уезжало
       в произвольное место. Начинаем с первого */
    const to = curIdx < 0 ? 0 : (curIdx - 1 + list.length) % list.length;
    setTrackIdx(tracks.indexOf(list[to]));
    progressRef.current = 0;
  }
  handlePrevRef.current = handlePrev;

  const handleSeek = useCallback((v, scrubbing = false) => {
    if (!partyCanControl()) return;
    if (scrubbing) discordScrubbingRef.current = true;
    progressRef.current = v;
    discordProgressRef.current = v;
    /* Перемотка посреди перекрытия: обе деки надо остановить, иначе ушедшая
       продолжит играть на прежней позиции (звук идёт не с той точки, где
       стоит шкала). Позицию в очереди не откатываем — следующий трек к
       этому моменту уже текущий по-настоящему. */
    if (xfadeRef.current || outgoingRef.current || xfadePrimeRef.current) abortCrossfade();
    const audio = audioRef.current;
    const duration = mediaDuration(audio, trackRef.current);
    if (audio && duration) {
      audio.currentTime = v * duration;
      audio.volume = volumeRef.current; // восстанавливаем громкость после seek
    }
    if (!scrubbing) pushDiscord(0);
    partyClientRef.current?.sync();
  }, [track, scPlayingTrack, pushDiscord]);
  const finishSeek = useCallback(() => {
    if (!discordScrubbingRef.current) return;
    discordScrubbingRef.current = false;
    discordPushRef.current?.(0);
  }, []);
  /* ref-обёртка для медиа-панели ОС: обработчики setActionHandler
     регистрируются один раз и не видят свежих deps */
  handleSeekRef.current = handleSeek;
  trackRef.current = track;

  useEffect(() => { setEditingTitle(false); }, [trackIdx]);

  useEffect(() => {
    if (prevSearchRef.current && !search && scPlayingTrack) {
      setLibScrollTargetId(null);
      setLibScrollTrigger(v => v + 1);
    }
    prevSearchRef.current = search;
  }, [search]);

  /* Переименование sc-трека. ЛОКАЛЬНОЕ: на soundcloud ничего не уходит,
     переименование живёт в settings.scTitles и подмешивается в mapScTrack.
     Обновляем всё, где трек уже лежит объектом, иначе подмена видна только
     в следующей загрузке лайков, а не сразу: текущий (он же `track` в
     плеере и в discord rpc), сетка лайков, плейлист, станция, очередь поиска */
  const renameScTrack = (id, title) => {
    SC_TITLES.set(scTitleKey(id), title);
    setSettings(s => ({ ...s, scTitles: { ...s.scTitles, [id]: title } }));
    const withTitle = t => (t && t.id === id ? { ...t, title } : t);
    setScPlayingTrack(p => (p ? withTitle(p) : p));
    setScTracks(prev => prev.map(withTitle));
    setPlaylistActive(p => (p ? { ...p, tracks: p.tracks.map(withTitle) } : p));
    setStationActive(p => (p ? { ...p, tracks: p.tracks.map(withTitle) } : p));
    if (searchQueueRef.current) searchQueueRef.current = searchQueueRef.current.map(withTitle);
    if (playlistQueueRef.current) playlistQueueRef.current = playlistQueueRef.current.map(withTitle);
    if (stationQueueRef.current)  stationQueueRef.current  = stationQueueRef.current.map(withTitle);
    const c = scCacheMapRef.current.get(id);
    if (c) scCacheMapRef.current.set(id, { ...c, title });
  };

  const commitEdit = () => {
    const trimmed = editValue.trim();
    /* пустая строка — отмена правки, а не «трек без названия» */
    if (trimmed) {
      const sc = scPlayingTrackRef.current;
      /* `track = scPlayingTrack || tracks[trackIdx]`, поэтому если играет
         sc-трек, то и подпись в плеере, и коммит — это он. Отдельной
         проверки «локальный ли» не нужно: у локального scPlayingTrack пуст */
      if (sc) {
        if (sc.title !== trimmed) renameScTrack(sc.id, trimmed);
      } else {
        setTracks(prev => prev.map((t, i) => i === trackIdx ? { ...t, title: trimmed } : t));
        const path = tracks[trackIdx]?.path;
        if (path) setSettings(s => ({ ...s, customTitles: { ...s.customTitles, [path]: trimmed } }));
      }
    }
    setEditingTitle(false);
  };

  const handleScanTracks = useCallback(async (folder) => {
    const scanId = ++libraryScanRef.current;
    try {
      const local = await window.electronAPI.scanMusicFolder(folder, minDurationRef.current);
      if (libraryScanRef.current !== scanId) return;
      const ct = customTitlesRef.current;
      const withCustom = local.map(t => ct[t.path] ? { ...t, title: ct[t.path] } : t);
      const playingPath = trackRef.current?.path;
      const nextIndex = playingPath ? withCustom.findIndex(t => t.path === playingPath) : -1;
      trackArtwork.replaceLibrary(withCustom);
      setTracks(withCustom);
      setTrackIdx(nextIndex);
      if (playingPath && nextIndex < 0) {
        setIsPlaying(false);
        progressRef.current = 0;
      }
    } catch {}
  }, []);

  const handleClearCoversCache = useCallback(async () => {
    ++coversGenerationRef.current;
    trackArtwork.clearCloud();
    const auth = scAuthRef.current;
    await window.electronAPI.scClearCoversCache();
    if (scAuthRef.current !== auth) return;
    setScTracks(t => t.map(tr => ({ ...tr, coverUrl: null })));
  }, []);

  const handleClearLikesCache = useCallback(async () => {
    const auth = scAuthRef.current;
    ++likesRequestRef.current;
    ++coversGenerationRef.current;
    trackArtwork.clearCloud();
    likeWritesRef.current.clear();
    await window.electronAPI.scClearLikesCache();
    if (scAuthRef.current !== auth) return;
    setScLoading(false);
    setScUpdating(false);
    setScTracks([]);
    scCacheRef.current = [];
    scCacheMapRef.current = new Map();
  }, []);

  const handleClearFolder = useCallback(() => {
    ++libraryScanRef.current;
    trackArtwork.replaceLibrary([]);
    setSettings(s => ({ ...s, musicFolder: null }));
    setTracks([]);
    setTrackIdx(-1);
    if (trackRef.current?.path) {
      setIsPlaying(false);
      progressRef.current = 0;
    }
  }, []);

  const loadScLikes = useCallback(async (auth, opts = {}) => {
    if (!auth?.token || !isScSessionCurrent(auth)) return;
    const request = ++likesRequestRef.current;
    const current = () => isScSessionCurrent(auth) && request === likesRequestRef.current;
    const setLoading = opts.silent ? setScUpdating : setScLoading;
    if (opts.silent) setScLoading(false);
    else setScUpdating(false);
    setLoading(true);
    setScError(null);
    const all = [];
    try {
      let userId = auth.userId;
      if (!userId) {
        const me = await window.electronAPI.scFetch('https://api-v2.soundcloud.com/me', auth.token, auth.clientId);
        if (!current()) return;
        userId = me?.data?.id;
        if (!userId) { setScError(soundCloudLikesError(me?.error)); return; }
      }
      let url = `https://api-v2.soundcloud.com/users/${userId}/likes?limit=200`;
      for (let page = 0; url && page < 20; page++) {
        const res = await window.electronAPI.scFetch(url, auth.token, auth.clientId);
        if (!current()) return;
        if (!Array.isArray(res?.data?.collection)) {
          setScError(soundCloudLikesError(res?.error));
          return;
        }
        for (const item of res.data.collection) {
          const t = item.track;
          if (!t?.id) continue;
          all.push(mapScTrack(t, STRINGS[langRef.current]?.no_title ?? 'Без названия'));
        }
        url = res.data.next_href || null;
      }
      const cached = all.length ? await window.electronAPI.scCheckCovers(all.map(t => t.id)).catch(() => ({})) : {};
      if (!current()) return;
      scCacheRef.current = all;
      scCacheMapRef.current = new Map(all.map(t => [t.id, t]));
      window.electronAPI.scSaveLikesCache(all).catch(() => {});
      const withCache = all.map(t => cached[t.id] ? withScArtwork(t, cached[t.id]) : t);
      setScTracks(withCache);
      loadScCovers(withCache.filter(t => !cached[t.id]), auth);
    } catch (e) {
      if (current()) setScError('unavailable');
      console.error('loadScLikes:', e);
    } finally {
      if (current()) setLoading(false);
    }
  }, []);

  const loadScCovers = useCallback(async (tracksArr, auth) => {
    const generation = coversGenerationRef.current;
    const current = () => isScSessionCurrent(auth) && generation === coversGenerationRef.current;
    const pending = tracksArr.filter(track => track.coverUrl?.startsWith('https:') && !trackArtwork.cloudCover(track.id, track.coverUrl));
    for (let start = 0; start < pending.length && current(); start += 24) {
      const batch = pending.slice(start, start + 24).map(track => ({ id: track.id, url: track.coverUrl }));
      const cached = await window.electronAPI.scCacheCovers(batch).catch(() => ({}));
      if (current()) trackArtwork.addCloud(batch, cached);
    }
  }, [isScSessionCurrent, trackArtwork]);

  const incrementalScUpdate = useCallback(async (auth) => {
    if (!auth?.userId) { loadScLikes(auth, { silent: true }); return; }
    if (!isScSessionCurrent(auth)) return;
    const request = ++likesRequestRef.current;
    const current = () => isScSessionCurrent(auth) && request === likesRequestRef.current;
    setScLoading(false);
    setScUpdating(true);
    setScError(null);
    const knownIds = new Set(scCacheRef.current.map(t => t.id));
    const newest = [];
    let url = `https://api-v2.soundcloud.com/users/${auth.userId}/likes?limit=200`;
    let pages = 0;
    let foundKnown = false;
    try {
      while (url && pages < 20 && !foundKnown) {
        const res = await window.electronAPI.scFetch(url, auth.token, auth.clientId);
        if (!current()) return;
        if (!Array.isArray(res?.data?.collection)) {
          setScError(soundCloudLikesError(res?.error));
          return;
        }
        for (const item of res.data.collection) {
          const t = item.track;
          if (!t?.id) continue;
          if (knownIds.has(t.id)) { foundKnown = true; break; }
          newest.push(mapScTrack(t, STRINGS[langRef.current]?.no_title ?? 'Без названия'));
        }
        if (foundKnown) break;
        url = res.data.next_href || null;
        pages++;
      }
      if (!foundKnown) { setScUpdating(false); await loadScLikes(auth, { silent: true }); return; }
      if (newest.length > 0) {
        const cachedCovers = await window.electronAPI.scCheckCovers(newest.map(t => t.id)).catch(() => ({}));
        if (!current()) return;
        const newestWithCovers = newest.map(t => cachedCovers[t.id] ? withScArtwork(t, cachedCovers[t.id]) : t);
        setScTracks(prev => [...newestWithCovers, ...prev]);
        scCacheRef.current = [...newest, ...scCacheRef.current];
        newest.forEach(t => scCacheMapRef.current.set(t.id, t));
        window.electronAPI.scSaveLikesCache(scCacheRef.current).catch(() => {});
        loadScCovers(newestWithCovers.filter(t => !cachedCovers[t.id]), auth);
      }
    } catch (e) {
      if (current()) setScError('unavailable');
      console.error('incrementalScUpdate:', e);
    } finally {
      if (current()) setScUpdating(false);
    }
  }, [loadScLikes, loadScCovers]);

  const initScLikes = useCallback(async (auth) => {
    const request = ++likesRequestRef.current;
    const current = () => isScSessionCurrent(auth) && request === likesRequestRef.current;
    const cache = await window.electronAPI.scLoadLikesCache().catch(() => null);
    if (!current()) return;
    const cacheValid = cache && cache.length > 0
      && Object.prototype.hasOwnProperty.call(cache[0], 'hlsUrl')
      && Object.prototype.hasOwnProperty.call(cache[0], 'permalinkUrl');
    if (cacheValid) {
      scCacheRef.current = cache;
      scCacheMapRef.current = new Map(cache.map(t => [t.id, t]));
      const cachedCovers = await window.electronAPI.scCheckCovers(cache.map(t => t.id)).catch(() => ({}));
      if (!current()) return;
      /* applyScTitles обязателен: кэш идёт в state напрямую, минуя mapScTrack,
         поэтому переименования в нём не было и после перезапуска название
         откатывалось к оригиналу */
      const withCovers = applyScTitles(
        cache.map(t => cachedCovers[t.id] ? withScArtwork(t, cachedCovers[t.id]) : t));
      setScTracks(withCovers);
      setScLoading(false);
      loadScCovers(withCovers.filter(t => t.coverUrl && !t.coverUrl.startsWith('file:')), auth);
      incrementalScUpdate(auth);
    } else {
      loadScLikes(auth);
    }
  }, [loadScLikes, loadScCovers, incrementalScUpdate]);

  useEffect(() => {
    const auth = settings.soundcloudAuth;
    trackArtwork.clearCloud();
    setScError(null);
    setScLoading(false);
    setScUpdating(false);
    setPlaylistsLoading(false);
    setCreatingPlaylist(false);
    if (!auth?.token) {
      setScTracks([]);
      scCacheRef.current = [];
      scCacheMapRef.current = new Map();
    } else if (scFreshLoginRef.current === auth) {
      scFreshLoginRef.current = null;
      loadScLikes(auth, { silent: scCacheRef.current.length > 0 });
    } else {
      initScLikes(auth);
    }
  }, [settings.soundcloudAuth]);

  function resetScPlaylistCache() {
    ++playlistsRequestRef.current;
    ++openPlaylistRequestRef.current;
    playlistsRef.current = null;
    membersBusyRef.current = {};
    plMembersRef.current = {};
    setPlaylists(null);
    setPlaylistsLoading(false);
    setCreatingPlaylist(false);
    setPlMembers({});
  }

  const handleScLogin = useCallback(async () => {
    if (scLoginPendingRef.current) return;
    scLoginPendingRef.current = true;
    setScLogin({ pending: true, error: null });
    const previous = scAuthRef.current;
    const { auth, error } = await authenticateSoundCloud(window.electronAPI, scError === 'expired' ? previous?.token : null);
    scLoginPendingRef.current = false;
    setScLogin({ pending: false, error: error || null });
    if (!auth) return;

    if (!previous?.userId || String(previous.userId) !== String(auth.userId)) {
      setScTracks([]);
      scCacheRef.current = [];
      scCacheMapRef.current = new Map();
      window.electronAPI.scSaveLikesCache([]).catch(() => {});
      resetScPlaylistCache();
    }
    setPlaylistsError(null);
    scFreshLoginRef.current = auth;
    setSettings(s => ({ ...s, soundcloudAuth: auth, sourceMode: previous ? s.sourceMode : 'sc' }));
  }, [scError]);
  /* Выход — через rust: он закрывает окно сессии и удаляет куки soundcloud.
     Раньше здесь только чистились настройки, а сессия webview оставалась
     живой — следующий вход проходил без пароля, и сменить аккаунт было
     невозможно. Ошибку выхода не глотаем: если куки удалить не удалось,
     в логе и в консоли останется след, а сессия — живой. */
  const handleScLogout = useCallback(async () => {
    if (scLoginPendingRef.current) return;
    scLoginPendingRef.current = true;
    signedOutAuthRef.current = scAuthRef.current;
    likeWritesRef.current.clear();
    if (trackSwitchingRef.current && !partyClientRef.current?.active) {
      invalidateDeckLoad();
      trackSwitchingRef.current = false;
      setLoadingTrackId(null);
      setPendingPlayerTrack(null);
    }
    try { await window.electronAPI.scLogout(); }
    catch (e) { console.error('scLogout:', e); }
    finally { scLoginPendingRef.current = false; }
    scCacheRef.current = [];
    scCacheMapRef.current = new Map();
    setScLogin({ pending: false, error: null });
    resetScPlaylistCache();
    window.electronAPI.scSaveLikesCache([]).catch(() => {});
    setSettings(s => ({ ...s, soundcloudAuth: null, sourceMode: 'local' }));
  }, []);
  const sourceMode = (settings.soundcloudAuth && settings.sourceMode === 'sc') ? 'sc' : 'local';
  const queuePanelSource = track.path ? 'local' : scPlayingTrack ? 'sc' : sourceMode;
  const queueHasEntries = partyActive ? !!partyState.room.suggestions?.length
    : queuedTracks.some(entry => queueSource(entry.track) === queuePanelSource);
  /* какие куски интерфейса спрятаны (Оформление → «Элементы интерфейса») */
  const uiHidden = uiHiddenOf(settings);

  /* ── плейлисты ─────────────────────────────────────────────────────────── */

  /* лайкнутые + свои плейлисты; свой перекрывает лайкнутый, свои сверху.
     Свои: users/{id}/playlists (публичный, проверенный), фолбэк /me/playlists.
     Лайкнутые: users/{id}/playlist_likes, фолбэк — смешанные users/{id}/likes
     (там item.playlist — этот эндпоинт точно работает, лайки треков уже с него).
     Ошибки не глотаем: при полном фейле показываем в интерфейсе + console для
     девтулзов, playlistsRef не заполняем — «повторить» сработает */
  const loadPlaylists = useCallback(async (auth, force = false) => {
    if (!auth || !isScSessionCurrent(auth)) return;
    if (!force && playlistsRef.current) return;
    const request = ++playlistsRequestRef.current;
    const current = () => isScSessionCurrent(auth) && request === playlistsRequestRef.current;
    setPlaylistsLoading(true);
    setPlaylistsError(null);
    try {
      let userId = auth.userId;
      if (!userId) {
        const me = await window.electronAPI.scFetch('https://api-v2.soundcloud.com/me', auth.token, auth.clientId);
        if (!current()) return;
        if (me.data?.id) userId = me.data.id;
        else {
          setPlaylistsError(`${STRINGS[langRef.current]?.userid_err ?? 'user id'}: ${me.error ?? '—'}`);
          return;
        }
      }
      const auth2 = { ...auth, userId };
      const fetchAll = async (startUrl, extract, maxPages = 10) => {
        const out = [];
        let url = startUrl;
        let pages = 0;
        let lastErr = null;
        while (current() && url && pages < maxPages) {
          const res = await window.electronAPI.scFetch(url, auth.token, auth.clientId);
          if (res.error) { lastErr = res.error; break; }
          const col = res.data?.collection;
          if (!col) break;
          for (const item of col) {
            const p = extract(item);
            if (p?.id) out.push(p);
          }
          url = res.data.next_href || null;
          pages++;
        }
        return { items: out, error: lastErr };
      };
      /* свои плейлисты */
      let own = await fetchAll(
        `https://api-v2.soundcloud.com/users/${userId}/playlists?limit=50`, p => p);
      if (!current()) return;
      if (own.error) {
        console.error('[seWer] users/playlists →', own.error);
        const viaMe = await fetchAll('https://api-v2.soundcloud.com/me/playlists?limit=50', p => p);
        if (!current()) return;
        if (!viaMe.error) own = viaMe;
      }
      /* лайкнутые плейлисты (+ фолбэк через общий список лайков) */
      let liked = await fetchAll(
        `https://api-v2.soundcloud.com/users/${userId}/playlist_likes?limit=50`,
        it => it?.playlist ?? it);
      if (!current()) return;
      if (liked.error || liked.items.length === 0) {
        const mixed = await fetchAll(
          `https://api-v2.soundcloud.com/users/${userId}/likes?limit=200`,
          it => it?.playlist ?? null, 20);
        if (!current()) return;
        if (mixed.error || mixed.items.length === 0) {
          if (liked.error) console.error('[seWer] playlist_likes →', liked.error, '| likes →', mixed.error);
          if (liked.error && mixed.error) liked = { items: [], error: liked.error };
        } else {
          liked = mixed;
        }
      }
      if (own.error && (liked.error || liked.items.length === 0)) {
        setPlaylistsError(`${STRINGS[langRef.current]?.api_err ?? 'api error'}: ${own.error}`);
        return;
      }
      const map = new Map();
      for (const p of liked.items) if (isScPlaylist(p)) map.set(p.id, mapScPlaylist(p, auth2));
      for (const p of own.items) if (isScPlaylist(p)) map.set(p.id, mapScPlaylist(p, auth2));
      const list = [...map.values()].sort((a, b) => (b.isOwn ? 1 : 0) - (a.isOwn ? 1 : 0));
      playlistsRef.current = list;
      setPlaylists(list);
      /* один раз показываем, чем SC реально помечает альбомы: и значения
         предполагаемых полей, и все ключи ответа — чтобы выбрать верный
         признак, а не гадать (всё это их собственные данные, только в их
         же консоли) */
      if (!albumKindLogged.current) {
        albumKindLogged.current = true;
        const all = [...own.items, ...liked.items];
        const uniqOf = key => [...new Set(all.map(p => String(p?.[key])))];
        console.log('[seWer] album probe · playlist_kind:', JSON.stringify(uniqOf('playlist_kind')));
        console.log('[seWer] album probe · type:          ', JSON.stringify(uniqOf('type')));
        console.log('[seWer] album probe · kind:          ', JSON.stringify(uniqOf('kind')));
        console.log('[seWer] album probe · set_type:      ', JSON.stringify(uniqOf('set_type')));
        console.log('[seWer] album probe · is_album:      ', JSON.stringify(uniqOf('is_album')));
        console.log('[seWer] album probe · sharing:       ', JSON.stringify(uniqOf('sharing')));
        console.log('[seWer] album probe · titles:         ', JSON.stringify(all.map(p => `${p?.title}|${p?.set_type}|${p?.is_album}`)));
      }
    } catch (e) {
      if (current()) setPlaylistsError(String(e));
      console.error('[seWer] loadPlaylists:', e);
    } finally {
      if (current()) setPlaylistsLoading(false);
    }
  }, []);

  /* вход в плейлист: догружаем треки при необходимости, очередь = плейлист,
     станция/поиск выключаются, плеер + автоплей первого трека */
  /* записать известный состав плейлиста в кеш чекбоксов (один вход для всех).
     объявлено до хендлеров: они берут его в deps */
  const rememberMember = useCallback((plId, ids) => {
    plMembersRef.current = { ...plMembersRef.current, [plId]: { ids: new Set(ids) } };
    setPlMembers(plMembersRef.current);
  }, []);

  const handleOpenPlaylist = useCallback(async (pl) => {
    const auth = scAuthRef.current;
    if (!auth) return;
    const request = ++openPlaylistRequestRef.current;
    const playbackRequest = scReqRef.current;
    let tracks = pl.tracks || [];
    if (tracks.length < (pl.trackCount || 0)) {
      const full = await fetchPlaylistTracks(pl.id, auth, STRINGS[langRef.current]?.no_title ?? 'Без названия');
      if (!isScSessionCurrent(auth) || request !== openPlaylistRequestRef.current || playbackRequest !== scReqRef.current) return;
      if (full.length) { /* пустой результат не затирает встроенные */
        tracks = full;
        const withTracks = { ...pl, tracks };
        playlistsRef.current = (playlistsRef.current || []).map(p => p.id === pl.id ? withTracks : p);
        setPlaylists(playlistsRef.current);
        /* полный состав известен — кладём в кеш чекбоксов, чтоб не перезапрашивать */
        rememberMember(pl.id, full.map(x => x.id));
      }
    }
    playlistQueueRef.current = tracks;
    stationQueueRef.current = null;
    searchQueueRef.current = null;
    setStationActive(null);
    setPlaylistActive({ playlist: pl, tracks });
    setHomeVisible(false);
    setPlayerVisible(true);
    setView('player');
    setNavActive('library');
    if (tracks.length) handleScTrackClick(tracks[0], -1);
  }, [rememberMember]);

  const handleExitPlaylist = useCallback(() => {
    playlistQueueRef.current = null;
    setPlaylistActive(null);
  }, []);

  /* создать пустой свой плейлист → сразу в редактор */
  const handleCreatePlaylist = useCallback(async () => {
    const auth = scAuthRef.current;
    if (!auth || !isScSessionCurrent(auth) || creatingPlaylist) return;
    setCreatingPlaylist(true);
    try {
      const res = await window.electronAPI.scFetch(
        'https://api-v2.soundcloud.com/playlists',
        auth.token, auth.clientId, 'POST',
        { playlist: { title: STRINGS[langRef.current]?.pl_new_title ?? 'Новый плейлист', tracks: [], sharing: 'private' } }
      );
      if (!isScSessionCurrent(auth)) return;
      if (res.error || !res.data?.id) { showToast(t('pl_create_err')); return; }
      const pl = { ...mapScPlaylist(res.data, auth), isOwn: true }; /* создали — значит наше */
      playlistsRef.current = [pl, ...(playlistsRef.current || [])];
      setPlaylists(playlistsRef.current);
      setEditingPlaylist({ playlist: pl, from: 'playlists' });
      setView('playlistEditor');
    } catch {
      if (isScSessionCurrent(auth)) showToast(t('pl_create_err'));
    } finally {
      if (isScSessionCurrent(auth)) setCreatingPlaylist(false);
    }
  }, [creatingPlaylist, t]);

  const handleOpenPlEditor = useCallback((pl, from) => {
    if (!pl.isOwn) return;
    if (from === 'player') setPlayerVisible(false);
    setEditingPlaylist({ playlist: pl, from });
    setView('playlistEditor');
  }, []);

  /* ПКМ по треку → «добавить в плейлист»: свежий GET объекта плейлиста
     (встроенные tracks приходят неполными), id дописывается в конец, PUT.
     живо обновляем кеш списка и активную очередь, если плейлист играет */
  const handleAddToPlaylist = useCallback(async (track, pl) => {
    const auth = scAuthRef.current;
    if (!auth || !isScSessionCurrent(auth) || !pl?.id || track?.id == null) return 'error';
    const cur = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/playlists/${pl.id}`, auth.token, auth.clientId);
    if (!isScSessionCurrent(auth)) return 'error';
    if (cur.error || !cur.data?.id) {
      showToast(cur.blocked ? t('sc_blocked') : t('pl_add_err'));
      return 'error';
    }
    const raw = cur.data;
    const ids = (raw.tracks || []).map(x => x?.id).filter(v => v != null);
    /* трек уже внутри — запрос не шлём, но статус честно отдаём, чтобы чекбокс не мигал */
    if (ids.includes(track.id)) {
      rememberMember(pl.id, ids);
      return 'exists';
    }
    ids.push(track.id);
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/playlists/${pl.id}`, auth.token, auth.clientId, 'PUT',
      { playlist: { ...raw, tracks: ids, track_count: ids.length } });
    if (!isScSessionCurrent(auth)) return 'error';
    if (res.error) {
      showToast(res.blocked ? t('sc_blocked') : t('pl_add_err'));
      return 'error';
    }
    rememberMember(pl.id, ids);
    const count = ids.length;
    playlistsRef.current = (playlistsRef.current || []).map(p => {
      if (p.id !== pl.id) return p;
      const tracks = (p.tracks?.length === p.trackCount) ? [...p.tracks, track] : p.tracks;
      return { ...p, trackCount: count, tracks };
    });
    setPlaylists(playlistsRef.current);
    setPlaylistActive(pa => {
      if (!pa || pa.playlist.id !== pl.id) return pa;
      const q = [...pa.tracks, track];
      playlistQueueRef.current = q;
      return { playlist: { ...pa.playlist, trackCount: count }, tracks: q };
    });
    showToast(`${t('added_to')} «${pl.title}»`);
    return 'added';
  }, [t, rememberMember]);

  /* ПКМ → снять трек с плейлиста: у SoundCloud нет DELETE-трека из плейлиста,
     поэтому тот же приём — свежий GET, фильтруем id, PUT обратно */
  const handleRemoveFromPlaylist = useCallback(async (track, pl) => {
    const auth = scAuthRef.current;
    if (!auth || !isScSessionCurrent(auth) || !pl?.id || track?.id == null) return 'error';
    const cur = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/playlists/${pl.id}`, auth.token, auth.clientId);
    if (!isScSessionCurrent(auth)) return 'error';
    if (cur.error || !cur.data?.id) {
      showToast(cur.blocked ? t('sc_blocked') : t('pl_rm_err'));
      return 'error';
    }
    const raw = cur.data;
    const ids = (raw.tracks || []).map(x => x?.id).filter(v => v != null);
    const next = ids.filter(id => id !== track.id);
    if (next.length === ids.length) { rememberMember(pl.id, ids); return 'absent'; }
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/playlists/${pl.id}`, auth.token, auth.clientId, 'PUT',
      { playlist: { ...raw, tracks: next, track_count: next.length } });
    if (!isScSessionCurrent(auth)) return 'error';
    if (res.error) {
      showToast(res.blocked ? t('sc_blocked') : t('pl_rm_err'));
      return 'error';
    }
    rememberMember(pl.id, next);
    playlistsRef.current = (playlistsRef.current || []).map(p =>
      p.id === pl.id ? { ...p, trackCount: next.length, tracks: (p.tracks || []).filter(x => x.id !== track.id) } : p);
    setPlaylists(playlistsRef.current);
    /* работа с активным плейлистом — ВНЕ апдейтера setState: там нельзя дёргать
       другие setState (иначе React ругается на апдейты во время рендера) */
    const pa = playlistActiveRef.current;
    if (pa && pa.playlist.id === pl.id) {
      const q = pa.tracks.filter(x => x.id !== track.id);
      if (!q.length) {
        handleExitPlaylist();               /* плейлист опустел — выходим из режима */
      } else {
        playlistQueueRef.current = q;
        setPlaylistActive({ playlist: { ...pa.playlist, trackCount: q.length }, tracks: q });
        /* сняли текущий трек — иначе плеер останется на воздухе */
        if (scPlayingTrackRef.current?.id === track.id) {
          const at = Math.min(pa.tracks.findIndex(x => x.id === track.id), q.length - 1);
          handleScTrackClick(q[Math.max(at, 0)], Math.max(at, 0));
        }
      }
    }
    showToast(`${t('removed_from')} «${pl.title}»`);
    return 'removed';
  }, [t, rememberMember, handleExitPlaylist, handleScTrackClick]);

  /* ПКМ → «новый плейлист»: создаём приватный сразу с этим треком */
  const handleCreatePlaylistWithTrack = useCallback(async (track) => {
    const auth = scAuthRef.current;
    if (!auth || !isScSessionCurrent(auth) || track?.id == null) return 'error';
    const res = await window.electronAPI.scFetch(
      'https://api-v2.soundcloud.com/playlists', auth.token, auth.clientId, 'POST',
      { playlist: { title: STRINGS[langRef.current]?.pl_new_title ?? 'Новый плейлист', tracks: [track.id], sharing: 'private' } }
    );
    if (!isScSessionCurrent(auth)) return 'error';
    if (res.error || !res.data?.id) { showToast(res.blocked ? t('sc_blocked') : t('pl_create_err')); return 'error'; }
    const pl = { ...mapScPlaylist(res.data, auth), isOwn: true };
    playlistsRef.current = [pl, ...(playlistsRef.current || [])];
    setPlaylists(playlistsRef.current);
    rememberMember(pl.id, [track.id]); /* сразу известен состав — чекбокс не грузится */
    showToast(`${t('added_to')} «${pl.title}»`);
    return 'created';
  }, [t, rememberMember]);

  /* чекбокс в пикере: снимат трек если он внутри, кладёт если нет */
  const handleToggleInPlaylist = useCallback((track, pl, isIn) =>
    isIn ? handleRemoveFromPlaylist(track, pl) : handleAddToPlaylist(track, pl),
    [handleAddToPlaylist, handleRemoveFromPlaylist]);

  /* пикер плейлистов в контекст-меню: подтягиваем список по требованию */
  const ensurePlaylists = useCallback((force = false) => {
    const auth = scAuthRef.current;
    if (auth) loadPlaylists(auth, force);
  }, [loadPlaylists]);

  /* состав для чекбоксов: догружаем недостающие плейлисты пачками по 4,
     каждый запрос помечаем busy, чтобы не плодить дубли на ре-рендерах.
     запись в plMembers: { pending:true } в полёте → { ids:Set } успех →
     { ids:null } провал. БЫЛО: голый Set/null, где null читался как «грузятся»
     вечно, и без .catch() — отклонённый промис навсегда оставлял busy=true */
  const ensurePlaylistMembers = useCallback((list) => {
    const auth = scAuthRef.current;
    if (!auth || !isScSessionCurrent(auth)) return;
    const pending = [];
    for (const p of (list || [])) {
      if (!p?.isOwn || p.id == null) continue;
      const e = plMembersRef.current[p.id];
      if (e && 'ids' in e) continue;      /* уже знаем (Set) или уже упали (null) */
      if (membersBusyRef.current[p.id]) continue;
      pending.push(p);
    }
    for (let i = 0; i < pending.length; i += 4) {
      for (const p of pending.slice(i, i + 4)) {
        const request = {};
        membersBusyRef.current[p.id] = request;
        plMembersRef.current = { ...plMembersRef.current, [p.id]: { pending: true } };
        setPlMembers(plMembersRef.current);
        const settle = entry => {
          if (membersBusyRef.current[p.id] !== request) return;
          delete membersBusyRef.current[p.id];
          if (!isScSessionCurrent(auth) || !plMembersRef.current[p.id]?.pending) return;
          plMembersRef.current = { ...plMembersRef.current, [p.id]: entry };
          setPlMembers(plMembersRef.current);
        };
        fetchPlaylistTrackIds(p.id, auth, p.trackCount).then(
          ids => settle({ ids }),
          () => settle({ ids: null })   /* провал: чекбокс станет «нет» и останется кликабельным */
        );
      }
    }
  }, []);

  const handleClosePlEditor = useCallback(() => {
    const from = editingPlaylist?.from;
    setEditingPlaylist(null);
    if (from === 'player') {
      setHomeVisible(false);
      setPlayerVisible(true);
      setView('player');
      setNavActive('library');
    } else {
      setView('playlists');
    }
  }, [editingPlaylist]);

  /* колбэк сохранения редактора: обновляем список плейлистов и, если редактируем
     активный плейлист, — живо обновляем его очередь и сайдбар. meta может
     принести новый title/coverUrl (правка шапки редактора) */
  const handlePlaylistUpdated = useCallback((id, newTracks, meta) => {
    playlistsRef.current = (playlistsRef.current || []).map(p =>
      p.id === id ? { ...p, tracks: newTracks, trackCount: newTracks.length,
        ...(meta?.title ? { title: meta.title } : {}),
        ...(meta?.coverUrl ? { coverUrl: meta.coverUrl } : {}) } : p);
    setPlaylists(playlistsRef.current);
    setEditingPlaylist(ep => {
      if (!ep || ep.playlist.id !== id) return ep;
      /* НЕ спредим meta как есть: там coverUrl === undefined, когда обложку не
         меняли, а спред копирует такой ключ и затирает coverUrl в undefined —
         обложка в редакторе исчезала на заглушку до переоткрытия */
      const patch = {};
      if (meta?.title) patch.title = meta.title;
      if (meta?.coverUrl) patch.coverUrl = meta.coverUrl;
      return { ...ep, playlist: { ...ep.playlist, ...patch } };
    });
    setPlaylistActive(pa => {
      if (!pa || pa.playlist.id !== id) return pa;
      playlistQueueRef.current = newTracks;
      return { playlist: { ...pa.playlist, ...(meta || {}) }, tracks: newTracks };
    });
  }, []);

  /* удаление плейлиста: DELETE /playlists/{id}, вычищаем из списка/режима
     прослушивания, закрываем редактор; возвращает true/false для редактора */
  const handleDeletePlaylist = useCallback(async (pl) => {
    const auth = scAuthRef.current;
    if (!auth || !isScSessionCurrent(auth) || !pl?.id) return false;
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/playlists/${pl.id}`,
      auth.token, auth.clientId, 'DELETE'
    );
    if (!isScSessionCurrent(auth)) return false;
    if (res.error) { showToast(t('pl_del_err')); return false; }
    playlistsRef.current = (playlistsRef.current || []).filter(p => p.id !== pl.id);
    setPlaylists(playlistsRef.current);
    setPlaylistActive(pa => {
      if (!pa || pa.playlist.id !== pl.id) return pa;
      playlistQueueRef.current = null;
      return null; /* удалили активный плейлист — выходим из его режима */
    });
    setEditingPlaylist(null);
    setView('playlists');
    return true;
  }, [t]);

  const handleOpenArtist = useCallback((artist) => {
    prevViewRef.current = view;
    setArtistView(artist);
    if (view === 'player') setPlayerVisible(false);
    if (view === 'home')   setHomeVisible(false);
    setView('artist');
  }, [view]);

  const handleCloseArtist = useCallback(() => {
    const prev = prevViewRef.current || 'search';
    setView(prev);
    if (prev === 'player') setPlayerVisible(true);
    if (prev === 'home')   setHomeVisible(true);
  }, []);

  // mouse side-buttons: back (3) / forward (4)
  useEffect(() => {
    function onMouseUp(e) {
      if (e.button !== 3 && e.button !== 4) return;
      e.preventDefault();
      if (e.button === 3) {
        if (view === 'artist') {
          handleCloseArtist();
        } else if (view === 'playlistEditor') {
          if (plEditorRef.current) plEditorRef.current.requestClose();
          else handleClosePlEditor();
        } else if (view === 'player') {
          setPlayerVisible(false);
          setHomeVisible(true);
          setView('home');
        } else if (view === 'settings' || view === 'search' || view === 'playlists') {
          setHomeVisible(true);
          setView('home');
        }
      } else {
        const hasTrack = scPlayingTrackRef.current || (tracks.length > 0 && tracks[trackIdx]);
        if (view !== 'player' && view !== 'artist' && hasTrack) {
          setHomeVisible(false);
          setPlayerVisible(true);
          setView('player');
        }
      }
    }
    window.addEventListener('mouseup', onMouseUp);
    return () => window.removeEventListener('mouseup', onMouseUp);
  }, [view, tracks, trackIdx, handleCloseArtist, handleClosePlEditor]);

  /* грузим плейлисты при заходе во вкладку; при ошибке НЕ перезагружаем
     автоматически (иначе петля запросов) — только по клику «повторить» */
  useEffect(() => {
    if (view === 'playlists' && settings.soundcloudAuth
        && !playlists && !playlistsError && !playlistsLoading) {
      loadPlaylists(settings.soundcloudAuth);
    }
  }, [view, settings.soundcloudAuth, playlists, playlistsError, playlistsLoading, loadPlaylists]);

  const toastOwnerRef = useRef(null);
  if (!toastOwnerRef.current) toastOwnerRef.current = createToastOwner(setToast, setToastExiting);
  useEffect(() => () => toastOwnerRef.current.cancel(), []);
  const appUpdate = useAppUpdate(async (version, notes) => {
    if (!settingsLoaded) return;
    const pendingReleaseNotes = { version, notes:typeof notes === 'string' ? notes.trim().slice(0, 12000) : '' };
    flushSync(() => setSettings(s => ({ ...s, pendingReleaseNotes })));
    await flushSettings();
  });
  const releaseNotes = settings.pendingReleaseNotes;
  const installedVersion = appUpdate.currentVersion?.replace(/^v/, '');
  const showStudioV2 = installedVersion === STUDIO_V2_RELEASE && !settings.studioV2NoticeSeen;
  const showAcrylic = installedVersion === ACRYLIC_RELEASE && !settings.acrylicNoticeSeen;
  const hasInstalledReleaseNotes = typeof releaseNotes?.version === 'string'
    && releaseNotes.version.replace(/^v/, '') === installedVersion;
  const showWhatsNew = startupFinished && settingsLoaded && appUpdate.enabled && !!installedVersion
    && (showStudioV2 || showAcrylic || hasInstalledReleaseNotes);
  const dismissWhatsNew = (tryFeature = false) => {
    setSettings(s => ({ ...s, pendingReleaseNotes:null,
      ...(showStudioV2 && { studioV2NoticeSeen:true }),
      ...(showAcrylic && { acrylicNoticeSeen:true }),
      ...(tryFeature && showStudioV2 && { playerLayout:'v2' }),
    }));
    if (tryFeature && showAcrylic) {
      setSettingsSec('appearance');
      setAcrylicFocus(n => n + 1);
      void handleNav('settings');
    } else if (tryFeature && showStudioV2) {
      setHomeVisible(false);
      setPlayerVisible(true);
      setView('player');
      setNavActive('library');
    }
  };
  const [dismissedUpdateVersion, setDismissedUpdateVersion] = useState(null);
  const showUpdateDialog = !showWhatsNew && startupFinished && settingsLoaded && appUpdate.availableVersion
    && appUpdate.availableVersion !== dismissedUpdateVersion;
  function handleSearchResultsLoaded(newTracks, kind, key, replace = false) {
    const origin = scPlaybackOriginRef.current;
    if (!searchQueueRef.current || origin?.kind !== kind || (!replace && origin.key !== key)) return;
    if (replace) {
      const base = queueBaseTrack(scPlayingTrackRef.current);
      if (!base?.id || base.path) return;
      const results = [...new Map(newTracks.map(track => [track.id, track])).values()];
      searchQueueRef.current = results.some(track => track.id === base.id) ? results : [base, ...results];
      scPlaybackOriginRef.current = { kind, key };
      if (shuffleOnRef.current) shuffleStateRef.current.start(searchQueueRef.current, base.id);
      refreshPlaybackQueue();
      return;
    }
    const known = new Set(searchQueueRef.current.map(track => track.id));
    const appended = newTracks.filter(track => !known.has(track.id));
    if (!appended.length) return;
    searchQueueRef.current = [...searchQueueRef.current, ...appended];
    shuffleStateRef.current.extend(appended);
    refreshPlaybackQueue();
  }

  function showToast(msg) {
    toastOwnerRef.current.show(msg);
  }

  function destroyHls() {
    if (hlsRef.current) { hlsRef.current.destroy(); hlsRef.current = null; }
  }

  /* Один переход для локальных файлов и SoundCloud: сначала декодируем
     следующую деку, затем запускаем, и только после play() меняем очередь.
     Нет отдельного fade-out, который гасил трек ещё до готовности следующего. */

  const XFADE_PRIME_LEAD = 10;
  /* Обычный запуск не зависит от UI-кадров или события playing: текущая
     дека получает громкость синхронно. Ноль допустим лишь на standby,
     во время настоящего перекрытия или при пользовательском mute. */
  function restorePlaybackVolume(audio) {
    if (!audio || audio !== audioRef.current) return;
    afxResume();
    const xf = xfadeRef.current;
    if (xf) {
      const gains = xfadeGains(xf);
      xf.from.volume = gains.out * volumeRef.current;
      xf.to.volume = gains.in * volumeRef.current;
    } else {
      audio.volume = volumeRef.current;
    }
  }

  function handleDeckPlayback(audio) {
    return event => {
      if (audioRef.current !== audio) return;
      if (event.type === 'playing') restorePlaybackVolume(audio);
      if (partyClientRef.current?.role === 'guest') {
        if (event.type === 'playing') setIsPlaying(true);
        else if (event.type === 'pause' || event.type === 'ended') setIsPlaying(false);
      } else partyClientRef.current?.sync();
      discordPushRef.current?.(0);
    };
  }
  /* Те же коэффициенты для любого момента перекрытия. Используется в таймере,
     в эффекте громкости и при драге ползунка — кривую нельзя дублировать,
     иначе правки в одном месте разъезжаются с остальными. */
  function xfadeGains(xf) {
    return xf.envelope.sample(xf.to.currentTime, xf.to.playbackRate);
  }

  /* Список, по которому играет SC-очередь. Порядок веток повторяет
     handleScTrackClick — иначе префетч тянул бы не тот трек. */
  function scQueueList() {
    return stationQueueRef.current || playlistQueueRef.current
      || searchQueueRef.current || scTracksRef.current;
  }

  function localQueueList() {
    const library = localTracksRef.current;
    const source = localPlaybackQueueRef.current;
    if (!source) return library;
    if (source.library !== library) {
      const byPath = new Map(library.map(track => [track.path, track]));
      source.list = source.paths.map(path => byPath.get(path)).filter(Boolean);
      source.library = library;
    }
    return source.list;
  }

  function playbackOrder(current) {
    return current?.path || !scPlayingTrackRef.current ? localShuffleRef.current : shuffleStateRef.current;
  }

  function upcomingSourceTracks(current, fullList = false) {
    const local = current?.path || !scPlayingTrackRef.current;
    const list = local ? localQueueList() : scQueueList();
    if (!list.length) return [];
    if (!local && stationQueueRef.current && autoplayStationRef.current
      && playbackKey(list.at(-1)) === playbackKey(queueBaseTrack(current))) return [];
    if (shuffleOnRef.current) {
      const engine = playbackOrder(current);
      engine.sync(list);
      const steps = fullList ? engine.upcoming() : [engine.peek(1)].filter(Boolean);
      return steps.map(step => ({ track: engine.track(step.id), step }));
    }
    const position = list.findIndex(track => playbackKey(track) === playbackKey(queueBaseTrack(current))) + 1;
    const start = position === list.length && repeatRef.current === 'all' ? 0 : position;
    const wrapped = start === 0 && position === list.length && list.length > 1;
    const end = fullList ? list.length - Number(wrapped) : start + 1;
    return list.slice(start, end).map((track, offset) => ({ track, step: null, index: start + offset }));
  }

  /* Резолв CDN-ссылки. Вынесено из handleScTrackClick, чтобы префетч и
     обычное переключение шли через один и тот же код.

     Ошибку сети глотаем и возвращаем null. Раньше scFetch мог отклониться и
     уронить handleScTrackClick целиком — спиннер загрузки оставался на
     экране навсегда. Для префетча это тем более важно: необработанный reject
     оставил бы prime без url, и кроссфейд молча выключился бы до конца трека. */
  async function resolveScUrl(t, checkSession = false) {
    const auth = scAuthRef.current;
    if (!auth) return null;
    try {
      const fetchSc = url => window.electronAPI.scFetch(url, auth.token, auth.clientId);
      let unauthorized = false;
      const resolveStreams = async ({ streamUrl, hlsUrl }) => {
        for (const [endpoint, isHls] of [[streamUrl, false], [hlsUrl, true]]) {
          if (!endpoint || scAuthRef.current?.token !== auth.token) continue;
          const res = await fetchSc(endpoint);
          if (res?.data?.url) return { url: res.data.url, isHls };
          unauthorized ||= soundCloudLikesError(res?.error) === 'expired';
        }
        return null;
      };
      const cached = await resolveStreams(t);
      if (cached || !t.id || scAuthRef.current?.token !== auth.token) return cached;

      // Cached tracks can outlive their stream endpoints.
      const result = await fetchSc(`https://api-v2.soundcloud.com/tracks/${encodeURIComponent(t.id)}`);
      unauthorized ||= soundCloudLikesError(result?.error) === 'expired';
      if (String(result?.data?.id) === String(t.id)) {
        const fresh = await resolveStreams(mapScTrack(result.data));
        if (fresh) return fresh;
      }
      if (checkSession && unauthorized && scAuthRef.current?.token === auth.token) {
        const profile = await fetchSc('https://api-v2.soundcloud.com/me');
        if (soundCloudLikesError(profile?.error) === 'expired') return { expired: true };
      }
      return null;
    } catch {
      return null;
    }
  }

  function ensureDeckB() {
    if (deckBRef.current && deckBRef.current !== audioRef.current) return deckBRef.current;
    const b = HOT_STORE.deckB && HOT_STORE.deckB !== audioRef.current ? HOT_STORE.deckB : new Audio();
    HOT_STORE.deckB = b;
    /* см. инициализацию Audio: атрибут обязан стоять до первого src */
    b.crossOrigin = 'anonymous';
    b.preload = 'auto';
    b.volume = 0;
    bindDeck(b, handleDeckTime(b), handleDeckEnded(b), handleDeckPlayback(b));
    deckBRef.current = b;
    /* вторая дека создаётся лениво, уже после того, как могли включить
       эквалайзер — иначе она играла бы в обход фильтров */
    afxAttach(b);
    return b;
  }

  /* Обработчики дека. Общие для обеих деок, поэтому принимают свой элемент
     и отличают «меня забыли» от «мне нельзя трогать шкалу». */
  function handleDeckTime(audio) {
    return () => {
      /* уходящая дека шкалой не управляет: иначе прогресс-бар и полоса
         в дискорде откатывались бы назад на каждом её timeupdate */
      if (audioRef.current !== audio) return;
      const duration = mediaDuration(audio, trackRef.current);
      if (!duration) return;
      progressRef.current = Math.min(1, audio.currentTime / duration);
      discordProgressRef.current = progressRef.current;
      /* полоска прогресса у края окна (вне плеера). Тот же timeupdate, что и у
         слайдера: своего rAF-цикла не заводим — плавность между тиками даёт
         linear-transition у #accent-fill */
      setMiniProgress(progressRef.current);
      xfadeTickRef.current?.();
    };
  }

  function handleDeckEnded(audio) {
    return () => {
      /* Уходящая дека доиграла. Не зовём handleNext — иначе перескочим
         трек: следующий уже играет, он и есть текущий. Просто заканчиваем
         перекрытие (на всякий случай: если окно не доделалось). */
      if (outgoingRef.current?.audio === audio) { finishCrossfade(); return; }
      /* Standby тоже может прислать ended после очистки src. */
      if (audioRef.current !== audio) return;
      if (partyClientRef.current?.role === 'guest') { pausePartyPlayback(); return; }
      if (partyClientRef.current?.active) { handleNextRef.current?.(true); return; }
      const prime = xfadePrimeRef.current;
      if (prime?.ready && startCrossfade(prime.next, prime)) return;
      handleNextRef.current?.(true);
    };
  }

  /* Стадия 1: заранее резолвим и монтируем следующий трек. */
  const playbackKey = t => t?.path ? `local:${t.path}` : `sc:${t?.id}`;

  function peekNextPlayback() {
    const current = trackRef.current;
    const queued = firstQueuedTrack(current);
    if (queued) {
      const track = resolveQueuedTrack(queued);
      return track ? { track, step: null, queued } : null;
    }
    if (!scPlayingTrackRef.current && !current?.path) return null;
    return upcomingSourceTracks(current)[0] || null;
  }

  function primeStillValid(prime) {
    if (!prime || prime.forId !== playbackKey(trackRef.current)
      || prime.intro !== crossfadeSettings(settingsRef.current).intro
      || prime.shuffle !== shuffleOnRef.current || prime.repeat !== repeatRef.current) return false;
    const queued = firstQueuedTrack(trackRef.current);
    if (queued || prime.next.queued) {
      return queued === prime.next.queued && playbackKey(resolveQueuedTrack(queued)) === prime.trackId;
    }
    const next = peekNextPlayback();
    return playbackKey(next?.track) === prime.trackId
      && next?.step?.index === prime.next.step?.index
      && next?.step?.order === prime.next.step?.order;
  }

  async function primeNextPlayback(current, next) {
    const b = ensureDeckB();
    if (!b) return;
    const config = crossfadeSettings(settingsRef.current);
    const prime = { forId: playbackKey(current), trackId: playbackKey(next.track), next,
      url: null, isHls: false, failed: false, ready: false, starting: false,
      intro: config.intro, controller: new AbortController(), audio: b };
    prime.shuffle = shuffleOnRef.current;
    prime.repeat = repeatRef.current;
    xfadePrimeRef.current = prime;
    b.__sewPrime = prime;
    b.pause();
    b.volume = 0;
    const r = next.track.path ? { url: fileSrc(next.track.path), isHls: false } : await resolveScUrl(next.track);
    /* Пока шли запросы, могли сменить трек, ползунок или уйти из плейера —
       тогда prime уже никому не нужен, а смонтированный hls надо убить. */
    if (xfadePrimeRef.current !== prime) return;
    if (!r) { prime.failed = true; return; }
    prime.url = r.url; prime.isHls = r.isHls;
    if (r.isHls) {
      const Hls = await loadHls();
      /* Пока грузился чанк hls, префетч могли отменить (сменили трек,
         ушли из плеера) — тогда смонтированный инстанс некому гасить,
         кроме нас: deckBHlsRef принадлежит уже другому префетчу, а этот
         осиротевший держал бы открытый стрим вечно. */
      if (xfadePrimeRef.current !== prime) return;
      if (Hls.isSupported()) {
        const hls = new Hls({ backBufferLength: 30, maxBufferLength: 20, maxMaxBufferLength: 30,
          startPosition: crossfadeIntroPosition(config.intro, next.track.duration) });
        deckBHlsRef.current = hls;
        hls.on(Hls.Events.ERROR, (_, data) => {
          if (data.fatal && xfadePrimeRef.current === prime) {
            prime.failed = true;
            prime.controller.abort();
          }
        });
        hls.loadSource(r.url);
        hls.attachMedia(b);
      } else {
        b.src = r.url;
        b.load();
      }
    } else {
      b.src = r.url;
      b.load();
    }
    try {
      await waitForDeck(b, { position: prime.intro, duration: next.track.duration,
        bufferSeconds: Math.min(6, config.seconds + 1) * (b.playbackRate || 1), signal: prime.controller.signal });
      if (xfadePrimeRef.current === prime) { prime.ready = true; xfadeTickRef.current?.(); }
    } catch {
      if (xfadePrimeRef.current === prime) prime.failed = true;
    }
  }

  /* Стадия 2: включаем вторую деку и пускаем перекрытие. */
  function startCrossfade(peek, prime) {
    if (partyClientRef.current?.active) return false;
    const cur = audioRef.current;
    const b = prime?.audio;
    const curTrack = trackRef.current;
    if (prime?.starting && xfadePrimeRef.current === prime) return true;
    if (!cur || !b || cur === b || !prime?.ready || prime.failed || !peek
      || !isPlayingRef.current || cur.seeking || trackSwitchingRef.current || repeatRef.current === 'one'
      || !primeStillValid(prime) || xfadePrimeRef.current !== prime
      || crossfadeSettings(settingsRef.current).seconds <= 0) return false;
    prime.starting = true;
    cur.volume = volumeRef.current;
    b.volume = 0;
    let timer;
    const fail = () => {
      clearTimeout(timer);
      if (xfadePrimeRef.current !== prime) return;
      prime.failed = true;
      prime.starting = false;
      b.pause();
      cur.volume = volumeRef.current;
      if (cur.ended && audioRef.current === cur) handleNextRef.current?.(true);
    };
    (async () => {
      try {
        await Promise.race([b.play(), new Promise((_, reject) => {
          timer = setTimeout(() => reject(new Error('crossfade play timeout')), 4000);
        })]);
        clearTimeout(timer);
        if (xfadePrimeRef.current !== prime || audioRef.current !== cur) {
          if (b.__sewPrime === prime && b !== audioRef.current) b.pause();
          return;
        }
        if (prime.controller.signal.aborted || !isPlayingRef.current || b.paused || b.ended
          || !primeStillValid(prime) || crossfadeSettings(settingsRef.current).seconds <= 0) { fail(); return; }
        const config = crossfadeSettings(settingsRef.current);
        const rate = Math.max(0.1, cur.playbackRate || 1);
        const duration = mediaDuration(cur, curTrack);
        const nextDuration = mediaDuration(b, peek.track);
        const seconds = Math.min(crossfadeDuration(config, duration, nextDuration, rate),
          Math.max(0, (duration - cur.currentTime) / rate));
        const xf = { from: cur, to: b,
          envelope: new CrossfadeEnvelope({ seconds, curve: config.curve, position: b.currentTime }) };
        if (peek.step) playbackOrder(curTrack).commit(peek.step);
        if (peek.queued) commitQueuedTrack(peek.queued, curTrack);
        else queueRunRef.current = null;
        const pair = rotateDecks(cur, b);
        outgoingRef.current = { audio: cur, hls: hlsRef.current };
        hlsRef.current = deckBHlsRef.current;
        deckBHlsRef.current = null;
        audioRef.current = pair.current;
        deckBRef.current = pair.standby;
        HOT_STORE.audio = pair.current;
        HOT_STORE.deckB = pair.standby;
        xfadeRef.current = xf;
        xfadePrimeRef.current = null;
        b.__sewPrime = null;
        trackSwitchingRef.current = false;
        const resolved = { ...peek.track, duration: nextDuration || peek.track.duration, resolvedUrl: prime.url };
        // Refs are updated before any playback event can publish the old track.
        trackRef.current = resolved;
        if (peek.track.path) {
          b.__sewTrackPath = peek.track.path;
          HOT_STORE.trackSrc = fileSrc(peek.track.path);
          scPlayingTrackRef.current = null;
          setScPlayingTrack(null);
          setTrackIdx(localTracksRef.current.findIndex(t => t.path === peek.track.path));
        } else {
          HOT_STORE.trackSrc = null;
          scPlayingTrackRef.current = resolved;
          setScPlayingTrack(resolved);
          setScPlayingIdx(scTracksRef.current.findIndex(t => t.id === peek.track.id));
        }
        progressRef.current = nextDuration > 0 ? b.currentTime / nextDuration : 0;
        discordProgressRef.current = progressRef.current;
        setMiniProgress(progressRef.current);
        discordPushRef.current?.(0);
        const run = () => {
          if (xfadeRef.current !== xf) return;
          const gains = xfadeGains(xf);
          xf.from.volume = gains.out * volumeRef.current;
          xf.to.volume = gains.in * volumeRef.current;
          if (xf.envelope.done || xf.from.ended) { finishCrossfade(); return; }
          // Audio must keep fading while the WebView has no animation frames.
          xfadeTimerRef.current = setTimeout(run, 16);
        };
        run();
      } catch { fail(); }
    })();
    return true;
  }

  function finishCrossfade() {
    /* Вызывается и из конца кривой, и из 'ended' уходящей деки — то
       есть потенциально дважды. Второй вызов обязан быть полным no-op: иначе
       он сбросил бы громкость треку, который в этот момент уже сам
       проигрывается (например, начался fade-in после ручного переключения). */
    if (!xfadeRef.current) return;
    clearTimeout(xfadeTimerRef.current);
    xfadeTimerRef.current = null;
    xfadeRef.current = null;
    const o = outgoingRef.current;
    outgoingRef.current = null;
    if (o) {
      o.audio.pause();
      o.audio.src = '';
      o.audio.__sewTrackPath = null;
      o.audio.volume = 0;
      if (o.hls) { try { o.hls.destroy(); } catch {} }
    }
    trackSwitchingRef.current = false;
    if (audioRef.current && audioRef.current.volume !== volumeRef.current) {
      audioRef.current.volume = volumeRef.current;
    }
    discordPushRef.current?.(0);
  }

  /* После коммита входящий трек действительно текущий. Отмена не откатывает
     очередь: «вперёд» во время перехода должно брать следующий после него. */
  function abortCrossfade() {
    const prime = xfadePrimeRef.current;
    xfadePrimeRef.current = null;
    prime?.controller?.abort();
    if (prime && prime.audio.__sewPrime === prime) prime.audio.__sewPrime = null;
    clearTimeout(xfadeTimerRef.current);
    xfadeTimerRef.current = null;
    xfadeRef.current = null;
    const o = outgoingRef.current;
    outgoingRef.current = null;
    if (o) {
      o.audio.pause();
      o.audio.src = '';
      o.audio.__sewTrackPath = null;
      o.audio.volume = 0;
      if (o.hls) { try { o.hls.destroy(); } catch {} }
    }
    /* Сбрасываем standby и его HLS, даже если был лишь фоновый префетч. */
    if (deckBHlsRef.current) { try { deckBHlsRef.current.destroy(); } catch {} }
    deckBHlsRef.current = null;
    if (deckBRef.current && deckBRef.current !== audioRef.current) {
      deckBRef.current.pause();
      try { deckBRef.current.src = ''; } catch {}
    }
    xfadePrimeRef.current = null;
    trackSwitchingRef.current = false;
    if (audioRef.current) audioRef.current.volume = volumeRef.current;
  }

  /* Расписание обеих дек использует актуальные refs и аудиопозицию.
     timeupdate дополняет интервал, в том числе в свёрнутом окне. */
  function xfadeTick() {
    if (partyClientRef.current?.active) return;
    const config = crossfadeSettings(settingsRef.current);
    if (config.seconds <= 0 || !isPlayingRef.current) return;
    const cur = audioRef.current;
    const curTrack = trackRef.current;
    if (!cur || !curTrack || cur.paused || cur.seeking || trackSwitchingRef.current) return;
    /* Во время перекрытия timeupdate и интервал подстраховывают таймер громкости. */
    if (xfadeRef.current) {
      const xf = xfadeRef.current;
      const gains = xfadeGains(xf);
      xf.from.volume = gains.out * volumeRef.current;
      xf.to.volume = gains.in * volumeRef.current;
      if (xf.envelope.done || xf.from.ended) finishCrossfade();
      return;
    }
    /* repeat-one — это перезапуск того же трека, кроссфейдить нечего */
    if (repeatRef.current === 'one') {
      if (xfadePrimeRef.current) abortCrossfade();
      return;
    }
    /* hls-стрим иногда отдаёт duration = Infinity (плейлист ещё не разобран).
       Без подпорки окно не открылось бы никогда и кроссфейд молча
       не работал бы на части треков. */
    const dur = mediaDuration(cur, curTrack);
    if (!dur) return;
    const rate = Math.max(0.1, cur.playbackRate || 1);
    const remaining = (dur - cur.currentTime) / rate;
    let prime = xfadePrimeRef.current;
    if (prime && (prime.forId !== playbackKey(curTrack) || prime.intro !== config.intro)) {
      abortCrossfade();
      prime = null;
    }
    if (prime) {
      if (!primeStillValid(prime)) { abortCrossfade(); return; }
      if (prime.failed || prime.starting) return;
      const seconds = crossfadeDuration(config, dur, mediaDuration(prime.audio, prime.next.track), rate);
      if (remaining <= seconds && prime.ready) startCrossfade(prime.next, prime);
      return;
    }
    /* Сеть и декодер получают запас до начала перекрытия. */
    const primeAt = config.seconds + XFADE_PRIME_LEAD;
    if (remaining <= primeAt) {
      /* Догрузка бесконечной ленты: без неё очередь кончится и кроссфейд
         выключится на середине альбома. Условия те же, что в handleNext. */
      const list = scQueueList();
      if (scPlayingTrackRef.current && searchQueueRef.current) {
        const eng = shuffleStateRef.current;
        if (shuffleOnRef.current) {
          if (eng.left() <= 3) loadMorePlaybackSource();
        } else if (list.findIndex(t => t.id === queueBaseTrack(curTrack)?.id) + 1 >= list.length - 3) {
          loadMorePlaybackSource();
        }
      }
      const next = peekNextPlayback();
      if (next && playbackKey(next.track) !== playbackKey(curTrack)) primeNextPlayback(curTrack, next)
        .catch(() => { if (xfadePrimeRef.current?.forId === playbackKey(curTrack)) xfadePrimeRef.current.failed = true; });
    }
  }

  xfadeTickRef.current = xfadeTick;
  useEffect(() => {
    if (!isPlaying || !settings.crossfade) return;
    const id = setInterval(() => xfadeTickRef.current?.(), 150);
    return () => clearInterval(id);
  }, [isPlaying, settings.crossfade]);

  useEffect(() => {
    if (crossfadeSettings(settings).seconds <= 0 && (xfadeRef.current || xfadePrimeRef.current)) abortCrossfade();
  }, [settings.crossfade]);

  /* Local observer only: no SoundCloud history request or listening telemetry. */
  const onHistoryListen = useCallback(entry => setSettings(s => ({
    ...s, listeningHistory: addListeningHistory(s.listeningHistory, entry),
  })), []);
  useListeningHistory({ track: hasTrack ? track : null, source: scPlayingTrack ? 'sc' : 'local', audioRef,
    playingRef: isPlayingRef, switchingRef: trackSwitchingRef, onListen: onHistoryListen });
  const listeningHistory = useMemo(() => cleanListeningHistory(settings.listeningHistory), [settings.listeningHistory]);
  const [historyLoadingId, setHistoryLoadingId] = useState(null);
  const [historyErrorId, setHistoryErrorId] = useState(null);
  const historyRequestRef = useRef(0);

  const handleHistoryPlay = async entry => {
    if (!partyCanSelect(entry.source === 'local')) return;
    const request = ++historyRequestRef.current;
    setHistoryErrorId(null);
    if (historyTrackKey(track, scPlayingTrack ? 'sc' : 'local') === entry.key) {
      // Resuming a local selection also cancels a pending SC request.
      if (entry.source === 'local') {
        invalidateDeckLoad();
        trackSwitchingRef.current = false;
        setLoadingTrackId(null);
      }
      setIsPlaying(true);
      setHistoryLoadingId(null);
      return;
    }
    if (entry.source === 'local') {
      queueRunRef.current = null;
      localPlaybackQueueRef.current = null;
      setPendingPlayerTrack(null);
      const idx = tracks.findIndex(local => local.path?.toLowerCase() === entry.track.path.toLowerCase());
      if (idx < 0) { setHistoryLoadingId(null); showToast(t('history_unavailable')); return; }
      invalidateDeckLoad();
      if (xfadeRef.current || xfadePrimeRef.current) abortCrossfade();
      trackSwitchingRef.current = false;
      setLoadingTrackId(null);
      setHistoryLoadingId(null);
      stationQueueRef.current = playlistQueueRef.current = searchQueueRef.current = null;
      setStationActive(null);
      setPlaylistActive(null);
      setSettings(s => ({ ...s, sourceMode: 'local' }));
      setScPlayingTrack(null);
      setTrackIdx(idx);
      if (shuffle) localShuffleRef.current.start(tracks, tracks[idx].id);
      progressRef.current = 0;
      setIsPlaying(true);
      return;
    }
    const auth = scAuthRef.current;
    if (!auth) { setHistoryLoadingId(null); showToast(t('history_login')); return; }
    setHistoryLoadingId(entry.id);
    const scRequest = scReqRef.current;
    const previousTrack = trackRef.current;
    const stale = () => request !== historyRequestRef.current || scRequest !== scReqRef.current
      || auth.token !== scAuthRef.current?.token || auth.userId !== scAuthRef.current?.userId
      || previousTrack !== trackRef.current;
    try {
      let fresh = scCacheMapRef.current.get(Number(entry.track.id));
      if (!fresh?.streamUrl && !fresh?.hlsUrl) {
        const result = await window.electronAPI.scFetch(`https://api-v2.soundcloud.com/tracks/${entry.track.id}`, auth.token, auth.clientId);
        if (stale()) return;
        if (result?.error || String(result?.data?.id) !== String(entry.track.id)) throw new Error('unavailable');
        fresh = mapScTrack(result.data, t('track_untitled'));
      }
      if (stale()) return;
      if (!fresh.streamUrl && !fresh.hlsUrl) throw new Error('unavailable');
      // Replay in the normal library context, never in an unrelated old station.
      stationQueueRef.current = playlistQueueRef.current = null;
      setStationActive(null);
      setPlaylistActive(null);
      searchQueueRef.current = [fresh, ...scTracksRef.current.filter(item => item.id !== fresh.id)];
      scPlaybackOriginRef.current = null;
      setSettings(s => ({ ...s, sourceMode: 'sc' }));
      await handleScTrackClick(fresh, scTracksRef.current.findIndex(item => item.id === fresh.id));
    } catch {
      if (!stale()) { setHistoryErrorId(entry.id); showToast(t('history_play_error')); }
    } finally {
      if (request === historyRequestRef.current) setHistoryLoadingId(null);
    }
  };

  async function handleScTrackClick(scTrack, idx, autoSkip = false, skipCount = 0, direction = 1, queued) {
    if (partyClientRef.current?.active && partyClientRef.current.role === 'guest') {
      partyClientRef.current.suggestTrack(scTrack);
      return;
    }
    if (!partyCanSelect(false)) return;
    if (partyClientRef.current?.active) { await partyClientRef.current.selectTrack(scTrack); return; }
    setPendingPlayerTrack(scTrack);
    /* Токен запроса. handleScTrackClick делает await'ы (streamUrl, потом HLS),
       и без guard'а два быстрых клика давали гонку: первый запрос резолвился
       вторым и перебивал setScPlayingTrack — включался не тот трек, на который
       кликнули. Сейчас устаревший запрос просто выходит. */
    const req = invalidateDeckLoad();
    const stale = () => req !== scReqRef.current;
    /* Явное переключение отменяет идущее перекрытие и сбрасывает префетч:
       он сделан для ДРУГОГО следующего трека. Откатывать позицию очереди
       не нужно — ниже для ручного клика она и так пересобирается по shuffle. */
    if (xfadeRef.current || xfadePrimeRef.current) abortCrossfade();
    trackSwitchingRef.current = true;
    if (!queued) {
      setScPlayingIdx(idx);
      progressRef.current = 0;
      destroyHls();
    }
    /* Здесь стояло setIsPlaying(false) — и это была причина, по которой
       кнопка play дёргалась на каждом переключении трека. У sc-трека между
       началом переключения и setIsPlaying(true) проходит около секунды
       (резолв streamUrl через api), и всё это время иконка показывала
       «паузу», хотя музыка не прерывалась. Переключение не должно менять
       состояние воспроизведения: если играли — играем дальше, если стояли
       — стоим. Сброс переехал в точки, где переключение реально
       заканчивается ничем (нет авторизации, поток не резолвился, ошибка). */
    setLoadingTrackId(scTrack.id);
    const auth = scAuthRef.current;
    if (!auth || !isScSessionCurrent(auth)) { clearPendingPlayerTrack(scTrack.id); trackSwitchingRef.current = false; setLoadingTrackId(null); setIsPlaying(false); return; }

    if (!autoSkip && shuffleOnRef.current) {
      /* Клик по треку в перемешанном режиме: он встаёт первым, остальное
         перемешивается заново. Пул синхронизируем с реальной очередью, а не с
         тем списком, который пришёл кнопкой — иначе порядок остался бы от
         чужого списка. */
      const eng = shuffleStateRef.current;
      const list = scQueueList();
      if (list.some(track => track.id === scTrack.id)) eng.start(list, scTrack.id);
      else eng.prepare(list);
    }

    const markError = () => {
      clearTimeout(errorTimerRef.current);
      setErrorTrackId(scTrack.id);
      errorTimerRef.current = setTimeout(() => setErrorTrackId(null), 2200);
    };

    const skipInDirection = () => {
      const list = scQueueList();
      if (shuffleOnRef.current) {
        /* Обход битых треков: идём по порядку в заданную сторону и не даём
           себе закрутиться — skipCount ограничивает количество шагов размером
           порядка. */
        const eng = shuffleStateRef.current;
        eng.sync(list);
        if (skipCount < eng.order.length) {
          const step = eng.peek(direction);
          if (step) {
            eng.commit(step);
            const nextTrack = eng.track(step.id);
            if (nextTrack) { handleScTrackClick(nextTrack, scTracksRef.current.indexOf(nextTrack), true, skipCount + 1, direction); return; }
          }
          /* Шаг упёрся в конец порядка. Заворачиваем только вперёд и только
             при repeat-all: в этом случае движок сам вернёт новый порядок. */
          if (direction > 0 && repeatRef.current === 'all') {
            const nextStep = eng.peek(1);
            if (nextStep) {
              eng.commit(nextStep);
              const nextTrack = eng.track(nextStep.id);
              if (nextTrack) handleScTrackClick(nextTrack, scTracksRef.current.indexOf(nextTrack), true, skipCount + 1, direction);
              else setIsPlaying(false);
              return;
            }
          }
        }
        setIsPlaying(false);
        return;
      }
      const curIdx = list.findIndex(t => t.id === scTrack.id);
      const ni = curIdx + direction;
      if (skipCount < list.length && ni >= 0 && ni < list.length) {
        handleScTrackClick(list[ni], scTracksRef.current.indexOf(list[ni]), true, skipCount + 1, direction);
      } else if (repeatRef.current === 'all' && direction > 0 && skipCount < list.length) {
        handleScTrackClick(list[0], scTracksRef.current.indexOf(list[0]), true, skipCount + 1, direction);
      } else {
        setIsPlaying(false);
      }
    };

    const rejectSelection = (cancelled = false) => {
      clearPendingPlayerTrack(scTrack.id);
      trackSwitchingRef.current = false;
      setLoadingTrackId(null);
      if (!cancelled) {
        markError();
        if (queued) queued.fail();
        else setIsPlaying(false);
      }
      if (queued) queued.resume();
      else if (autoSkip) skipInDirection();
    };

    /* Резолв CDN-ссылки вынесен в resolveScUrl: префетч кроссфейда обязан
       идти ровно тем же кодом, иначе один из путей однажды начнёт брать
       другую ветку (progressive/hls) и кроссфейд будет стыковать не то. */
    const r = await resolveScUrl(scTrack, true);
    /* успел протухнуть, пока грузили: не снимаем индикатор загрузки и не
       трогаем markError — этим занимается тот запрос, который актуален */
    if (stale() || !isScSessionCurrent(auth)) return;

    const resolvedUrl = r?.url || null;
    const isHls = !!r?.isHls;

    if (queued && !queued.pending()) { rejectSelection(true); return; }
    if (r?.expired) {
      clearPendingPlayerTrack(scTrack.id);
      trackSwitchingRef.current = false;
      setLoadingTrackId(null);
      setIsPlaying(false);
      setScError('expired');
      showToast(t('sc_err_expired'));
      return;
    }
    if (!resolvedUrl) {
      rejectSelection();
      return;
    }

    let Hls;
    if (isHls) {
      try { Hls = await loadHls(); }
      catch {
        if (!stale() && isScSessionCurrent(auth)) rejectSelection();
        return;
      }
      if (stale() || !isScSessionCurrent(auth)) return;
      if (queued && !queued.pending()) { rejectSelection(true); return; }
    }

    const resolved = { ...scTrack, resolvedUrl };
    if (queued) {
      destroyHls();
      setScPlayingIdx(idx);
      progressRef.current = 0;
      queued.start();
    } else queueRunRef.current = null;
    scPlayingTrackRef.current = resolved;
    trackRef.current = resolved;
    setScPlayingTrack(resolved);
    clearPendingPlayerTrack(scTrack.id);

    const audio = audioRef.current;
    if (!audio) { setLoadingTrackId(null); return; }
    /* дальше в этом элементе живёт чужой поток — тег «какой src уже стоит»
       обязан сброситься, иначе после правки файла локальный трек, выбранный
       следом, не перезагрузится в элемент */
    HOT_STORE.trackSrc = null;
    audio.__sewTrackPath = null;

    const load = new AbortController();
    deckLoadRef.current = load;
    const isCurrent = () => !stale() && !load.signal.aborted && audioRef.current === audio && isScSessionCurrent(auth);
    const play = async () => {
      if (!isCurrent()) return;
      setIsPlaying(true);
      try {
        await audio.play();
      } catch (error) {
        if (isCurrent()) {
          window.electronAPI.log?.(`[sc-playback] audio.play rejected: ${error?.name || 'unknown'}`);
          setIsPlaying(false);
        }
      } finally {
        if (isCurrent()) {
          trackSwitchingRef.current = false;
          setLoadingTrackId(null);
        }
      }
    };
    const updateDuration = value => {
      const duration = Math.floor(value);
      if (!isCurrent() || !Number.isFinite(duration) || duration <= 0) return;
      setScPlayingTrack(previous => previous?.id === scTrack.id ? { ...previous, duration } : previous);
    };

    restorePlaybackVolume(audio);
    audio.addEventListener('playing', () => {
      if (!isCurrent()) return;
      trackSwitchingRef.current = false;
      restorePlaybackVolume(audio);
    }, { once: true, signal: load.signal });

    if (Hls?.isSupported()) {
      const hls = new Hls({ backBufferLength: 30, maxBufferLength: 30, maxMaxBufferLength: 60 });
      hlsRef.current = hls;
      hls.on(Hls.Events.ERROR, (_, data) => {
        if (isCurrent() && data.fatal) {
          window.electronAPI.log?.(`[sc-playback] HLS ${data.type}/${data.details}, HTTP ${data.response?.code || 0}`);
        }
      });
      const onManifest = () => {
        hls.off(Hls.Events.MANIFEST_PARSED, onManifest);
        void play();
      };
      const onLevel = (_, data) => updateDuration(data.details.totalduration);
      hls.on(Hls.Events.MANIFEST_PARSED, onManifest);
      hls.on(Hls.Events.LEVEL_LOADED, onLevel);
      load.signal.addEventListener('abort', () => {
        hls.off(Hls.Events.MANIFEST_PARSED, onManifest);
        hls.off(Hls.Events.LEVEL_LOADED, onLevel);
      }, { once: true });
      hls.loadSource(resolvedUrl);
      hls.attachMedia(audio);
    } else {
      audio.addEventListener('loadedmetadata', () => updateDuration(audio.duration), { once: true, signal: load.signal });
      audio.src = resolvedUrl;
      audio.load();
      void play();
    }
  }

  function partyCanControl() {
    const client = partyClientRef.current;
    if (client?.request) return false;
    return !client?.active || (client.role === 'host' && client.status === 'connected');
  }
  function partyCanSelect(local) {
    const client = partyClientRef.current;
    if (client?.request) return false;
    if (!client?.active) return true;
    const labels = partyLabels(langRef.current);
    if (!partyCanControl()) { showToast(labels.error_host_only); return false; }
    if (local) { showToast(labels.error_soundcloud_only); return false; }
    return true;
  }
  function togglePlayback() {
    if (partyCanControl() && (scPlayingTrackRef.current || trackRef.current?.path)) setIsPlaying(p => !p);
  }
  function pausePartyPlayback() {
    isPlayingRef.current = false;
    audioRef.current?.pause();
    setIsPlaying(false);
  }
  function seekPartyPlayback(position) {
    const audio = audioRef.current;
    if (!audio) return;
    const duration = mediaDuration(audio, trackRef.current);
    audio.currentTime = Math.min(duration, Math.max(0, position));
    progressRef.current = duration ? audio.currentTime / duration : 0;
    discordProgressRef.current = progressRef.current;
    setMiniProgress(progressRef.current);
    discordPushRef.current?.(0);
  }
  async function playPartyPlayback({ signal } = {}) {
    const audio = audioRef.current;
    if (!audio) throw new Error('track_unavailable');
    const request = scReqRef.current, source = audio.src;
    if (signal?.aborted) throw new Error('cancelled');
    restorePlaybackVolume(audio);
    await audio.play();
    if (audioRef.current !== audio || source !== audio.src) return;
    if (signal?.aborted || request !== scReqRef.current || !partyClientRef.current?.active
      || partyClientRef.current.status !== 'connected') { pausePartyPlayback(); return; }
    if (audioRef.current === audio && partyClientRef.current?.active) {
      isPlayingRef.current = !audio.paused;
      setIsPlaying(!audio.paused);
    }
  }
  async function loadPartySoundCloudTrack(shared, { signal, position }) {
    const auth = scAuthRef.current;
    if (!auth) throw new Error('login_required');
    const req = invalidateDeckLoad();
    const stale = () => signal.aborted || req !== scReqRef.current || !partyClientRef.current?.active
      || auth.token !== scAuthRef.current?.token || auth.userId !== scAuthRef.current?.userId;
    if (xfadeRef.current || xfadePrimeRef.current) abortCrossfade();
    pausePartyPlayback();
    destroyHls();
    trackSwitchingRef.current = true;
    setLoadingTrackId(Number(shared.id));
    const localTrack = [scPlayingTrackRef.current, ...scTracksRef.current].find(track => String(track?.id) === shared.id);
    const localCover = localTrack?.coverUrl;
    const pendingTrack = withScArtwork({ ...shared, id: Number(shared.id) }, localCover || shared.coverUrl);
    scPlayingTrackRef.current = trackRef.current = pendingTrack;
    setScPlayingTrack(pendingTrack);
    const deck = audioRef.current;
    if (deck) { deck.src = ''; deck.load(); }
    HOT_STORE.trackSrc = null;
    progressRef.current = discordProgressRef.current = 0;
    setMiniProgress(0);
    const aborted = () => {
      if (req !== scReqRef.current) return;
      invalidateDeckLoad();
      pausePartyPlayback(); destroyHls();
      trackSwitchingRef.current = false;
      setLoadingTrackId(null);
    };
    signal.addEventListener('abort', aborted, { once: true });
    try {
      // A saved transcoding may have expired or belong to an earlier login.
      // Resolve fresh metadata with this listener's access, never the host's URL.
      const result = await window.electronAPI.scFetch(`https://api-v2.soundcloud.com/tracks/${shared.id}`, auth.token, auth.clientId);
      if (stale()) throw new Error('cancelled');
      if (result?.error || String(result?.data?.id) !== shared.id) throw new Error('track_unavailable');
      const fresh = mapScTrack(result.data, t('track_untitled'));
      const stream = await resolveScUrl(fresh);
      if (stale()) throw new Error('cancelled');
      if (!stream) throw new Error('track_unavailable');
      const audio = audioRef.current;
      if (!audio) throw new Error('track_unavailable');
      const artwork = withScArtwork({ ...fresh, coverUrl: shared.coverUrl || fresh.coverUrl }, localCover || fresh.coverUrl || shared.coverUrl);
      const resolved = { ...fresh, ...shared, id: Number(shared.id), resolvedUrl: stream.url,
        coverUrl: artwork.coverUrl, remoteCoverUrl: artwork.remoteCoverUrl };
      scPlayingTrackRef.current = trackRef.current = resolved;
      setScPlayingTrack(resolved);
      // Artwork runs separately: slow CDN/cache IO must never delay room audio.
      resolvePartyArtwork(resolved, { api: window.electronAPI, cancelled: stale }).then(coverUrl => {
        const current = scPlayingTrackRef.current;
        if (!coverUrl || stale() || String(current?.id) !== shared.id || current.coverUrl === coverUrl) return;
        const updated = { ...current, coverUrl };
        scPlayingTrackRef.current = trackRef.current = updated;
        setScPlayingTrack(updated);
      }).catch(() => {});
      setScPlayingIdx(scTracksRef.current.findIndex(item => String(item.id) === shared.id));
      HOT_STORE.trackSrc = null;
      audio.__sewTrackPath = null;
      audio.src = '';
      audio.load();
      if (stream.isHls) {
        const Hls = await loadHls();
        if (stale()) throw new Error('cancelled');
        if (Hls.isSupported()) {
          const hls = new Hls({ backBufferLength: 30, maxBufferLength: 30, maxMaxBufferLength: 60,
            startPosition: position() });
          hlsRef.current = hls;
          hls.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal && !stale() && hlsRef.current === hls) partyClientRef.current?.failPlayback('track_unavailable');
          });
          hls.loadSource(stream.url);
          hls.attachMedia(audio);
        } else { audio.src = stream.url; audio.load(); }
      } else { audio.src = stream.url; audio.load(); }
      await waitForPartyAudio(audio, { signal, position, duration: shared.duration });
      if (stale()) throw new Error('cancelled');
      trackSwitchingRef.current = false;
      restorePlaybackVolume(audio);
      setLoadingTrackId(null);
    } catch (error) {
      if (req === scReqRef.current) {
        trackSwitchingRef.current = false;
        setLoadingTrackId(null);
        destroyHls();
      }
      throw error;
    } finally {
      signal.removeEventListener('abort', aborted);
    }
  }
  partyCallbacksRef.current = { load: loadPartySoundCloudTrack, pause: pausePartyPlayback, play: playPartyPlayback, seek: seekPartyPlayback,
    empty: () => {
      invalidateDeckLoad();
      pausePartyPlayback(); destroyHls();
      scPlayingTrackRef.current = null; trackRef.current = BLANK_TRACK;
      setScPlayingTrack(null); setTrackIdx(-1);
      if (audioRef.current) { audioRef.current.src = ''; audioRef.current.load(); }
      progressRef.current = discordProgressRef.current = 0;
      trackSwitchingRef.current = false;
      setMiniProgress(0); setLoadingTrackId(null);
    },
  };
  useEffect(() => {
    const client = new PartyClient({ onState: partyDispatch,
      getPlayer: () => ({ track: scPlayingTrackRef.current, audio: audioRef.current, switching: trackSwitchingRef.current }),
      loadTrack: (...args) => partyCallbacksRef.current.load(...args),
      pause: () => partyCallbacksRef.current.pause(), play: (...args) => partyCallbacksRef.current.play(...args),
      seek: position => partyCallbacksRef.current.seek(position),
      empty: () => partyCallbacksRef.current.empty(),
      onActive: role => {
        partySourceRef.current = role === 'host' ? scQueueList() : null;
        invalidateDeckLoad();
        ++historyRequestRef.current;
        abortCrossfade();
        afxTransport({ speed: 1, pitch: 0, preserve: settingsRef.current.shiftPitch === false });
        if (role === 'guest') { pausePartyPlayback(); destroyHls(); trackSwitchingRef.current = true; }
      },
    });
    partyClientRef.current = client;
    const leave = () => client.leave();
    window.addEventListener('beforeunload', leave);
    return () => {
      window.removeEventListener('beforeunload', leave);
      client.dispose();
      if (partyClientRef.current === client) partyClientRef.current = null;
    };
  }, []);
  useEffect(() => {
    if (!settings.soundcloudAuth && partyClientRef.current?.active) partyClientRef.current.leave();
  }, [settings.soundcloudAuth]);
  const startParty = kind => {
    if (!scAuthRef.current) { partyDispatch({ type: 'failed', error: 'login_required' }); return; }
    if (kind === 'create' && trackRef.current?.path) { partyDispatch({ type: 'failed', error: 'soundcloud_only' }); return; }
    if (kind === 'create' && trackSwitchingRef.current) { partyDispatch({ type: 'failed', error: 'track_loading' }); return; }
    if (kind === 'create' && scPlayingTrackRef.current && !sharedPartyTrack(scPlayingTrackRef.current)) {
      partyDispatch({ type: 'failed', error: 'track_unavailable' }); return;
    }
    partyClientRef.current?.start(kind, { code: partyState.draft, user: scAuthRef.current, track: scPlayingTrackRef.current });
  };

  const withVisibleArtwork = item => {
    const coverUrl = item.path ? trackArtwork.localCover(item.path)
      : trackArtwork.cloudCover(item.id, item.coverUrl);
    return coverUrl ? { ...item, coverUrl } : item;
  };
  async function selectTrack(t) {
    if (!t.path && partyClientRef.current?.role === 'guest') { partyClientRef.current.suggestTrack(t); return; }
    if (!partyCanSelect(!!t.path)) return;
    const startPlayLocal = (idx) => {
      queueRunRef.current = null;
      const next = tracks[idx];
      rememberLocalQueue(filteredRef.current);
      if (shuffle) localShuffleRef.current.start(localQueueList(), next.id);
      startQueuedLocal(next);
    };
    const startPlay = () => {
      if (sourceMode === 'sc') {
        rememberScQueue(deferredSearch ? filteredScRef.current : null);
        const scIdx = scTracks.indexOf(t);
        if (scIdx >= 0) handleScTrackClick(t, scIdx);
      } else {
        const li = tracks.indexOf(t);
        if (li >= 0) startPlayLocal(li);
      }
    };

    if (view === 'player') {
      startPlay();
      return;
    }

    const findArt = () => findArtEl(t.id);

    // scroll target card into view if needed (mirrors handleNav home→player)
    const initialEl = findArt();
    const scrollEl = homeScrollRef.current;
    if (initialEl && scrollEl) {
      const box = scrollEl.getBoundingClientRect();
      const cr  = initialEl.getBoundingClientRect();
      if (cr.top < box.top || cr.bottom > box.bottom) {
        const offset = cr.top - box.top + scrollEl.scrollTop;
        scrollEl.scrollTop = Math.max(0, offset - box.height / 2 + cr.height / 2);
        await new Promise(r => requestAnimationFrame(r));
      }
    }

    const artEl = findArt();
    const par = playerArtRef.current?.getBoundingClientRect();

    /* Клик по карточке того трека, что УЖЕ играет: НЕ перезапускать.
       раньше здесь звался `startPlay()` безусловно, и для локального трека
       это `progressRef.current = 0; setIsPlaying(true)` — то есть клик по
       СЕБЕ перематывал трек в начало. для sc — полный резолв стрима и
       перезагрузка `audio.src`. теперь только hero + переход, воспроизведение
       не трогаем вообще (даже scPlayingTrack не сбрасываем).
       `activeListPlayingId` — id играющего трека ВНУТРИ активного списка:
       для sc это scPlayingTrack?.id, для local — track?.id при null
       scPlayingTrack. если играет трек из ДРУГОГО источника (например в
       режиме local выбран sc-трек), сигнал null и клик честно переключает. */
    const isCurrent = t.id === activeListPlayingId;
    if (!isCurrent) startPlay();

    if (artEl && par) {
      const startRect = artEl.getBoundingClientRect();
      const targetRect = { left: par.left, top: par.top, size: par.width };
      beginHeroFlight({ track: withVisibleArtwork(t), startRect, targetRect, corners: cssCorners(artEl) });
      setHomeVisible(false);
      setPlayerVisible(true);
      setView('player');
      setNavActive('library');
      setLibScrollTargetId(t.id);
      setLibScrollTrigger(v => v + 1);
    } else {
      // refs not ready — skip hero, just switch view
      setHomeVisible(false);
      setPlayerVisible(true);
      setView('player');
      setNavActive('library');
      setLibScrollTargetId(t.id);
      setLibScrollTrigger(v => v + 1);
    }
  }

  const selectTrackRef = useRef(null);
  selectTrackRef.current = selectTrack;
  const selectTrackStable = useCallback((t) => selectTrackRef.current(t), []);

  /* Открыть трек из ВЫДАЧИ ПОИСКА в плеере — с тем же полётом общей
     обложки, что и на главной.
     ⚠️ Раньше здесь был голый `setView('player')` без hero: из поиска трек
     просто появлялся в плеере, и переход читался как мгновенный прыжок
     между двумя вкладками. Теперь тот же экземпляр AlbumArt летит от
     найденной карточки и садится на место обложки плеера.

     Обложку ищем через `searchViewRef.findArt`, а не общим findArtEl: те же
     data-sewer-art стоят на карточках главной и на строках экрана артиста,
     и общий поиск отдал бы элемент из невидимой вкладки — обложка летела бы
     из пустоты. Если обложки нет (трек ещё не отрисовался, список
     перерисовывается), переход всё равно происходит, просто без анимации. */
  const openSearchTrack = (t) => {
    if (!partyCanSelect(false)) return;
    handleScTrackClick(t, -1);
    const artEl = searchViewRef.current?.findArt?.(t.id);
    const par   = playerArtRef.current?.getBoundingClientRect();
    /* строка может быть за нижним краем списка — подкручиваем к ней, иначе
       обложка стартует из-под нижней кромки и перелёт выглядит обрезанным.
       'nearest' двигает ровно настолько, чтобы элемент стал виден */
    if (artEl) artEl.scrollIntoView({ block: 'nearest' });
    if (artEl && par) {
      const startRect = artEl.getBoundingClientRect();
      beginHeroFlight({
        track: t,
        startRect,
        targetRect: { left: par.left, top: par.top, size: par.width },
        corners: cssCorners(artEl),
      });
    }
    setHomeVisible(false);
    setPlayerVisible(true);
    setView('player');
    setNavActive('library');
  };

  /* клик по строке библиотеки. ⚠️ раньше это был инлайновый стрелочный
     проп прямо в JSX, то есть НОВАЯ функция на каждом рендере App.
     `TrackRow` обёрнут в React.memo, а `onContextMenu` в него приходит
     напрямую (`onContextMenuItem`), так что identity ломался у обеих
     пропсов — и любое состояние App (ввод в поиск, lyricsActive, volume,
     toast, searchFocused) перерендеривало ВСЕ ~35 видимых строк целиком.
     обёртка через ref держит identity постоянной и не требует перечислять
     deps (тело читает stationActive/playlistActive/tracks/trackIdx) */
  const libClickRef = useRef(null);
  libClickRef.current = t => {
    if (!t.path && partyClientRef.current?.role === 'guest') { partyClientRef.current.suggestTrack(t); return; }
    if (!partyCanSelect(!!t.path)) return;
    if (stationActive) {
      if (stationQueueRef.current && autoplayStationRef.current) {
        autoplayStationRef.current = false;
        stationQueueRef.current = stationActive.tracks;
      }
      handleScTrackClick(t, -1);
      return;
    }
    if (playlistActive) {
      if (stationQueueRef.current && autoplayStationRef.current) {
        stationQueueRef.current = null;
        playlistQueueRef.current = playlistActive.tracks;
      }
      searchQueueRef.current = null;
      handleScTrackClick(t, -1);
      return;
    }
    if (sourceMode === 'sc') {
      if (pinnedTrack?.id !== t.id) {
        rememberScQueue(deferredSearch ? filteredScRef.current : null);
      }
      handleScTrackClick(t, scTracksRef.current.indexOf(t));
      return;
    }
    const idx = tracks.indexOf(t);
    if (idx < 0) return;
    queueRunRef.current = null;
    rememberLocalQueue(filteredRef.current);
    if (shuffle) localShuffleRef.current.start(localQueueList(), t.id);
    refreshPlaybackQueue();
    if (xfadeRef.current || xfadePrimeRef.current) abortCrossfade();
    setPendingPlayerTrack(null);
    setScPlayingTrack(null);
    if (idx === trackIdx) {
      /* Клик по уже загруженному треку. Раньше здесь был
         `setIsPlaying(true); return` — и это был ПОЛНЫЙ no-op, если
         трек уже играет: клик по первой строке (trackIdx = 0 из
         коробки, до первого запуска) не давал вообще ничего — ни
         звука, ни перемотки, ни смены кадра. Плюс progressRef
         обнулялся без audio.currentTime, и шкала прыгала в ноль
         поверх продолжавшей играть дорожки. Теперь это честный
         «переиграть с начала», как в любом плеере. */
      const audio = audioRef.current;
      if (audio && audio.src) {
        if (audio.currentTime > 0.05) audio.currentTime = 0;
        progressRef.current = 0;
        /* перезапуск того же трека с нуля: dep'ы эффекта присутствия не
           меняются (id/duration/isPlaying те же), поэтому обновление надо
           отправить вручную — иначе полоса в дискорде останется на старой
           позиции. Подробности в ветке repeat === 'one' */
        discordProgressRef.current = 0;
        pushDiscord(0);
        restorePlaybackVolume(audio);
        audio.play().catch(() => setIsPlaying(false));
      }
      setIsPlaying(true);
      return;
    }
    setTrackIdx(idx);
    progressRef.current = 0;
    setIsPlaying(true);
  };
  const libClickStable = useCallback(t => libClickRef.current(t), []);
  const libCtxStable = useCallback((track, x, y, keyboard) => setTrackMenu({
    track, x, y, focusFrom: keyboard ? document.activeElement : null,
  }), []);

  const likedIds = useMemo(() => new Set(scTracks.map(t => t.id)), [scTracks]);
  const playerLikeTrack = pendingPlayerTrack ?? scPlayingTrack;
  const playerTrackLiked = !!playerLikeTrack && likedIds.has(playerLikeTrack.id);

  const handleLike = useCallback(async (track) => {
    const auth = scAuthRef.current;
    if (!auth || !isScSessionCurrent(auth)) return;
    let write = likeWritesRef.current.get(track.id);
    if (write?.auth !== auth) {
      const current = scCacheMapRef.current.has(track.id);
      write = { auth, confirmed: current, desired: current, pending: null };
      likeWritesRef.current.set(track.id, write);
    }
    const liked = !write.desired;
    write.desired = liked;
    /* оптимистично: сердце заливается сразу, при ошибке API откатываем */
    const apply = (liked) => {
      if (liked) {
        setScTracks(prev => prev.some(t => t.id === track.id) ? prev : [track, ...prev]);
        if (!scCacheMapRef.current.has(track.id)) scCacheRef.current = [track, ...scCacheRef.current];
        scCacheMapRef.current.set(track.id, track);
      } else {
        setScTracks(prev => prev.filter(t => t.id !== track.id));
        scCacheRef.current = scCacheRef.current.filter(t => t.id !== track.id);
        scCacheMapRef.current.delete(track.id);
      }
    };
    apply(liked);
    const pending = Promise.resolve(write.pending).then(async () => {
      if (!isScSessionCurrent(auth) || likeWritesRef.current.get(track.id) !== write || liked === write.confirmed) return;
      const result = await window.electronAPI.scFetch(
        `https://api-v2.soundcloud.com/users/${auth.userId}/track_likes/${track.id}`,
        auth.token, auth.clientId, liked ? 'PUT' : 'DELETE'
      ).catch(error => ({ error }));
      if (!result?.error) write.confirmed = liked;
      return result?.error;
    });
    write.pending = pending;
    const error = await pending;
    if (write.pending !== pending || likeWritesRef.current.get(track.id) !== write) return;
    likeWritesRef.current.delete(track.id);
    if (!isScSessionCurrent(auth)) return;
    if (write.desired !== write.confirmed) {
      apply(write.confirmed);
      showToast((error === 403 || error === 429) ? t('sc_blocked')
        : liked ? t('like_err') : t('unlike_err'));
    }
    window.electronAPI.scSaveLikesCache(scCacheRef.current).catch(() => {});
  }, [isScSessionCurrent]);

  const handleFollow = useCallback(async (userId, currentlyFollowing) => {
    const auth = scAuthRef.current;
    if (!auth || !userId) return null;
    const url = `https://api-v2.soundcloud.com/me/followings/${userId}`;
    const method = currentlyFollowing ? 'DELETE' : 'POST';
    const res = await window.electronAPI.scFetch(url, auth.token, auth.clientId, method).catch(() => null);
    if (!res || res.error) {
      showToast((res?.error === 403 || res?.error === 429) ? t('sc_blocked')
        : currentlyFollowing ? t('unfollow_err') : t('follow_err'));
      return null;
    }
    return !currentlyFollowing;
  }, [t]);

  const loadRelatedTracks = async (seed, auth) => {
    const res = await window.electronAPI.scFetch(
      `https://api-v2.soundcloud.com/stations/soundcloud:track-stations:${seed.id}/tracks?limit=50`,
      auth.token, auth.clientId
    );
    const items = Array.isArray(res?.data?.collection) ? res.data.collection : [];
    return [...new Map(items.filter(item => item?.id != null).map(raw => {
      const item = mapScTrack(raw, STRINGS[langRef.current]?.no_title ?? 'Без названия');
      return [item.id, item];
    })).values()];
  };

  async function handleStartDiscovery(wave, { continueFrom, seen } = {}) {
    const auth = scAuthRef.current;
    const roomBusy = () => partyClientRef.current?.active || partyClientRef.current?.request;
    if (!auth || roomBusy() || !isScSessionCurrent(auth)
      || (discoveryRequestRef.current && discoveryRequestRef.current === stationRequestRef.current)) return;
    const current = scPlayingTrackRef.current;
    const likes = scTracksRef.current;
    const history = cleanListeningHistory(settingsRef.current.listeningHistory)
      .filter(entry => entry.source === 'sc').map(entry => entry.track);
    const seeds = discoverySeeds(continueFrom || current, likes, history);
    const seed = seeds[0];
    if (!seed) { showToast(t('wave_seed_missing')); return; }
    const request = { playback:scReqRef.current };
    stationRequestRef.current = discoveryRequestRef.current = request;
    setDiscoveryLoading(true);
    const ownsRequest = () => stationRequestRef.current === request && isScSessionCurrent(auth) && !roomBusy();
    const exclude = new Set([...(seen ?? []), ...(settingsRef.current.waveHiddenTracks ?? [])]);
    if (current) exclude.add(String(current.id));
    try {
      const feeds = await Promise.all(seeds.map(track => loadRelatedTracks(track, auth).catch(() => [])));
      if (!ownsRequest() || scReqRef.current !== request.playback) return;
      const related = [];
      const feedLength = Math.max(...feeds.map(feed => feed.length));
      for (let i = 0; i < feedLength; i++) {
        for (const feed of feeds) if (feed[i]) related.push(feed[i]);
      }
      const queue = buildDiscoveryQueue({ related, likes, history, current, ...wave, exclude });
      if (!queue.length) {
        if (!continueFrom) showToast(t('wave_error'));
        return;
      }

      const commit = list => {
        queueRunRef.current = null;
        if (xfadeRef.current || xfadePrimeRef.current) abortCrossfade();
        autoplayStationRef.current = false;
        stationQueueRef.current = list;
        playlistQueueRef.current = searchQueueRef.current = scPlaybackOriginRef.current = null;
        setPlaylistActive(null);
        const used = new Set([...exclude, ...list.map(item => String(item.id))]);
        setStationActive({ origTrack:seed, tracks:list, wave, seen:used });
        if (shuffleOnRef.current) shuffleStateRef.current.start(list, list[0].id);
      };
      // Only replace the source queue when the next track can be opened.
      // Try a few alternatives if SoundCloud lists an unplayable track.
      for (let attempt = 0; attempt < Math.min(3, queue.length); attempt++) {
        let failed = false;
        const opening = handleScTrackClick(queue[attempt], -1, true, 0, 1, {
          pending: ownsRequest,
          start: () => commit(queue.slice(attempt)),
          fail: () => { failed = true; },
          resume: () => {},
        });
        const playback = scReqRef.current;
        await opening;
        if (!failed || !ownsRequest() || scReqRef.current !== playback) return;
        exclude.add(String(queue[attempt].id));
      }
      showToast(t('wave_error'));
    } catch {
      if (ownsRequest()) showToast(t('wave_error'));
    } finally {
      // An automatic station or a newer Wave can supersede this request.
      if (discoveryRequestRef.current === request) {
        discoveryRequestRef.current = null;
        setDiscoveryLoading(false);
      }
    }
  }

  function handleHideDiscoveryTrack(track) {
    const current = scPlayingTrackRef.current;
    if (!stationActive?.wave || !current || current.id !== track.id || trackSwitchingRef.current
      || partyClientRef.current?.active || partyClientRef.current?.request) return;
    const id = String(current.id);
    const next = upcomingSourceTracks(current)[0];
    setSettings(previous => ({
      ...previous,
      waveHiddenTracks: [...new Set([...(previous.waveHiddenTracks ?? []), id])],
    }));
    const tracks = (stationQueueRef.current ?? []).filter(item => String(item.id) !== id);
    stationQueueRef.current = tracks;
    setStationActive(previous => previous?.wave ? { ...previous, tracks } : previous);
    if (next && String(next.track.id) !== id) {
      playSourceTrack(next);
    } else {
      setIsPlaying(false);
      void handleStartDiscovery(stationActive.wave, { continueFrom:current, seen:stationActive.seen });
    }
  }

  const handleStartStation = useCallback(async (track, autoplay = false, requireEnded = true) => {
    const auth = scAuthRef.current;
    if (!auth || !track?.id) { showToast(t('station_err')); return; }
    const request = { playback:scReqRef.current, auth };
    stationRequestRef.current = request;
    /* станцию можно запустить на треке, который прямо сейчас играет. тогда
       он НЕ должен начинаться заново: плеер продолжает с той же секунды,
       меняется только очередь — под ней станция. */
    const cur = scPlayingTrackRef.current;
    const keepCurrent = !!cur && cur.id === track.id;
    try {
      const mapped = await loadRelatedTracks(track, auth);
      if (stationRequestRef.current !== request || scReqRef.current !== request.playback
        || scAuthRef.current?.token !== request.auth.token || partyClientRef.current?.active || partyClientRef.current?.request) return;
      if (autoplay) {
        if (!settingsRef.current.queueAutoplay || (requireEnded && !audioRef.current?.ended)) return;
        if (firstQueuedTrack(trackRef.current) || upcomingSourceTracks(track)[0] || repeatRef.current === 'one') {
          handleNextRef.current?.(false);
          return;
        }
      }
      if (mapped.length === 0) { showToast(t('station_err')); return; }
      /* играющий трек обязан быть в очереди станции: следующий берётся по
         его позиции в списке. api обычно отдаёт сид первым, но не обещает —
         если его нет, ставим сами в начало */
      const previous = stationQueueRef.current && autoplayStationRef.current ? stationQueueRef.current[0] : null;
      const recommendation = autoplay && mapped.find(item => item.id !== track.id && item.id !== previous?.id);
      if (autoplay && !recommendation) { showToast(t('station_err')); return; }
      const queue = autoplay ? [cur, recommendation]
        : keepCurrent && !mapped.some(x => x.id === track.id) ? [cur, ...mapped] : mapped;
      if (autoplay) queueRunRef.current = null;
      autoplayStationRef.current = autoplay;
      stationQueueRef.current = queue;
      playlistQueueRef.current = null;
      searchQueueRef.current = null;
      scPlaybackOriginRef.current = null;
      if (!autoplay) {
        setPlaylistActive(null);
        setStationActive({ origTrack: track, tracks: queue });
        setHomeVisible(false);
        setPlayerVisible(true);
        setView('player');
        setNavActive('library');
      }
      /* трек уже звучит — не трогаем элемент. иначе играл бы с нуля */
      if (keepCurrent && shuffleOnRef.current) shuffleStateRef.current.start(queue, cur.id);
      if (autoplay) handleNextRef.current?.(false);
      else if (!keepCurrent) handleScTrackClick(mapped[0], -1);
    } catch {
      showToast(t('station_err'));
    }
  }, [t]);

  const handleExitStation = useCallback(() => {
    if (discoveryRequestRef.current && stationRequestRef.current === discoveryRequestRef.current) {
      stationRequestRef.current = null;
    }
    if (!autoplayStationRef.current) stationQueueRef.current = null;
    setStationActive(null);
  }, []);

  const handleCopyTrackLink = useCallback(async (track) => {
    if (!track?.permalinkUrl) { showToast(t('copy_link_err')); return; }
    const auth = scAuthRef.current;
    let link = track.permalinkUrl;
    if (auth) {
      try {
        const res = await window.electronAPI.scFetch(
          `https://api-v2.soundcloud.com/share/short-link?url=${encodeURIComponent(track.permalinkUrl)}`,
          auth.token, auth.clientId
        );
        const short = res?.data?.short_url || res?.data?.shortUrl;
        if (short) link = short;
      } catch {}
    }
    try {
      await navigator.clipboard.writeText(link);
      showToast(t('link_copied'));
    } catch {
      showToast(t('copy_link_err'));
    }
  }, [t]);

  /* ─── скачивание ────────────────────────────────────────────────────────
     Папку выбираем нативным диалогом (обойти ФС из рендерера нельзя) и
     запоминаем: дальше диалог сохранения полностью свой. */
  const handleOpenDownload = useCallback((track) => {
    if (!track) return;
    setDlTrack(track);
  }, []);

  const handlePickDlDir = useCallback(async () => {
    const folder = await window.electronAPI.selectMusicFolder();
    if (folder) setSettings(s => ({ ...s, downloadsFolder: folder }));
    return folder || null;
  }, []);

  const handleDlSaved = useCallback((res) => {
    setDlTrack(null);
    const name = (res?.path || '').split(/[\\/]/).pop();
    /* файл сохранён всегда, но без тегов он неполноценен — говорим прямо,
       иначе «скачалось» выглядит как «приложение забыло обложку» */
    if (res && res.tagsOk === false) {
      showToast(`${t('dl_no_tags')}${name ? ' — ' + name : ''}`);
      return;
    }
    /* теги записались, а картинку взять неоткуда — тоже говорим, иначе
       «скачалось» выглядит как «приложение забыло обложку» */
    if (res && res.coverOk === false) {
      showToast(`${t('dl_no_cover')}${name ? ' — ' + name : ''}`);
      return;
    }
    /* hls-трек не перекодировался в mp3: ffmpeg не нашёлся или отказал.
       расширение в имени будет .m4a — лучше сказать вслух, чем молча */
    if (res && res.format === 'm4a') {
      showToast(`${t('dl_m4a')}${name ? ' — ' + name : ''}`);
      return;
    }
    showToast(name ? `${t('dl_ok')} — ${name}` : t('dl_ok'));
  }, [t]);

  const sortedTracks = useMemo(() => {
    const arr = [...tracks];
    if (sort === 'artist')   arr.sort((a, b) => a.artist.localeCompare(b.artist) || a.title.localeCompare(b.title));
    else if (sort === 'title')    arr.sort((a, b) => a.title.localeCompare(b.title));
    else if (sort === 'duration') arr.sort((a, b) => (b.duration || 0) - (a.duration || 0));
    return arr;
  }, [tracks, sort]);

  /* Поиск: ввод не должен ждать фильтра. `search` — то, что в поле
     (обновляется сразу, буква появляется без задержки), `deferredSearch` —
     то, по чему строится список и сетка. React отрисует фильтр с низким
     приоритетом, и набор не залипает на сотнях карточек библиотеки. */
  const deferredSearch = useDeferredValue(search);
  const searchLower = useMemo(() => deferredSearch.toLowerCase(), [deferredSearch]);
  const filtered = useMemo(() =>
    sortedTracks.filter(t =>
      t.title.toLowerCase().includes(searchLower) ||
      t.artist.toLowerCase().includes(searchLower)
    ),
  [sortedTracks, searchLower]);
  filteredRef.current = filtered;
  const filteredSc = useMemo(() =>
    scTracks.filter(t =>
      t.title.toLowerCase().includes(searchLower) ||
      t.artist.toLowerCase().includes(searchLower)
    ),
  [scTracks, searchLower]);
  filteredScRef.current = filteredSc;
  const activeList = sourceMode === 'sc' ? filteredSc : filtered;
  if (queueOpen) {
    const hasCurrent = track !== BLANK_TRACK;
    queueDisplayRef.current = {
      upcoming: hasCurrent && !partyActive && repeat !== 'one' ? upcomingSourceTracks(track, true) : [],
      entries: partyActive ? partyState.room.suggestions ?? []
        : queuedTracks.filter(entry => queueSource(entry.track) === queuePanelSource),
    };
  }
  const activeListPlayingId = sourceMode === 'sc'
    ? (scPlayingTrack ? scPlayingTrack.id : null)
    : (scPlayingTrack ? null : track?.id);

  /* ── «сейчас играет» над библиотекой ──────────────────────────────────────
     Трек мог прийти не из этого списка: включил из поиска, из волны (и волну
     закрыл), с экрана артиста. В лайках его нет — строка исчезала из
     библиотеки вместе с меню ПКМ, и доиграть/перемотать его из списка было
     нельзя. Такой трек пришпиливается первым, за чертой.
     Не дублируем: если он и так есть в ПОЛНОМ списке (даже когда список
     отфильтрован поиском), пришпиливать нечего.
     Станция и плейлист — исключение: их список и есть источник, трек в нём.
     Тип трека обязан совпадать с режимом: строка кликается, а клик умеет
     играть либо sc-трек, либо локальный файл — не то и другое сразу. */
  const pinnedTrack = useMemo(() => {
    if (stationActive || playlistActive) return null;
    const playing = sourceMode === 'sc'
      ? scPlayingTrack
      : (scPlayingTrack ? null : (trackIdx >= 0 ? tracks[trackIdx] : null));
    if (!playing) return null;
    const full = sourceMode === 'sc' ? scTracks : tracks;
    return full.some(x => x.id === playing.id) ? null : playing;
  }, [stationActive, playlistActive, sourceMode, scPlayingTrack, trackIdx, tracks, scTracks]);

  /* сумма длительностей плейлиста для чипа в плеере. считается в useMemo
     по playlistActive, а не на каждом рендере App: у треков duration
     обычно есть сразу (mapScTrack делит мс на 1000), но у догруженных
     заглушек он проставляется позже, и список меняет ссылку — так что
     зависимость одна и та же */
  const plTotalDur = useMemo(() => playlistActive
    ? playlistActive.tracks.reduce((a, tr) => a + (Number(tr.duration) || 0), 0)
    : 0, [playlistActive]);

  const showWelcome = !settings.musicFolder && !settings.soundcloudAuth;

  const startPlayerTitleEdit = () => {
    if (pendingPlayerTrack) return;
    editCancelRef.current = false;
    setEditValue(playerDisplayTrack.title);
    setEditingTitle(true);
  };

  const revealPlayerTrack = () => {
    setLibCollapsed(false);
    setLyricsOpen(false);
    setFxOpen(false);
    setQueueOpen(false);
    setLibScrollTargetId(playerDisplayTrack.id);
    setLibScrollTrigger(value => value + 1);
  };

  const handleToggleLyrics = event => {
    if (!lyricsOpen && settings.lyricsPlacement === 'window') { toggleExternalPanel('lyrics'); return; }
    if (inlineLyrics) setPartyInstant(event.detail === 0);
    const next = !lyricsOpen;
    setLyricsOpen(next);
    /* обе панели живут в одной колонке: вторая открытая накрыла бы первую */
    if (next && !inlineLyrics) { setLibCollapsed(false); setFxOpen(false); }
  };

  const showInlineFx = () => {
    if (!inlineLyrics) setLyricsOpen(false);
    setFxOpen(true);
  };

  const handleToggleFx = event => {
    if (fxOpen || fxPlacement === 'sidebar') setPartyInstant(event.detail === 0);
    if (fxOpen) {
      setFxOpen(false);
      return;
    }
    if (fxPlacement === 'sidebar') { showInlineFx(); return; }
    toggleExternalPanel('equalizer');
  };

  const toggleExternalPanel = kind => {
    if (externalPanelRequest.current) return;
    externalPanelRequest.current = window.electronAPI.setExternalPanel(kind, true, lang === 'en')
      .then(open => setExternalOpen(current => ({ ...current, [kind]:open })))
      .catch(error => showToast(t(error === 'panel_limit' ? 'panel_limit' : 'panel_error')))
      .finally(() => { externalPanelRequest.current = null; });
  };

  const togglePlayerPanels = () => {
    if (view !== 'player' || !playerVisible || externalPanelRequest.current) return;
    const previous = playerPanelsSnapshot.current;
    const hasExternal = Object.values(externalOpen).some(Boolean);
    const hide = !sidebarCollapsed || partyOpen || queueOpen || hasExternal;
    setPartyInstant(false);
    setQueueInstant(false);
    if (hide) {
      playerPanelsSnapshot.current = {
        libCollapsed, partyOpen, lyricsInSidebar, lyricsPlacement:settings.lyricsPlacement, fxOpen, queueOpen, external:[],
      };
      setLibCollapsed(true);
      setPartyOpen(false);
      if (lyricsInSidebar) setLyricsOpen(false);
      setFxOpen(false);
      setQueueOpen(false);
    } else {
      playerPanelsSnapshot.current = null;
      setLibCollapsed(previous?.libCollapsed ?? false);
      if (previous?.partyOpen && settings.partyPlacement !== 'window') setPartyOpen(true);
      if (previous?.lyricsInSidebar && previous.lyricsPlacement === settings.lyricsPlacement) setLyricsOpen(true);
      if (previous?.fxOpen && fxPlacement === 'sidebar') setFxOpen(true);
      if (previous?.queueOpen) setQueueOpen(true);
    }

    const external = hide ? [] : previous?.external.filter(kind => (
      kind === 'equalizer' ? fxPlacement : settings[`${kind}Placement`]
    ) === 'window') ?? [];
    if (hide ? !hasExternal : !external.length) return;
    externalPanelRequest.current = window.electronAPI.setExternalPanelsVisibility(!hide, external)
      .then(kinds => {
        if (hide) playerPanelsSnapshot.current.external = kinds;
        if (kinds.length) {
          setExternalOpen(current => ({ ...current, ...Object.fromEntries(kinds.map(kind => [kind, !hide])) }));
        }
      })
      .catch(() => showToast(t('panel_error')))
      .finally(() => { externalPanelRequest.current = null; });
  };

  /* панель уезжает вместе с плеером, а не остаётся висеть на чужом экране */
  useEffect(() => {
    if (!playerVisible) { setLyricsOpen(false); setFxOpen(false); }
  }, [playerVisible]);

  useEffect(() => {
    if (!fxOpen) return;
    const onKey = e => {
      if (e.key !== 'Escape' || e.defaultPrevented) return;
      if (document.activeElement?.closest('.fx-panel')) {
        document.querySelector('.player-transport-button[data-control="effects"]')?.focus({ preventScroll:true });
      }
      setPartyInstant(true);
      setFxOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [fxOpen]);

  /* Панель текста занимает ВСЮ колонку библиотеки (position:absolute inset:0
     поверх слоя списка) и глушит его pointerEvents — то есть выглядит как
     «вся левая колонка не работает». Выход был один: кнопка «список» 12px в
     углу панели (и та же кнопка textt в ряду управления). Escape — выход,
     о котором не надо вспоминать. Тот же приём, что у TrackContextMenu */
  useEffect(() => {
    if (!lyricsOpen) return;
    const onKey = e => {
      if (e.key !== 'Escape') return;
      if (inlineLyrics) setPartyInstant(true);
      setLyricsOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [lyricsOpen, inlineLyrics]);

  /* Что ищем в источниках для текущего трека: ручная пара из карандаша, если
     она закреплена за треком, иначе метаданные файла. `lyricsPinned` заодно
     решает, показывать ли в форме «сбросить». */
  const lyricsPinned = settings.lyricsQueries?.[lyricsTrackKey(track)];
  const lyricsQuery  = lyricsQueryFor(track, lyricsPinned);
  const lyricsAllowTitleArtist = !lyricsPinned && !!scPlayingTrack;

  /* тянем текст только пока панель открыта — незачем грузить то, чего не видно.
     lyricsReqRef защищает от гонки: сменился трек/порядок, старый ответ
     пришёл последним и затёр бы новый

     ⚠️ `track.title` в deps — ОБЯЗАТЕЛЬНО, не лишняя зависимость.
     `fetchLyrics` ищет по `track.title`, а не по имени файла и не по id.
     переименование меняет ТОЛЬКО title: id локального трека — это индекс
     скана (`id: i + 1`), у sc-трека id не меняется вовсе, а `lyricsNonce`
     растёт только от кнопки «повторить». без title в deps переименование при
     ОТКРЫТОЙ панели оставляло текст, найденный по старому названию.
     Строка, а не объект: `track` пересоздаётся на каждом списке sc, и
     ссылка в deps гоняла бы перезапросы. */
  useEffect(() => {
    if (!lyricsRequested) return;
    const req = ++lyricsReqRef.current;
    const order = cleanLyricsSources(settings.lyricsSources);
    lyricLine.set(-1);
    setLyricsAlt(null);
    const skipCache = lyricsBypassRef.current;
    lyricsBypassRef.current = false;
    const queryKey = lyricsQueryKey(lyricsQuery.artist, lyricsQuery.title);
    const key = JSON.stringify([2, queryKey, Math.round(track.duration || 0), lyricsAllowTitleArtist, !!track.artistReal]);

    const cachedState = entry => {
      if (!entry?.alts?.length || !order.length) return null;
      const available = order.map(id => entry.alts.find(alt => alt.source === id)).filter(Boolean);
      const alts = available.length ? available : entry.alts.filter(alt => !alt.source);
      if (!alts.length) return null;
      const tried = (entry.misses ?? []).filter(id => order.includes(id)).map(id => ({ id, result:'miss' }));
      return { status:'ready', ...alts[0], tried, alts, pending:[], cached:true };
    };
    const cached = !skipCache && cachedState(settingsRef.current?.lyricsCache?.[key]);
    if (cached) { setLyrics(cached); return; }
    if (!order.length) { setLyrics({ status:'empty', tried:[], pending:[] }); return; }

    setLyrics({ status:'loading', tried:[], pending:order });
    const reports = new Map();
    let winner;
    const getResults = () => {
      const tried = [...reports.values()].map(({ variant, ...report }) => report);
      const alts = winner
        ? [winner, ...order.filter(id => id !== winner.source).map(id => reports.get(id)?.variant).filter(Boolean)]
        : [];
      return { tried, alts, pending:order.filter(id => !reports.has(id)) };
    };
    const save = ({ tried, alts }) => {
      if (!alts.length) return;
      const misses = tried.filter(report => report.result === 'miss').map(report => report.id);
      setSettings(s => ({ ...s, lyricsCache:putLyricsCache(s.lyricsCache, key, { alts, misses, at:Date.now() }) }));
    };
    const onReport = report => {
      if (req !== lyricsReqRef.current) return;
      reports.set(report.id, report);
      const results = getResults();
      setLyrics(prev => prev && { ...prev, ...results });
      if (winner && report.result !== 'error') save(results);
    };

    fetchLyrics(track, order, lyricsQuery, lyricsAllowTitleArtist, onReport).then(result => {
      if (req !== lyricsReqRef.current) return;
      if (result.status === 'ready') winner = result.alts[0];
      const results = getResults();
      if (!winner && result.status === 'error' && !skipCache) {
        const legacy = cachedState(settingsRef.current?.lyricsCache?.[queryKey]);
        if (legacy) { setLyrics({ ...legacy, tried:results.tried }); return; }
      }
      setLyrics({ ...result, ...results, pending:winner ? results.pending : [] });
      save(results);
    }).catch(error => {
      if (req !== lyricsReqRef.current) return;
      console.warn('[lyrics] fetch failed', error);
      setLyrics({ status:'error', tried:order.map(id => ({ id, result:'error' })), pending:[] });
    });
    return () => { if (req === lyricsReqRef.current) lyricsReqRef.current++; };
  }, [lyricsRequested, track.id, track.title, track.duration, settings.lyricsSources, lyricsNonce,
    lyricsQuery.artist, lyricsQuery.title, lyricsAllowTitleArtist, track.artistReal]);

  /* Перечитать текст. Тот же `lyricsNonce`, что у кнопки «попробовать
     снова»: побочный эффект ровно тот же — эффект выше видит новое значение
     и запускает поиск заново, с чистого состояния. отдельный рефреш со
     своей логикой не нужен. */
  const handleLyricsRefresh = useCallback(() => {
    lyricsBypassRef.current = true;      /* кеш не трогаем, ищем заново */
    setLyricsNonce(n => n + 1);
  }, []);

  /* Переключение источника кликом по плашке. Индекс активной строки
     сбрасываем сразу: он относится к тексту, который был на экране, и по нему
     панель сбрасывает скролл — со старым номером она встала бы не туда. */
  const handleLyricsPickSource = useCallback((id) => {
    setLyricsAlt(id || null);
    lyricLine.set(-1);
  }, []);

  /* Ручная пара из карандаша. Закрепляется за ТРЕКОМ и живёт в настройках,
     поэтому переживает перезапуск: в следующий раз этот же трек ищется по
     ней же, даже если теги в файле кривые («3.mp3 (2022)»).

     `lyricsNonce` здесь не «ещё одна зависимость», а необходимость: если
     человек ввёл ровно ту пару, что уже ищется, deps эффекта не изменятся и
     поиск молча не перезапустился бы. Кеш при этом обходим — «найти» значит
     «пойти и поискать», а не «достать прошлый ответ». */
  const handleLyricsFind = useCallback((artist, title) => {
    const a  = String(artist || '').trim();
    const ti = String(title || '').trim();
    if (!ti) return;                    /* без названия искать нечего */
    const key = lyricsQueryKey(track.artist, track.title);
    lyricsBypassRef.current = true;
    setSettings(s => ({ ...s, lyricsQueries: {
      ...(s.lyricsQueries || {}), [key]: { artist: a, title: ti },
    }}));
    setLyricsNonce(n => n + 1);
  }, [track.artist, track.title]);

  const handleLyricsUnpin = useCallback(() => {
    const key = lyricsQueryKey(track.artist, track.title);
    setSettings(s => {
      if (!s.lyricsQueries?.[key]) return s;
      const next = { ...s.lyricsQueries };
      delete next[key];
      return { ...s, lyricsQueries: next };
    });
  }, [track.artist, track.title]);

  /* То, что реально на экране. `lyrics` — победитель по приоритету (в нём же
     лежит весь набор вариантов и то, что ушло в кеш), `lyricsView` — выбранный
     кликом по плашке. useMemo, а не объект прямо в разметке: от него зависит
     зависимость эффекта подсветки, и новый объект на каждом рендере App
     перезапускал бы rAF вхолостую. */
  const lyricsView = useMemo(() => {
    if (!lyrics || lyrics.status !== 'ready' || !lyricsAlt) return lyrics;
    const v = lyrics.alts?.find(a => a.source === lyricsAlt);
    return v ? { ...lyrics, lines: v.lines, synced: !!v.synced, source: v.source } : lyrics;
  }, [lyrics, lyricsAlt]);

  const lyricAudio = audioRef.current;
  const shareLyricClock = externalOpen.lyrics && settings.lyricsPresentation.sync === 'word';
  useEffect(() => {
    if (!lyricsRequested || lyricsView?.status !== 'ready' || !lyricsView.synced) {
      lyricClockRef.current = null;
      lyricLine.set(-1);
      return;
    }
    return watchLyricPosition({
      audio: lyricAudio ?? audioRef.current, duration: track.duration || 0,
      getProgress: () => progressRef.current,
      findLine: lyricTimeline(lyricsView.lines), setLine: lyricLine.set,
      publishClock:shareLyricClock ? clock => {
        lyricClockRef.current = clock;
        externalBridge.current?.sendLyricClock(clock);
      } : undefined,
    });
  }, [lyricsRequested, lyricsView, lyricAudio, track.id, track.duration, lyricLine, shareLyricClock]);

  const handleLyricsSeek = useCallback((t) => {
    const el = audioRef.current;
    /* Долю считаем от длительности ЭЛЕМЕНТА, а не из метаданных: метки строк
       живут в шкале currentTime (см. tick выше), а handleSeek умножает долю
       обратно на audio.duration. Перекрёстно их мешать — значит целиться в
       одну точку, а попадать в соседнюю. */
    const dur = el && el.duration > 0 ? el.duration : (track.duration || 0);
    if (t == null || dur <= 0) return;
    handleSeek(t / dur);
  }, [track.duration, handleSeek]);

  const handlePickFolderFromWelcome = async () => {
    const folder = await window.electronAPI.selectMusicFolder();
    if (folder) {
      setSettings(s => ({ ...s, musicFolder: folder }));
      handleScanTracks(folder);
    }
  };

  const [settingsSec, setSettingsSec] = useState('playback');
  const [crossfadeFocus, setCrossfadeFocus] = useState(0);
  const [acrylicFocus, setAcrylicFocus] = useState(0);
  const plEditorRef = useRef(null);
  const navRequestRef = useRef(0);
  useEffect(() => {
    const el = homeScrollRef.current;
    if (!homeVisible || !el) return;
    return bindScrollInterrupt(el);
  }, [homeVisible]);
  const handleNav = async (id) => {
    const request = ++navRequestRef.current;
    if (homeScrollRef.current) stopSmoothScroll(homeScrollRef.current);
    navigationRef.current.cancel();
    /* из редактора плейлиста выходим только через его гарды — если есть
       несохранённые изменения, редактор сам покажет предупреждение */
    if (view === 'playlistEditor' && editingPlaylist) {
      if (plEditorRef.current) plEditorRef.current.requestClose();
      return;
    }
    setNavActive(id);
    if (id === 'home') {
      if (view === 'player') {
        const artEl = findArtEl(playerDisplayTrack.id);
        const par = playerArtRef.current?.getBoundingClientRect();
        const scrollEl = homeScrollRef.current;
        let scrollTarget = null;
        if (artEl && par) {
          if (scrollEl) {
            const box     = scrollEl.getBoundingClientRect();
            const cr      = artEl.getBoundingClientRect();
            const visible = cr.top >= box.top && cr.bottom <= box.bottom;
            if (!visible) {
              const cardOffsetInScroll = cr.top - box.top + scrollEl.scrollTop;
              scrollTarget = Math.max(0, Math.min(scrollEl.scrollHeight - scrollEl.clientHeight,
                cardOffsetInScroll - box.height / 2 + cr.height / 2));
            }
          }
        }
        if (artEl && par && scrollTarget === null) {
          const cardRect = artEl.getBoundingClientRect();
          const currentArtRect = artEntranceRef.current?.getBoundingClientRect() || par;
          setReverseHero({
            track: playerDisplayTrack,
            startRect: { left: currentArtRect.left, top: currentArtRect.top, width: currentArtRect.width, height: currentArtRect.height },
            targetRect: { left: cardRect.left, top: cardRect.top, size: cardRect.width },
            scrollAnchor: scrollEl?.contains(artEl) ? { element:scrollEl, top:scrollEl.scrollTop } : null,
            corners: cssCorners(artEl),
          });
        }
        setHomeReturnKey(key => key + 1);
        setPlayerVisible(false);
        setHomeVisible(true);
        setView('home');
        if (scrollTarget !== null) smoothScroll(scrollEl, scrollTarget, 520);
      } else if (view !== 'home') {
        setHomeVisible(true);
        setView('home');
      } else if (view === 'home') {
        setHomeVisible(true);
        const el = homeScrollRef.current;
        if (el) smoothScroll(el, 0, 420);
      }
    } else if (id === 'discovery') {
      setHomeVisible(false);
      setPlayerVisible(false);
      setView('discovery');
    } else if (id === 'search') {
      if (view === 'home') setHomeVisible(false);
      if (view === 'player') setPlayerVisible(false);
      setView('search');
    } else if (id === 'playlists') {
      if (view === 'home') setHomeVisible(false);
      if (view === 'player') setPlayerVisible(false);
      setView('playlists');
    } else if (id === 'history') {
      if (view === 'home') setHomeVisible(false);
      if (view === 'player') setPlayerVisible(false);
      setView('history');
    } else if (id === 'settings') {
      if (view === 'player') setPlayerVisible(false);
      if (view === 'home') setHomeVisible(false);
      navigationRef.current.settings(reduced ? 0 : view === 'home' ? 240 : 300);
    } else if (view === 'home') {
      const artEl = findArtEl(track.id);
      const par = playerArtRef.current?.getBoundingClientRect();
      if (artEl && par) {
        const scrollEl = homeScrollRef.current;
        if (scrollEl) {
          const box = scrollEl.getBoundingClientRect();
          const cr  = artEl.getBoundingClientRect();
          if (cr.top < box.top || cr.bottom > box.bottom) {
            const offset = cr.top - box.top + scrollEl.scrollTop;
            const target = Math.max(0, Math.min(scrollEl.scrollHeight - scrollEl.clientHeight,
              offset - box.height / 2 + cr.height / 2));
            await new Promise(resolve => smoothScroll(scrollEl, target, 520, resolve));
            if (request !== navRequestRef.current || viewRef.current !== 'home') return;
          }
        }
        const startRect = artEl.getBoundingClientRect();
        const viewport = scrollEl?.getBoundingClientRect();
        if (artEl.isConnected && startRect.width &&
            (!viewport || startRect.bottom > viewport.top && startRect.top < viewport.bottom)) {
          const targetRect = { left: par.left, top: par.top, size: par.width };
          beginHeroFlight({ track: track, startRect, targetRect, corners: cssCorners(artEl) });
        }
      }
      setHomeVisible(false);
      setPlayerVisible(true);
      setView('player');
    } else if (view === 'settings') {
      setPlayerVisible(true);
      setView('player');
    } else if (view === 'search' || view === 'history' || view === 'discovery') {
      setPlayerVisible(true);
      setView('player');
    } else if (view === 'artist') {
      setPlayerVisible(true);
      setView('player');
    } else if (view === 'playlists') {
      setPlayerVisible(true);
      setView('player');
    } else if (view === 'playlistEditor') {
      setPlayerVisible(true);
      setView('player');
      setNavActive('library');
    } else if (view === 'player') {
      setPlayerVisible(true);
      setLibScrollTargetId(track.id);
      setLibScrollTrigger(v => v + 1);
    }
  };
  handleNavRef.current = handleNav;
  const openCrossfadeSettings = () => {
    setSettingsSec('playback');
    setCrossfadeFocus(value => value + 1);
    handleNav('settings');
  };

  const previewSpatial = position => {
    if (position != null && (!Number.isFinite(position.x) || !Number.isFinite(position.z))) return;
    if (position == null && !spatialPreview.current) return;
    spatialPreview.current = position ? spatialPosition(position.x, position.z) : null;
    afxApplySpatial(spatialSettings(settingsRef.current.spatial), spatialPreview.current);
  };
  const changeFx = change => {
    if (change?.type === 'spatial-preview') {
      previewSpatial(change.position);
      return;
    }
    if (change?.type === 'spatial' && ['position', 'preset'].includes(change.control)) spatialPreview.current = null;
    setSettings(previous => applyFxChange(previous, change, partyActive));
  };
  const externalTheme = useMemo(() => {
    const theme = cleanTheme(settings.theme);
    const mode = appliedWindowEffect === 'off' ? theme.bgMode : 'default';
    const accent = `${appAccent.r}, ${appAccent.g}, ${appAccent.b}`;
    return { lang, interfaceFont, interfaceFontSize:settings.interfaceFontSize,
      effect:appliedWindowEffect === 'hyperglass' ? 'acrylic' : appliedWindowEffect, accent, radius:`${theme.radius}px`,
      coverOpacity:settings.coverEffect === 'acrylic' ? 1 - coverTransparencyOf(settings) / 100 : null,
      background:['acrylic', 'hyperglass'].includes(appliedWindowEffect) ? acrylicBackground
        : appliedWindowEffect === 'mica' ? THEME_DEFAULT.bgColor : themeBackgroundColor(theme),
      image:themeBgImage({ ...theme, bgMode:mode }, accent) };
  }, [lang, interfaceFont, settings.interfaceFontSize, appAccent, settings.theme, settings.coverEffect, settings.coverTransparency, appliedWindowEffect, acrylicBackground]);
  const auth = settings.soundcloudAuth;
  const externalFx = useMemo(() => ({
    partyActive, settings:{ eqOn:settings.eqOn, eqGains:settings.eqGains, speed:settings.speed, spatial:settings.spatial },
  }), [partyActive, settings.eqOn, settings.eqGains, settings.speed, settings.spatial]);
  const externalLyrics = useMemo(() => ({
    state:lyricsView, sources:settings.lyricsSources, presentation:settings.lyricsPresentation,
    query:{ artist:lyricsQuery.artist, title:lyricsQuery.title },
    pinned:lyricsPinned, track:{ id:track.id, title:track.title, artist:track.artist, duration:track.duration },
  }), [lyricsView, settings.lyricsSources, settings.lyricsPresentation, lyricsQuery.artist, lyricsQuery.title,
    lyricsPinned, track.id, track.title, track.artist, track.duration]);
  const externalParty = useMemo(() => ({
    state:partyState, user:auth ? { username:auth.username, name:auth.name, avatarUrl:auth.avatarUrl } : null,
  }), [partyState, auth]);
  const externalBridge = useRef(null);
  const externalLive = useRef(null);
  useLayoutEffect(() => {
    const close = kind => window.electronAPI.setExternalPanel(kind, false, false).catch(() => {});
    externalLive.current = {
      theme:externalTheme, content:{ equalizer:externalFx, lyrics:externalLyrics, party:externalParty }, close,
      togglePlayerPanels,
      actions:{
        equalizer:{ change:changeFx, crossfade:() => { close('equalizer'); openCrossfadeSettings(); } },
        lyrics:{
          seek:time => { if (Number.isFinite(time)) handleLyricsSeek(time); },
          refresh:handleLyricsRefresh,
          source:id => { if (typeof id === 'string') handleLyricsPickSource(id); },
          find:(artist, title) => { if (typeof artist === 'string' && typeof title === 'string') handleLyricsFind(artist, title); },
          unpin:handleLyricsUnpin,
          fullscreen:() => {
            if (lyricsView?.status !== 'ready' || !lyricsView.synced) return;
            if (view === 'playlistEditor' && editingPlaylist) { plEditorRef.current?.requestClose(); return; }
            close('lyrics');
            setHomeVisible(false);
            setPlayerVisible(true);
            setView('player');
            setNavActive('library');
            setLibCollapsed(false);
            setFxOpen(false);
            setLyricsOpen(true);
            setLyricsFullscreenRequest(request => request + 1);
            return true;
          },
        },
        party:{
          dispatch:action => {
            if (['show-join', 'back', 'confirm-leave', 'cancel-leave'].includes(action?.type)
              || (action?.type === 'draft' && typeof action.value === 'string')
              || (action?.type === 'copy-result' && typeof action.ok === 'boolean')) partyDispatch(action);
          },
          create:() => startParty('create'), join:() => startParty('join'),
          leave:() => partyClientRef.current?.leave(), retry:() => partyClientRef.current?.retry(),
          login:() => { close('party'); setSettingsSec('account'); handleNav('settings'); },
          transfer:id => { if (typeof id === 'string') partyClientRef.current?.transferHost(id); },
          play:id => {
            const item = partyState.room?.suggestions?.find(suggestion => suggestion.id === id);
            if (item) partyClientRef.current?.playQueue(item);
          },
          remove:id => { if (typeof id === 'string') partyClientRef.current?.removeSuggestion(id); },
          move:(id, targetId, offset) => {
            if (offset !== -1 && offset !== 1) return;
            const queue = partyState.room?.suggestions ?? [];
            const item = queue.find(entry => entry.id === id), target = queue.find(entry => entry.id === targetId);
            if (item && target) partyClientRef.current?.moveQueue(item, target, offset);
          },
        },
      },
    };
  });
  useEffect(() => {
    const channel = new BroadcastChannel(EXTERNAL_PANEL_CHANNEL);
    const ready = new Map();
    const send = (kind, live) => {
      const content = live.content[kind];
      const previous = ready.get(kind);
      if (previous?.theme === live.theme && previous.content === content) return;
      ready.set(kind, { theme:live.theme, content });
      const activeLine = kind === 'lyrics' ? lyricLine.getSnapshot() : undefined;
      const lyricClock = kind === 'lyrics' ? lyricClockRef.current : undefined;
      channel.postMessage({ type:'state', kind, snapshot:{ ...live.theme, content, activeLine, lyricClock } });
    };
    const sendLyricClock = clock => {
      if (ready.has('lyrics')) channel.postMessage({ type:'lyric-clock', kind:'lyrics', clock });
    };
    externalBridge.current = { ready, send, sendLyricClock };
    const unsubscribeLine = lyricLine.subscribe(() => {
      if (ready.has('lyrics')) channel.postMessage({ type:'lyric-line', kind:'lyrics', line:lyricLine.getSnapshot() });
    });
    channel.onmessage = ({ data }) => {
      const live = externalLive.current;
      const { kind, type, args } = data ?? {};
      if (!Object.hasOwn(live.actions, kind)) return;
      if (type === 'ready') { ready.delete(kind); send(kind, live); }
      else if (ready.has(kind) && type === 'close') live.close(kind);
      else if (ready.has(kind) && type === 'toggle-player-panels') live.togglePlayerPanels();
      else if (ready.has(kind) && Object.hasOwn(live.actions[kind], type) && Array.isArray(args)) {
        live.actions[kind][type](...args);
      }
    };
    const unsubscribe = window.electronAPI.onExternalPanelClosed(kind => {
      if (kind === 'equalizer') externalLive.current.actions.equalizer.change({ type:'spatial-preview', position:null });
      ready.delete(kind);
      setExternalOpen(current => ({ ...current, [kind]:false }));
    });
    const handleKey = event => {
      if (event.defaultPrevented || !isPlayerPanelsShortcut(event)) return;
      event.preventDefault();
      if (!event.repeat) externalLive.current.togglePlayerPanels();
    };
    window.addEventListener('keydown', handleKey);
    channel.postMessage({ type:'request-ready' });
    return () => {
      window.removeEventListener('keydown', handleKey);
      externalBridge.current = null;
      unsubscribeLine();
      unsubscribe();
      channel.close();
    };
  }, []);
  useEffect(() => {
    const bridge = externalBridge.current;
    if (bridge) for (const kind of bridge.ready.keys()) bridge.send(kind, externalLive.current);
  }, [externalTheme, externalFx, externalLyrics, externalParty]);
  useEffect(() => {
    for (const [kind, placement] of [
      ['equalizer', fxPlacement], ['lyrics', settings.lyricsPlacement], ['party', settings.partyPlacement],
    ]) {
      if (placement !== 'window' && externalOpen[kind]) externalLive.current.close(kind);
    }
    if (settings.partyPlacement === 'window') setPartyOpen(false);
  }, [fxPlacement, settings.lyricsPlacement, settings.partyPlacement, externalOpen]);

  const toggleParty = event => {
    // Keep the playlist editor's unsaved-work guard. Room view itself never changes playback.
    if (view === 'playlistEditor' && editingPlaylist) { plEditorRef.current?.requestClose(); return; }
    if (settings.partyPlacement === 'window') { toggleExternalPanel('party'); return; }
    const opening = !partyOpen || view !== 'player';
    setPartyInstant(event.detail === 0);
    setPartyOpen(opening);
    if (opening && view !== 'player') {
      setHomeVisible(false);
      setPlayerVisible(true);
      setView('player');
      setNavActive('library');
    }
  };

  /* ── Кнопки «назад/вперёд» мыши → hero-клон ───────────────────────────────
     ⚠️ ЗАЧЕМ. До этого история браузера вообще не участвовала: приложение
     живёт на `file://` и меняет `view` реактом, не трогая History API.
     Нажатие «назад» на мыши уходило на ПУСТУЮ предыдущую запись файла —
     то есть либо ничего, либо выход из приложения. Привычный жест работал
     только внутри Chromium, но не как у пользователя ожидается: «назад»
     должен возвращать на главную, а он её не возвращал.

     Теперь home↔player — это две записи истории, и `popstate` приводит
     приложение к состоянию из записи, ПРОИГРЫВАЯ тот же hero-клон, что и
     при клике. То есть «назад» из плеера → обложка улетает на карточку
     (обратный hero), «вперёд» → прилетает в плеер (прямой hero). Анимация
     одна и та же, потому что переиспользуем `handleNav`/`selectTrack`
     ровно те, что зовут кнопки в UI. */

  /* какие записи истории «наши». чужие (about:blank, служебные) трогать
     нельзя — иначе «назад» уводил бы в никуда */
  const HISTORY_TAG = 'sewer';
  /* История хранит только экран. Текущий трек остаётся в состоянии плеера. */
  const pushView = (v) => {
    try {
      history.pushState({ [HISTORY_TAG]: 1, view: v }, '');
    } catch {}
  };
  /* ⚠️ первая запись: `pushState` на САМОМ старте оставил бы «назад» в
     никуда. `replaceState` переписывает текущую запись, поэтому «назад»
     сразу после запуска корректно ничего не делает */
  useEffect(() => {
    try {
      history.replaceState({ [HISTORY_TAG]: 1, view: viewRef.current }, '');
    } catch {}
  }, []);

  const onPop = useRef(null);
  useEffect(() => {
    const handler = () => {
      const st = history.state;
      /* ⚠️ запись не наша (первый запуск, служебная страница) — не реагируем,
         иначе «назад» с главной выкидывал бы из приложения */
      if (!st || !st[HISTORY_TAG]) return;
      if (st.view === 'player' && viewRef.current !== 'player') onPop.current?.('player');
      else if (st.view === 'home' && viewRef.current !== 'home') onPop.current?.('home');
      else if (st.view === 'discovery' && viewRef.current !== 'discovery') onPop.current?.('discovery');
    };
    window.addEventListener('popstate', handler);
    return () => window.removeEventListener('popstate', handler);
  }, []);

  /* popstate использует те же переходы, что и кнопки шапки. */
  onPop.current = (target) => {
    /* запоминаем, В КАКОЙ view нас должны были привести — и идём туда же,
       куда вёл бы клик по кнопке UI */
    popTargetRef.current = target;
    handleNavRef.current?.(target === 'player' ? 'library' : target);
  };

  /* ⚠️ ЗАПИСЫВАТЬ ИСТОРИЮ НАДО ЗДЕСЬ, а не внутри handleNav/selectTrack:
     popstate сам зовёт handleNav, и если бы тот же код пушил запись, то
     «назад» породил бы новую запись и вперёд стал бы бесконечным.
     Поэтому пишем историю в ОДНОМ месте — на факте смены `view`.
     viewRef обновляется здесь же, он же читается обработчиком popstate. */
  useEffect(() => {
    viewRef.current = view;
    /* ⚠️ ПЕРВЫЙ прогон эффекта — это монтирование, а не переход.
       без этой проверки на старте пушилась лишняя запись «home» рядом с
       той, что сделал replaceState, и первое нажатие «назад» уходило в
       неё: view и так home, обработчик молчал, и пользователь терял
       одно нажатие — «назад не работает» */
    if (!histInitRef.current) { histInitRef.current = true; return; }

    /* ⚠️ Отличает нашу обработку popstate от обычного перехода ПО ФАКТУ
       достижения целевого view, а не флагом «я сейчас обрабатываю».
       Флаг залипал: `handleNav` умеет НЕ переключить view (из редактора
       плейлиста с несохранёнными правками выход только через его гарды —
       он показывает предупреждение и остаётся на месте). тогда view не
       менялся, эффект не срабатывал, флаг ждал следующего перехода и
       гасил его запись — после чего «назад» переставал работать навсегда
       и без единой ошибки. сверка цели самовосстанавливается: если
       перехода не случилось, цель просто перезапишется следующим
       popstate, а реальные переходы пушатся всегда. */
    if (popTargetRef.current === view) { popTargetRef.current = null; return; }
    popTargetRef.current = null;

    if (view !== 'home' && view !== 'player' && view !== 'discovery') return;
    pushView(view);
  }, [view]);

  if (!track) return null;

  return (
    <TrackArtworkContext.Provider value={trackArtwork}>
    <LangContext.Provider value={lang}>
    <div style={{
      display:'flex', width:'100%', height:'100%',
      /* По вертикали не режем — см. контейнер центральной колонки ниже:
         пятно за обложкой перелезало через эту границу и обрезалось по ней.
         По горизонтали clip оставлен, чтобы колонки не наезжали друг на друга */
      overflow:'clip visible',
    }}>
      <TopBar navActive={navActive} onNav={handleNav}
        libCollapsed={sidebarCollapsed} librarySide={libraryBelow ? 'bottom' : librarySide}
        onToggleLib={event=>{
          setPartyInstant(event.detail === 0);
          setLibCollapsed(!sidebarCollapsed);
          setFxOpen(false);
        }}
        inPlayer={view==='player'}
        track={playerDisplayTrack} hasTrack={hasTrack} isPlaying={isPlaying} onPrev={handlePrev} onNext={handleNext}
        onTogglePlayback={togglePlayback}
        hideHistory={uiHidden.history} hidePlaylists={uiHidden.playlists} hideParty={uiHidden.party}
        hideMiniPlayer={uiHidden.miniPlayer} partyOpen={externalOpen.party || (partyOpen && view === 'player')} partyActive={partyActive} partyLocked={partyLocked}
        onToggleParty={toggleParty} partyTriggerRef={partyTriggerRef}/>

      <div style={{
        position:'relative', flex:1, height:'100%',
        /* Этот контейнер — граница, по которой раньше срезалось пятно за
           обложкой: колонка начинается на 46px, ровно под тайтлбаром, и
           `overflow:hidden` обрезал свечение по этой линии — получалась ровная
           граница поперёк окна. По вертикали теперь `visible`, пятно уходит под
           тайтлбар и гаснет естественно.

           Именно `clip visible`, а не `hidden visible`: в паре, где одно
           значение visible, а другое не visible/clip, браузер превращает
           visible в auto — и колонка стала бы прокручиваемой по вертикали.
           Горизонтальный clip оставлен: колонка не должна наезжать на
           библиотеку и на панель громкости. */
        overflow:'clip visible',
      }}>

        <Discovery visible={view==='discovery'} reduced={reduced} t={t} accent={appAccent}
          Segment={Segmented} Artwork={AlbumArt}
          wave={auth && !partyActive && scPlayingTrack
            && (pendingPlayerTrack || discoveryLoading || !settings.waveHiddenTracks?.includes(String(scPlayingTrack.id)))
            ? stationActive?.wave : null}
          track={scPlayingTrack} loading={discoveryLoading} connected={!!auth && scError !== 'expired'}
          liked={!!scPlayingTrack && likedIds.has(scPlayingTrack.id)} trackPending={!!pendingPlayerTrack}
          onLike={handleLike} onHide={handleHideDiscoveryTrack}
          roomLocked={partyActive || partyState.busy} onStart={handleStartDiscovery}
          onConnect={() => { setSettingsSec('account'); handleNav('settings'); }}
          onArtist={name => handleOpenArtist(!scPlayingTrack.uploaderUsername
            || name.toLowerCase() === scPlayingTrack.uploaderUsername.toLowerCase()
            ? { id:scPlayingTrack.artistId, username:name, avatarUrl:scPlayingTrack.artistAvatarUrl }
            : { username:name })}/>

        {(
          <div ref={homeScrollRef} className="scroll-thin scroll-home" style={{
            /* раньше здесь был только opacity + pointerEvents, и скрытая
               главная ловила клики у вкладок поверх неё — тот же баг, что у
               поиска. visibility из stackRoot гасит hit-test на поддереве */
            ...stackRoot(homeVisible, reduced ? 0.12 : 0.32),
            top:0, left:0, right:10, bottom:0,
            overflowY:'auto', padding:'18px 4px 32px 36px',
            /* та же причина, что у списка в библиотеке: на главной поиск
               сокращает сетку, полоса пропадает, и все карточки разом
               сдвигаются на ширину скроллбара. `both-edges` резервирует
               жёлоб и слева — поиск и сетка встают ровно по центру колонки
               и не зависят от того, есть полоса или нет. */
            scrollbarGutter:'stable both-edges',
          }}>
            {!showWelcome && <div style={{
              display:'flex', alignItems:'center', gap:14, marginBottom:22,
            }}>
              <div style={{flexShrink:0, lineHeight:1.3}}>
                <div style={{fontSize: 'var(--fs-eyebrow)', fontWeight:500, color:'rgba(255,255,255,0.22)',
                  letterSpacing:'0.12em', textTransform:'uppercase'}}>
                  {sourceMode === 'sc' ? t('likes') : t('all_tracks')}
                </div>
                {sourceMode === 'sc' && (scLoading || scUpdating) ? (
                  <div style={{fontSize:'var(--fs-eyebrow)', color:'rgba(255,255,255,0.32)', marginTop:2}}>
                    {scLoading ? t('loading_dots') : t('updating')}
                  </div>
                ) : (sourceMode === 'sc' ? scTracks.length : tracks.length) > 0 ? (
                  <div style={{fontSize:'var(--fs-eyebrow)', color:'rgba(255,255,255,0.16)',
                    marginTop:2, fontVariantNumeric:'tabular-nums'}}>
                    {sourceMode === 'sc' ? scTracks.length : tracks.length}
                  </div>
                ) : null}
              </div>
              {/* обёртка flex:1 центрирует поле между подписью и кнопкой —
                  на самом инпуте flex:1 прижимал его влево */}
              <div style={{flex:1, display:'flex', justifyContent:'center', minWidth:0}}>
              <div style={{
                position:'relative',
                background: searchFocused ? 'rgba(255,255,255,0.065)' : 'rgba(255,255,255,0.04)',
                borderRadius:13, width:'100%', maxWidth:400, flexShrink:0,
                transition:'background 0.18s',
              }}>
                  <svg width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2"
                    viewBox="0 0 24 24" style={{position:'absolute', left:13, top:'50%', translate:'0 -50%', pointerEvents:'none', color: searchFocused ? 'rgba(255,255,255,0.38)' : 'rgba(255,255,255,0.22)', transition:'color 0.18s'}}>
                    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                  </svg>
                  <input
                    ref={homeSearchRef}
                    type="text"
                    placeholder={t('search_hinted')}
                    value={search}
                    onChange={e => setSearch(e.target.value)}
                    onFocus={() => setSearchFocused(true)}
                    onBlur={() => setSearchFocused(false)}
                    style={{
                      background:'transparent', border:'none', outline:'none',
                      padding:'10px 34px',
                      color:'rgba(255,255,255,0.78)', fontSize: 'var(--fs-sm)',
                      width:'100%', userSelect:'text', fontFamily:'inherit', textAlign:'center',
                    }}
                  />
                  {search && (
                    <div onClick={() => setSearch('')} style={{
                      position:'absolute', right:14, top:'50%', translate:'0 -50%',
                      color:'rgba(255,255,255,0.28)', cursor:'pointer',
                      fontSize: 'var(--fs-lg)', lineHeight:1, transition:'color 0.15s',
                    }}>×</div>
                  )}
              </div>
              </div>
              {sourceMode !== 'sc' && (
                <div style={{display:'flex', gap:3, flexShrink:0}}>
                  {[['added',t('sort_added')],['artist',t('sort_artist')],['title',t('sort_title')],['duration',t('sort_dur')]].map(([k,label]) => (
                    <button key={k} onClick={() => setSort(k)} style={{
                      background: sort===k ? 'rgba(255,255,255,0.07)' : 'none',
                      border: 'none',
                      borderRadius:6, padding:'3px 9px',
                      fontSize: 'var(--fs-eyebrow)', fontWeight:500, letterSpacing:'0.05em', textTransform:'uppercase',
                      color: sort===k ? 'rgba(255,255,255,0.5)' : 'rgba(255,255,255,0.2)',
                      cursor:'pointer', fontFamily:'inherit',
                      transition:'color 0.15s, background 0.15s, border-color 0.15s',
                    }}>{label}</button>
                  ))}
                </div>
              )}
              <ShuffleBtn variant="pill" h={38} on={shuffle} style={{alignSelf:'center'}}
                onClick={() => handleShuffleToggle(sourceMode === 'sc' ? scTracks : sortedTracks, { kind:'library' })}
                disabled={(sourceMode === 'sc' ? scTracks.length : tracks.length) === 0}/>
            </div>}
            {sourceMode === 'sc' && scError && (
              <SoundCloudLikesNotice error={scError} login={scLogin} loading={scLoading || scUpdating}
                onLogin={handleScLogin}
                onRetry={() => loadScLikes(settings.soundcloudAuth, { silent: scTracks.length > 0 })}/>
            )}
            {showWelcome ? (
              <div style={{
                display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
                minHeight:'calc(100vh - 120px)', gap:22, textAlign:'center',
              }}>
                <div style={{
                  width:72, height:72, borderRadius:20,
                  background:'rgba(255,255,255,0.035)',
                  display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0,
                  color:'rgba(255,255,255,0.4)',
                }}>
                  <svg width="32" height="32" fill="none" stroke="currentColor" strokeWidth="1.5" viewBox="0 0 24 24">
                    <path d="M9 18V5l12-2v13"/><circle cx="6" cy="18" r="3"/><circle cx="18" cy="16" r="3"/>
                  </svg>
                </div>
                <div>
                  <div style={{fontSize: 'var(--fs-xl)', fontWeight:600, letterSpacing:'-0.02em',
                    color:'rgba(255,255,255,0.78)', marginBottom:8}}>
                    {t('welcome_title')}
                  </div>
                  <div style={{fontSize: 'var(--fs-md)', color:'rgba(255,255,255,0.32)', lineHeight:1.6, maxWidth:340}}>
                    {t('welcome_sub').split('\n').map((l,i) => <span key={i}>{l}{i===0 && <br/>}</span>)}
                  </div>
                </div>
                <div style={{display:'flex', gap:10, marginTop:6, flexWrap:'wrap', justifyContent:'center'}}>
                  <button onClick={handlePickFolderFromWelcome} style={{
                    display:'flex', alignItems:'center', gap:8,
                    background:'rgba(255,255,255,0.04)',
                    border:'none', borderRadius:10, padding:'9px 18px',
                    fontSize: 'var(--fs-md)', fontWeight:500, color:'rgba(255,255,255,0.7)',
                    cursor:'pointer', fontFamily:'inherit',
                    transition:'background 0.15s, color 0.15s',
                  }}
                    onMouseEnter={e=>{ e.currentTarget.style.background='rgba(255,255,255,0.07)'; e.currentTarget.style.color='rgba(255,255,255,0.9)'; }}
                    onMouseLeave={e=>{ e.currentTarget.style.background='rgba(255,255,255,0.04)'; e.currentTarget.style.color='rgba(255,255,255,0.7)'; }}
                  >
                    <svg width="14" height="14" fill="none" stroke="currentColor" strokeWidth="1.8" viewBox="0 0 24 24">
                      <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z"/>
                    </svg>
                    {t('pick_folder')}
                  </button>
                  <button onClick={() => { if (!settings.soundcloudAuth) setSettingsSec('account'); handleNav('settings'); }} style={{
                    display:'flex', alignItems:'center', gap:8,
                    background:'rgba(255,85,0,0.1)',
                    border:'none', borderRadius:10, padding:'9px 18px',
                    fontSize: 'var(--fs-md)', fontWeight:500, color:'rgba(255,130,60,0.85)',
                    cursor:'pointer', fontFamily:'inherit',
                    transition:'background 0.15s, color 0.15s',
                  }}
                    onMouseEnter={e=>{ e.currentTarget.style.background='rgba(255,85,0,0.17)'; }}
                    onMouseLeave={e=>{ e.currentTarget.style.background='rgba(255,85,0,0.1)'; }}
                  >
                    <SoundCloudIcon size={14} fill="rgba(255,130,60,0.9)"/>
                    {t('login_sc')}
                  </button>
                </div>
              </div>
            ) : activeList.length === 0 && (sourceMode === 'sc' || search) ? (
              scLoading ? <HomeGridSkeleton coverRadius={libraryCoverRadius}/> : sourceMode === 'sc' && scError ? null : (
                <div style={{
                  display:'flex', alignItems:'center', justifyContent:'center',
                  padding:'80px 20px', fontSize: 'var(--fs-md)', color:'rgba(255,255,255,0.32)',
                  textAlign:'center',
                }}>
                  {search ? t('not_found') : t('no_likes')}
                </div>
              )
            ) : (
              <HomeGrid
                list={activeList}
                visible={homeVisible}
                likedIds={sourceMode === 'sc' ? likedIds : null}
                onLike={sourceMode === 'sc' ? handleLike : null}
                onSelect={selectTrackStable}
                onContextMenu={libCtxStable}
                returnKey={homeReturnKey}
                coverRadius={libraryCoverRadius}
                heroId={hero && entryCoverFlightStarted && !heroExiting ? hero.track.id : null}
                reverseId={reverseHero ? reverseHero.track.id : null}/>
            )}
          </div>
        )}

        {(
          <PartyPlayerLayout open={partyOpen} libraryCollapsed={sidebarCollapsed} libraryBelow={libraryBelow}
            inlineLyrics={lyricsInPlayer} instant={partyInstant} lyricsMotionRef={lyricsMotionRef}
            librarySide={librarySide} partySide={partySide}
            enabled={view === 'player' && playerVisible && !hero && !reverseHero} className="player-layout"
            playerLayout={playerLayout} coverAccent={settings.accentMode === 'cover'} visible={playerVisible} style={{
            /* то же, что у главной: скрытый слой плеера не должен ловить
               клики у видимых вкладок (см. stackRoot). opacity-переход
               здесь короткий — 0.1s, как было */
            ...stackRoot(playerVisible, playerVisible ? 0.22 : 0.1),
            '--player-bottom-dock-height':libraryBelow && (stationActive || playlistActive) ? '112px' : undefined,
            '--player-library-preferred-width':!legacyPlayer && Number.isFinite(settings.playerLibraryWidth) ? `${settings.playerLibraryWidth}px` : undefined,
            '--player-party-preferred-width':!legacyPlayer && Number.isFinite(settings.playerPartyWidth) ? `${settings.playerPartyWidth}px` : undefined,
            transition: playerVisible
              ? 'opacity 0.22s cubic-bezier(0.23,1,0.32,1), visibility 0s'
              : 'opacity 0.1s ease, visibility 0s linear 0.1s',
            display:'flex',
          }}>
        <div className="player-party-panel" data-open={partyOpen} data-side={partySide}>
          <PlayerLibraryShell party enabled={!legacyPlayer && partyOpen && playerVisible} partyOpen={partyOpen}
            side={partySide} label={t('player_move_party')} reduced={reduced}
            onSideChange={side => setSettings(s => ({ ...s, playerLibrarySide:side === 'left' ? 'right' : 'left' }))}>
          {dockProps => <ListeningParty visible={partyOpen && playerVisible} dockProps={dockProps} instant={partyInstant} state={partyState} dispatch={partyDispatch}
                onClose={closeParty} triggerRef={partyTriggerRef} user={settings.soundcloudAuth} locale={lang}
                onCreate={()=>startParty('create')} onJoin={()=>startParty('join')}
                onLeave={()=>partyClientRef.current?.leave()} onRetry={()=>partyClientRef.current?.retry()}
                onTransferHost={memberId=>partyClientRef.current?.transferHost(memberId)}
                onPlaySuggestion={item=>partyClientRef.current?.playQueue(item)}
                onMoveSuggestion={(item,target,offset)=>partyClientRef.current?.moveQueue(item,target,offset)}
                onRemoveSuggestion={id=>partyClientRef.current?.removeSuggestion(id)}
                onLogin={()=>{ setSettingsSec('account'); handleNav('settings'); }}/>}
          </PlayerLibraryShell>
          <PlayerSidebarResizer enabled={!legacyPlayer && partyOpen && playerVisible} compact={compactSidebars}
            onReset={() => setSettings(s => s.playerPartyWidth == null ? s : { ...s, playerPartyWidth:null })}
            side={partySide} reduced={reduced} label={t('player_resize_party')}
            onResize={width => setSettings(s => s.playerPartyWidth === width ? s : { ...s, playerPartyWidth:width })}
            onCollapse={instant => {
              setPartyInstant(instant);
              setPartyOpen(false);
              partyTriggerRef.current?.focus({ preventScroll:true });
            }}/>
        </div>
        <div key="player-main" className="player-main">
          <div className="player-composition" data-cover-mode={fullPlayerCover ? 'full' : undefined}>
            {!legacyPlayer && <div className="player-card-surface" data-party-motion="surface" aria-hidden="true"/>}
            {fullPlayerCover && <div id="player-full-cover" data-party-motion="full-cover" aria-hidden="true"/>}
            <div className="player-stage">
              <div className="player-stage-media">
                <div className="player-artwork-slot">
                  <div className="player-artwork" data-party-motion="art">
                    <div className="player-artwork-glow" aria-hidden="true">
                      <AmbientGlow off={fullPlayerCover || settings.accentMode==='off' || settings.ambientGlow === false}
                        visible={playerVisible && (legacyPlayer || hasTrack) && !((hero && !heroExiting) || reverseHero)}/>
                    </div>
                    <div id="player-album-art" ref={playerArtRef} aria-hidden="true"/>
                  </div>
                </div>
                <div className="player-metadata" data-party-motion={!hasTrack ? 'info' : undefined} data-inline-lyrics={lyricsInPlayer || undefined}>
                  <div ref={playerInfoRef} className="player-info" data-visible={playerVisible ? 'true' : 'false'}>
                    {!hasTrack ? (
                      <div className="player-empty">
                        <h1>{t('player_pick')}</h1>
                        <button type="button" className="player-open-library" onClick={() => handleNav('home')}>{t('nav_tracks')}</button>
                      </div>
                    ) : (
                      <>
                        <div className="player-info-artist" data-lyrics-meta-anchor="artist" data-party-motion="artist">
                          {playerArtistParts
                            ? playerArtistParts.map(({ name, sep }, i) => {
                                const isUploader = playerDisplayTrack.uploaderUsername
                                  ? name.toLowerCase() === playerDisplayTrack.uploaderUsername.toLowerCase()
                                  : i === 0;
                                return (
                                  <React.Fragment key={i}>
                                    <button type="button" className="player-artist-link" onClick={() => handleOpenArtist(
                                      isUploader
                                        ? { id: playerDisplayTrack.artistId, username: name, avatarUrl: playerDisplayTrack.artistAvatarUrl }
                                        : { username: name }
                                    )}>{name}</button>
                                    {sep && <span>{/^[,.]$/.test(sep.trim()) ? ', ' : ` ${sep.trim()} `}</span>}
                                  </React.Fragment>
                                );
                              })
                            : playerArtist}
                        </div>
                        <h1 className="player-info-title" data-lyrics-meta-anchor="title">
                          {editingTitle ? (
                            <input className="player-title-edit" aria-label={t('player_rename')} autoFocus value={editValue}
                              onChange={event => setEditValue(event.target.value)}
                              onKeyDown={event => {
                                if (event.key === 'Enter') { editCancelRef.current = false; commitEdit(); }
                                if (event.key === 'Escape') { editCancelRef.current = true; setEditingTitle(false); }
                              }}
                              onBlur={() => { if (!editCancelRef.current) commitEdit(); editCancelRef.current = false; }}/>
                          ) : (
                            <button type="button" className="player-track-title" data-party-motion="title"
                              aria-label={`${t('player_find_track')} · ${playerTitle}`}
                              onClick={event => { if (event.shiftKey) startPlayerTitleEdit(); else revealPlayerTrack(); }}>
                              {playerTitle}
                            </button>
                          )}
                        </h1>
                      </>
                    )}
                  </div>{/* playerInfoRef end */}
                  <div className="player-inline-lyrics-slot" ref={playerLyricsSlotRef}/>
                </div>
                <div className="player-progress-layout">
                  <div className="player-stage-progress" data-motion-spatial="" data-visible={playerVisible} data-classic-progress={classicProgressBar}
                    style={{'--progress-entrance-delay': `${PLAYER_PROGRESS_ENTRANCE_MS}ms`}}>
                    <ProgressBar progressRef={progressRef} audioRef={audioRef} total={track.duration || 0}
                      waveformPath={soundCloudWaveform} classic={classicProgressBar} entranceDelay={PLAYER_PROGRESS_ENTRANCE_MS}
                      signal={progressBarStyle === 'live'} soloSignal={soloPlayer && hasTrack}
                      trackId={track.id} label={t('player_seek')}
                      onSeek={handleSeek} onSeekEnd={finishSeek} isPlaying={isPlaying} visible={playerVisible}
                      disabled={partyLocked || !hasTrack} positionVersion={partyState.room?.revision}/>
                  </div>
                </div>
              </div>
            </div>
            <div className="player-controls-layout">
              <div className="player-controls-inner">
                <div className="player-transport-deck">
                  <div className="player-transport-actions">
                    <TransportButton kind="like" active={playerTrackLiked} concealed={!playerLikeTrack}
                      disabled={!playerLikeTrack || !!pendingPlayerTrack}
                      size="calc(var(--player-action-size) + 4px)" title={t(playerTrackLiked ? 'player_unlike' : 'player_like')}
                      onClick={() => handleLike(playerLikeTrack)}>
                      <MotionIcon name="player/diamond-heart" size="var(--player-emphasis-icon-size)"/>
                    </TransportButton>
                    <TransportButton kind="shuffle" active={shuffle} disabled={partyLocked}
                      size="var(--player-action-size)" title={t('shuffle_all')}
                      onClick={() => hasTrack ? togglePlaybackShuffle() : handleShuffleToggle(activeQueueList())}>
                      <MotionIcon name="player/shuffle" size="var(--player-action-icon-size)"/>
                    </TransportButton>
                    <TransportButton kind="repeat" active={repeat !== 'off'} disabled={partyLocked}
                      size="var(--player-action-size)" title={t('player_repeat_' + repeat)}
                      onClick={() => { if (partyCanControl()) setRepeat(r => r === 'off' ? 'all' : r === 'all' ? 'one' : 'off'); }}>
                      <MotionIcon name={repeat === 'one' ? 'player/repeat-one' : 'player/repeat'} size="var(--player-action-icon-size)"/>
                    </TransportButton>
                    <TransportButton kind="lyrics" active={lyricsRequested} disabled={inlineLyrics && !hasTrack} size="var(--player-action-size)"
                      title={t('player_lyrics')} onClick={handleToggleLyrics}>
                      <MotionIcon name="player/lyrics" size="var(--player-action-icon-size)"/>
                    </TransportButton>
                  </div>
                  <div className="player-transport-main">
                    <TransportButton kind="previous" onClick={handlePrev} disabled={partyLocked} size="var(--player-skip-size)" title={t('playback_previous')}>
                      <MotionIcon name="player/previous" size="var(--player-skip-icon-size)"/>
                    </TransportButton>
                    <PlayBtn isPlaying={isPlaying} onToggle={togglePlayback} disabled={partyLocked || !hasTrack}
                      title={partyLocked ? partyLabels(lang).followsHost : t(isPlaying ? 'playback_pause' : 'playback_play')}
                      trackKey={scPlayingTrack ? 'sc:'+scPlayingTrack.id : (hasTrack ? 'loc:'+track.id : null)}/>
                    <TransportButton kind="next" onClick={handleNext} disabled={partyLocked} size="var(--player-skip-size)" title={t('playback_next')}>
                      <MotionIcon name="player/next" size="var(--player-skip-icon-size)"/>
                    </TransportButton>
                  </div>
                  <div className="player-transport-tools">
                    <TransportButton kind="effects" active={fxOpen || !!externalOpen.equalizer} size="var(--player-action-size)"
                      title={t('eq')} onClick={handleToggleFx}>
                      <MotionIcon name="player/equalizer" size="var(--player-emphasis-icon-size)"/>
                    </TransportButton>
                    {(!legacyPlayer || fullPlayerCover) && <PlaybackVolume volume={volume} onChange={handleVolumeCommit}
                      onLiveChange={handleVolumeLive} label={t('player_volume')}/>}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>

        <div key="player-library" id="player-library-panel" className="player-library-panel" data-player-library-panel=""
          data-side={libraryBelow ? 'bottom' : librarySide} data-motion-spatial=""
          inert={sidebarCollapsed ? '' : undefined} style={{
          width: libraryBelow ? undefined : sidebarCollapsed ? 0 : 'var(--player-panel-width)',
          flexShrink:0, height:libraryBelow ? (sidebarCollapsed ? 0 : 'var(--player-bottom-dock-height)') : '100%',
          zIndex:9, overflow:sidebarCollapsed ? 'hidden' : 'visible',
          opacity: playerVisible ? 1 : 0,
          transform: playerVisible ? 'translate(0)' : libraryBelow ? 'translateY(28px)'
            : `translateX(${librarySide === 'left' ? -28 : 28}px)`,
          transition: playerVisible
            ? 'opacity 0.36s ease 0.1s, transform 0.44s cubic-bezier(0.22,1,0.36,1) 0.1s'
            : 'opacity 0.14s ease, transform 0.18s ease',
        }}>
          <PlayerLibraryShell enabled={!legacyPlayer && playerVisible && !sidebarCollapsed} partyOpen={partyOpen}
            side={librarySide} bottom={libraryBelow} label={t(libraryBelow ? 'player_move_bottom_list' : 'player_move_sidebar')} reduced={reduced}
            onBottomChange={lyricsInSidebar || fxOpen || queueOpen ? undefined : (bottom, instant) => {
              setPartyInstant(instant);
              if (bottom) setSearch('');
              setLibraryDockedBelow(bottom);
            }}
            onSideChange={side => setSettings(s => s.playerLibrarySide === side ? s : { ...s, playerLibrarySide: side })}>
          <div data-motion-spatial="" inert={!playerVisible || lyricsInSidebar || fxOpen ? '' : undefined} style={{
            position:'absolute', inset:0, display:'flex', flexDirection:'column',
            /* уступает место любой из двух панелей колонки — тексту и эффектам:
               обе приезжают справа на месте списка */
            opacity: (lyricsInSidebar || fxOpen) ? 0 : 1,
            visibility:fxOpen ? 'hidden' : undefined,
            /* !playerVisible — ОБЯЗАТЕЛЬНО, иначе невидимый список ест клики
               по сетке на главной. `pointer-events:none` на слое плеера
               (строка выше) НЕ выключает клики в поддереве: по спеке CSS
               потомок с `pointer-events:auto` снова становится целью, событие
               просто идёт к нему через родителя. Этот слой — ровно такой
               потомок (pointer-events:auto), а сам он `position:absolute
               inset:0` в колонке 260px. На главной слой плеера opacity:0,
               но opacity НЕ влияет на hit-testing → невидимая полоса
               шириной 260px перехватывала клики по первому столбцу сетки.
               Клик уходил в невидимую строку VirtualTrackList: звук шёл от
               3-й/4-й строки (смещение по вертикали), экран не менялся,
               hero не запускался. */
            pointerEvents: playerVisible && !lyricsInSidebar && !fxOpen ? 'auto' : 'none',
            transform: (lyricsInSidebar || fxOpen) ? 'translateX(14px)' : 'translateX(0)',
            transition: (lyricsInSidebar || fxOpen)
              ? 'opacity 0.16s ease, transform 0.16s ease'
              : 'opacity 0.3s ease 0.08s, transform 0.44s cubic-bezier(0.22,1,0.36,1) 0.08s',
          }}>
          <div className="queue-library-layer" data-queue-active={!queueOpen} data-queue-instant={queueInstant}
            inert={queueOpen ? '' : undefined} aria-hidden={queueOpen || undefined}>
          <AnimatePresence initial={false} mode="wait">
          {stationActive?.wave ? (
            <div className="player-library-context" key="wave-chip">
              <div className="player-wave-context">
                <button type="button" className="player-wave-context-link" aria-label={t('wave_open')} title={t('wave_open')}
                  onClick={() => handleNav('discovery')}>
                  <DiscoveryIcon size={18}/>
                  <span>{t('nav_discovery')}</span>
                  <MotionIcon name="party/arrow" size={15}/>
                </button>
                {!libraryBelow && <QueueToggle compact buttonRef={queueToggleRef} hasEntries={queueHasEntries} onClick={toggleQueue} t={t}/>}
                <button type="button" className="player-wave-context-exit" onClick={handleExitStation}
                  aria-label={t('wave_exit')} title={t('wave_exit')}>
                  <MotionIcon name="topbar/window-close" size={15}/>
                </button>
              </div>
            </div>
          ) : stationActive ? (
            <motion.div key="station-chip" data-motion-spatial=""
              className="player-library-context"
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] } }}
              transition={{ type: 'spring', stiffness: 440, damping: 30, mass: 0.7 }}>
              {/* контекст-чип станции: обложка + мини-эквалайзер + выход */}
              <div style={{
                display:'flex', alignItems:'center', gap:9,
                padding:'7px 8px', borderRadius:11,
                background:'rgba(255,255,255,0.04)',
                border:'1px solid rgba(255,255,255,0.045)',
              }}>
                {stationActive.origTrack.coverUrl ? (
                  <div style={{
                    position:'relative', width:26, height:26, borderRadius:7,
                    flexShrink:0, overflow:'hidden', background:'#111116'}}>
                    <div className="cover-art-layer">
                      <img data-cover-image="" src={stationActive.origTrack.coverUrl} style={{
                        width:'100%', height:'100%', objectFit:'cover', display:'block'}}/>
                      <CoverTint/>
                    </div>
                  </div>
                ) : (
                  <div style={{
                    width:26, height:26, borderRadius:7, background:'rgba(255,255,255,0.06)', flexShrink:0,
                    display:'flex', alignItems:'center', justifyContent:'center'}}>
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="rgba(255,255,255,0.4)"
                      strokeWidth="2" strokeLinecap="round">
                      <circle cx="12" cy="12" r="2"/>
                      <path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19.1 4.9a10 10 0 0 1 0 14.2M4.9 19.1a10 10 0 0 1 0-14.2"/>
                    </svg>
                  </div>
                )}
                <div style={{flex:1, minWidth:0}}>
                  <div style={{display:'flex', alignItems:'center', gap:6, marginBottom:1}}>
                    <span style={{fontSize: 'var(--fs-eyebrow)', letterSpacing:'0.13em', textTransform:'uppercase',
                      color:'rgba(255,255,255,0.34)', fontWeight:600}}>
                      {t('station_label')}
                    </span>
                    <span className="st-eq" style={{display:'inline-flex', alignItems:'flex-end', gap:1.5, height:7}}>
                      <i/><i/><i/>
                    </span>
                  </div>
                  <div style={{
                    fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.78)', fontWeight:500,
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
                  }}>{stationActive.origTrack.title}</div>
                </div>
                {!libraryBelow && <QueueToggle compact buttonRef={queueToggleRef} hasEntries={queueHasEntries} onClick={toggleQueue} t={t}/>}
                <div onClick={handleExitStation} role="button" aria-label={t('station_exit')} style={{
                  width:26, height:26, borderRadius:8, flexShrink:0,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  color:'rgba(255,255,255,0.32)', cursor:'pointer',
                  transition:'background 0.15s, color 0.15s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.07)'; e.currentTarget.style.color='rgba(255,255,255,0.75)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background='transparent'; e.currentTarget.style.color='rgba(255,255,255,0.32)'; }}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="2.4" strokeLinecap="round">
                    <line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/>
                  </svg>
                </div>
              </div>
            </motion.div>
          ) : playlistActive ? (
            <motion.div key="playlist-chip"
              className="player-library-context"
              initial={{ opacity: 0, y: -10, scale: 0.97 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              data-motion-spatial=""
              exit={{ opacity: 0, y: -8, scale: 0.98, transition: { duration: 0.14, ease: [0.22, 1, 0.36, 1] } }}
              transition={{ type: 'spring', stiffness: 440, damping: 30, mass: 0.7 }}>
              {/* контекст-чип плейлиста: обложка + счётчик + выход/редактор */}
              <div style={{
                display:'flex', alignItems:'center', gap:9,
                padding:'7px 8px', borderRadius:11,
                background:'rgba(255,255,255,0.04)',
                border:'1px solid rgba(255,255,255,0.045)',
              }}>
                {playlistActive.playlist.coverUrl ? (
                  <div style={{
                    position:'relative', width:26, height:26, borderRadius:7,
                    flexShrink:0, overflow:'hidden', background:'#111116'}}>
                    <div className="cover-art-layer">
                      <img data-cover-image="" src={playlistActive.playlist.coverUrl} style={{
                        width:'100%', height:'100%', objectFit:'cover', display:'block'}}/>
                      <CoverTint/>
                    </div>
                  </div>
                ) : (
                  <div style={{
                    width:26, height:26, borderRadius:7, background:'rgba(255,255,255,0.06)', flexShrink:0,
                    display:'flex', alignItems:'center', justifyContent:'center'}}>
                    <img src="../assets/note.png" style={{width:11, height:11, filter:'brightness(0) invert(1)', opacity:0.35}}/>
                  </div>
                )}
                <div style={{flex:1, minWidth:0}}>
                  {/* капс «ПЛЕЙЛИСТ» убран: он только повторял то, что уже
                      сказано названием, и занимал целую строку. сверху —
                      название, под ним мета: счётчик треков и суммарная
                      длительность списка H:MM:SS (tabular-nums, иначе цифры
                      разъезжаются при пересчёте) */}
                  <div style={{
                    fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.78)', fontWeight:500,
                    overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap',
                  }}>{playlistActive.playlist.title}</div>
                  <div style={{
                    display:'flex', alignItems:'center', gap:5, marginTop:1,
                    fontSize: 'var(--fs-eyebrow)', color:'rgba(255,255,255,0.24)',
                    fontVariantNumeric:'tabular-nums', whiteSpace:'nowrap',
                  }}>
                    <span>{playlistActive.tracks.length}</span>
                    {plTotalDur > 0 && (<>
                      <span style={{opacity:0.5}}>·</span>
                      <span>{fmtHMS(plTotalDur)}</span>
                    </>)}
                  </div>
                </div>
                {!libraryBelow && <QueueToggle compact buttonRef={queueToggleRef} hasEntries={queueHasEntries} onClick={toggleQueue} t={t}/>}
                <ShuffleBtn variant="icon" on={shuffle}
                  onClick={() => handleShuffleToggle(playlistActive.tracks)}
                  disabled={!playlistActive.tracks.length}/>
                {playlistActive.playlist.isOwn && (
                  <div onClick={() => handleOpenPlEditor(playlistActive.playlist, 'player')}
                    role="button" aria-label={t('pl_edit')} style={{
                    width:26, height:26, borderRadius:8, flexShrink:0,
                    display:'flex', alignItems:'center', justifyContent:'center',
                    color:'rgba(255,255,255,0.32)', cursor:'pointer',
                    transition:'background 0.15s, color 0.15s',
                  }}
                    onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.07)'; e.currentTarget.style.color='rgba(255,255,255,0.75)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background='transparent'; e.currentTarget.style.color='rgba(255,255,255,0.32)'; }}>
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 3a2.85 2.85 0 1 1 4 4L7.5 20.5 2 22l1.5-5.5z"/>
                    </svg>
                  </div>
                )}
                <div onClick={handleExitPlaylist} role="button" aria-label={t('back')} style={{
                  width:26, height:26, borderRadius:8, flexShrink:0,
                  display:'flex', alignItems:'center', justifyContent:'center',
                  color:'rgba(255,255,255,0.32)', cursor:'pointer',
                  transition:'background 0.15s, color 0.15s',
                }}
                  onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.07)'; e.currentTarget.style.color='rgba(255,255,255,0.75)'; }}
                  onMouseLeave={e => { e.currentTarget.style.background='transparent'; e.currentTarget.style.color='rgba(255,255,255,0.32)'; }}>
                  <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                    strokeWidth="2.4" strokeLinecap="round">
                    <line x1="5" y1="5" x2="19" y2="19"/><line x1="19" y1="5" x2="5" y2="19"/>
                  </svg>
                </div>
              </div>
            </motion.div>
          ) : !libraryBelow ? (
            <motion.div key="lib-search" className="player-library-toolbar"
              initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
              transition={{ duration: 0.16 }}>
              <div className="player-library-tools">
                <div className="player-library-search" data-has-query={!!search || undefined}>
                  <svg aria-hidden="true" width="12" height="12" fill="none" stroke="currentColor" strokeWidth="2.2"
                    viewBox="0 0 24 24">
                    <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                  </svg>
                  <input
                    ref={libSearchRef}
                    aria-label={t('search_ph')}
                    value={search}
                    onChange={e=>setSearch(e.target.value)}
                    placeholder={t('search_hinted')}/>
                  {search && (
                    <button type="button" aria-label={t('player_clear_search')} onClick={() => {
                      setSearch('');
                      libSearchRef.current?.focus();
                    }}><MotionIcon name="player/search-clear" size={14}/></button>
                  )}
                </div>
                <QueueToggle buttonRef={queueToggleRef} hasEntries={queueHasEntries} onClick={toggleQueue} t={t}/>
                {legacyPlayer && <ShuffleBtn variant="icon" field h={34} on={shuffle} onClick={() => handleShuffleToggle(activeQueueList())}/>}
              </div>
            </motion.div>
          ) : null}
          </AnimatePresence>
          <VirtualTrackList
            horizontal={libraryBelow}
            items={stationActive ? stationActive.tracks : playlistActive ? playlistActive.tracks : activeList}
            pinned={pinnedTrack}
            revealKey={deferredSearch}
            activeId={stationActive || playlistActive ? (scPlayingTrack ? scPlayingTrack.id : null) : activeListPlayingId}
            loadingId={loadingTrackId}
            errorId={errorTrackId}
            onClickItem={libClickStable}
            scrollToActive={libScrollTrigger}
            scrollTargetId={libScrollTargetId}
            onContextMenuItem={libCtxStable}
          />
          </div>
          <PlaybackQueue active={queueOpen}
            {...queueDisplayRef.current}
            current={track !== BLANK_TRACK ? track : null} isPlaying={isPlaying} isLoading={loadingTrackId != null}
            currentMeter={<AudioMeter audioRef={audioRef} playing={queueOpen && playerVisible && isPlaying}
              trackId={queueTrackKey(track)} reduced={reduced} bands={QUEUE_METER_BANDS} className="queue-level-bars"/>}
            motionEnabled={playerVisible && !libCollapsed && !lyricsInSidebar && !fxOpen} reduced={reduced}
            autoplay={!partyActive && queuePanelSource === 'sc' ? !!settings.queueAutoplay : undefined}
            onToggleAutoplay={() => setSettings(previous => ({ ...previous, queueAutoplay:!previous.queueAutoplay }))}
            repeatOne={repeat === 'one'} roomQueue={roomQueue} onBack={toggleQueue} backRef={queueBackRef}
            onPlay={partyActive ? item => partyClientRef.current?.playQueue(item) : playQueuedTrack}
            onPlaySource={playSourceTrack} onMoveSource={movePlaybackSourceTrack}
            onMove={partyActive
              ? partyState.room.queueEnabled ? (item, target, offset) => partyClientRef.current?.moveQueue(item, target, offset) : undefined
              : (entry, _, offset) => updateQueuedTracks(moveQueuedTrack(queuedTracksRef.current, entry, offset))}
            onRemove={partyActive ? item => partyClientRef.current?.removeSuggestion(item.id) : removeQueuedTrack}
            onClear={partyActive
              ? !partyLocked && partyState.room.queueEnabled ? () => partyClientRef.current?.clearQueue() : undefined
              : clearPlaybackQueue}
            t={t} instant={queueInstant}/>
          </div>
          <div className="lyrics-lines-host" ref={sidebarLyricsSlotRef}/>
          <LyricsPanel open={lyricsInPlayer || lyricsInSidebar && !libCollapsed}
            inline={inlineLyrics} placementRef={inlineLyrics ? playerLyricsSlotRef : sidebarLyricsSlotRef} lyricsMotionRef={lyricsMotionRef}
            inPlayer={view === 'player' && playerVisible} state={lyricsView} lyricLine={lyricLine}
            fullscreenRequest={lyricsFullscreenRequest}
            presentation={settings.lyricsPresentation}
            onOpenExternalFullscreen={externalOpen.lyrics && !lyricsOpen
              ? () => externalLive.current?.actions.lyrics.fullscreen() : undefined}
            audioRef={audioRef}
            playerInfoRef={playerInfoRef} fullPlayerCover={fullPlayerCover}
            onSeek={handleLyricsSeek} onRetry={handleLyricsRefresh}
            onRefresh={handleLyricsRefresh}
            sources={settings.lyricsSources}
            query={lyricsQuery} pinned={lyricsPinned}
            onPickSource={handleLyricsPickSource}
            onFindLyrics={handleLyricsFind} onUnpin={handleLyricsUnpin} track={track}
            isPlaying={isPlaying} coverInstant={!!(hero || reverseHero)}
            coverVisible={playerVisible && !((hero && !heroExiting) || reverseHero)}
            onCoverReady={handleArtReady} artEntranceRef={artEntranceRef} entryHero={hero}
            exitHero={view === 'home' ? reverseHero : null} coverTrack={playerDisplayTrack}
            onEntryCoverFlightStart={handleEntryCoverFlightStart}
            onEntryCoverFlightComplete={handleEntryCoverFlightComplete}
            onExitCoverFlightComplete={handleExitCoverFlightComplete}/>
          <FxPanel open={fxOpen} inPlayer={playerVisible} settings={settings} partyActive={partyActive}
            onChange={changeFx} onOpenCrossfade={openCrossfadeSettings}/>
          </PlayerLibraryShell>
          <PlayerSidebarResizer enabled={!legacyPlayer && !libraryBelow && !sidebarCollapsed && playerVisible} compact={compactSidebars}
            onReset={() => setSettings(s => s.playerLibraryWidth == null ? s : { ...s, playerLibraryWidth:null })}
            side={librarySide} reduced={reduced} label={t('player_resize_library')}
            onResize={width => setSettings(s => s.playerLibraryWidth === width ? s : { ...s, playerLibraryWidth:width })}
            onCollapse={instant => {
              setPartyInstant(instant);
              setLibCollapsed(true);
              setFxOpen(false);
              document.getElementById('player-library-toggle')?.focus({ preventScroll:true });
            }}/>
        </div>
        {legacyPlayer && !fullPlayerCover && (
          <div className="player-classic-volume" data-motion-spatial="">
            <PlaybackVolume vertical volume={volume} onChange={handleVolumeCommit} onLiveChange={handleVolumeLive} label={t('player_volume')}/>
          </div>
        )}
          </PartyPlayerLayout>
        )}

        <SettingsView settings={settings} onSettings={setSettings}
          onOpenWebsite={() => window.electronAPI.openWebsite().catch(() => showToast(t('website_error')))}
          onOpenRepository={() => window.electronAPI.openRepository().catch(() => showToast(t('repository_error')))} visible={view==='settings'} onScanTracks={handleScanTracks} onClearFolder={handleClearFolder} onClearCoversCache={handleClearCoversCache} onClearLikesCache={handleClearLikesCache} appAccent={appAccent} coverAccent={accentRGB} winAccent={winAccent} appUpdate={appUpdate} scAuth={settings.soundcloudAuth||null} scSessionExpired={scError === 'expired'} scLogin={scLogin} onScLogin={handleScLogin} onScLogout={handleScLogout} sec={settingsSec} setSec={setSettingsSec} discordStatus={discordStatus} crossfadeFocus={crossfadeFocus} acrylicFocus={acrylicFocus} currentTrack={track}/>
        <ListeningHistory visible={view==='history'} entries={listeningHistory} localTracks={tracks} cloudTracks={scTracks} auth={auth}
          coverRevision={coversGenerationRef.current}
          currentKey={hasTrack ? historyTrackKey(track, scPlayingTrack ? 'sc' : 'local') : null} isPlaying={isPlaying}
          loadingId={historyLoadingId || listeningHistory.find(entry => entry.source==='sc' && String(entry.track.id)===String(loadingTrackId))?.id}
          errorId={historyErrorId || listeningHistory.find(entry => entry.source==='sc' && String(entry.track.id)===String(errorTrackId))?.id}
          onPlay={handleHistoryPlay} onClear={()=>setSettings(s=>({ ...s, listeningHistory:[] }))}
          locale={lang==='en' ? 'en-US' : 'ru-RU'}
          labels={{ title:t('history_title'), subtitle:t('history_subtitle'), count:t('history_count'), clear:t('history_clear'),
            confirmClear:t('history_confirm_clear'), cancel:t('cancel'), empty:t('history_empty'), emptyHint:t('history_empty_hint'),
            local:t('history_local'), unavailable:t('history_unavailable'), today:t('history_today'), yesterday:t('history_yesterday'),
            playError:t('history_play_error'), play:t('playback_play'), untitled:t('track_untitled'),
            recent:t('history_recent_tracks') }}/>
        <PlaylistsView visible={view==='playlists'} scAuth={settings.soundcloudAuth||null}
          playlists={playlists} loading={playlistsLoading} error={playlistsError} creating={creatingPlaylist}
          onOpen={handleOpenPlaylist} onEdit={pl => handleOpenPlEditor(pl, 'playlists')}
          onCreate={handleCreatePlaylist}
          onRetry={() => loadPlaylists(settings.soundcloudAuth, true)}
          onLogin={() => { setSettingsSec('account'); handleNav('settings'); }}/>
        <PlaylistEditor ref={plEditorRef} visible={view==='playlistEditor' && !!editingPlaylist}
          playlist={editingPlaylist?.playlist} scAuth={settings.soundcloudAuth||null}
          onClose={handleClosePlEditor} onUpdated={handlePlaylistUpdated} onDelete={handleDeletePlaylist}
          fallbackTracks={scTracks} onPlayTrack={(tr, list, origin) => {
            rememberScQueue(list, origin);
            handleScTrackClick(tr, -1);
          }}
          playingTrackId={scPlayingTrack?.id ?? null}
          loadingTrackId={loadingTrackId} errorTrackId={errorTrackId}/>
        <SearchView ref={searchViewRef} visible={view==='search'} scAuth={settings.soundcloudAuth||null} onTrackMenu={libCtxStable}
          likedIds={likedIds} onLike={handleLike}
          onPlayTrack={(track, list, query) => {
            rememberScQueue(list, { kind:'search', key:query });
            handleScTrackClick(track, -1);
          }}
          onSelectTrack={(track, list, query) => {
            rememberScQueue(list, { kind:'search', key:query });
            openSearchTrack(track);
          }}
          onResultsLoaded={handleSearchResultsLoaded}
          onArtistClick={handleOpenArtist}
          loadingTrackId={loadingTrackId} errorTrackId={errorTrackId}
          hideDividers={HIDE_DIVIDERS}
          heroId={hero && entryCoverFlightStarted && !heroExiting ? hero.track.id : null}
          glowOff={settings.accentMode==='off' || settings.ambientGlow === false}
          onLogin={() => { setSettingsSec('account'); handleNav('settings'); }}/>
        <ArtistView ref={artistPlaybackViewRef} artist={artistView} visible={view==='artist'} onClose={handleCloseArtist} scAuth={settings.soundcloudAuth||null} artistCacheRef={artistCacheRef} onTrackMenu={libCtxStable}
          hideDividers={HIDE_DIVIDERS} glowOff={settings.accentMode==='off' || settings.ambientGlow === false}
          likedIds={likedIds} onLike={handleLike}
          onPlayTrack={(track, list, origin) => {
            rememberScQueue(list, origin);
            handleScTrackClick(track, -1);
          }}
          onSelectTrack={(track, list, origin) => {
            rememberScQueue(list, origin);
            handleScTrackClick(track, -1);
            setHomeVisible(false); setPlayerVisible(true); setView('player'); setNavActive('library');
          }}
          onTracksAppended={handleSearchResultsLoaded}
          onLogin={() => { setSettingsSec('account'); handleNav('settings'); }}
          loadingTrackId={loadingTrackId} errorTrackId={errorTrackId}
          onFollow={handleFollow}/>

        <AnimatePresence>
          {toast && !toastExiting && (
            <motion.div data-motion-spatial=""
              key="toast"
              initial={{ opacity: 0, y: 8 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0, y: 5 }}
              transition={{ type:'spring', stiffness: 420, damping: 32, mass: 0.7 }}
              style={{
                /* сверху, вплотную под тайтлбар: раньше висел снизу и накрывал
                   низ плеера. центральный блок плеера центрирован по вертикали,
                   поэтому под тайтлбаром пусто — оттуда и держим. координата от
                   --titlebar-h, не хардкод */
                position:'absolute', bottom:26, left:'50%',
                translate:'-50% 0',
                display:'flex', alignItems:'center', gap:8,
                background:'var(--popup-background)',
                border:'1px solid var(--popup-border, rgba(255,255,255,0.055))',
                borderRadius:11, padding:'7px 13px',
                boxShadow:'0 16px 44px rgba(0,0,0,0.6), 0 2px 8px rgba(0,0,0,0.32)',
                fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.72)',
                pointerEvents:'none', zIndex:9999,
                maxWidth:'min(440px, calc(100vw - 48px))', lineHeight:1.4,
              }}>
              {/* единственное пятно цвета — точка акцента: идентичность тоста
                  без заливки/рамки цветом. следовал за --accent, поэтому
                  переключается вместе с темой */}
              <span style={{
                width:5, height:5, borderRadius:'50%', flexShrink:0,
                background:'var(--accent)',
                boxShadow:'0 0 8px rgba(var(--accent-rgb),0.6)',
              }}/>
              <span style={{minWidth:0}}>{toast}</span>
            </motion.div>
          )}
        </AnimatePresence>

        <AnimatePresence>
          {trackMenu && (
            <TrackContextMenu key="ctxmenu" menu={trackMenu}
              onClose={() => {
                setTrackMenu(null);
                if (trackMenu.focusFrom?.isConnected) trackMenu.focusFrom.focus({ preventScroll:true });
              }}
              onQueueTrack={queueTrackKey(trackMenu.track) ? addQueuedTrack : null}
              onCopyLink={handleCopyTrackLink}
              onStartStation={handleStartStation}
              onDownload={handleOpenDownload}
              canAddPl={!!settings.soundcloudAuth && !trackMenu.track.path && trackMenu.track.id != null}
              playlists={playlists} playlistsLoading={playlistsLoading}
              onEnsurePlaylists={ensurePlaylists}
              plMembers={plMembers}
              onEnsureMembers={ensurePlaylistMembers}
              onToggleInPlaylist={handleToggleInPlaylist}
              onCreateWithTrack={handleCreatePlaylistWithTrack}/>
          )}
        </AnimatePresence>

        <DownloadDialog track={dlTrack} scAuth={settings.soundcloudAuth}
          dir={settings.downloadsFolder}
          onPickDir={handlePickDlDir}
          onClose={() => setDlTrack(null)}
          onSaved={handleDlSaved}/>

        {showWhatsNew && <WhatsNewDialog version={appUpdate.currentVersion}
          notes={showAcrylic ? t('update_acrylic_notes') : showStudioV2 ? t('update_studio_v2')
            : hasInstalledReleaseNotes && typeof releaseNotes.notes === 'string' ? releaseNotes.notes : ''}
          onDismiss={() => dismissWhatsNew()}
          onTry={showAcrylic || showStudioV2 ? () => dismissWhatsNew(true) : undefined}
          tryLabel={t(showAcrylic ? 'update_try_acrylic' : 'update_try_studio_v2')}/>}
        {showUpdateDialog && (
          <AppUpdateDialog version={appUpdate.availableVersion} status={appUpdate.status}
            onInstall={appUpdate.install} onDismiss={() => setDismissedUpdateVersion(appUpdate.availableVersion)}/>
        )}

      </div>
    </div>
    </LangContext.Provider>
    </TrackArtworkContext.Provider>
  );
}


export default App

// hmr-probe-test-1
