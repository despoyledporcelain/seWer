import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { runInNewContext } from 'node:vm';
import { authenticateSoundCloud, soundCloudLikesError } from '../src/soundcloud/soundcloud-login.js';
import { findNode, hookHarness } from './motion-harness.mjs';

test('an expired library session opens sign-in and verifies the replacement credentials', async () => {
  const calls = [];
  const api = {
    async scLogin(...args) { calls.push(args); return { token: 'fresh', clientId: 'client' }; },
    async scFetch(...args) { calls.push(args); return { data: { id: 123, username: 'listener' } }; },
  };

  assert.deepEqual(await authenticateSoundCloud(api, 'expired'), {
    auth: { token: 'fresh', clientId: 'client', userId: 123, username: 'listener', avatarUrl: null },
  });
  assert.deepEqual(calls, [[null, 'expired'], ['https://api-v2.soundcloud.com/me', 'fresh', 'client']]);
});

test('cancelled or stale sign-in never replaces the saved session', async () => {
  let profilesFetched = 0;
  const api = {
    scLogin: async () => ({ error: 'login_closed' }),
    scFetch: async () => { profilesFetched++; },
  };
  assert.deepEqual(await authenticateSoundCloud(api, 'expired'), { error: 'sc_err_closed' });
  api.scLogin = async () => ({ token: 'expired', clientId: 'client' });
  assert.deepEqual(await authenticateSoundCloud(api, 'expired'), { error: 'profile_error' });
  assert.equal(profilesFetched, 0);
});

test('the login window clears old SoundCloud token storage once and leaves a replacement intact', () => {
  const native = readFileSync(new URL('../src-tauri/src/soundcloud.rs', import.meta.url), 'utf8');
  const script = /const RESET_LOGIN_STORAGE_JS: &str = r#"([\s\S]*?)"#;/.exec(native)[1];
  function storage(entries) {
    return Object.assign({
      getItem(key) { return this[key]; },
      removeItem(key) { delete this[key]; },
      setItem(key, value) { this[key] = value; },
    }, entries);
  }
  const localStorage = storage({ oauth_token: 'expired', preference: 'kept' });
  const sessionStorage = storage({ accessToken: 'expired' });
  const location = { origin: 'https://example.org' };
  const context = { location, localStorage, sessionStorage };
  runInNewContext(script, context);
  assert.equal(localStorage.oauth_token, 'expired');

  location.origin = 'https://soundcloud.com';
  runInNewContext(script, context);
  assert.equal(localStorage.oauth_token, undefined);
  assert.equal(sessionStorage.accessToken, undefined);
  assert.equal(localStorage.preference, 'kept');

  localStorage.oauth_token = 'fresh';
  runInNewContext(script, context);
  assert.equal(localStorage.oauth_token, 'fresh');
});

test('a token captured before sign-in cannot hide a new token in SoundCloud storage', () => {
  const native = readFileSync(new URL('../src-tauri/src/soundcloud.rs', import.meta.url), 'utf8');
  const script = /const PROBE_JS: &str = r#"([\s\S]*?)"#;/.exec(native)[1];
  const expired = '2-1234-567890-expiredtoken';
  const fresh = '2-1234-567890-freshtoken';
  const result = JSON.parse(runInNewContext(script, {
    window: { __sewerToken: expired },
    localStorage: { length: 1, key: () => 'oauth_token', getItem: () => fresh },
    sessionStorage: { length: 0 },
  }));
  assert.equal(result.token, expired);
  assert.equal(result.storageToken, fresh);
});

test('the notice sends HTTP 401 to sign-in and connection errors to library retry', () => {
  const source = readFileSync(new URL('../src/app.jsx', import.meta.url), 'utf8');
  const components = source.slice(source.indexOf('function SoundCloudLoginButton('), source.indexOf('/* Степпер числовой настройки.'));
  const harness = hookHarness(`${components}\nmodule.exports = { SoundCloudLikesNotice, SoundCloudLoginButton };`, {}, {
    useLang: () => key => key, SoundCloudIcon: () => null,
  });
  const { SoundCloudLikesNotice, SoundCloudLoginButton } = harness.exports;
  const calls = [];
  const props = { login: { pending: false }, onLogin: () => calls.push('login'), onRetry: () => calls.push('retry') };
  const expired = harness.render(SoundCloudLikesNotice, { ...props, error: soundCloudLikesError(401) });
  const signIn = findNode(expired, node => node.type === SoundCloudLoginButton);
  assert.equal(signIn.props.again, true);
  signIn.props.onClick();

  const unavailable = harness.render(SoundCloudLikesNotice, { ...props, error: soundCloudLikesError(503) });
  findNode(unavailable, node => node.type === 'button').props.onClick();
  assert.deepEqual(calls, ['login', 'retry']);
  assert.equal(harness.render(SoundCloudLoginButton, { pending: true }).props.disabled, true);
});
