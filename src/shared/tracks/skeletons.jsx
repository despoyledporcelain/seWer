import React from 'react'

/* ── skeletons (shimmer) ──────────────────────────────────────────────────── */
/* детерминированный «случайный» размер, чтобы блоки не выглядели копипастой */
const skelW = (i, base, spread) => `${base + (i * 13) % spread}%`;
const skelDelay = i => `${((i * 0.13) % 1.1).toFixed(2)}s`;

function TrackRowSkeleton({ i }) {
  return (
    /* геометрия 1:1 с SearchTrackRow: обложка 44, прослушивания 48, год 32,
       длительность 34, лайк 58. скелетон должен занимать ровно то же место,
       что и содержимое, иначе при подстановке списка вся правая часть
       дёргается */
    <div style={{display:'flex', alignItems:'center', gap:12, padding:'7px 0',
      borderBottom:'1px solid rgba(255,255,255,0.032)'}}>
      <div className="skel" style={{width:44, height:44, borderRadius:8, flexShrink:0, '--skel-delay':skelDelay(i)}}/>
      <div style={{flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:6}}>
        <div className="skel" style={{height:11, borderRadius:4, width:skelW(i, 46, 30), '--skel-delay':skelDelay(i + 3)}}/>
        <div className="skel" style={{height:9,  borderRadius:4, width:skelW(i, 24, 22), '--skel-delay':skelDelay(i + 7)}}/>
      </div>
      <div style={{display:'flex', alignItems:'center', gap:15, flexShrink:0}}>
        <div className="skel" style={{width:48, height:9, borderRadius:4, '--skel-delay':skelDelay(i + 4)}}/>
        <div className="skel" style={{width:32, height:9, borderRadius:4, '--skel-delay':skelDelay(i + 8)}}/>
        <div className="skel" style={{width:34, height:9, borderRadius:4, '--skel-delay':skelDelay(i + 6)}}/>
      </div>
      <div className="skel" style={{width:58, height:13, borderRadius:4, flexShrink:0, '--skel-delay':skelDelay(i + 5)}}/>
    </div>
  );
}

/* скелет строки редактора плейлиста. геометрия 1:1 с реальной строкой
   (обложка 36, gap 12, padding 6+6 → 48px высоты) — иначе при переходе
   skeleton → список высота прыгала бы и всё ниже съезжало.
   на модульном уровне: компонент, объявленный внутри PlaylistEditor,
   пересоздавался бы каждый рендер (см. TrackContextMenu) */
function PlEditorRowSkeleton({ i }) {
  return (
    <div style={{display:'flex', alignItems:'center', gap:12, padding:'6px 8px', height:48}}>
      <div className="skel" style={{width:6, height:14, borderRadius:3, flexShrink:0, '--skel-delay':skelDelay(i + 1)}}/>
      <div className="skel" style={{width:36, height:36, borderRadius:8, flexShrink:0, '--skel-delay':skelDelay(i)}}/>
      <div style={{flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:6}}>
        <div className="skel" style={{height:11, borderRadius:4, width:skelW(i, 44, 32), '--skel-delay':skelDelay(i + 3)}}/>
        <div className="skel" style={{height:9,  borderRadius:4, width:skelW(i, 22, 24), '--skel-delay':skelDelay(i + 7)}}/>
      </div>
      <div className="skel" style={{width:28, height:9, borderRadius:4, flexShrink:0, '--skel-delay':skelDelay(i + 5)}}/>
    </div>
  );
}

/* скелет блока «Лучшее»: та же геометрия, что у SearchTopCard (обложка 76 +
   две строки текста + строка чисел), иначе при подстановке результата всё
   правее обложки дёргалось бы */
function SearchTopSkeleton() {
  return (
    <div style={{
      display:'flex', alignItems:'center', gap:16,
      padding:'10px 14px 10px 10px', borderRadius:16, background:'rgba(255,255,255,0.03)',
    }}>
      <div className="skel" style={{width:76, height:76, borderRadius:12, flexShrink:0, '--skel-delay':skelDelay(2)}}/>
      <div style={{flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:7, justifyContent:'center'}}>
        <div className="skel" style={{height:12, borderRadius:4, width:skelW(2, 42, 26), '--skel-delay':skelDelay(3)}}/>
        <div className="skel" style={{height:9,  borderRadius:4, width:skelW(3, 24, 20), '--skel-delay':skelDelay(6)}}/>
        <div style={{display:'flex', gap:14, marginTop:5}}>
          <div className="skel" style={{height:8, borderRadius:4, width:36}}/>
          <div className="skel" style={{height:8, borderRadius:4, width:24, '--skel-delay':skelDelay(8)}}/>
          <div className="skel" style={{height:8, borderRadius:4, width:28, '--skel-delay':skelDelay(11)}}/>
        </div>
      </div>
      <div className="skel" style={{width:26, height:26, borderRadius:'50%', flexShrink:0, '--skel-delay':skelDelay(13)}}/>
    </div>
  );
}

function SearchArtistSkeleton({ i }) {
  return (
    <div style={{display:'flex', alignItems:'center', gap:12, padding:'9px 12px', minWidth:0}}>
      <div className="skel" style={{width:44, height:44, borderRadius:'50%', flexShrink:0, '--skel-delay':skelDelay(i + 6)}}/>
      <div style={{flex:1, minWidth:0, display:'flex', flexDirection:'column', gap:6}}>
        <div className="skel" style={{height:10, borderRadius:4, width:skelW(i, 48, 26)}}/>
        <div className="skel" style={{height:8, borderRadius:4, width:'36%', '--skel-delay':skelDelay(i + 9)}}/>
      </div>
    </div>
  );
}

function SearchSkeleton() {
  return (
    <div>
      {/* «Лучшее» */}
      <div style={{marginBottom:28}}>
        <div className="skel" style={{height:8, width:46, borderRadius:4, marginBottom:13}}/>
        <SearchTopSkeleton/>
      </div>
      {/* исполнители */}
      <div style={{marginBottom:28}}>
        <div className="skel" style={{height:8, width:58, borderRadius:4, marginBottom:13}}/>
        <div style={{display:'grid', gridTemplateColumns:'repeat(4, minmax(0, 1fr))', gap:6}}>
          {[0,1,2,3].map(i => <SearchArtistSkeleton key={i} i={i}/>)}
        </div>
      </div>
      {/* треки */}
      <div>
        <div className="skel" style={{height:8, width:52, borderRadius:4, marginBottom:13}}/>
        {[0,1,2,3,4].map(i => <TrackRowSkeleton key={i} i={i}/>)}
      </div>
    </div>
  );
}

function HomeGridSkeleton({ coverRadius = '3%' }) {
  return (
    <div style={{display:'grid', gridTemplateColumns:'repeat(auto-fill, minmax(128px, 1fr))', gap:18}}>
      {Array.from({length: 15}, (_, i) => (
        <div key={i} style={{borderRadius:16, overflow:'hidden'}}>
          <div style={{padding:'8px 8px 7px'}}>
            <div className="skel" style={{height:8, borderRadius:4, width:'45%', margin:'0 auto 6px', '--skel-delay':skelDelay(i)}}/>
            <div className="skel" style={{height:9, borderRadius:4, width:'70%', margin:'0 auto', '--skel-delay':skelDelay(i + 4)}}/>
          </div>
          <div className="skel" style={{width:'100%', aspectRatio:'1', borderRadius:`0 0 ${coverRadius} ${coverRadius}`, '--skel-delay':skelDelay(i + 2)}}/>
        </div>
      ))}
    </div>
  );
}

export { TrackRowSkeleton, PlEditorRowSkeleton, SearchSkeleton, HomeGridSkeleton }
