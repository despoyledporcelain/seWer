import React, { useState, useRef, useEffect } from 'react'
import { useLang } from '../../shared/i18n/language.js'
import { Row, Btn } from './settings-controls.jsx'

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

export { HappProxyRow }
