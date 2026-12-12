const LOGIN_ERRORS = {
  site_cert: 'sc_err_cert',
  site_blocked: 'sc_err_blocked',
  site_unreachable: 'sc_err_offline',
  site_timeout: 'sc_err_offline',
  login_interrupted: 'sc_err_closed',
  login_closed: 'sc_err_closed',
  login_timeout: 'sc_err_timeout',
  window_failed: 'sc_err_window',
  proxy_invalid: 'sc_err_proxy',
};

export function soundCloudLikesError(code) {
  return code === 401 || code === '401' ? 'expired' : 'unavailable';
}

export async function authenticateSoundCloud(api, expiredToken) {
  try {
    const creds = await api.scLogin(null, expiredToken);
    if (creds?.error || !creds?.token || !creds?.clientId) {
      return { error: Object.hasOwn(LOGIN_ERRORS, creds?.error) ? LOGIN_ERRORS[creds.error] : 'conn_error' };
    }
    if (creds.token === expiredToken) return { error: 'profile_error' };
    const result = await api.scFetch('https://api-v2.soundcloud.com/me', creds.token, creds.clientId);
    const profile = result?.data;
    if (!profile?.id) return { error: 'profile_error' };
    return { auth: { ...creds, userId: profile.id, username: profile.username, avatarUrl: profile.avatar_url || null } };
  } catch {
    return { error: 'conn_error' };
  }
}
