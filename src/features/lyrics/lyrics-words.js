const segmenter = typeof Intl.Segmenter === 'function' ? new Intl.Segmenter(undefined, { granularity:'word' }) : null;
const timestamp = /<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>/g;

function splitLine(raw) {
  const marks = [];
  let text = '', offset = 0;
  for (const match of raw.matchAll(timestamp)) {
    text += raw.slice(offset, match.index);
    const [, minutes, seconds, fraction = '0'] = match;
    marks.push({ offset:text.length, time:Number(minutes) * 60 + Number(seconds) + Number(`0.${fraction}`) });
    offset = match.index + match[0].length;
  }
  text += raw.slice(offset);
  const segments = segmenter ? segmenter.segment(text) : Array.from(text.matchAll(/([\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*|[^\p{L}\p{M}\p{N}]+)/gu), match => ({
    segment:match[0], index:match.index, isWordLike:/[\p{L}\p{N}]/u.test(match[0]),
  }));
  const parts = [], words = [];
  for (const { segment, index, isWordLike } of segments) {
    parts.push({ text:segment, word:isWordLike ? words.length : -1 });
    if (isWordLike) words.push({ index, weight:Math.sqrt(segment.length) });
  }
  return { parts, words, marks };
}

function wordTimes(words, marks, start, end) {
  if (!Number.isFinite(start) || !words.length) return [];
  const limit = Math.min(end, start + Math.max(6, words.length * 1.4));
  const anchors = [{ index:0, time:start }];
  const shift = marks.length && marks[0].time < start - .2 ? start - marks[0].time : 0;
  let index = 0;
  for (const mark of marks) {
    while (index < words.length && words[index].index < mark.offset) index++;
    const time = mark.time + shift;
    const previous = anchors.at(-1);
    if (time < previous.time || time > end) continue;
    if (index === previous.index) previous.time = time;
    else anchors.push({ index, time });
  }
  if (anchors.at(-1).index < words.length) anchors.push({ index:words.length, time:Math.min(end, Math.max(limit, anchors.at(-1).time + .24)) });
  return anchors.slice(1).flatMap(({ index:to, time:finish }, i) => {
    const { index:from, time:begin } = anchors[i];
    const group = words.slice(from, to);
    const span = (finish - begin) / group.reduce((sum, word) => sum + word.weight, 0);
    let position = begin;
    return group.map(({ weight }) => {
      const start = position;
      position += weight * span;
      return { start, end:position };
    });
  });
}

export function prepareLyricWords(lines, duration) {
  if (!lines) return [];
  const following = new Map();
  const starts = [...new Set(lines.flatMap(line => Number.isFinite(line.t) && !line.section ? [line.t] : []))].sort((a, b) => a - b);
  starts.forEach((start, index) => following.set(start, starts[index + 1] ?? (duration > start ? duration : start + 6)));
  return lines.map(line => {
    if (line.section) return null;
    const { parts, words, marks } = splitLine(line.text);
    return { parts, timing:wordTimes(words, marks, line.t, following.get(line.t)) };
  });
}

export function lyricWordProgress(time, { start, end }) {
  if (time < start) return 0;
  const highlightEnd = Math.min(end, start + .09);
  if (time >= highlightEnd) return 100;
  return Math.round(100 * (time - start) / (highlightEnd - start));
}
