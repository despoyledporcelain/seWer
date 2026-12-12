import React from 'react'

const LyricWords = React.memo(function LyricWords({ row, preview }) {
  return row?.parts.map(({ text, word }, index) => word < 0 ? text : (
    <span key={index} data-lyric-word=""
      style={preview ? { '--lyric-word-progress':word === 0 ? '100%' : word === 1 ? '52%' : '0%' } : undefined}>{text}</span>
  ));
});

export { LyricWords }
