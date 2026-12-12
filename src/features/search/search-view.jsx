import React, { useState, useEffect, useRef, useLayoutEffect } from 'react'
import { useLang } from '../../shared/i18n/language.js'
import { extractAccentColor } from '../../shared/theme/cover-accent.js'
import { fmtCount, fmtYear, formatArtistDisplay, fmt } from '../../shared/tracks/format.js'
import { openTrackContext } from '../../shared/tracks/open-track-context.js'
import { CoverTint } from '../../shared/tracks/album-art.jsx'
import { LikeHeart } from '../../shared/tracks/like-heart.jsx'
import { tidyScArtist, scQueryFor, cleanScTrackForSearch } from '../../soundcloud/track-titles.js'
import { loadRecent, RECENT_MAX, saveRecent } from './recent-searches.js'
import { mapScTrack, SC_TITLES, scTitleKey } from '../../soundcloud/track-mapping.js'
import { stackRoot } from '../../shared/ui/stack-root.js'
import { SoundCloudIcon } from '../../soundcloud/icons.jsx'
import { SearchSkeleton } from '../../shared/tracks/skeletons.jsx'
import { SearchTrackRow } from './search-track-row.jsx'

/* ── SearchView ──────────────────────────────────────────────────────────── */

/* ── SearchTopResult ───────────────────────────────────────────────────────
   «Лучшее» — первый результат крупной карточкой над списком. Приём взят с
   главной: тот же hover-оверлей с play (классы .home-card-*), то же сердце
   с пружинным pop, и то же пятно цвета обложки, каким AmbientGlow светит
   в плеере — цвет берём из самой картинки тем же extractAccentColor
   (кэш по url + один кадр 32×32). Без filter:blur — мягкость даёт сам
   градиент, ровно как в ArtistView.

   Смысл не только в украшении: первый результат — самый релевантный, и
   раньше он ничем не отличался от остальных строк, поэтому его приходилось
   искать глазами по первому месту в списке. */
function SearchTopResult({ track, isLiked, onLike, onPlay, onSelect, onContextMenu, isLoading, isError, artHidden, glowOff }) {
  const t = useLang();
  const [popKey, setPopKey] = useState(0);
  const [glow, setGlow] = useState(null);

  useEffect(() => {
    if (!track.coverUrl) { setGlow(null); return; }
    let dead = false;
    extractAccentColor(track.coverUrl).then(c => {
      if (!dead && c) setGlow(`${c.r}, ${c.g}, ${c.b}`);
    });
    return () => { dead = true; };
  }, [track.coverUrl]);

  const pc = fmtCount(track.playCount);
  const yr = fmtYear(track.releasedAt);

  return (
    /* className="home-card" — не для вида, а ради `.home-card:hover
       .home-card-overlay`: оверлей с play и сердце проявляются на карточке
       целиком, ровно как на главной. Сама карточка тут широкая, поэтому
       её фон и рамка заданы инлайном, а не классом. */
    <div className="home-card" onClick={onSelect}
      onContextMenu={event => openTrackContext(event, track, onContextMenu)}
      style={{
        position:'relative', display:'flex', alignItems:'center', gap:18,
        padding:'13px 16px 13px 13px', borderRadius:16, overflow:'hidden', cursor:'pointer',
        background:'rgba(255,255,255,0.045)', border:'1px solid rgba(255,255,255,0.045)',
        transition:'background 0.18s ease, border-color 0.18s ease',
      }}
      onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.075)';
                           e.currentTarget.style.borderColor='rgba(255,255,255,0.08)'; }}
      onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.045)';
                           e.currentTarget.style.borderColor='rgba(255,255,255,0.045)'; }}>
      {/* пятно цвета обложки — прижато к обложке и обрезано карточкой,
          поэтому уезжает наружу ровно настолько, насколько хватает
          скруглённого угла, и не ложится пятном на весь блок.
          glowOff — тот же тумблер, что у AmbientGlow в плеере и у пятна за
          аватаром артиста: выключенные свечения должны гаснуть везде */}
      <div style={{
        position:'absolute', left:-26, top:'-50%', width:180, height:'200%',
        background: glow && !glowOff
          ? `radial-gradient(ellipse closest-side at center, rgba(${glow},0.20) 0%, rgba(${glow},0.08) 48%, transparent 100%)`
          : 'none',
        opacity: glow && !glowOff ? 1 : 0, transition:'opacity 0.5s ease', pointerEvents:'none',
      }}/>
      {/* data-sewer-art — точка старта общей обложки при переходе
          из выдачи в плеер (см. findArtEl и openSearchTrack). */}
      <div data-sewer-art={track.id} onClick={e => { e.stopPropagation(); if (!isLoading) onPlay(); }} style={{
        position:'relative', width:92, height:92, borderRadius:14, flexShrink:0,
        background:'#111116', overflow:'hidden',
        cursor: isLoading ? 'default' : 'pointer',
        opacity: artHidden ? 0 : 1, transition:'opacity 0.14s ease',
      }}>
        <div className="cover-art-layer">
          {track.coverUrl
            ? <img data-cover-image="" src={track.coverUrl} loading="lazy" decoding="async"
                style={{position:'absolute', inset:0, width:'100%', height:'100%', objectFit:'cover', clipPath:'inset(0 round 14px)', display:'block'}}
                onError={e => { e.currentTarget.hidden = true; }}/>
            : <img src="../assets/note.png" alt="" style={{width:24, height:24, filter:'brightness(0) invert(1)', opacity:0.13}}/>}
          <CoverTint/>
        </div>
        <div className="home-card-overlay" style={{
          position:'absolute', inset:0, background:'rgba(0,0,0,0.36)',
          display:'flex', alignItems:'center', justifyContent:'center',
        }}>
          <div className="home-card-play" style={{
            width:44, height:44, borderRadius:'50%',
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>
            <svg width="24" height="24" fill="#fff" viewBox="0 0 24 24" style={{marginLeft:2}}><polygon points="6,4 20,12 6,20"/></svg>
          </div>
        </div>
        {isLoading && <div style={{position:'absolute', inset:0, background:'rgba(0,0,0,0.55)',
          display:'flex', alignItems:'center', justifyContent:'center'}}>
          <div style={{width:15, height:15, border:'2px solid rgba(255,255,255,0.15)', borderTopColor:'rgba(255,255,255,0.6)', borderRadius:'50%', animation:'spin 0.75s linear infinite'}}/>
        </div>}
      </div>
      {/* название / исполнитель / числа */}
      <div style={{flex:1, minWidth:0, position:'relative'}}>
        <div style={{fontSize:'var(--fs-lg)', fontWeight:500, color:'rgba(255,255,255,0.9)',
          letterSpacing:'-0.01em', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
          {track.title}
        </div>
        <div style={{fontSize:'var(--fs-sm)', color:'rgba(255,255,255,0.42)', marginTop:3,
          overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
          {formatArtistDisplay(track.artist)}
        </div>
        <div style={{
          display:'flex', alignItems:'center', gap:15, marginTop:9,
          fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.3)', fontVariantNumeric:'tabular-nums',
        }}>
          {pc && <span style={{display:'flex', alignItems:'center', gap:5}}>
            <img src="../assets/vosproizvedenie.png" alt="" width="9" height="9"
              style={{display:'block', filter:'brightness(0) invert(1)', opacity:0.5, flexShrink:0}}/>
            {pc}
          </span>}
          {yr && <span>{yr}</span>}
          <span style={{color: isError ? 'rgba(255,80,80,0.7)' : undefined}}>{isError ? '—' : fmt(track.duration)}</span>
        </div>
      </div>
      {/* сердце — без цифры: у лучшего результата счётчики уже есть слева,
          а второе число читалось бы как «лайков столько-то» про то же самое.
          Видно всегда, а не по наведению, как на карточках главной: здесь
          карточка широкая, и без него вся правая половина пустует. Инлайновый
          opacity перебивает `.home-card-like { opacity:0 }` из стилей. */}
      {onLike && (
        <div onClick={e => { e.stopPropagation(); if (!isLiked) setPopKey(k => k + 1); onLike(); }}
          style={{
            position:'relative', width:36, height:36, flexShrink:0, borderRadius:'50%',
            display:'flex', alignItems:'center', justifyContent:'center', cursor:'pointer',
            opacity:1,
            color: isLiked ? 'var(--accent)' : 'rgba(255,255,255,0.36)',
            transition:'color 0.18s ease, background 0.15s ease',
          }}
          onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}
          onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
          <LikeHeart key={popKey} liked={isLiked} size={16}
            className={popKey ? 'like-pop like-glow' : undefined}/>
        </div>
      )}
    </div>
  );
}

/* ── SearchArtistCard ──────────────────────────────────────────────────────
   Исполнитель в результатах. Раньше это была клетка с заливкой И рамкой —
   единственное место на вкладке, где фон и граница стояли одновременно, и на
   общем тёмном фоне четыре такие клетки читались сеткой таблицы.

   Теперь это та же карточка, что на главной, только круглая: аватар сверху,
   имя под ним. Горизонтальный вариант в четырёх колонках не выжил — на
   ~165px на колонку от аватара и подписи оставалось меньше 80px, и имена
   обрезались до «aphex-…», а счётчики подписчиков — до «8 400 00…».
   Вертикальная карточка даёт имени всю ширину колонки. */
function SearchArtistCard({ user, onClick }) {
  const t = useLang();
  return (
    <div onClick={onClick}
      style={{
        display:'flex', flexDirection:'column', alignItems:'center',
        padding:'12px 8px 11px', borderRadius:14, cursor:'pointer', minWidth:0,
        transition:'background 0.16s ease',
      }}
      onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.05)'; }}
      onMouseLeave={e => { e.currentTarget.style.background = 'transparent'; }}>
      {user.avatarUrl
        ? <div style={{position:'relative', isolation:'isolate', overflow:'hidden', width:'100%',
            maxWidth:124, aspectRatio:'1', borderRadius:'50%', background:'#111116'}}>
            <img src={user.avatarUrl} alt="" loading="lazy" decoding="async"
              style={{display:'block', width:'100%', height:'100%', objectFit:'cover'}}/>
            <CoverTint/>
          </div>
        : <div style={{width:'100%', maxWidth:124, aspectRatio:'1', borderRadius:'50%', background:'rgba(255,255,255,0.05)',
            display:'flex', alignItems:'center', justifyContent:'center'}}>
            <svg width="26" height="26" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="1.6" viewBox="0 0 24 24">
              <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
            </svg>
          </div>}
      <div style={{fontSize:'var(--fs-md)', fontWeight:500, color:'rgba(255,255,255,0.84)',
        marginTop:11, maxWidth:'100%', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
        {tidyScArtist(user.username)}
      </div>
      {user.followersCount > 0 && (
        <div style={{fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.3)', marginTop:2,
          maxWidth:'100%', overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>
          {/* fmtCount, а не toLocaleString: «8.4M» помещается в колонку,
              «8 400 000» — нет, и строка обрезалась на середине числа */}
          {fmtCount(user.followersCount)} {t('followers')}
        </div>
      )}
    </div>
  );
}

const SearchView = React.forwardRef(function SearchView({ visible, scAuth, likedIds, onLike, onPlayTrack, onSelectTrack, onTrackMenu, onResultsLoaded, onArtistClick, loadingTrackId, errorTrackId, hideDividers, heroId, glowOff, onLogin }, ref) {
  const T = useLang();
  const inputRef = useRef(null);
  const listRef = useRef(null);
  const [query,   setQuery]   = useState('');
  const [results, setResults] = useState([]);
  const [users,   setUsers]   = useState([]);
  const [loading, setLoading] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [focused, setFocused] = useState(false);
  const [recent,  setRecent]  = useState(loadRecent);
  const debounceRef  = useRef(null);
  const queryRef     = useRef('');
  const loadingRef   = useRef(false);
  const hasMoreRef   = useRef(false);
  const offsetRef    = useRef(0);
  /* номер последнего запроса выдачи (см. doSearch) */
  const reqSeq       = useRef(0);
  const resultsQueryRef = useRef('');
  const playbackPageRef = useRef(null);
  hasMoreRef.current = hasMore;
  React.useImperativeHandle(ref, () => ({
    focus: () => { inputRef.current?.focus(); inputRef.current?.select(); },
    loadMore: expected => {
      if (expected !== queryRef.current || expected !== resultsQueryRef.current) return;
      return loadResultsPage(expected);
    },
    /* Обложка трека в этом списке — источник полёта в плеер. Ищем только
       ВНУТРИ своей вёрстки, а не по всему экрану: те же data-sewer-art стоят
       на строках экрана артиста и на карточках главной, и общий поиск отдал бы
       элемент из невидимой вкладки. */
    findArt: (id) => listRef.current?.querySelector(`[data-sewer-art="${CSS.escape(String(id))}"]`) || null,
  }));

  const hasResults = results.length > 0 || users.length > 0;
  /* состояние «пусто»: нечего искать, и поле стоит по центру крупным.
     Поле то же самое, что и с результатами — меняются только отступы и
     кегль, одним transition'ом (см. шапку ниже) */
  const idle = !query.trim() && !loading && !hasResults;

  const doSearch = async (q, off = 0) => {
    if (!q.trim() || !scAuth) return;
    const seq = ++reqSeq.current;
    /* в soundcloud уходит очищенный запрос: «lux aeterna (archive)» и
       «✞трек✞» там не находятся — скобок и крестов в индексе нет */
    const sq = scQueryFor(q);
    loadingRef.current = true;
    setLoading(true);
    try {
      const [tracksRes, usersRes] = await Promise.all([
        window.electronAPI.scFetch(
          `https://api-v2.soundcloud.com/search/tracks?q=${encodeURIComponent(sq)}&limit=20&offset=${off}`,
          scAuth.token, scAuth.clientId
        ),
        off === 0
          ? window.electronAPI.scFetch(
              `https://api-v2.soundcloud.com/search/users?q=${encodeURIComponent(sq)}&limit=4`,
              scAuth.token, scAuth.clientId
            )
          : Promise.resolve(null),
      ]);
      /* ⚠️ Здесь был `queryRef.current !== q` и `return` — то есть устаревший
         ответ уходил, не погасив `loading`. Пока следующий запрос в пути, это
         незаметно, но если поле к тому моменту уже очистили, спиннер оставался
         крутиться в пустом поле навсегда, а вкладка — в состоянии «идёт
         поиск». Теперь запрос помечен номером: состояние правит только
         последний, а гашение `loading` — ниже, общим путём */
      if (seq !== reqSeq.current) return;
      const newTracks = (tracksRes?.data?.collection || []).map(raw => {
        const mapped = mapScTrack(raw, T('no_title'));
        /* переименованный вручную трек не чистим: это имя дал человек */
        return SC_TITLES.has(scTitleKey(mapped.id)) ? mapped : cleanScTrackForSearch(mapped);
      });
      if (off === 0) {
        resultsQueryRef.current = q;
        setResults(newTracks);
        if (Array.isArray(tracksRes?.data?.collection)) onResultsLoaded?.(newTracks, 'search', q, true);
        setUsers((usersRes?.data?.collection || []).map(u => ({
          id: u.id, username: u.username,
          avatarUrl: u.avatar_url,
          followersCount: u.followers_count,
          bannerUrl: u.visuals?.visuals?.[0]?.visual_url || null,
        })));
        /* запрос в историю — только когда он что-то нашёл. Иначе список
           забивался бы опечатками и пустыми результатами, а он для того
           и нужен, чтобы по нему возвращаться к удачному запросу */
        if (newTracks.length > 0 || usersRes?.data?.collection?.length > 0) pushRecent(q);
      } else {
        setResults(prev => [...prev, ...newTracks]);
        if (newTracks.length > 0) onResultsLoaded?.(newTracks, 'search', q);
      }
      setHasMore(!!tracksRes?.data?.next_href);
      hasMoreRef.current = !!tracksRes?.data?.next_href;
      offsetRef.current = off + 20;
    } catch {
      /* мост отказал (уходящее окно, не дошла команда): выдача остаётся
         прежней, но спиннер обязан погаснуть */
    }
    if (seq !== reqSeq.current) return;
    loadingRef.current = false;
    setLoading(false);
  };

  const loadResultsPage = query => {
    const pending = playbackPageRef.current;
    if (pending?.query === query && pending.seq === reqSeq.current) return pending.promise;
    if (!hasMoreRef.current || loadingRef.current) return;
    const promise = doSearch(query, offsetRef.current);
    const page = { query, seq:reqSeq.current, promise };
    playbackPageRef.current = page;
    promise.finally(() => { if (playbackPageRef.current === page) playbackPageRef.current = null; });
    return promise;
  };

  /* История запросов. Список без повторов (регистр не важен: «Travis» и
     «travis» — один и тот же запрос) и всегда свежие первыми. Запись
     делается здесь, а не в useEffect на results: апдейт-эффект сработал бы
     и при догрузке второй страницы, где запрос прежний.
     На диск пишем отдельным эффектом: localStorage внутри апдейтера —
     побочный эффект во время рендера, и StrictMode вызвал бы его дважды. */
  const pushRecent = (q) => {
    const s = q.trim();
    if (!s) return;
    setRecent(prev => [s, ...prev.filter(x => x.toLowerCase() !== s.toLowerCase())].slice(0, RECENT_MAX));
  };
  useEffect(() => { saveRecent(recent); }, [recent]);

  /* Уход со вкладки должен уводить и фокус. `pointerEvents:'none'` на корне
     блокирует мышь, но не фокус: поле остаётся активным элементом — курсор
     мигает в невидимом вводе, клавиатура (Enter, стрелки, Ctrl+F-состояния)
     продолжает жить в скрытой вкладке. blur здесь, а не в App: ref на поле
     живёт в этом компоненте. */
  useEffect(() => {
    if (!visible && document.activeElement === inputRef.current) inputRef.current?.blur();
  }, [visible]);

  /* Переезд поля сделан transform'ом, а не `top`. `top` в процентах ↔ `top`
     в пикселях — это layout на каждом кадре перехода, и в WebView2 поле
     дёргалось, а не ехало. transform уходит на композитор, layout не трогает.
     26% — та же точка покоя, что была у `top:26%`: высоту вкладки меряем
     ResizeObserver'ом, чтобы переезд оставался честным при ресайзе окна. */
  const rootRef = useRef(null);
  const [rootH, setRootH] = useState(0);
  useLayoutEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const measure = () => setRootH(el.clientHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [scAuth]);
  const idleShift = Math.max(0, rootH * 0.26 - 22);

  const applyRecent = (q) => {
    setQuery(q);
    queryRef.current = q;
    setResults([]); setUsers([]); offsetRef.current = 0;
    doSearch(q, 0);
    inputRef.current?.focus();
  };

  const clearRecent = () => { setRecent([]); saveRecent([]); };

  /* Поле опустело: всё, что «в пути», больше не нужно. Номер запроса
     сдвигаем — ответ, пришедший позже, уже не тронет ни выдачу, ни спиннер
     (раньше он возвращался по проверке queryRef и оставлял `loading`
     включённым: спиннер крутился в пустом поле до следующего поиска). */
  const resetSearch = () => {
    /* и таймер тоже: иначе отложенный поиск по прошлому запросу прилетит
       уже в очищенное поле — с номером запроса он станет «последним» и
       нарисует выдачу для стёртого запроса */
    clearTimeout(debounceRef.current);
    reqSeq.current++;
    loadingRef.current = false;
    setLoading(false);
    setResults([]); setUsers([]); offsetRef.current = 0; setHasMore(false);
  };

  const handleInput = e => {
    const q = e.target.value;
    setQuery(q);
    queryRef.current = q;
    clearTimeout(debounceRef.current);
    if (!q.trim()) { resetSearch(); return; }
    /* 150 мс: api-v2 отвечает за 200–500 мс, так что 380 мс дебаунса были
       самой большой задержкой на пути «отпустил клавишу → увидел выдачу» —
       больше, чем сам запрос. Устаревшие ответы отсекает queryRef ниже, а
       лишние запросы гасит сам дебаунс: печатают быстрее 6–7 символов в
       секунду редко */
    debounceRef.current = setTimeout(() => doSearch(q, 0), 150);
  };

  const clear = () => {
    setQuery(''); queryRef.current = '';
    resetSearch();
    inputRef.current?.focus();
  };

  const handleKey = e => {
    if (e.key === 'Escape') { e.stopPropagation(); if (query) clear(); }
    /* Enter отменяет дебаунс и ищет сразу — иначе пришлось бы ждать 380ms
       после того, как человек уже отпустил кнопку и начал нажимать трек */
    else if (e.key === 'Enter') {
      clearTimeout(debounceRef.current);
      if (query.trim()) doSearch(query.trim(), 0);
    }
  };

  const handleScroll = e => {
    if (!hasMore || loadingRef.current) return;
    const el = e.currentTarget;
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 120) loadResultsPage(query.trim());
  };

  /* подложка-подсказка под полем в состоянии покоя. Раньше вместо неё
     стоял одинокий хайдрайвер «Ctrl+F» в плейсхолдере: подсказка исчезала
     на первом же напечатанном символе, то есть ровно тогда, когда она
     нужна. Здесь она живёт отдельно от поля и не конкурирует с текстом. */
  const keycap = (text) => (
    <span style={{
      display:'inline-block', padding:'2px 6px', margin:'0 2px', borderRadius:5,
      background:'rgba(255,255,255,0.055)', border:'1px solid rgba(255,255,255,0.05)',
      fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.32)', fontFamily:'inherit',
    }}>{text}</span>
  );

  const top = results[0];
  const rest = results.slice(1);

  /* ⚠️ `visibility` здесь не для анимации, а для hit-testing. В WebView2
     (как и в Chromium вообще) `opacity:0` НЕ исключает элемент из hit-test:
     он невидим, но клики по-прежнему ловит, если у потомков свой
     `pointerEvents`. `pointerEvents:'none'` на корне это чинит только пока
     потомок не переопределил его обратно ('auto' на результатах, на карточке
     пользователя). Вкладка поиска лежит в дереве ПОСЛЕ плеера, то есть
     выше его по порядку отрисовки — и её невидимые результаты перехватывали
     клики в плеере. Ровно жалоба «ушёл с поиска, а он всё ещё нажимается».
     `visibility:hidden` выключает hit-test гарантированно на всём поддереве,
     а transition на visibility возвращает элемент в поток мгновенно при
     появлении (задержка только на скрытие — чтобы не рубить анимацию opacity).
     Тот же приём теперь общий для всех вкладок — stackRoot; здесь остаётся
     короткий fade (0.14s), отличный от остальных. */
  const rootStyle = stackRoot(visible);

  /* Без входа в soundcloud искать нечем: doSearch выходит на первой строке,
     и вкладка выглядела как рабочая — можно было напечатать запрос и
     получить «ничего не найдено», то есть вины поиска, хотя запрос не
     уходил никуда. Показываем то же приглашение, что на вкладке
     плейлистов и на экране артиста: иконка, одна фраза, кнопка входа.
     Ранний return — хуков после useImperativeHandle в SearchView нет,
     так что порядок вызовов не ломается. */
  if (!scAuth) {
    return (
      <div style={rootStyle}>
        <div style={{
          display:'flex', flexDirection:'column', alignItems:'center', justifyContent:'center',
          minHeight:'calc(100vh - 180px)', gap:22, textAlign:'center', padding:'0 40px',
        }}>
          <div style={{
            width:72, height:72, borderRadius:20,
            background:'rgba(255,255,255,0.035)',
            display:'flex', alignItems:'center', justifyContent:'center', flexShrink:0,
          }}>
            <svg width="32" height="32" fill="none" stroke="rgba(255,255,255,0.3)" strokeWidth="1.5" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35" strokeLinecap="round"/>
            </svg>
          </div>
          <div style={{fontSize:'var(--fs-md)', color:'rgba(255,255,255,0.32)', lineHeight:1.6, maxWidth:340}}>
            {T('sc_hint').split('\n').map((l, i) => <span key={i}>{l}{i === 0 && <br/>}</span>)}
          </div>
          <button onClick={onLogin} style={{
            display:'flex', alignItems:'center', gap:8,
            background:'rgba(255,85,0,0.1)', border:'none', borderRadius:10,
            padding:'9px 18px', fontSize:'var(--fs-md)', fontWeight:500,
            color:'rgba(255,130,60,0.85)', cursor:'pointer', fontFamily:'inherit',
            transition:'background 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,85,0,0.17)'; }}
            onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,85,0,0.1)'; }}>
            <SoundCloudIcon size={14} fill="rgba(255,130,60,0.9)"/>
            {T('login_sc')}
          </button>
        </div>
      </div>
    );
  }

  return (
    <div style={rootStyle} ref={rootRef}>
      {/* ── шапка ───────────────────────────────────────────────────────────
          Одно поле в обоих состояниях: в покое оно крупнее и стоит ниже,
          с результатами — прижато к верху, но остаётся читаемым: кегль
          опускается до --fs-lg, а ширина ограничена 560px, чтобы это не была
          растянутая на весь экран тонкая полоска. Переезжает не сам элемент,
          а контейнер — через transform, а не top: top в процентах и top в
          пикселях анимируются через layout, и поле дёргалось. */}
      <div data-motion-position="" style={{
        position:'absolute', left:0, right:0, top:22,
        transform: idle ? `translateY(${idleShift}px)` : 'translateY(0)',
        /* пока высота не измерена, переезда нет: иначе первый рендер даёт
           translateY(0) и браузер «доезжает» до правильной точки сам */
        transition: rootH ? 'transform 0.42s cubic-bezier(0.22,1,0.36,1)' : 'none',
        padding:'0 52px', zIndex:2, pointerEvents:'none',
      }}>
        <div data-motion-position="" style={{
          position:'relative', margin:'0 auto', width:'100%',
          maxWidth: idle ? 420 : 560,
          background: focused
            ? 'rgba(255,255,255,0.075)'
            : (hasResults || query.trim() ? 'rgba(255,255,255,0.05)' : 'rgba(255,255,255,0.035)'),
          /* Рамки нет ни в одном состоянии, включая фокус. Акцентная обводка
             была единственной цветной линией на вкладке и читалась рамкой поля
             ввода из чужого интерфейса — ровно то, за что уже ругали кнопку
             лайка (см. комментарий в SearchTrackRow). Остаётся только фон:
             он и говорит «здесь печатают», но не диктует форму. */
          border:'1px solid transparent',
          borderRadius: idle ? 18 : 14,
          transition:'background 0.2s ease, border-radius 0.42s cubic-bezier(0.22,1,0.36,1), max-width 0.42s cubic-bezier(0.22,1,0.36,1)',
          pointerEvents:'auto',
        }}>
          <svg width={idle ? 18 : 16} height={idle ? 18 : 16} fill="none" stroke="currentColor"
            strokeWidth="2.2" viewBox="0 0 24 24"
            style={{
              position:'absolute', left: idle ? 22 : 18, top:'50%', translate:'0 -50%',
              pointerEvents:'none', flexShrink:0,
              color: focused ? 'rgba(255,255,255,0.42)' : 'rgba(255,255,255,0.24)',
              transition:'color 0.2s ease',
            }}>
            <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35" strokeLinecap="round"/>
          </svg>
          <input data-motion-position=""
            ref={inputRef}
            value={query}
            onChange={handleInput}
            onKeyDown={handleKey}
            onFocus={() => setFocused(true)}
            onBlur={() => setFocused(false)}
            placeholder={idle ? T('search_ph') : T('search_hinted')}
            style={{
              width:'100%', background:'transparent', border:'none', outline:'none',
              padding: idle ? '15px 52px' : '14px 48px 14px 46px',
              color: idle ? '#ededf4' : 'rgba(255,255,255,0.86)',
              fontSize: idle ? 'var(--fs-xl)' : 'var(--fs-lg)',
              fontFamily:'inherit', textAlign:'center',
              transition:'padding 0.42s cubic-bezier(0.22,1,0.36,1), font-size 0.42s cubic-bezier(0.22,1,0.36,1)',
            }}
          />
          {/* крестик и спиннер делят одно место: пока идёт запрос, крестик
              убирать нельзя — он отменяет ввод, а не запрос */}
          {loading
            ? <div style={{position:'absolute', right: idle ? 20 : 17, top:'50%', translate:'0 -50%',
                width:14, height:14, borderRadius:'50%', pointerEvents:'none',
                border:'2px solid rgba(255,255,255,0.14)', borderTopColor:'rgba(255,255,255,0.5)',
                animation:'spin 0.7s linear infinite'}}/>
            : query && (
              <div onClick={clear} role="button" aria-label={T('del')}
                style={{
                  position:'absolute', right: idle ? 18 : 15, top:'50%', translate:'0 -50%',
                  width: idle ? 20 : 19, height: idle ? 20 : 19, borderRadius:'50%',
                  display:'flex', alignItems:'center', justifyContent:'center',
                  color:'rgba(255,255,255,0.28)', cursor:'pointer',
                  transition:'background 0.15s, color 0.15s',
                }}
                onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.08)'; e.currentTarget.style.color='rgba(255,255,255,0.6)'; }}
                onMouseLeave={e => { e.currentTarget.style.background='transparent'; e.currentTarget.style.color='rgba(255,255,255,0.28)'; }}>
                <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                  strokeWidth="2.4" strokeLinecap="round">
                  <line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/>
                </svg>
              </div>
            )}
        </div>
      </div>

      {/* ── покой: поле по центру, под ним история запросов ─────────────────
          Раньше здесь была пустота до самого низа. Теперь то же пустое
          место занято историей — она и есть ответ на «что тут вообще
          делать», и она же убирает необходимость запоминать, что поиск
          существует. */}
      {idle && (
        <div data-motion-position="" style={{
          position:'absolute', left:0, right:0, top:'26%',
          marginTop: idle ? 96 : 0,
          padding:'0 52px', pointerEvents:'none',
          transition:'margin-top 0.42s cubic-bezier(0.22,1,0.36,1)',
        }}>
          {recent.length > 0 && (
            <div style={{maxWidth:420, margin:'0 auto', pointerEvents:'auto'}}>
              <div style={{display:'flex', alignItems:'center', gap:12, marginBottom:12}}>
                <div style={{fontSize:'var(--fs-eyebrow)', letterSpacing:'0.12em', textTransform:'uppercase',
                  color:'rgba(255,255,255,0.2)', fontWeight:500, flexShrink:0}}>
                  {T('search_recent')}
                </div>
                <div style={{flex:1, height:1, background:'rgba(255,255,255,0.05)'}}/>
                <div onClick={clearRecent}
                  style={{
                    fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.22)',
                    cursor:'pointer', padding:'3px 9px', borderRadius:999, flexShrink:0,
                    transition:'color 0.15s, background 0.15s',
                  }}
                  onMouseEnter={e => { e.currentTarget.style.color='rgba(255,255,255,0.5)'; e.currentTarget.style.background='rgba(255,255,255,0.055)'; }}
                  onMouseLeave={e => { e.currentTarget.style.color='rgba(255,255,255,0.22)'; e.currentTarget.style.background='transparent'; }}>
                  {T('search_recent_clear')}
                </div>
              </div>
              <div style={{display:'flex', flexWrap:'wrap', gap:7}}>
                {recent.map(q => (
                  <div key={q} onClick={() => applyRecent(q)}
                    style={{
                      display:'flex', alignItems:'center', gap:7,
                      padding:'7px 13px', borderRadius:999,
                      background:'rgba(255,255,255,0.04)',
                      color:'rgba(255,255,255,0.6)',
                      fontSize:'var(--fs-sm)', cursor:'pointer',
                      transition:'background 0.15s, color 0.15s',
                      maxWidth:'100%',
                    }}
                    onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.08)'; e.currentTarget.style.color='rgba(255,255,255,0.85)'; }}
                    onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.04)'; e.currentTarget.style.color='rgba(255,255,255,0.6)'; }}>
                    <svg width="11" height="11" fill="none" stroke="currentColor" strokeWidth="2"
                      strokeLinecap="round" style={{flexShrink:0, opacity:0.5}} viewBox="0 0 24 24">
                      <circle cx="11" cy="11" r="8"/><path d="m21 21-4.35-4.35"/>
                    </svg>
                    <span style={{overflow:'hidden', textOverflow:'ellipsis', whiteSpace:'nowrap'}}>{q}</span>
                  </div>
                ))}
              </div>
            </div>
          )}
          <div style={{
            marginTop: recent.length > 0 ? 30 : 0, textAlign:'center',
            fontSize:'var(--fs-md)', color:'rgba(255,255,255,0.24)', lineHeight:1.65,
          }}>
            {T('search_hint').split('\n').map((l, i) => <span key={i}>{l}{i === 0 && <br/>}</span>)}
          </div>
          <div style={{marginTop:16, textAlign:'center', fontSize:'var(--fs-xs)', color:'rgba(255,255,255,0.16)'}}>
            {keycap('Ctrl')} {keycap('F')}
          </div>
        </div>
      )}

      {/* скелет первой загрузки — до первых результатов */}
      {!idle && !hasResults && loading && (
        <div style={{position:'absolute', left:52, right:52, top:'calc(22px + 64px)'}}>
          <SearchSkeleton/>
        </div>
      )}

      {/* пустой результат */}
      {!idle && !hasResults && !loading && query.trim() && (
        <div style={{
          position:'absolute', left:0, right:0, top:'calc(22px + 100px)', textAlign:'center',
          padding:'0 52px',
        }}>
          <div style={{
            width:64, height:64, borderRadius:20, margin:'0 auto 16px',
            background:'rgba(255,255,255,0.03)',
            display:'flex', alignItems:'center', justifyContent:'center',
          }}>
            <svg width="27" height="27" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.7" viewBox="0 0 24 24">
              <circle cx="11" cy="11" r="7"/><path d="m21 21-4.35-4.35" strokeLinecap="round"/>
            </svg>
          </div>
          <div style={{fontSize:'var(--fs-md)', color:'rgba(255,255,255,0.3)'}}>{T('not_found')}</div>
          <div style={{
            marginTop:14, display:'inline-flex', alignItems:'center', gap:8,
            padding:'7px 14px', borderRadius:999, background:'rgba(255,255,255,0.04)',
            fontSize:'var(--fs-sm)', color:'rgba(255,255,255,0.55)', cursor:'pointer',
            transition:'background 0.15s, color 0.15s',
          }}
            onMouseEnter={e => { e.currentTarget.style.background='rgba(255,255,255,0.08)'; e.currentTarget.style.color='rgba(255,255,255,0.8)'; }}
            onMouseLeave={e => { e.currentTarget.style.background='rgba(255,255,255,0.04)'; e.currentTarget.style.color='rgba(255,255,255,0.55)'; }}
            onClick={clear}>
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"
              strokeWidth="2.2" strokeLinecap="round">
              <polyline points="9 14 4 9 9 4"/><path d="M20 20v-7a4 4 0 0 0-4-4H4"/>
            </svg>
            {T('search_ph')}
          </div>
        </div>
      )}

      {/* ── результаты ────────────────────────────────────────────────────
          Лучшее → исполнители → треки. Лучшее вынесено из списка треков,
          чтобы один и тот же результат не печатался дважды; список
          начинается со второго. */}
      {hasResults && (
        <div ref={listRef} onScroll={handleScroll}
          className="scroll-thin"
          style={{
            position:'absolute', left:0, right:10,
            top: idle ? 0 : 'calc(22px + 64px)', bottom:0,
            overflowY:'auto', padding:'16px 52px 32px',
            /* ❌ был `willChange:'transform'`, хотя transform у этого
               элемента НИКОГДА не меняется — он просто скроллится.
               подсказка браузеру «готовь слой под transform» тут
               бессмысленна: держала лишний слой на всю область
               результатов поиска на всё время её жизни. */
          }}>
          {/* «Лучшее» и исполнители стоят друг ПОД ДРУГОМ, а не рядом.
              Рядом они съедали бы ширину: карточке «лучшего» в колонке
              340px имя трека обрезалось на втором-третьем слове, а ради
              одного трека, который и так вынесен наверх, это плохой размен.
              Широкая полоса — та же, что была на главной, и заголовок читается. */}
          {top && (
            <div style={{marginBottom:28}}>
              <div style={{fontSize:'var(--fs-eyebrow)', letterSpacing:'0.12em', textTransform:'uppercase',
                color:'rgba(255,255,255,0.22)', fontWeight:500, marginBottom:11}}>
                {T('search_best')}
              </div>
              <SearchTopResult track={top}
                onContextMenu={onTrackMenu}
                isLiked={likedIds.has(top.id)}
                onLike={() => onLike(top)}
                onSelect={() => onSelectTrack(top, results, resultsQueryRef.current)}
                onPlay={() => onPlayTrack(top, results, resultsQueryRef.current)}
                isLoading={loadingTrackId === top.id}
                isError={errorTrackId === top.id}
                artHidden={heroId != null && top.id === heroId}
                glowOff={glowOff}/>
            </div>
          )}

          {users.length > 0 && (
            <div style={{marginBottom:28}}>
              <div style={{fontSize:'var(--fs-eyebrow)', letterSpacing:'0.12em', textTransform:'uppercase',
                color:'rgba(255,255,255,0.22)', fontWeight:500, marginBottom:9}}>
                {T('artists')}
              </div>
              {/* Ровно четыре колонки, а не auto-fill: исполнителей в выдаче
                  всегда ≤4, и при auto-fill на ~720px колонки выходили три —
                  четвёртый падал на вторую строку и висел в ней один.
                  Окно не изменяется размером (resizable:false), места хватает. */}
              <div style={{display:'grid', gridTemplateColumns:'repeat(4, minmax(0, 1fr))', gap:10}}>
                {users.slice(0, 4).map(u => (
                  <SearchArtistCard key={u.id} user={u} onClick={() => onArtistClick?.(u)}/>
                ))}
              </div>
            </div>
          )}

          {rest.length > 0 && (
            <div>
              <div style={{fontSize:'var(--fs-eyebrow)', letterSpacing:'0.12em', textTransform:'uppercase',
                color:'rgba(255,255,255,0.22)', fontWeight:500, marginBottom:8}}>
                {T('tracks_label')}
              </div>
              {rest.map(t => (
                <SearchTrackRow key={t.id} track={t}
                  onContextMenu={onTrackMenu}
                  isLiked={likedIds.has(t.id)}
                  onLike={() => onLike(t)}
                  onClick={() => onSelectTrack(t, results, resultsQueryRef.current)}
                  onCoverClick={() => onPlayTrack(t, results, resultsQueryRef.current)}
                  isLoading={loadingTrackId === t.id}
                  isError={errorTrackId === t.id}
                  artHidden={heroId != null && t.id === heroId}
                  hideDividers={hideDividers}/>
              ))}
              {loading && (
                <div style={{display:'flex', justifyContent:'center', padding:'20px 0'}}>
                  <div style={{width:15, height:15, borderRadius:'50%',
                    border:'2px solid rgba(255,255,255,0.14)', borderTopColor:'rgba(255,255,255,0.45)',
                    animation:'spin 0.7s linear infinite'}}/>
                </div>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
});

export { SearchView }
