import React, { useRef, useState, useLayoutEffect } from 'react'
import { createPortal } from 'react-dom'
import { HERO_DUR_MS, HERO_EASE, HERO_FADE_MS } from '../shared/motion/hero.js'
import { CoverTint } from '../shared/tracks/album-art.jsx'
import { animateHeroFlight } from '../shared/motion/motion-preference.js'

function HeroClone({ hero, exiting, reverse = false, portalTarget = document.body, zIndex = 960, onFlightStart, onFlightReady }) {
  const cloneRef = useRef(null);
  const imageRef = useRef(null);
  const [imageReady, setImageReady] = useState(!hero.track.coverUrl);
  /* внутренний элемент: скругление и обрезка. transform живёт на внешнем —
     см. комментарий у эффекта ниже */
  const clipRef  = useRef(null);
  const { left: tLeft, top: tTop, size } = hero.targetRect;
  const { left: sLeft, top: sTop, width: sW, height: sH } = hero.startRect;

  const dx = (sLeft + sW/2) - (tLeft + size/2);
  const dy = (sTop + sH/2) - (tTop + size/2);
  const sc = sW / size;
  /* углы карточки-цели [tl,tr,br,bl]; на конце полёта клон уменьшен через scale,
     поэтому радиусы анимируем до corners/sc — визуально приезжаем ровно в углы
     карточки, приземление без щелчка */
  const corners = hero.corners || [16,16,16,16];
  const BR4     = '16px 16px 16px 16px';
  const BR_END  = corners.map(c => (c / sc) + 'px').join(' ');
  const DUR = HERO_DUR_MS / 1000;

  /* ⚠️ Полёт — через Web Animations, а НЕ через gsap, и это главное про
     плавность. gsap тикает из rAF на главном потоке: каждый кадр полёта —
     это js-работа. А летит обложка ровно в тот момент, когда монтируется
     плеер (раскладка, canvas под обложку, блюры) и библиотека программно
     скроллится к играющему треку (420мс rAF-цикла + пересборка
     виртуализированных строк). Любой длинный таск в эти 430мс = пропущенный
     кадр полёта, то есть ровно та дёрганность, на которую жаловались.
     `element.animate` с transform уходит на композитор: он тикает в
     compositor-потоке и продолжает идти, даже если главный поток занят.

     Раньше здесь ещё ждали `loadGsap().then(...)`: пока ленивый чанк грузился
     (первый полёт за сессию), клон тупо висел на стартовой точке, а потом
     стартовал — это читалось как рывок. Теперь анимация стартует синхронно,
     в том же кадре, что и коммит.

     transform и border-radius — на РАЗНЫХ элементах, и это тоже про
     плавность: border-radius некомпозитный, его перерисовка не должна
     мешать композитору вести transform. Внешний div везёт transform,
     внутренний — скругление и обрезку картинки.

     Радиус морфим только первые 55% полёта: к посадке он уже равен
     целевому, а остаток — чистый композиционный transform без перерисовки.
     (Раньше здесь было ручное округление до целых пикселей — с WAAPI оно
     не нужно: интерполяцию ведёт движок анимаций, а не наш onUpdate.) */
  useLayoutEffect(() => {
    const el = cloneRef.current, clip = clipRef.current;
    if (!el || !clip) return;
    const from = reverse
      ? { x: 0, y: 0, scale: 1, br: BR4 }
      : { x: dx, y: dy, scale: sc, br: BR_END };
    const to = reverse
      ? { x: dx, y: dy, scale: sc, br: BR_END }
      : { x: 0, y: 0, scale: 1, br: BR4 };
    let alive = true, stopFlight = null;
    const start = () => {
      if (!alive) return;
      setImageReady(true);
      onFlightReady?.();
      onFlightStart?.();
      stopFlight = animateHeroFlight(el, clip, from, to,
        { duration: DUR * 1000, easing: HERO_EASE, fill: 'forwards' });
    };
    const img = imageRef.current;
    if (!hero.track.coverUrl || img?.complete && img.naturalWidth > 0) {
      Promise.resolve(img?.decode?.()).catch(() => {}).then(start);
    } else if (img) {
      const loaded = () => Promise.resolve(img.decode?.()).catch(() => {}).then(start);
      img.addEventListener('load', loaded, { once:true });
      img.addEventListener('error', start, { once:true });
      return () => {
        alive = false;
        img.removeEventListener('load', loaded);
        img.removeEventListener('error', start);
        stopFlight?.();
      };
    } else start();
    return () => { alive = false; stopFlight?.(); };
  }, [hero, reverse, onFlightStart, onFlightReady]);

  /* ❌ Раньше гашение клона было gsap-твином в useEffect: `exiting` ставился
     таймером, эффект ждал ленивый gsap и только потом начинал фейд — клон
     успевал лишний кадр простоять полностью непрозрачным. Теперь это css-
     transition по opacity: свойство композитное, живёт на композиторе, и
     стартует ровно в тот кадр, когда пришёл `exiting`. */

  // pre-paint inline transform — clone is born already in its starting position
  const initialTransform = reverse
    ? 'translate3d(0,0,0) scale(1)'
    : `translate3d(${dx}px, ${dy}px, 0) scale(${sc})`;

  return createPortal(
    <div ref={cloneRef} style={{
      position:'fixed',
      left: tLeft, top: tTop,
      width: size, height: size,
      zIndex, pointerEvents:'none',
      transformOrigin:'center center',
      transform: initialTransform,
      /* фон и обрезка — на внутреннем элементе: у внешнего не должно быть
         ни фона, ни скругления, иначе за скруглёнными углами внутреннего
         проступал бы тёмный прямоугольник */
      willChange:'transform, opacity',
      backfaceVisibility:'hidden',
      contain:'layout style paint',
      opacity: exiting || !imageReady ? 0 : 1,
      transition: `opacity ${HERO_FADE_MS / 1000}s ease-out`,
    }}>
      <div ref={clipRef} style={{
        position:'absolute', inset:0,
        borderRadius: reverse ? BR4 : BR_END,
        overflow:'hidden',
        background:'#111116',
      }}>
      <div className="cover-art-layer">
        {hero.track.coverUrl ? (
          /* без clip-path: обрезает родитель (overflow:hidden + borderRadius).
             ⚠️ `-1px / +2px` — НЕ косметика, а подгонка кадра под реальную
             обложку. `CoverLayer.draw` рисует картинку в битмапе с запасом
             `w + 2*dpr` (защита от волосяной щели на прямых краях), т.е.
             картинка на 2 css-px шире бокса, по 1px за каждую сторону.
             клон раньше был `inset:0, width:100%` — то есть кадр на 2px
             мельче, и в момент подмены кадр прыгал: обложка «обрезалась»
             сразу после прилёта. здесь ровно тот же кадр, что у AlbumArt;
             лишний px срезает overflow:hidden родителя. */
          <img data-cover-image="" ref={imageRef} src={hero.track.coverUrl}
            loading="eager" decoding="sync"
            style={{
              position:'absolute', left:-1, top:-1,
              width:'calc(100% + 2px)', height:'calc(100% + 2px)',
              objectFit:'cover', display:'block',
            }}
            onError={e=>{e.currentTarget.hidden = true}}/>
        ) : (
          <div style={{
            position:'absolute', inset:0,
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>
            <svg width="36" height="36" viewBox="0 0 24 24" fill="none">
              <path d="M9 18V5l12-2v13" stroke="rgba(255,255,255,0.13)" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round"/>
              <circle cx="6" cy="18" r="3" stroke="rgba(255,255,255,0.13)" strokeWidth="1.5"/>
              <circle cx="18" cy="16" r="3" stroke="rgba(255,255,255,0.13)" strokeWidth="1.5"/>
            </svg>
          </div>
        )}
        {/* тонировка и на клоне: он летит в плеер и подменяется обложкой
            AlbumArt, и без слоя цвет на полёте «прыгал» бы */}
        <CoverTint/>
      </div>
      </div>
    </div>,
    portalTarget
  );
}

export { HeroClone }
