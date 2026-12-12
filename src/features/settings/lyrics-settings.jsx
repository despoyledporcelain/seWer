import React, { useMemo } from 'react'
import { useLang } from '../../shared/i18n/language.js'
import { Row, SN, Card, MiniSlider, Badge } from './settings-controls.jsx'
import { Segmented, Switch } from '../../shared/ui/choice-controls.jsx'
import { cleanLyricsSources, LYRICS_SOURCES, LYRICS_SOURCE_IDS } from '../lyrics/lyrics-sources.js'
import { HIDE_DIVIDERS } from '../../shared/ui/layout-settings.js'
import { LyricWords } from '../../shared/tracks/lyric-words.jsx'
import { DEFAULT_LYRICS_PRESENTATION, LYRICS_EFFECTS, LYRICS_SIZE } from '../lyrics/lyrics-presentation.js'
import { prepareLyricWords } from '../lyrics/lyrics-words.js'
import { Disclosure } from '../../shared/ui/disclosure.jsx'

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

export { LyricsPlacementRow, LyricsSettings }
