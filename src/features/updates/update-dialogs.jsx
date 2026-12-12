import React, { useId, useLayoutEffect, useRef } from 'react'
import { useLang } from '../../shared/i18n/language.js'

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

export { AppUpdateDialog, WhatsNewDialog }
