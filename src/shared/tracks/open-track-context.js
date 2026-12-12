function openTrackContext(event, track, onContextMenu) {
  if (!onContextMenu) return;
  event.preventDefault();
  event.stopPropagation();
  const anchor = event.currentTarget.getBoundingClientRect();
  const keyboard = event.button !== 2;
  onContextMenu(track, keyboard ? anchor.left + 8 : event.clientX, keyboard ? anchor.bottom : event.clientY, keyboard);
}

export { openTrackContext }
