import React, { useRef, useCallback, useEffect, useLayoutEffect, useState } from 'react'
import { useReducedMotion } from '../motion/use-motion-preference.js'

/* ── Album Art ───────────────────────────────────────────────────────────── */
/* double-buffer crossfade: новая обложка грузится скрытым слоем поверх старой,
   после load+decode плавно проявляется (0.45s), старая остаётся под ней до
   конца кроссфейда — тёмной вспышки и «пустого бокса» при смене трека нет */
function CoverLayer({ url, onLoaded, onFailed, instant, isTop = true, ready = false, topReady = true, fitFrame }) {
  const reduced = useReducedMotion();
  /* кавер рисуется в canvas ПЛОСКИМ прямоугольником, без клипа по скруглению.
     скругление делает контейнер (border-radius + overflow:hidden). вторая
     растеризация той же кривой внутри битмапа давала на стыке светлый шов
     в углах — на почти чёрных обложках это были белые пиксели. см. draw() */
  const canvasRef = useRef(null);
  const imgRef    = useRef(null);
  const retryRef  = useRef(0);

  const draw = useCallback(() => {
    const cv = canvasRef.current, im = imgRef.current;
    if (!cv || !im || !im.naturalWidth) return;
    if (fitFrame) {
      // Preserve the source ratio. CSS crops this bitmap as the player frame
      // changes, keeping the decoded image out of the resize loop.
      const resolution = Math.min(1, 2048 / Math.max(im.naturalWidth, im.naturalHeight));
      cv.width = Math.max(1, Math.round(im.naturalWidth * resolution));
      cv.height = Math.max(1, Math.round(im.naturalHeight * resolution));
      cv.getContext('2d').drawImage(im, 0, 0, cv.width, cv.height);
      return;
    }
    const dpr  = window.devicePixelRatio || 1;
    const rect = cv.getBoundingClientRect();
    const w = Math.max(1, Math.round(rect.width  * dpr));
    const h = Math.max(1, Math.round(rect.height * dpr));
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    const ctx = cv.getContext('2d');
    ctx.clearRect(0, 0, w, h);
    /* БЕЗ roundRect/clip — намеренно. Кант режет контейнер своими
       `border-radius` + `overflow:hidden`, и это ЕДИНСТВЕННАЯ растеризация
       кривой. Скругление в битмапе давало вторую, и на стыке двух
       растеризаций в углу проступал фон контейнера: у контейнера #111116,
       а у почти чёрных обложек (Fallen Angel и подобные) пиксели арта
       3,3,3 — на 4 пикселя в каждом углу было светлее, чем сама обложка.
       измерено: угол 17,17,22 вместо 3,3,3.
       здесь альфа 255 по всему битмапу, проступить просто нечему */
    /* запас 2px остаётся: битмап масштабируется в css-бокс, и без запаса
       на прямых краях возможна волосяная щель от округления размера */
    const bw = w + 2 * dpr, bh = h + 2 * dpr;
    const sc = Math.max(bw / im.naturalWidth, bh / im.naturalHeight);
    const dw = im.naturalWidth * sc, dh = im.naturalHeight * sc;
    ctx.drawImage(im, (w - dw) / 2, (h - dh) / 2, dw, dh);
  }, [fitFrame]);

  /* загрузка → decode → отрисовка → fade-in → ready */
  useEffect(() => {
    let dead = false;
    let retryTimer;
    const im = new Image();
    imgRef.current = im;
    im.decoding = 'async';
    /* ⚠️ Счётчик попыток принадлежал ПРЕДЫДУЩЕМУ url: сбрасывался только в
       `ready`, то есть на успехе. Поэтому исчерпанные попытки переносились на
       СЛЕДУЮЩУЮ обложку в том же экземпляре слоя, и та падала сразу, не
       получив ни одной попытки. Сбрасываем на смену url. */
    retryRef.current = 0;
    /* У локальных треков обложка приходит из тегов как
       `data:image/jpeg;base64,…` (см. cover_art в library.rs), а у sc —
       как сетевой url. Разница критична для обработчика ошибки ниже. */
    const isData = /^data:/i.test(url);
    im.onload = () => {
      if (dead) return;
      const ready = () => {
        if (dead) return;
        draw();
        /* прозрачностью занимается эффект положения слоя: она зависит ещё и
           от того, верхний этот слой или нет. Раньше здесь стояло
           `style.opacity = '1'` — нижний слой становился видимым и не
           уходил, поэтому кроссфейда не было, а новая обложка просто
           проявлялась поверх неподвижной старой */
        onLoaded(url);
      };
      if (im.decode) im.decode().then(ready).catch(ready); else ready();
    };
    im.onerror = () => {
      if (dead) return;
      /* 🚨 Повтор через `?_r=<timestamp>` для data-url не просто бесполезен,
         а ВРЕДИТЕЛЬ: хвост дописывается внутрь base64-полезной нагрузки, и
         следующая попытка гарантированно падает на битом base64. Дальше —
         две попытки, потом onFailed, слой выкидывается, и обложка навсегда
         остаётся заглушкой: переоткрыть трек уже не помогает, потому что
         каждый новый слой повторяет тот же цикл. Именно это и наблюдалось:
         обложка локального трека слетала после переключения трек→библиотека→
         трек. Для data-url повтор не нужен в принципе (сети нет, кэш не
         при чём), поэтому уходим в отказ сразу. */
      if (isData || retryRef.current >= 2) { onFailed(url); return; }
      retryRef.current++;
      retryTimer = setTimeout(() => {
        if (dead) return;
        const sep = url.includes('?') ? '&' : '?';
        im.src = url + sep + '_r=' + Date.now();
      }, 500 * retryRef.current);
    };
    im.src = url;
    return () => {
      dead = true;
      clearTimeout(retryTimer);
      im.onload = null;
      im.onerror = null;
      im.removeAttribute('src');
      imgRef.current = null;
    };
  }, [url, draw]);

  /* перерисовка при ресайзе окна/контейнера (canvas фиксированного битмапа) */
  useEffect(() => {
    const cv = canvasRef.current;
    if (!cv || fitFrame) return;
    const ro = new ResizeObserver(() => draw());
    ro.observe(cv);
    window.addEventListener('resize', draw);
    return () => { ro.disconnect(); window.removeEventListener('resize', draw); };
  }, [draw, fitFrame]);

  /* Положение слоя. Тут и живёт смена обложки в плеере.
     Только масштаб: поворот и подъём читались как дёрганье, а холст уже
     растеризован — двигать его можно композиционно, без перерисовки
     битмапа, и ничего больше.
     Старый слой уходит не сразу, а когда новый УЖЕ готов: иначе между
     появлением нового слоя и его загрузкой мелькнул бы placeholder с
     нотой. Поэтому проверка topReady, а не просто «перестал быть верхним». */
  /* ⚠️ useLayoutEffect, а не useEffect: это свойство React пишет ИНЛАЙНОМ
     (`opacity: instant ? 1 : 0`), и в момент, когда hero-клон снимается,
     `instant` переключается с true на false — React ставит opacity = 0.
     Пассивный эффект успевает исправить это уже ПОСЛЕ кадра, и обложка на
     один кадр пропадала ровно в момент приземления клона: тот самый рывок
     в конце полёта. layout-эффект отрабатывает до отрисовки, поэтому
     нулевое значение не успевает показаться ни на кадр. */
  useLayoutEffect(() => {
    const cv = canvasRef.current;
    if (!cv) return;
    if (isTop) {
      cv.style.opacity = ready ? '1' : '0';
      cv.style.transform = reduced || ready ? 'none' : 'scale(1.035)';
      return;
    }
    if (!topReady) return;
    cv.style.opacity = '0';
    cv.style.transform = reduced ? 'none' : 'scale(0.985)';
    /* ⚠️ `instant` в deps — обязателен, и это и есть баг «обложка из
       библиотеки приезжает заглушкой».

       React переносит `opacity` из JSX-стиля в инлайн-проп как
       `instant ? 1 : 0`, а этот эффект управляет тем же свойством
       через `cv.style` вручную. Пока instant не меняется, React
       инлайн не трогает и эффект дописывает своё значение поверх.
       Но как только instant меняется (hero стартует при клике по
       карточке библиотеки и снимается по её прилёте), React
       ПЕРЕЗАПИСЫВАЕТ opacity своим значением — и если в этот момент
       ветка выше уже отработала (isTop / topReady не изменились),
       эффект не перезапускается, потому что instant в списке
       зависимостей не было. Верхний слой остаётся с opacity = 0
       от React, то есть невидим, и под ним видна заглушка с нотой.

       Именно поэтому баг воспроизводится ТОЛЬКО из библиотеки:
       переключение треков в списке плеера идёт без hero, там
       instant всегда false и конфликта значений не возникает. */
  }, [isTop, ready, topReady, instant, reduced]);

  return (
    <canvas ref={canvasRef} data-cover-ready={ready || undefined}
      style={{position:'absolute',inset:0,width:'100%',height:'100%',display:'block', objectFit:fitFrame ? 'cover' : undefined,
        opacity: instant ? 1 : 0, transform:'none',
        /* ⚠️ instant — на экране hero-клона кроссфейд НЕ нужен и вреден.
           клон поверх уже показывает новую обложку; если дать нижним слоям дорисовки,
           в момент снятия клона сверху будет полупрозрачная новая,
           а снизу — старая. */
        transition: instant ? 'none' : reduced ? 'opacity 0.12s ease-out' : 'opacity 0.38s ease-out, transform 0.5s cubic-bezier(0.2,0.8,0.2,1)',
        willChange:'transform, opacity',
        pointerEvents:'none'}}/>
  );
}

/* ── тонирование обложек ─────────────────────────────────────────────────── */
/* Слой цвета поверх обложки с `mix-blend-mode: color`. Это ровно приём
   tinted-иконок в ios 18: режим color берёт у источника ТОН и НАСЫЩЕННОСТЬ, а
   светлоту — у картинки под ним. Обложка остаётся собой (все переходы, лица,
   фактура), но живёт в одной палитре.

   Цвет ОДИН на всё приложение, и это принципиально: смысл режима — чтобы весь
   экран читался цельно, а не чтобы каждая обложка красовалась своим оттенком.
   Два источника (переключатель в «Оформление → Обложки»):
   • `cover` — оттенок ТЕКУЩЕЙ обложки: переключил трек — перекрасилось всё;
   • `color` — выбранный в колор-пикере.

   Оба приходят сюда одной css-переменной (--cover-tint-rgb), которую пишет
   App: обложки рисуются в полутора десятках мест, и считать/протаскивать цвет
   в каждое было бы и дороже, и бессмысленно — он одинаков для всех.

   Переход между цветами — css-транзишн на самом слое: при смене трека
   переменная меняется один раз, а дальше браузер сам едет от старого тона к
   новому. Никакого lerp-цикла здесь не нужно.

   Ставить слой нужно СРАЗУ ЗА картинкой: всё, что рисуется после (затемнение
   под курсором, спиннер, бейджи, кнопка play), должно лежать поверх
   тонировки — иначе бленд перекрасит и его. */
function CoverTint() {
  return <div aria-hidden="true" style={{
    position:'absolute', inset:0, pointerEvents:'none',
    background:'rgb(var(--cover-tint-rgb))',
    mixBlendMode:'color',
    opacity:'var(--cover-tint, 0)',
    transition:'background 0.5s ease, opacity 0.3s ease',
  }}/>;
}

function AlbumArt({ track, instant, onReady, radius = 16, fitFrame }) {
  const url = track?.coverUrl || null;
  const [layers, setLayers] = useState(() => (url ? [{ url, id: 0 }] : []));
  const nextLayerId = useRef(1);
  const requestedUrl = useRef(url);
  const alive = useRef(true);
  useLayoutEffect(() => { requestedUrl.current = url; }, [url]);
  useLayoutEffect(() => {
    alive.current = true;
    return () => { alive.current = false; };
  }, []);
  const pruneTimer = useRef(null);
  const top = layers[layers.length - 1];
  const topUrl = top?.url || null;
  /* верхний слой отрисован — сообщаем, чтобы hero-клон снимался только когда
     под ним уже лежит НОВАЯ обложка, а не предыдущая */
  const topReady = top ? !!top.ready : true;
  // An empty stack during a new request is not a decoded cover. A failed
  // current layer is retained as a settled placeholder, not mounted for retry.
  const currentReady = url ? topUrl === url && !!(top.ready || top.failed) : layers.length === 0;
  useEffect(() => {
    if (currentReady) onReady?.();
  }, [track?.id, url, currentReady, onReady]);
  /* трасса слоёв: сколько их, готов ли верхний и какой url пришёл. без неё
     «обложки нету» и «осталась чужая обложка» выглядят одинаково */
  useEffect(() => {
    window.electronAPI?.log?.(
      '[cover] слоёв ' + layers.length + ' topReady=' + topReady
      + ' instant=' + !!instant
      + ' url=' + String(url || 'НЕТ').slice(-46)
      + ' дубликатов=' + (layers.length - new Set(layers.map(l => l.url)).size),
    );
  }, [layers, topReady, url, instant]);
  /* при мгновенной подмене старые слои срезаем сразу, не ждя 800мс */
  useEffect(() => {
    if (!instant || layers.length < 2 || !topReady) return;
    setLayers(prev => (prev.length < 2 ? prev : [prev[prev.length - 1]]));
  }, [instant, topReady, layers.length]);


  /* новая обложка → новый слой сверху; без обложки → только placeholder */
  useEffect(() => {
    if (url === topUrl) return;
    if (pruneTimer.current) { clearTimeout(pruneTimer.current); pruneTimer.current = null; }
    const layer = url ? { url, id: nextLayerId.current++ } : null;
    /* 🚨 раньше здесь было `setLayers(url ? [...layers, { url }] : [])`.
       `layers` здесь — ЗАМЫКАНИЕ эффекта, а его deps = [url]. если смена
       обложки приходит в том же батче, что и другая (быстрое переключение
       треков), эффект запускается с УСТАРЕВШИМ layers и затирает `ready`
       у слоя, который уже прогрузился: сверху оказывался неготовый слой,
       и клон/кроссфейд ждал уже несуществующей готовности.
       функциональный апдейтер берёт актуальное prev, поэтому порядок
       применения неважен. */
    setLayers(prev => {
      if (!url) return [];
      const found = prev.find(l => l.url === url && !l.failed);
      // Готовые слои сохраняют фон текущего перехода. Отменённые загрузки
      // больше не нужны, а готовых подложек достаточно двух.
      const backdrop = prev.filter(l => l.url !== url && l.ready).slice(-2);
      return [...backdrop, found || layer];
    });
  }, [url, topUrl]);

  /* верхний слой проявился → срезаем нижние после кроссфейда */
  useEffect(() => {
    if (layers.length < 2) return;
    const top = layers[layers.length - 1];
    if (!top.ready) return;
    if (pruneTimer.current) clearTimeout(pruneTimer.current);
    pruneTimer.current = setTimeout(() => {
      if (!alive.current) return;
      pruneTimer.current = null;
      setLayers(prev => {
        if (prev.length < 2) return prev;
        const t = prev[prev.length - 1];
        return t.ready ? [t] : prev;
      });
    }, 800);
  }, [layers]);

  useEffect(() => () => { if (pruneTimer.current) clearTimeout(pruneTimer.current); }, []);

  const markLoaded = (u, id) => {
    if (!alive.current) return;
    setLayers(prev => {
      const i = prev.findIndex(l => l.url === u && l.id === id);
      if (i < 0 || prev[i].ready || prev[i].failed) return prev;
      const next = prev.slice();
      next[i] = { ...prev[i], ready: true };
      return next;
    });
  };
  const dropLayer = (u, id) => {
    if (!alive.current) return;
    setLayers(prev => {
      const i = prev.findIndex(l => l.url === u && l.id === id);
      if (i < 0 || prev[i].failed) return prev;
      // Never expose the preceding track or recreate this failed request.
      if (u === requestedUrl.current && i === prev.length - 1) return [{ ...prev[i], ready: false, failed: true }];
      return prev.filter(l => l.id !== id);
    });
  };

  return (
    <div className="album-art" data-ready={layers.some(layer => layer.ready) || undefined} style={{
      position:'relative', width:'100%', height:fitFrame ? '100%' : undefined, aspectRatio:'1',
      borderRadius:radius, overflow:'hidden', isolation:'isolate',
      display:'flex', alignItems:'center', justifyContent:'center',
    }}>
      <img className="album-art-placeholder" src="../assets/note.png" alt=""
        style={{width:32,height:32,filter:'brightness(0) invert(1)',opacity:0.13}}/>
      <div className="album-art-image">
        {layers.map((l, i) => !l.failed && (
          <CoverLayer key={l.id} url={l.url} onLoaded={u => markLoaded(u, l.id)} onFailed={u => dropLayer(u, l.id)} instant={instant}
            isTop={i === layers.length - 1} ready={!!l.ready} topReady={topReady} fitFrame={fitFrame}/>
        ))}
        <CoverTint/>
      </div>
    </div>
  );
}

export { CoverTint, AlbumArt }
