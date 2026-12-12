import React, { useState, useRef, useMemo, useEffect, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { AnimatePresence, motion } from 'framer-motion'
import { useLang } from '../../shared/i18n/language.js'
import { cleanTrackMeta } from '../../soundcloud/track-titles.js'
import { fileNameFor } from './file-name.js'
import { CoverTint } from '../../shared/tracks/album-art.jsx'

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

export { DownloadDialog }
