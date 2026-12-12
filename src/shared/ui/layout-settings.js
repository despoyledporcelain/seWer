/* ── что можно спрятать в интерфейсе ──────────────────────────────────────────
   Оформление → «Элементы интерфейса». Один объект вместо отдельных полей
   настроек: все ключи читаются одним смыслом («этот кусок скрыт»), и
   «вернуть всё» получается одной записью. */
const UI_HIDDEN_NONE = { miniPlayer:false, history:false, playlists:false, party:false };
const uiHiddenOf = s => ({
  miniPlayer:s?.uiHidden?.miniPlayer === true,
  history:s?.uiHidden?.history === true,
  playlists:s?.uiHidden?.playlists === true,
  party:s?.uiHidden?.party === true,
});
const playerLayoutOf = settings => settings.playerLayout === 'v1' ? 'v1' : 'v2';
const fxPlacementOf = settings => settings.fxPlacement === 'window' ? 'window' : 'sidebar';

/* Разделители между пунктами и треками: тумблер «Отключить разделители»
   удалён по просьбе, поведение осталось включённым (разделителей нет).

   Именно константа, а не чтение настройки: ключ `hideDividers` остался бы в
   `%APPDATA%\sewer-tauri\settings.json` у всех, кто успел его получить, и
   `...saved` в загрузке настроек вернул бы `false` — разделители появились бы
   сами. Единственное место, где это можно перевернуть обратно. */
const HIDE_DIVIDERS = true;

export { UI_HIDDEN_NONE, uiHiddenOf, playerLayoutOf, fxPlacementOf, HIDE_DIVIDERS }
