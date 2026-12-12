import { clampNum } from '../shared/numbers.js'
import { updateSpatialSettings } from './spatial-audio.js'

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

export { EQ_BANDS, EQ_FLAT, EQ_GAIN_MAX, EQ_PRESETS, SPEED_MIN, SPEED_MAX, PITCH_MAX, applyFxChange }
