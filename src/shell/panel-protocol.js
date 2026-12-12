const EXTERNAL_PANEL_CHANNEL = 'sewer-external-panels';

function isPlayerPanelsShortcut(event) {
  return event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey && !event.isComposing
    && (event.code === 'KeyS' || /^[sы]$/i.test(event.key));
}

export { EXTERNAL_PANEL_CHANNEL, isPlayerPanelsShortcut }
