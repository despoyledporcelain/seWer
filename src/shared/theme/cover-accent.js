/* ── color extraction ────────────────────────────────────────────────────── */
const _accentCache = new Map();
function extractAccentColor(url) {
  if (!url) return Promise.resolve(null);
  // Встроенная обложка целиком находится в строке data URL.
  const cacheable = !/^data:/i.test(url);
  if (cacheable && _accentCache.has(url)) return Promise.resolve(_accentCache.get(url));
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    let done = false;
    const finish = (val, remember = true) => {
      if (done) return;
      done = true;
      if (cacheable && remember) {
        _accentCache.set(url, val);
        if (_accentCache.size > 128) _accentCache.delete(_accentCache.keys().next().value);
      }
      resolve(val);
    };
    img.onload = () => {
      try {
        const W = 32, H = 32;
        const canvas = document.createElement('canvas');
        canvas.width = W; canvas.height = H;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        ctx.drawImage(img, 0, 0, W, H);
        const { data } = ctx.getImageData(0, 0, W, H);

        // Try a series of relaxing filters; first non-empty wins.
        const passes = [
          { sat: 28, lumMin: 38, lumMax: 222, minCount: 3 },
          { sat: 14, lumMin: 22, lumMax: 235, minCount: 2 },
          { sat: 6,  lumMin: 12, lumMax: 244, minCount: 1 },
        ];

        const tryPass = (p) => {
          const buckets = new Map();
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i+1], b = data[i+2];
            const max = Math.max(r,g,b), min = Math.min(r,g,b);
            const sat = max - min;
            const lum = (r + g + b) / 3;
            if (sat < p.sat || lum < p.lumMin || lum > p.lumMax) continue;
            const key = ((r>>5)<<10) | ((g>>5)<<5) | (b>>5);
            const e = buckets.get(key) || { c:0, r:0, g:0, b:0, s:0 };
            e.c++; e.r += r; e.g += g; e.b += b; e.s += sat;
            buckets.set(key, e);
          }
          let best = null;
          for (const e of buckets.values()) {
            const score = e.c * (e.s / e.c);
            if (!best || score > best.score) best = { ...e, score };
          }
          if (!best || best.c < p.minCount) return null;
          return {
            r: Math.round(best.r / best.c),
            g: Math.round(best.g / best.c),
            b: Math.round(best.b / best.c),
          };
        };

        let color = null;
        for (const p of passes) {
          color = tryPass(p);
          if (color) break;
        }

        // Last resort: weighted mean of all mid-luminance pixels (works on grayscale covers)
        if (!color) {
          let sr=0, sg=0, sb=0, n=0;
          for (let i = 0; i < data.length; i += 4) {
            const r = data[i], g = data[i+1], b = data[i+2];
            const lum = (r + g + b) / 3;
            if (lum < 18 || lum > 245) continue;
            sr += r; sg += g; sb += b; n++;
          }
          if (n > 0) color = { r: Math.round(sr/n), g: Math.round(sg/n), b: Math.round(sb/n) };
        }

        if (!color) { finish(null); return; }

        // Boost low-luminance colors so the glow & accent text stay visible
        let { r, g, b } = color;
        const lum = (r + g + b) / 3;
        if (lum < 90) {
          const k = 90 / Math.max(1, lum);
          r = Math.min(255, Math.round(r * k));
          g = Math.min(255, Math.round(g * k));
          b = Math.min(255, Math.round(b * k));
        }
        finish({ r, g, b });
      } catch { finish(null); }
    };
    // A temporary load failure says nothing about the colors of this cover.
    img.onerror = () => finish(null, false);
    img.src = url;
  });
}

export { extractAccentColor }
