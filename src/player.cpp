#include "player.h"
#include "soundcloudlogin.h"
#include <QCoreApplication>
#include <QDesktopServices>
#include <QDir>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkDiskCache>
#include <QNetworkProxy>
#include <QRandomGenerator>
#include <QStandardPaths>
#include <QVersionNumber>
#include <QtConcurrentRun>

Player::Player(const QString &dir,const QString &legacy,QObject *parent,QIODevice *pcmOut)
    : QObject(parent),state(dir,legacy),audio(nullptr,pcmOut) {
    if (state.prefs.value("scLocalProxy").toBool()) {
        const QNetworkProxy proxy(QNetworkProxy::HttpProxy,"127.0.0.1",state.prefs.value("scLocalProxyPort").toUInt());
        cloud.setProxy(proxy);
        artwork.setProxy(proxy);
    }
    if (state.writable) {
        auto *cache=new QNetworkDiskCache(&artwork);
        cache->setCacheDirectory(state.base+"/artwork");
        cache->setMaximumCacheSize(128*1024*1024);
        artwork.setCache(cache);
    }
    scanner.setMaxThreadCount(1);
    scanner.setThreadPriority(QThread::LowestPriority);
    for (const auto &row : Profile::read(state.base+"/recent-searches.json").toVariant().toList()) {
        if (row.typeId()!=QMetaType::QString) continue;
        const auto term=row.toString().trimmed().left(200);
        if (!term.isEmpty() && !searches.contains(term,Qt::CaseInsensitive)) searches.append(term);
        if (searches.size()==6) break;
    }
    upcoming.replace(state.queue);
    state.queue.clear();
    connect(&upcoming,&TrackModel::countChanged,this,&Player::queueChanged);
    connect(&visible,&TrackModel::countChanged,this,&Player::pinChanged);
    connect(this,&Player::trackChanged,this,&Player::pinChanged);
    connect(this,&Player::accountChanged,this,[this] {
        if (online()) restoreLikes();
        ++downloadSerial;
        downloadId.clear();
        downloadExtension.clear();
        if (std::exchange(downloading,false)) emit downloadFinished("login");
    });
    for (const auto &t : state.lists.value(favorites)) likedKeys.insert(t.key());
    saveTimer.setSingleShot(true);
    saveTimer.setInterval(650);
    checkpoint.setInterval(30000);
    searchDelay.setSingleShot(true);
    searchDelay.setInterval(150);
    connect(&saveTimer,&QTimer::timeout,this,&Player::save);
    connect(&checkpoint,&QTimer::timeout,this,[this]{if (audio.playing()) save();});
    connect(&searchDelay,&QTimer::timeout,this,&Player::refresh);
    connect(&discord,&Discord::changed,this,&Player::discordChanged);
    connect(&audio,&Audio::stateChanged,this,[this] {
        listenClock.invalidate();
        emit playbackChanged();
        updateDiscord();
        scheduleSave();
    });
    connect(&audio,&Audio::tick,this,&Player::sync);
    connect(&audio,&Audio::bassHit,this,&Player::bassHit);
    connect(this,&Player::trackChanged,this,&Player::lyricQueryChanged);
    connect(this,&Player::trackChanged,this,&Player::updateWaveform);
    connect(this,&Player::accountChanged,this,&Player::updateWaveform);
    connect(this,&Player::accountChanged,this,[this] {
        listStatus.clear();
        emit listsStatusChanged();
        if (online()) loadPlaylists();
    });
    connect(&cloud,&Cloud::sessionExpired,this,&Player::clearSoundCloud);
    connect(&audio,&Audio::finished,this,[this]{advance(true);});
    connect(&audio,&Audio::transitioned,this,[this] {
        auto t=nextTrack();
        if (!t.valid() || t.key()!=primed) return;
        if (state.prefs["repeat"].toInt()!=2) {
            if (upcoming.count()) consumeQueued(0);
            else if (!loopPreview.isEmpty()) {
                if (state.origin.playlist()) state.playlistCursor=t.key();
                setTail(loopPreview.mid(1));
            }
        }
        accept(t,true);
        emit playbackChanged();
    });
    connect(&audio,&Audio::failed,this,[this](const QString &e) {
        emit playbackChanged();
        emit notice(e=="audio_device" ? e : QString("decode"));
    });
    connect(&lyrics,&Lyrics::sourcesChanged,this,&Player::lyricSourcesChanged);
    connect(&lyrics,&Lyrics::result,this,[this](const QVariantList &lines,const QString &status) {
        text=lines;
        lyricState=status;
        stamps.clear();
        for (int i=0;i<text.size();++i) {
            auto at=text.at(i).toMap().value("time").toLongLong();
            if (at>=0) stamps.append({at,i});
        }
        std::sort(stamps.begin(),stamps.end());
        emit lyricsChanged();
        updateLine(true);
    });
    connect(&party,&Party::problem,this,&Player::notice);
    connect(&party,&Party::changed,this,[this] {
        if (party.active()==wasInRoom) return;
        wasInRoom=party.active();
        cancelChange();
        resetPrime();
        effects();
        if (wasInRoom) {
            if (party.guest() || state.current.local()) audio.pause(true);
            emit playbackChanged();
        }
    });
    connect(&party,&Party::pulse,this,[this] {
        if (!loading) party.update(state.current,position(),playing());
    });
    connect(&party,&Party::picked,this,[this](const Track &t) {
        if (t.valid()) change(t);
        else if (upcoming.count()) playQueued(0);
    });
    connect(&party,&Party::sync,this,[this](const Track &t,qint64 at,bool play) {
        if (!t.valid()) { cancelChange(); audio.pause(true); return; }
        if (t.key()!=currentKey() || !audio.loaded()) {
            if (pendingKey!=t.key()) change(t,at,!play);
            return;
        }
        if (loading) cancelChange();
        if (std::abs(position()-at)>1100) audio.seek(at);
        audio.pause(!play);
    });
    restoreFont();
    effects();
}

Player::~Player() {
    delete loginWindow;
    if (cancellation) cancellation->store(true);
    scanner.clear();
    if (started) save();
    discord.clear();
    party.leave();
    audio.stop();
    scanner.waitForDone();
}

void Player::start() {
    if (started) return;
    started=true;
    checkpoint.start();
    if (!state.writable) emit notice("profile");
    restoreSoundCloud();
    if (!state.prefs.value("musicFolder").toString().isEmpty() || !state.files.isEmpty()) scan();
    if (state.current.valid()) {
        emit trackChanged();
        updateArt();
        if (state.prefs["autoplay"].toBool() && (state.current.local() || online()))
            change(state.current,state.position,false,false);
    }
}

QString Player::version() const { return QCoreApplication::applicationVersion(); }
QVariantList Player::releases() const {
    auto obj=Profile::read(":/sewer/assets/archive.json").object();
    QVariantList list;
    auto keys=obj.keys();
    std::sort(keys.begin(),keys.end(),[](auto a,auto b) {
        return QVersionNumber::fromString(a.mid(1))>QVersionNumber::fromString(b.mid(1));
    });
    for (const auto &key : std::as_const(keys)) {
        auto record=obj.value(key).toObject();
        auto ru=record.value("RU").toString();
        if (ru.isEmpty()) ru=record.value("EN").toString();
        list << QVariantMap{{"version",key},{"ru",ru},{"en",record.value("EN").toString()}};
    }
    return list;
}
void Player::scheduleSave() { if (started) saveTimer.start(); }
void Player::save() {
    state.queue=upcoming.tracks();
    state.position=position();
    if (!state.save()) emit notice("profile");
    state.queue.clear();
}

void Player::effects() {
    auto f=Effects::from(state.prefs);
    if (party.active()) { f.speed=1; f.pitch=0; f.fade=0; f.intro=0; }
    if (state.prefs["muted"].toBool()) f.volume=0;
    audio.setEffects(f);
}

void Player::setOption(const QString &name,const QVariant &value) {
    auto &m=state.prefs;
    if (!m.contains(name) || !value.isValid()) return;
    QVariant v=value;
    if (name=="scLocalProxyPort") {
        if (v.toInt()<1 || v.toInt()>65535) return;
        v=v.toInt();
    }
    else if (name=="hyperglassFrost" || name=="hyperglassTint") v=qBound(0,v.toInt(),100);
    else if (name=="volume") v=qBound(0.,v.toDouble(),1.);
    else if (name=="speed") v=qBound(.75,v.toDouble(),1.25);
    else if (name=="pitch") v=qBound(-12,v.toInt(),12);
    else if (name=="crossfade") v=qBound(0.,v.toDouble(),12.);
    else if (name=="crossfadeIntro") v=qBound(0.,v.toDouble(),10.);
    else if (name=="minDuration") v=qBound(0,v.toInt(),3600);
    else if (name=="interfaceFontSize") v=qBound(90,v.toInt(),110);
    else if (name=="liquidScroll") v=v.toBool();
    else if (name=="discoStrength") v=qBound(10,v.toInt(),100);
    else if (name=="discoReach") v=qBound(40,v.toInt(),140);
    else if (name=="liquidStrength") v=qBound(10,v.toInt(),200);
    else if (name=="liquidReturnSpeed") v=qBound(50,v.toInt(),200);
    else if (name=="sideWidth") v=qBound(184,v.toInt(),420);
    else if (name=="repeat") v=qBound(0,v.toInt(),2);
    else if (name=="lyricsSources") v=Lyrics::cleanSources(v.toStringList());
    else if (name=="lyricsSize") v=qBound(15,v.toInt(),36);
    else if (name=="theme") v=Profile::theme(v.toMap());
    else if (name=="userThemes") v=Profile::themes(v.toList());
    else if (name=="progressBarStyle" && !QStringList{"classic","waveform","live"}.contains(v.toString())) return;
    else if (name=="lyricOffset") v=qBound(-5000,v.toInt(),5000);
    else if (name=="language") v=v.toString()=="EN" ? "EN" : "RU";
    if (m.value(name)==v) return;
    m.insert(name,v);
    if (name=="scLocalProxy" || name=="scLocalProxyPort") {
        const auto proxy=m.value("scLocalProxy").toBool()
            ? QNetworkProxy(QNetworkProxy::HttpProxy,"127.0.0.1",m.value("scLocalProxyPort").toUInt())
            : QNetworkProxy();
        cloud.setProxy(proxy);
        artwork.setProxy(proxy);
        if (loginWindow) finishSoundCloudLogin();
    }
    if (name=="shuffle") {
        auto tracks=upcoming.tracks().mid(state.manualCount);
        if (v.toBool()) std::shuffle(tracks.begin(),tracks.end(),*QRandomGenerator::global());
        else {
            QHash<QString,int> rank;
            for (int i=0;i<state.cycle.size();++i) rank.insert(state.cycle.at(i).key(),i);
            std::stable_sort(tracks.begin(),tracks.end(),[&](const auto &a,const auto &b){
                return rank.value(a.key(),-1)<rank.value(b.key(),-1);
            });
        }
        setTail(std::move(tracks));
    }
    if (name=="shuffle" || name=="repeat" || name.startsWith("crossfade") ||
        name=="speed" || name=="pitch" || name=="shiftPitch" ||
        name=="scLocalProxy" || name=="scLocalProxyPort") resetPrime();
    if (name=="lyricOffset") updateLine();
    if ((name=="lyricsOnline" || name=="lyricsSources") && wantsLyrics) requestLyrics(true,true);
    if (name=="progressBarStyle") updateWaveform();
    effects();
    emit optionsChanged();
    if (name.startsWith("discord") || name=="speed") updateDiscord();
    scheduleSave();
}

void Player::setSpatial(const QString &name,const QVariant &value) {
    auto m=state.prefs.value("spatial").toMap();
    if (name=="preset") {
        const auto preset=value.toString();
        bool near=preset=="near",orbit=preset=="swirl";
        m={{"enabled",true},{"mode",orbit ? "orbit" : "point"},{"x",orbit?.76:0.},
           {"z",near?-.48:orbit?-.28:-.88},{"mix",near?48:orbit?80:72},
           {"width",near?25:orbit?68:100},{"room",near?0:orbit?28:82},{"period",orbit?12:20}};
    } else m[name]=value;
    setOption("spatial",m);
}
void Player::setBand(int band,double gain) {
    if (band<0 || band>=7) return;
    auto gains=state.prefs.value("eqOn").toBool() ? state.prefs.value("eqGains").toList() : Effects::preset("flat");
    gains[band]=qBound(-12.,gain,12.);
    state.prefs["eqGains"]=gains;
    state.prefs["eqOn"]=true;
    effects(); emit optionsChanged(); scheduleSave();
}
void Player::preset(const QString &name) {
    auto gains=Effects::preset(name);
    if (gains.size()!=7) return;
    state.prefs["eqGains"]=gains;
    state.prefs["eqOn"]=name!="flat";
    effects(); emit optionsChanged(); scheduleSave();
}
void Player::fadePreset(int i) {
    static const double times[]={.5,2,3,5,8,12};
    static const QString curves[]={"linear","smooth","linear","power","smooth","power"};
    if (i<0 || i>=6) return;
    state.prefs["crossfade"]=times[i];
    state.prefs["crossfadeCurve"]=curves[i];
    state.prefs["crossfadeSmart"]=true;
    state.prefs["crossfadeIntro"]=i==5 ? 2 : i==2 ? 1 : 0;
    resetPrime(); effects(); emit optionsChanged(); scheduleSave();
}
void Player::updateDiscord() {
    auto prefs=state.prefs;
    if (party.active()) prefs["speed"]=1;
    discord.update(state.current,position(),playing(),prefs);
}
QVariantMap Player::lyricsQuery() const {
    auto query=state.lyricsQueries.value(Lyrics::queryKey(state.current)).toMap();
    if (!query.isEmpty()) query["manual"]=true;
    else query={{"title",state.current.title},{"artist",state.current.artist},{"manual",false}};
    return query;
}

void Player::setLyricsQuery(const QString &artist,const QString &title) {
    if (!state.current.valid()) return;
    const auto key=Lyrics::queryKey(state.current);
    if (title.trimmed().isEmpty()) state.lyricsQueries.remove(key);
    else state.lyricsQueries.insert(key,QVariantMap{{"artist",artist.trimmed().left(240)},
                                                   {"title",title.trimmed().left(240)}});
    emit lyricQueryChanged();
    scheduleSave();
    if (wantsLyrics) requestLyrics(true,!title.trimmed().isEmpty());
}

void Player::requestLyrics(bool enabled,bool refresh) {
    wantsLyrics=enabled;
    if (!enabled) { lyrics.cancel(); return; }
    auto track=state.current;
    const auto query=lyricsQuery();
    track.artist=query.value("artist").toString();
    track.title=query.value("title").toString();
    lyrics.fetch(track,state.base+"/lyrics",state.prefs["lyricsOnline"].toBool(),refresh,
                 state.legacy,query.value("manual").toBool(),state.prefs["lyricsSources"].toStringList());
}
void Player::updateLine(bool newText) {
    const auto at=position()+state.prefs.value("lyricOffset").toInt();
    auto it=std::upper_bound(stamps.cbegin(),stamps.cend(),QPair<qint64,int>{at,INT_MAX});
    auto index=it==stamps.cbegin() ? -1 : (it-1)->second;
    if (newText || line!=index) {
        line=index;
        wordTimes=Lyrics::words(text.value(line).toMap(),it!=stamps.cend() ? it->first : duration());
        emit lineChanged();
    }
    const auto word=std::upper_bound(wordTimes.cbegin(),wordTimes.cend(),QPair<qint64,int>{at,INT_MAX});
    const int end=word==wordTimes.cbegin() ? 0 : (word-1)->second;
    if (litCharacters!=end) { litCharacters=end; emit wordChanged(); }
}

void Player::updateArt() {
    accent=QColor();
    emit colorChanged();
    const auto url=QUrl(state.current.art);
    if (url.isEmpty()) return;
    auto extract=[this,key=currentKey()](QByteArray data,QString path) {
        auto *w=new QFutureWatcher<QColor>(this);
        connect(w,&QFutureWatcher<QColor>::finished,this,[this,key,w] {
            w->deleteLater();
            if (key!=currentKey() || w->isCanceled()) return;
            accent=w->result();
            emit colorChanged();
        });
        w->setFuture(QtConcurrent::run([data=std::move(data),path=std::move(path)] {
            return Media::accent(path.isEmpty() ? QImage::fromData(data) : QImage(path));
        }));
    };
    if (url.isLocalFile()) { extract({},url.toLocalFile()); return; }
    loadArtwork(url,this,[extract](QByteArray data){ extract(std::move(data),{}); });
}

void Player::loadArtwork(const QUrl &url,QObject *owner,ArtworkCallback callback) {
    if (cloudAsset(url.toString()).isEmpty()) return;
    auto &waiting=artRequests[url];
    waiting.append({owner,std::move(callback)});
    if (waiting.size()>1) return;
    QNetworkRequest req(url);
    req.setAttribute(QNetworkRequest::CacheLoadControlAttribute,QNetworkRequest::PreferCache);
    req.setTransferTimeout(10000);
    auto *r=artwork.get(req);
    connect(r,&QNetworkReply::readyRead,r,[r]{if (r->bytesAvailable()>8*1024*1024) r->abort();});
    connect(r,&QNetworkReply::finished,this,[this,url,r] {
        r->deleteLater();
        const auto waiting=artRequests.take(url);
        if (r->error()!=QNetworkReply::NoError || r->bytesAvailable()>8*1024*1024) return;
        const auto data=r->readAll();
        for (const auto &[owner,callback] : waiting) if (owner) callback(data);
    });
}

void Player::joinRoom(const QString &name,const QString &code) {
    if (!online()) { emit notice("login"); return; }
    party.enter(name.trimmed().isEmpty() ? username() : name,code,state.current);
}
void Player::suggest(int index) { party.suggest(item(index)); }

void Player::reveal(int index) {
    const auto t=item(index);
    if (t.local()) QDesktopServices::openUrl(QUrl::fromLocalFile(QFileInfo(t.path).absolutePath()));
}
