export function lyricsListFlight(source, target, travelEase) {
  const { rect, word, font } = target;
  const anchor = word?.height > 0 && source.word?.height > 0
    && source.word.bottom > source.rect.top && source.word.top < source.rect.bottom
    && word.bottom > rect.top && word.top < rect.bottom;
  const fontScale = source.font > 0 && font > 0 ? font / source.font : source.scale;
  const scale = anchor ? source.scale * word.height / source.word.height : fontScale;
  const ratio = scale / source.scale;
  const x = anchor ? word.left - source.rect.left - (source.word.left - source.rect.left) * ratio : rect.left - source.rect.left;
  const y = anchor ? word.top - source.rect.top - (source.word.top - source.rect.top) * ratio : rect.top - source.rect.top;
  const incomingX = source.rect.left - rect.left + (rect.left - source.rect.left - x) / ratio;
  const incomingY = source.rect.top - rect.top + (rect.top - source.rect.top - y) / ratio;
  const blend = (start, end) => [
    { opacity:start }, { opacity:start, offset:.62, easing:'ease-in-out' }, { opacity:end },
  ];
  const landedLeft = source.rect.left + x;
  const landedTop = source.rect.top + y;
  const landedRight = landedLeft + source.rect.width * ratio;
  const landedBottom = landedTop + source.rect.height * ratio;
  const crop = [rect.top - landedTop, landedRight - rect.right, landedBottom - rect.bottom, rect.left - landedLeft]
    .map(edge => `${Math.max(0, edge / scale)}px`).join(' ');
  return {
    travel: [
      { transform:`translate3d(0px, 0px, 0) scale(${source.scale})`, clipPath:source.clip || 'inset(0px)', easing:travelEase },
      { transform:`translate3d(${x}px, ${y}px, 0) scale(${scale})`, clipPath:`inset(${crop})` },
    ],
    arrive: [
      { transform:`translate3d(${incomingX}px, ${incomingY}px, 0) scale(${1 / ratio})`, easing:travelEase },
      { transform:'translate3d(0px, 0px, 0) scale(1)' },
    ],
    fade:blend(1, 0),
    reveal:blend(0, 1),
  };
}
