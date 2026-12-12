// SoundCloud supplies related tracks. Prefer matching tags when present and
// alternate between familiar tracks and discoveries at the requested ratio.
const MOOD_TAGS = {
  calm: /\b(ambient|acoustic|chill|downtempo|meditation|sleep|soft)\b/i,
  flow: /\b(lo[- ]?fi|lofi|instrumental|jazzy|study|focus|groove|beats)\b/i,
  energy: /\b(energetic|workout|dance|techno|hardstyle|drum\s?(?:and|&|n)\s?bass|dnb|punk|metal)\b/i,
};

export function discoverySeeds(current, likes, history) {
  const pick = tracks => tracks[Math.floor(Math.random() * tracks.length)];
  const primary = current ?? pick(likes.length ? likes : history);
  if (!primary) return [];
  const alternatives = new Map([...history, ...likes]
    .filter(track => String(track.id) !== String(primary.id)).map(track => [String(track.id), track]));
  const second = pick([...alternatives.values()]);
  return second ? [primary, second] : [primary];
}

export function buildDiscoveryQueue({ related, likes, history, current, mood, familiarity, exclude = new Set() }) {
  const known = new Set([...likes, ...history, current].filter(Boolean).map(track => String(track.id)));
  const recent = new Set([...new Set(history.map(track => String(track.id)))].slice(0, 12));
  const currentId = String(current?.id ?? '');
  const candidates = new Map();
  for (const track of related) {
    const id = String(track?.id ?? '');
    if (!id || id === currentId || exclude.has(id) || candidates.has(id)) continue;
    candidates.set(id, track);
  }
  const match = track => Number(MOOD_TAGS[mood]?.test(track.waveTags ?? '') ?? false);
  const familiar = [], newTracks = [], recentTracks = [];
  for (const [id, track] of candidates) {
    const bucket = recent.has(id) ? recentTracks : known.has(id) ? familiar : newTracks;
    bucket.push(track);
  }
  familiar.sort((a, b) => match(b) - match(a));
  newTracks.sort((a, b) => match(b) - match(a));
  recentTracks.sort((a, b) => match(b) - match(a));

  const fraction = Math.max(0, Math.min(1, familiarity / 100));
  if (fraction === 0 && (familiar.length || recentTracks.length)) {
    return (familiar.length ? familiar : recentTracks).slice(0, 24);
  }
  if (fraction === 1 && newTracks.length) return newTracks.slice(0, 24);
  if (!familiar.length && !newTracks.length) return recentTracks.slice(0, 24);
  const queue = [];
  let novel = 0, familiarIndex = 0;
  while (queue.length < 24 && (familiarIndex < familiar.length || novel < newTracks.length)) {
    const preferNew = (queue.length === 0 && fraction > 0) || Math.round((queue.length + 1) * fraction) > novel;
    if ((preferNew && novel < newTracks.length) || familiarIndex === familiar.length) queue.push(newTracks[novel++]);
    else queue.push(familiar[familiarIndex++]);
  }
  return queue;
}
