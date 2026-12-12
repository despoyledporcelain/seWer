import React, { useSyncExternalStore, useRef, useState, useLayoutEffect, useEffect } from 'react'
import { useLang, useLangCode } from '../../shared/i18n/language.js'
import {
  windowEffectOf, cleanTheme, THEME_PRESETS, THEME_DEFAULT, cleanUserThemes,
  applyThemePreset, MAX_USER_THEMES, themeHueName, newThemeId, randomVividHex,
  randomDeepHex, hexOr, ACCENT_PRESETS, rgbToHex, acrylicTransparencyOf,
  MAX_ACRYLIC_TRANSPARENCY, hyperglassFrostOf, hyperglassTintOf, coverTransparencyOf,
} from '../../shared/theme/theme.js'
import { clampNum } from '../../shared/numbers.js'
import { SPEED_MIN, SPEED_MAX, PITCH_MAX } from '../../playback/effect-settings.js'
import { uiHiddenOf, UI_HIDDEN_NONE, playerLayoutOf } from '../../shared/ui/layout-settings.js'
import { Card, SN, Btn, Row, Stepper, MiniSlider } from './settings-controls.jsx'
import { SoundCloudLoginButton } from '../../soundcloud/login-controls.jsx'
import { Segmented, Switch } from '../../shared/ui/choice-controls.jsx'
import { HappProxyRow } from './happ-proxy-row.jsx'
import { ClearCacheCard } from './clear-cache-card.jsx'
import { CrossfadeControls } from './crossfade-controls.jsx'
import { LyricsSettings, LyricsPlacementRow } from './lyrics-settings.jsx'
import { ThemeTile, ColorPad, ColorField, ThRow } from './theme-controls.jsx'
import { AlbumArt } from '../../shared/tracks/album-art.jsx'
import { stackRoot } from '../../shared/ui/stack-root.js'
import { cleanLyricsSources } from '../lyrics/lyrics-sources.js'
import { useReducedMotion } from '../../shared/motion/use-motion-preference.js'
import { subscribeReducedMotion, appReducedMotionNow, reducedMotionNow, setAppReducedMotion } from '../../shared/motion/motion-preference.js'
import { INTERFACE_FONTS, importInterfaceFont, interfaceFontSize, INTERFACE_FONT_SIZE } from '../../shared/theme/interface-font.js'
import { Disclosure, DisclosureLayout } from '../../shared/ui/disclosure.jsx'
import { isFineHover } from '../../shared/motion/motion-lifecycle.js'
import { AboutEmblem } from './about-emblem.jsx'
import { ReleaseHistory } from '../updates/release-history.jsx'
import { SettingsNavIcon } from './settings-nav-icon.jsx'
import MotionIcon from '../../shared/ui/motion-icon.jsx'
import { crossfadeSettings } from '../../playback/crossfade.js'

/* ── SettingsView ─────────────────────────────────────────────────────────── */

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

export { SettingsView }
