function lyricOpeningWordRect(line) {
  if (!line?.isConnected) return null;
  const doc = line.ownerDocument;
  const walker = doc.createTreeWalker(line, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const word = /\S+/.exec(node.data);
    if (!word) continue;
    const range = doc.createRange();
    range.setStart(node, word.index);
    range.setEnd(node, word.index + word[0].length);
    return range.getClientRects()[0] || null;
  }
  return null;
}

function lyricsMetadataAnchor(container) {
  if (!container) return null;
  return ['artist', 'title'].map(label => {
    const element = container.querySelector(`[data-lyrics-meta-anchor="${label}"]`);
    const rect = element?.getBoundingClientRect();
    const word = lyricOpeningWordRect(element);
    if (!rect?.width || !word?.height) return null;
    return { element, x:word.left, y:word.top + word.height / 2, height:word.height,
      origin:`${word.left - rect.left}px ${word.top + word.height / 2 - rect.top}px` };
  });
}

function lyricsFlightSource(list, line, lines) {
  if (!list) return null;
  const rect = list.getBoundingClientRect();
  const width = list.offsetWidth || parseFloat(list.style.width);
  if (!rect.width || !rect.height || !width) return null;
  const scale = rect.width / width;
  const style = getComputedStyle(list);
  const top = rect.top + (parseFloat(style.getPropertyValue('--lyrics-edge-top')) || 0) * scale;
  const bottom = rect.bottom - (parseFloat(style.getPropertyValue('--lyrics-edge-bottom')) || 0) * scale;
  let word = lyricOpeningWordRect(line);
  if (!word || word.top >= bottom || word.bottom <= top) {
    const center = (top + bottom) / 2;
    let distance = Infinity;
    line = null;
    for (const candidate of lines) {
      if (!candidate) continue;
      const bounds = candidate.getBoundingClientRect();
      if (bounds.top >= bottom || bounds.bottom <= top) continue;
      const offset = Math.abs(bounds.top + bounds.height / 2 - center);
      if (offset < distance) {
        line = candidate;
        distance = offset;
      }
    }
    word = lyricOpeningWordRect(line);
  }
  const font = line ? parseFloat(getComputedStyle(line).fontSize) : 0;
  const layer = list.cloneNode(true);
  layer.setAttribute('aria-hidden', 'true');
  layer.classList?.add('lyrics-flight-layer');
  Object.assign(layer.style, {
    position:'fixed', left:`${rect.left}px`, top:`${rect.top}px`, right:'auto', bottom:'auto',
    width:`${width}px`, height:`${list.offsetHeight || parseFloat(list.style.height) || rect.height / scale}px`,
    padding:style.padding, fontFamily:style.fontFamily, visibility:'visible',
  });
  // The moving copy lives outside the panel's container queries.
  const row = line || lines.find(Boolean);
  if (row) {
    const metrics = getComputedStyle(row);
    layer.style.setProperty('--lyrics-flight-font', metrics.fontSize);
    layer.style.setProperty('--lyrics-flight-leading', metrics.lineHeight);
  }
  // Hold visible highlights at the sampled frame if the playback line just changed.
  const viewTop = list.scrollTop, viewBottom = viewTop + list.clientHeight;
  for (let i = 0; i < (layer.children?.length || 0); i++) {
    const row = lines[i];
    if (!row || row.offsetTop + row.offsetHeight <= viewTop || row.offsetTop >= viewBottom) continue;
    const { color, opacity, translate, textShadow } = getComputedStyle(row);
    Object.assign(layer.children[i].style, { color, opacity, translate, textShadow });
  }
  for (const edge of ['top', 'bottom', 'feather']) {
    const property = `--lyrics-edge-${edge}`;
    layer.style.setProperty(property, style.getPropertyValue(property));
  }
  return { layer, rect, scale, line, word, scrollTop:list.scrollTop, font, opacity:Number(style.opacity ?? 1),
    clip:style.clipPath === 'none' ? null : style.clipPath };
}

export { lyricOpeningWordRect, lyricsMetadataAnchor, lyricsFlightSource }
