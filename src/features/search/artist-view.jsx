import React, { useState, useRef, useEffect } from 'react'
import { motion, LayoutGroup } from 'framer-motion'
import { useLang } from '../../shared/i18n/language.js'
import { mapScTrack } from '../../soundcloud/track-mapping.js'
import { softenScName, tidyScArtist } from '../../soundcloud/track-titles.js'
import { extractAccentColor } from '../../shared/theme/cover-accent.js'
import { stackRoot } from '../../shared/ui/stack-root.js'
import { CoverTint } from '../../shared/tracks/album-art.jsx'
import { SelectionFill } from '../../shared/ui/choice-controls.jsx'
import { SoundCloudIcon } from '../../soundcloud/icons.jsx'
import { TrackRowSkeleton } from '../../shared/tracks/skeletons.jsx'
import { SearchTrackRow } from './search-track-row.jsx'
import { checkSoundCloudFollowing } from '../../soundcloud/soundcloud-followings.js'

const ARTIST_PROFILE_CACHE_LIMIT = 128;

/* ── ArtistView ──────────────────────────────────────────────────────────── */
const ArtistView = React.forwardRef(function ArtistView({ artist, visible, onClose, scAuth, likedIds, onLike, onPlayTrack, onSelectTrack, onTrackMenu,
                      loadingTrackId, errorTrackId, artistCacheRef, onFollow,
                      onTracksAppended, onLogin, hideDividers, glowOff }, ref) {
  const t = useLang();
  const [tab, setTab] = useState('popular');
  const [fetched, setFetched] = useState(null);
  const [artistTracks, setArtistTracks] = useState([]);
  const [tracksLoading, setTracksLoading] = useState(false);
  const [tracksError, setTracksError] = useState(null);
  const [fetchKey, setFetchKey] = useState(0);
  const [nextHref, setNextHref] = useState(null);
  const nextHrefRef = useRef(null);
  const [loadingMore, setLoadingMore] = useState(false);
  const loadingMoreRef = useRef(false);
  const tabCacheRef = useRef({});
  const scrollContainerRef = useRef(null);
  const tabReqRef = useRef(0);
  const [followStatus, setFollowStatus] = useState(null);
  const [followCheckVersion, setFollowCheckVersion] = useState(0);
  const [glowRgb, setGlowRgb] = useState(null);
  const [avatarBroken, setAvatarBroken] = useState(false);

  const mapTrack = tr => mapScTrack(tr);

  const TABS = [
    { id: 'popular', label: t('artist_popular') },
    { id: 'tracks',  label: t('artist_tracks')  },
  ];

  useEffect(() => {
    if (!artist) return;
    tabCacheRef.current = {};
    setTab('popular'); setFetched(null); setArtistTracks([]);
    setFollowStatus(null);
    setAvatarBroken(false); setGlowRgb(null);
  }, [artist?.id, artist?.username]);

  useEffect(() => {
    if (!visible || !scAuth || (!artist?.id && !artist?.username)) return;
    const cacheKey = artist.id ? String(artist.id) : artist.username?.toLowerCase();
    const cached = artistCacheRef?.current?.get(cacheKey);
    if (cached) {
      artistCacheRef.current.delete(cacheKey);
      artistCacheRef.current.set(cacheKey, cached);
      setFetched(cached);
      return;
    }
    let cancelled = false;
    (async () => {
      try {
        let userId = artist.id;
        if (!userId) {
          const s = await window.electronAPI.scFetch(
            `https://api-v2.soundcloud.com/search/users?q=${encodeURIComponent(softenScName(artist.username))}&limit=1`,
            scAuth.token, scAuth.clientId
          );
          if (cancelled) return;
          userId = s.data?.collection?.[0]?.id;
          if (!userId) return;
        }
        const res = await window.electronAPI.scFetch(
          `https://api-v2.soundcloud.com/users/${userId}`,
          scAuth.token, scAuth.clientId
        );
        if (cancelled) return;
        const u = res.data;
        if (!u) return;
        const data = {
          id: u.id,
          username: u.username,
          avatarUrl: u.avatar_url ? u.avatar_url.replace('-large', '-t500x500') : null,
          followersCount: u.followers_count,
          bannerUrl: u.visuals?.visuals?.[0]?.visual_url || null,
        };
        const cache = artistCacheRef?.current;
        if (cache) {
          cache.set(cacheKey, data);
          if (cache.size > ARTIST_PROFILE_CACHE_LIMIT) cache.delete(cache.keys().next().value);
        }
        setFetched(data);
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [visible, artist?.id, artist?.username, scAuth, artistCacheRef]);

  const profileId = fetched?.id || artist?.id || null;
  const playbackKey = `${profileId}:${tab}`;
  const follow = followStatus?.profileId === profileId && followStatus.auth === scAuth ? followStatus : null;
  const isFollowing = follow?.following;

  useEffect(() => {
    if (!visible || !scAuth || !profileId) return;
    const controller = new AbortController();
    setFollowStatus(null);
    checkSoundCloudFollowing(window.electronAPI.scFetch, scAuth, profileId, controller.signal).then(following => {
      if (!controller.signal.aborted) setFollowStatus({ profileId, auth: scAuth, following });
    });
    return () => controller.abort();
  }, [visible, profileId, scAuth, followCheckVersion]);

  const handleSubscribeClick = async () => {
    if (typeof isFollowing !== 'boolean' || !onFollow || follow.busy) return;
    const pending = { ...follow, busy: true };
    setFollowStatus(pending);
    const result = await onFollow(profileId, isFollowing);
    setFollowStatus(current => current === pending ? { ...follow, following: result ?? isFollowing } : current);
  };

  useEffect(() => {
    if (!visible || !scAuth || !profileId) return;

    const cached = tabCacheRef.current[tab];
    if (cached) {
      setTracksLoading(false);
      setTracksError(null);
      setArtistTracks(cached.tracks);
      nextHrefRef.current = cached.nextHref;
      setNextHref(cached.nextHref);
      return;
    }

    const reqId = ++tabReqRef.current;
    setArtistTracks([]);
    setTracksError(null);
    nextHrefRef.current = null;
    setNextHref(null);
    setTracksLoading(true);
    const urls = {
      popular: `https://api-v2.soundcloud.com/users/${profileId}/toptracks?limit=20`,
      tracks:  `https://api-v2.soundcloud.com/users/${profileId}/tracks?limit=20`,
    };
    const url = urls[tab];
    if (!url) { setTracksLoading(false); return; }
    window.electronAPI.scFetch(url, scAuth.token, scAuth.clientId).then(res => {
      if (tabReqRef.current !== reqId) return;
      const items = res.data?.collection || [];
      const mapped = items.map(mapTrack);
      const nh = res.data?.next_href || null;
      tabCacheRef.current[tab] = { tracks: mapped, nextHref: nh };
      setArtistTracks(mapped);
      nextHrefRef.current = nh;
      setNextHref(nh);
    }).catch(() => {
      if (tabReqRef.current === reqId) setTracksError(t('error_retry') || 'Ошибка загрузки');
    }).finally(() => { if (tabReqRef.current === reqId) setTracksLoading(false); });
  }, [tab, profileId, visible, fetchKey]);

  useEffect(() => {
    if (tracksLoading || loadingMore || !nextHrefRef.current) return;
    const el = scrollContainerRef.current;
    if (!el || el.scrollHeight > el.clientHeight) return;
    loadMore();
  }, [tracksLoading, loadingMore]);

  const loadMore = async () => {
    if (!nextHrefRef.current || loadingMoreRef.current || !scAuth) return;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    const href = nextHrefRef.current;
    const currentTab = tab;
    const request = tabReqRef.current;
    try {
      const res = await window.electronAPI.scFetch(href, scAuth.token, scAuth.clientId);
      if (request !== tabReqRef.current || href !== nextHrefRef.current) return;
      const newTracks = (res.data?.collection || []).map(mapTrack);
      const nh = res.data?.next_href || null;
      nextHrefRef.current = nh;
      setNextHref(nh);
      setArtistTracks(prev => {
        const updated = [...prev, ...newTracks];
        if (tabCacheRef.current[currentTab]) {
          tabCacheRef.current[currentTab] = { tracks: updated, nextHref: nh };
        }
        return updated;
      });
      /* очередью играет сам список артиста (см. onCoverClick ниже), поэтому
         догруженные треки надо в неё доставить — иначе next упрётся в
         конец снимка, сделанного в момент клика, и уйдёт в лайки */
      onTracksAppended?.(newTracks, 'artist', playbackKey);
    } catch {} finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };
  React.useImperativeHandle(ref, () => ({
    loadMore: expected => expected === playbackKey ? loadMore() : undefined,
  }));

  const profile = fetched ? { ...artist, ...fetched } : artist;
  const playbackOrigin = { kind:'artist', key:playbackKey };
  const avatarUrl = profile?.avatarUrl || null;

  /* мягкое пятно за аватаром — цвет берём из самой картинки тем же
     extractAccentColor, что и акцент обложки (кэш по url + один кадр
     32×32, размер пятна на работу не влияет). Без filter:blur() — мягкость
     даёт сам градиент, а блюр на боксе в три аватара это ровно тот
     полноэкранный фильтр, от которого отказались в AmbientGlow */
  useEffect(() => {
    if (!avatarUrl) { setGlowRgb(null); return; }
    let dead = false;
    extractAccentColor(avatarUrl).then(c => {
      if (dead || !c) return;
      setGlowRgb(`${c.r}, ${c.g}, ${c.b}`);
    });
    return () => { dead = true; };
  }, [avatarUrl]);

  const AV = 168;                                   /* аватар */
  /* что сейчас в колонке — вкладка + состояние. ключ меняется при
     переключении вкладки и при появлении списка после скелета, и вся колонка
     один раз коротко проявляется. это единственная анимация смены: строки
     сами ничего не анимируют, иначе двадцать отдельных анимаций на
     переключении и давали лаг */
  const contentKey = `${tab}|${tracksLoading ? 'load' : tracksError ? 'err' : artistTracks.length ? 'list' : 'empty'}`;
  const rise = (delay) => ({
    initial: false,
    animate: visible ? { opacity: 1, y: 0 } : { opacity: 0, y: 10 },
    transition: { duration: 0.42, ease: [0.22, 1, 0.36, 1], delay: visible ? delay : 0 },
  });
  const canPlay = !!(onPlayTrack && artistTracks.length && !tracksLoading);

  return (
    <div style={{
      ...stackRoot(visible, 0.18),
      display: 'flex', flexDirection: 'column',
      overflow: 'hidden',
    }}>
      <div style={{ position: 'relative', flexShrink: 0 }}>
        <button type="button" className="artist-back" onClick={onClose} aria-label={t('back')}
          tabIndex={visible ? 0 : -1}>
          <img src="../assets/back.png" alt="" draggable="false"/>
        </button>
        <motion.div data-motion-spatial="" {...rise(0.02)} style={{
          display: 'flex', alignItems: 'center', gap: 24,
          width: 'calc(100% - 104px)', maxWidth: 760, margin: '0 auto', padding: '16px 0 14px',
        }}>
          {/* аватар в пятне своего цвета */}
          <div style={{ position: 'relative', flexShrink: 0, display: 'grid', placeItems: 'center' }}>
            {glowRgb && !glowOff && (
              <div style={{
                position: 'absolute',
                width: AV * 3.6, height: AV * 3.6, borderRadius: '50%',
                background: `radial-gradient(circle closest-side at center,
                  rgba(${glowRgb},0.20) 0%, rgba(${glowRgb},0.11) 30%, rgba(${glowRgb},0.045) 55%,
                  rgba(${glowRgb},0.012) 76%, rgba(${glowRgb},0) 100%)`,
                pointerEvents: 'none',
              }}/>
            )}
            <div style={{
              position: 'relative', isolation: 'isolate', width: AV, height: AV, borderRadius: 30, overflow: 'hidden',
              background: '#111116',
              boxShadow: '0 0 0 1px rgba(255,255,255,0.075), 0 18px 44px rgba(0,0,0,0.55)',
            }}>
              {avatarUrl && !avatarBroken
                ? <>
                    <img src={avatarUrl} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
                      onError={() => setAvatarBroken(true)}/>
                    <CoverTint/>
                  </>
                : <div style={{ width: '100%', height: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    <svg width="56" height="56" fill="none" stroke="rgba(255,255,255,0.16)" strokeWidth="1.3" viewBox="0 0 24 24">
                      <circle cx="12" cy="8" r="4"/><path d="M4 20c0-4 3.6-7 8-7s8 3 8 7"/>
                    </svg>
                  </div>}

            </div>
          </div>

          <div style={{ position: 'relative', minWidth: 0 }}>
            <h1 style={{
              margin: '0 0 6px', fontSize: 'clamp(15px, 2vw, 22px)', fontWeight: 700,
              letterSpacing: '-0.022em', lineHeight: 1.12, color: 'var(--text)',
              overflowWrap: 'anywhere',
              display: '-webkit-box', WebkitLineClamp: 3, WebkitBoxOrient: 'vertical', overflow: 'hidden',
            }}>{tidyScArtist(profile?.username || artist?.username || '') || '—'}</h1>
            <div style={{
              fontSize: 'var(--fs-eyebrow)', letterSpacing: '0.19em', textTransform: 'uppercase',
              color: 'rgba(255,255,255,0.34)', fontWeight: 600,
            }}>{t('artist_label')}</div>

            {profile?.followersCount > 0 && (
              <div style={{
                marginTop: 8,
                fontSize: 'var(--fs-sm)', color: 'rgba(255,255,255,0.42)',
                fontVariantNumeric: 'tabular-nums',
              }}>
                {profile.followersCount.toLocaleString()} {t('followers')}
              </div>
            )}

            <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginTop: 16, flexWrap: 'wrap' }}>
              <button type="button" className="artist-play-all" disabled={!canPlay}
                onPointerDown={event => { if (canPlay && event.button === 0) event.currentTarget.dataset.pointerPressed = 'true'; }}
                onPointerUp={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onPointerCancel={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onPointerLeave={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onBlur={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onKeyDown={event => { delete event.currentTarget.dataset.pointerPressed; }}
                onClick={() => canPlay && onPlayTrack(artistTracks[0], artistTracks, playbackOrigin)}
              >
                <svg width="9" height="10" viewBox="0 0 10 12" fill="currentColor" aria-hidden="true">
                  <polygon points="0,0 10,6 0,12"/>
                </svg>
                {t('artist_play_all')}
              </button>

              {isFollowing === null && (
                <button type="button" className="artist-follow" onClick={() => setFollowCheckVersion(v => v + 1)}>
                  {t('follow_check_retry')}
                </button>
              )}
              {typeof isFollowing === 'boolean' && (
                <button type="button" className="artist-follow" data-following={isFollowing}
                  disabled={follow.busy}
                  onClick={handleSubscribeClick}
                >
                  {isFollowing && (
                    <svg width="11" height="11" viewBox="0 0 24 24" fill="none" stroke="currentColor"
                      strokeWidth="2.6" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12"/>
                    </svg>
                  )}
                  {isFollowing ? t('subscribed') : t('subscribe')}
                </button>
              )}
            </div>
          </div>
        </motion.div>
      </div>

      {/* ── вкладки ─────────────────────────────────────────────────────────
          Не пилюли с заливкой, а подпись + волосок акцента, который едет за
          активной. Пилюля была отдельной формой на фоне и читалась как
          segmented control из другого приложения; здесь у вкладок нет
          рамок, только вес цветом и линия.

          Волосок и вкладки — в той же колонке 760, что и строки треков.
          раньше вкладки стояли по центру шапки, а список центрирован
          отдельно: на широком окне подписи уезжали влево от своих треков */}
      <div style={{ flexShrink: 0, padding: '0 34px' }}>
        <div style={{ width: '100%', maxWidth: 760, margin: '0 auto' }}>
        <div style={{ height: 1, background: 'rgba(255,255,255,0.055)' }}/>
        <LayoutGroup id="artistTabs">
          <div style={{ display: 'flex', gap: 26, alignItems: 'flex-end', height: 42 }}>
            {TABS.map(tb => (
              <button key={tb.id}
                onClick={() => setTab(tb.id)}
                style={{
                  position: 'relative',
                  background: 'none', border: 'none', padding: 0,
                  height: 42, lineHeight: '42px',
                  fontSize: 'var(--fs-sm)', fontWeight: 600, fontFamily: 'inherit',
                  letterSpacing: '0.015em',
                  color: tab === tb.id ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.34)',
                  cursor: 'pointer',
                  transition: 'color 0.18s ease',
                }}
                onMouseEnter={e => { if (tab !== tb.id) e.currentTarget.style.color = 'rgba(255,255,255,0.58)'; }}
                onMouseLeave={e => { if (tab !== tb.id) e.currentTarget.style.color = 'rgba(255,255,255,0.34)'; }}
              >
                {tb.label}
                <SelectionFill active={tab === tb.id} style={{
                  position: 'absolute', left: 0, right: 0, bottom: 0, height: 1.5,
                  background: 'var(--accent)', borderRadius: 2,
                }}/>
              </button>
            ))}
          </div>
        </LayoutGroup>
        </div>
      </div>

      {/* ── контент ─────────────────────────────────────────────────────────
          Колонка ограничена шириной и центрирована: на широком окне строки
          во всю ширину растягиваются, и промах по play/like становится
          неточным. Маска сверху — список растворяется под волоском, а не
          упирается в него. */}
      <div ref={scrollContainerRef} className="scroll-thin" style={{
        flex: 1, overflowY: 'auto', padding: '6px 34px 40px',
        maskImage: 'linear-gradient(to bottom, transparent 0, #000 18px)',
        WebkitMaskImage: 'linear-gradient(to bottom, transparent 0, #000 18px)',
      }}
        onScroll={e => {
          const el = e.currentTarget;
          if (el.scrollTop + el.clientHeight >= el.scrollHeight - 180) loadMore();
        }}>
        <div key={contentKey} style={{
          width: '100%', maxWidth: 760, margin: '0 auto',
          animation: 'setIn 0.16s ease',
        }}>
        {!scAuth ? (
          /* без входа soundcloud треки не отдадут: раньше это выглядело как
             «ничего не найдено» — то есть как пустой артист, а не как
             «нечем смотреть» */
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center',
            gap: 18, minHeight: 220, textAlign: 'center', padding: '0 20px',
          }}>
            <SoundCloudIcon size={26} fill="rgba(255,255,255,0.2)"/>
            <div style={{ fontSize: 'var(--fs-md)', color: 'rgba(255,255,255,0.34)', lineHeight: 1.6, maxWidth: 320 }}>
              {t('sc_hint').split('\n').map((l, i) => <span key={i}>{l}{i === 0 && <br/>}</span>)}
            </div>
            {onLogin && (
              <button onClick={onLogin} style={{
                display: 'flex', alignItems: 'center', gap: 8,
                background: 'rgba(255,85,0,0.1)', border: 'none', borderRadius: 10,
                padding: '9px 18px', fontSize: 'var(--fs-md)', fontWeight: 500,
                color: 'rgba(255,130,60,0.85)', cursor: 'pointer', fontFamily: 'inherit',
                transition: 'background 0.15s',
              }}
                onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,85,0,0.17)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,85,0,0.1)'; }}
              >
                <SoundCloudIcon size={14} fill="rgba(255,130,60,0.9)"/>
                {t('login_sc')}
              </button>
            )}
          </div>
        ) : tracksLoading ? (
          <div>{[0,1,2,3,4,5].map(i => <TrackRowSkeleton key={i} i={i}/>)}</div>
        ) : tracksError ? (
          <div style={{ display:'flex', flexDirection:'column', alignItems:'center', gap:12, padding:'48px 0' }}>
            <div style={{ fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.3)' }}>{tracksError}</div>
            <button onClick={() => { delete tabCacheRef.current[tab]; setFetchKey(k => k + 1); }}
              style={{ background:'rgba(255,255,255,0.06)', border:'none', borderRadius:8, padding:'6px 16px',
                fontSize: 'var(--fs-sm)', color:'rgba(255,255,255,0.55)', cursor:'pointer', fontFamily:'inherit',
                transition:'background 0.15s' }}
              onMouseEnter={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.1)'; }}
              onMouseLeave={e => { e.currentTarget.style.background = 'rgba(255,255,255,0.06)'; }}>
              {t('retry') || 'Повторить'}
            </button>
          </div>
        ) : artistTracks.length === 0 ? (
          <div style={{
            display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 10,
            padding: '56px 0', textAlign: 'center',
          }}>
            <img src="../assets/note.png" alt="" style={{ width: 20, height: 20, opacity: 0.16, filter: 'brightness(0) invert(1)' }}/>
            <div style={{ fontSize: 'var(--fs-sm)', color: 'rgba(255,255,255,0.24)' }}>{t('not_found')}</div>
          </div>
        ) : (
          artistTracks.map(tr => (
            /* очередь = весь список артиста, а не один трек. Раньше
               onPlayTrack/onSelectTrack звались без второго аргумента,
               searchQueueRef оставался null, и next/prev после трека
               артиста уезжали в лайки — то есть в другой список */
            <SearchTrackRow key={tr.id} track={tr}
              onContextMenu={onTrackMenu}
              isLiked={likedIds?.has(tr.id) || false}
              onLike={onLike ? () => onLike(tr) : null}
              onClick={() => onSelectTrack?.(tr, artistTracks, playbackOrigin)}
              onCoverClick={() => onPlayTrack?.(tr, artistTracks, playbackOrigin)}
              isLoading={loadingTrackId === tr.id}
              isError={errorTrackId === tr.id}
              hideDividers={hideDividers}/>
          ))
        )}
        {loadingMore && (
          <div style={{ display:'flex', justifyContent:'center', padding:'16px 0' }}>
            <div style={{ width:20, height:20, border:'2px solid rgba(255,255,255,0.07)', borderTopColor:'rgba(255,255,255,0.22)', borderRadius:'50%', animation:'spin 1s linear infinite' }}/>
          </div>
        )}
        </div>
      </div>
    </div>
  );
});

export { ArtistView }
