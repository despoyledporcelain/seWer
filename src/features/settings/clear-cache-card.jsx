import React, { useState } from 'react'
import { useLang } from '../../shared/i18n/language.js'
import { Row, Btn, Card } from './settings-controls.jsx'
import { useReducedMotion } from '../../shared/motion/use-motion-preference.js'
import { Disclosure, DisclosureLayout } from '../../shared/ui/disclosure.jsx'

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

export { ClearCacheCard }
