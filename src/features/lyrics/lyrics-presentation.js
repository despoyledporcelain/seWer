export const LYRICS_EFFECTS = ['plain', 'glow', 'lift'];
export const LYRICS_SIZE = { min:85, max:130, step:5 };

export function cleanLyricsPresentation(value) {
  const { min, max, step } = LYRICS_SIZE;
  const size = Number.isFinite(value?.size) ? Math.round(value.size / step) * step : 100;
  return {
    effect:LYRICS_EFFECTS.includes(value?.effect) ? value.effect : 'glow',
    align:value?.align === 'center' ? 'center' : 'start',
    sync:value?.sync === 'line' ? 'line' : 'word',
    size:Math.max(min, Math.min(max, size)),
    follow:value?.follow !== false,
    shortcut:value?.shortcut !== false,
  };
}

export const DEFAULT_LYRICS_PRESENTATION = cleanLyricsPresentation();

export function isLyricsFullscreenShortcut(event) {
  return !event.defaultPrevented && !event.repeat && !event.isComposing
    && !event.ctrlKey && !event.altKey && !event.shiftKey && !event.metaKey
    && (event.code === 'KeyF' || /^[fа]$/i.test(event.key))
    && !event.target?.closest?.('input, textarea, select, [role="textbox"], [contenteditable]:not([contenteditable="false"])');
}
