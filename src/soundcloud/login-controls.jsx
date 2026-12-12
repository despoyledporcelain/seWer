import React from 'react'
import { useLang } from '../shared/i18n/language.js'
import { SoundCloudIcon } from './icons.jsx'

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

export { SoundCloudLoginButton, SoundCloudLikesNotice }
