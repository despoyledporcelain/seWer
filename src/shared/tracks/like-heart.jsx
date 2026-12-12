import React from 'react'


/* ── LikeHeart ───────────────────────────────────────────────────────────── */
/* сердце-лайк: маска по PNG, заливка currentColor → красится в accent без фильтров */
function LikeHeart({ liked, size, className, style }) {
  return (
    <span className={className} style={{
      display:'block', width:size, height:size,
      background: liked ? 'var(--accent)' : 'currentColor',
      WebkitMaskImage:`url('${liked ? '../assets/heart1.png' : '../assets/heart0.png'}')`,
      WebkitMaskSize:'contain', WebkitMaskRepeat:'no-repeat', WebkitMaskPosition:'center',
      ...style,
    }}/>
  );
}

export { LikeHeart }
