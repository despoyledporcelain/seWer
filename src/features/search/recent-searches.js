/* ── recent searches ─────────────────────────────────────────────────────────
   Живут в localStorage, а не в settings: это не настройка, а личная история
   вкладки, и тащить её в settings.json (который переписывается целиком при
   каждом сохранении) незачем. Ключ читается один раз при монтировании —
   вкладка перерисовывается на каждый кадр лерпа акцента, а список запросов
   за это время не меняется. */
const RECENT_KEY  = 'sewer.search.recent';
const RECENT_MAX  = 6;
function loadRecent() {
  try {
    const raw = JSON.parse(localStorage.getItem(RECENT_KEY) || '[]');
    return Array.isArray(raw) ? raw.filter(x => typeof x === 'string' && x.trim()).slice(0, RECENT_MAX) : [];
  } catch { return []; }
}
function saveRecent(list) {
  try { localStorage.setItem(RECENT_KEY, JSON.stringify(list.slice(0, RECENT_MAX))); } catch {}
}

export { RECENT_MAX, loadRecent, saveRecent }
