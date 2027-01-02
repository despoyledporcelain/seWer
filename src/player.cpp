#include "player.h"
#include "soundcloudlogin.h"
#include <QCoreApplication>
#include <QBuffer>
#include <QImageReader>
#include <QDesktopServices>
#include <QDir>
#include <QGuiApplication>
#include <QJsonObject>
#include <QNetworkReply>
#include <QNetworkDiskCache>
#include <QNetworkProxy>
#include <QRandomGenerator>
#include <QStandardPaths>
#include <QVersionNumber>
#include <QtConcurrentRun>

Player::Player(const QString &dir,const QString &legacy,QObject *parent,QIODevice *pcmOut)
    : QObject(parent),state(dir,legacy),audio(nullptr,pcmOut),dota(cloud,pcmOut) {
    connect(&dota,&DotaVictory::interruptPlayback,this,[this] {
        cancelChange();
        audio.pause(true);
        if (party.active() && !party.guest()) party.update(state.current,position(),false);
    });
    likeIdle.setSingleShot(true);
    connect(&likeIdle,&QTimer::timeout,this,&Player::closeLikeBrowser);
    cloud.setWriteTransport([this](const QUrl &url,const QByteArray &method,const QVariantMap &body,const QString &token,
                                  const QString &account,Cloud::LikeReply done) {
        const auto folder=state.base+"/soundcloud-webview";
        if (QGuiApplication::platformName()!="windows" || !QDir(folder).exists()) return false;
        // Cloud serializes browser writes, including likes, follows and edits.
        if (likeWindow && !likeIdle.isActive()) {
            done(0,{},{});
            return true;
        }
        likeIdle.stop();
        if (likeWindow && !likeWindow->canReuseForLike(account)) closeLikeBrowser();
        if (!likeWindow) {
            configureBrowserProxy();
            likeWindow=new SoundCloudLogin({}, {});
            connect(likeWindow,&SoundCloudLogin::verificationChanged,this,&Player::verificationChanged);
        }
        retireAfterLike=loginWindow || deletingSoundCloud;
        likeWindow->startWrite(folder,url,method,body,token,account,
            [this,done=std::move(done)](int status,QByteArray retryAfter,QByteArray body) {
                if (status>=200 && status<300 && !retireAfterLike && sessionState().isEmpty())
                    likeIdle.start(60000);
                else closeLikeBrowser();
                done(status,std::move(retryAfter),std::move(body));
            });
        return true;
    });
    Media::setCloudProxyPort(state.prefs.value("scLocalProxy").toBool()
        ? state.prefs.value("scLocalProxyPort").toUInt() : 0);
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
    diskWrites.setMaxThreadCount(1);
    diskWrites.setThreadPriority(QThread::LowPriority);
    diskWrites.setExpiryTimeout(5000);
    artPool.setMaxThreadCount(2);
    artPool.setExpiryTimeout(5000);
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
    hoverExpiry.setSingleShot(true);
    connect(&hoverExpiry,&QTimer::timeout,this,&Player::resetHover);
    connect(this,&Player::accountChanged,this,&Player::resetHover);
    connect(&upcoming,&TrackModel::countChanged,this,&Player::queueChanged);
    connect(this,&Player::trackChanged,this,&Player::pinChanged);
    connect(this,&Player::accountChanged,this,[this] {
        if (online()) restoreLikes();
        ++downloadSerial;
        downloadId.clear();
        downloadOptions.clear();
        cloud.cancelDownload();
        if (std::exchange(downloading,false)) emit downloadFinished("login");
    });
    for (const auto &t : state.lists.value(favorites)) if (t.local()) likedKeys.insert(t.key());
    saveTimer.setSingleShot(true);
    saveTimer.setInterval(650);
    checkpoint.setInterval(30000);
    searchDelay.setSingleShot(true);
    searchDelay.setInterval(150);
    playbackDeadline.setSingleShot(true);
    playbackDeadline.setInterval(18000);
    connect(&playbackDeadline,&QTimer::timeout,this,[this] {
        if (!loading) return;
        if (auto retry=std::exchange(playbackRetry,{})) {
            retry();
            return;
        }
        failedKey=pendingKey;
        cancelChange();
        emit notice("stream_timeout");
    });
    connect(&saveTimer,&QTimer::timeout,this,[this]{saveInBackground();});
    connect(&checkpoint,&QTimer::timeout,this,[this]{if (playing()) saveInBackground();});
    connect(&searchDelay,&QTimer::timeout,this,&Player::refresh);
    connect(&discord,&Discord::changed,this,&Player::discordChanged);
    connect(&audio,&Audio::stateChanged,this,[this] {
        listenClock.invalidate();
        emit playbackChanged();
        updateDiscord();
        scheduleSave();
    });
    connect(&audio,&Audio::tick,this,&Player::sync);
    connect(&audio,&Audio::presentationAdvanced,this,[this] {
        if (!inBackground && wantsLyrics && !stamps.isEmpty()) updateLine();
    });
    connect(&audio,&Audio::bassHit,this,&Player::bassHit);
    connect(&audio,&Audio::drumHit,this,&Player::drumHit);
    connect(&audio,&Audio::dropApproaching,this,&Player::dropApproaching);
    connect(&audio,&Audio::dropHit,this,&Player::dropHit);
    connect(this,&Player::trackChanged,this,&Player::lyricQueryChanged);
    connect(this,&Player::trackChanged,this,&Player::updateWaveform);
    connect(this,&Player::accountChanged,this,&Player::updateWaveform);
    connect(this,&Player::accountChanged,this,[this] {
        listStatus.clear();
        emit listsStatusChanged();
        if (online()) loadPlaylists();
    });
    accountRetry.setSingleShot(true);
    likeRetry.setSingleShot(true);
    connect(&likeRetry,&QTimer::timeout,this,&Player::flushLikes);
    connect(&accountRetry,&QTimer::timeout,this,[this] {
        if (online()) cloud.checkSession();
        else restoreSoundCloud();
    });
    connect(&cloud,&Cloud::recoveryRequested,this,[this] { startSoundCloudLogin(true); });
    connect(&cloud,&Cloud::avatarChanged,this,&Player::accountAvatarChanged);
    connect(&cloud,&Cloud::sessionStateChanged,this,&Player::sessionChanged);
    connect(&audio,&Audio::finished,this,&Player::finishPlayback);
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
    connect(&audio,&Audio::failed,this,[this](const QString &e,qint64 at) {
        state.position=at;
        if (e!="audio_device" && online() && state.current.valid() && !state.current.local() &&
            !loading && !party.guest() &&
            (!lastRecovery.isValid() || lastRecovery.hasExpired(30000))) {
            lastRecovery.start();
            cloud.invalidateStream(state.current.id);
            change(state.current,at,false,false,{},{},true);
            return;
        }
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
        audio.setLyricsActive(wantsLyrics && !stamps.isEmpty());
        emit lyricsChanged();
        updateLine(true);
    });
    connect(&party,&Party::problem,this,&Player::notice);
    connect(&party,&Party::changed,this,[this] {
        if (party.active()==wasInRoom) return;
        wasInRoom=party.active();
        cancelChange();
        resetHover();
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
        if (dota.phase()=="playing") return;
        if (!t.valid()) { cancelChange(); audio.pause(true); return; }
        if (t.key()!=currentKey() || !playbackLoaded()) {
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

void Player::showVerification(QWindow *host) {
    if (likeWindow) likeWindow->showVerification(host);
}

void Player::cancelVerification() {
    if (likeWindow) likeWindow->cancelVerification();
}

void Player::closeLikeBrowser() {
    likeIdle.stop();
    if (auto *window=std::exchange(likeWindow,nullptr)) {
        window->dismiss();
        window->deleteLater();
    }
}

void Player::invalidateLikeBrowser() {
    if (likeIdle.isActive()) closeLikeBrowser();
    else retireAfterLike=true;
}

Player::~Player() {
    delete loginWindow;
    delete likeWindow;
    delete trackPageWindow;
    if (cancellation) cancellation->store(true);
    scanner.clear();
    if (started) save();
    else while (writing) finishWrite();
    diskWrites.waitForDone();
    discord.clear();
    party.leave();
    audio.stop();
    scanner.waitForDone();
}

void Player::configureDota() {
    // Only desktop sessions may write game files or Steam launch options.
    const auto &prefs=state.prefs;
    dota.setCelebrationEnabled(prefs.value("dotaCelebration").toBool());
    dota.configure(manageDotaSettings && prefs.value("dotaVictory").toBool(),
                   prefs.value("dotaTrackFile").toString());
}

void Player::start(bool manageDota) {
    if (started) return;
    started=true;
    if (!state.history.isEmpty()) recordRecap(true);
    checkpoint.start();
    if (!state.writable) emit notice("profile");
    restoreSoundCloud();
    manageDotaSettings=manageDota && state.writable;
    configureDota();
    if (!state.origin.source.isEmpty()) restorePlayerSource();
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
        const auto order=QVersionNumber::compare(QVersionNumber::fromString(a.mid(1)),QVersionNumber::fromString(b.mid(1)));
        return order ? order>0 : a.size()<b.size();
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
bool Player::largeProfile() const {
    qsizetype count=state.history.size()+upcoming.count()+state.cycle.size()+
        state.past.size()+state.parked.size()+state.files.size();
    for (const auto &list : state.lists) {
        count+=list.size();
        if (count>=512) return true;
    }
    return count>=512;
}

Profile Player::profileSnapshot() {
    state.position=position();
    // Qt containers share storage until edited. Never touch the live queue
    // or the player's mutable profile from the disk worker.
    auto snapshot=state;
    snapshot.queue=upcoming.tracks();
    return snapshot;
}

void Player::saveInBackground(std::function<void(bool)> done) {
    saveTimer.stop();
    if (writing) {
        writeAgain=true;
        // A background import and a playlist edit can share one checkpoint.
        if (done && nextWriteDone)
            nextWriteDone=[first=std::move(nextWriteDone),last=std::move(done)](bool ok){first(ok); last(ok);};
        else if (done) nextWriteDone=std::move(done);
        return;
    }
    writeDone=std::move(done);
    writing=new QFutureWatcher<bool>(this);
    connect(writing,&QFutureWatcher<bool>::finished,this,&Player::finishWrite);
    writing->setFuture(QtConcurrent::run(&diskWrites,[copy=profileSnapshot()] {
        return copy.save();
    }));
}

void Player::finishWrite() {
    auto *job=std::exchange(writing,nullptr);
    if (!job) return;
    disconnect(job,nullptr,this,nullptr);
    const bool ok=job->result();
    job->deleteLater();
    auto done=std::exchange(writeDone,{});
    const bool again=std::exchange(writeAgain,false);
    auto next=std::exchange(nextWriteDone,{});
    if (done) done(ok);
    else if (!ok) emit notice("profile");
    if (again) saveInBackground(std::move(next));
}

bool Player::persistNow() {
    saveTimer.stop();
    // Manual saves and shutdown are barriers. An older atomic rename may
    // never overwrite the new snapshot after this function returns.
    while (writing) finishWrite();
    return profileSnapshot().save();
}

void Player::save() {
    if (!persistNow()) emit notice("profile");
}

void Player::effects() {
    auto f=Effects::from(state.prefs);
    if (party.active()) { f.speed=1; f.pitch=0; f.fade=0; f.intro=0; }
    if (state.prefs["muted"].toBool()) f.volume=0;
    audio.setEffects(f);
    dota.setVolume(f.volume);
}

void Player::setOption(const QString &name,const QVariant &value) {
    auto &m=state.prefs;
    if (!m.contains(name) || !value.isValid()) return;
    QVariant v=value;
    if (name=="dotaTrackFile" && !value.toString().isEmpty()) {
        const auto url=value.toUrl();
        if (!url.isLocalFile() || !QFileInfo(url.toLocalFile()).isFile()) return;
        v=url.toLocalFile();
    }
    if (name=="playerLayout" || name=="discordCover" || name=="themeSource" ||
        name=="interfaceFontFile" || name=="lastInterfaceFont") return;
    static const auto design=Profile::appearance({});
    const bool appearanceField=design.contains(name);
    if (appearanceField) v=Profile::appearance({{name,v}}).value(name);
    else if (name=="appIcon") {
        v=value.toString();
        if (!Profile::appIcons().contains(v.toString())) return;
    }
    else if (name=="scLocalProxyPort") {
        if (v.toInt()<1 || v.toInt()>65535) return;
        v=v.toInt();
    }
    else if (name=="dotaTransparency") v=qBound(0,v.toInt(),100);
    else if (name=="desktopIsland") v=qBound(0,v.toInt(),2);
    else if (name=="volume") v=qBound(0.,v.toDouble(),1.);
    else if (name=="speed") v=qBound(.75,v.toDouble(),1.25);
    else if (name=="pitch") v=qBound(-12,v.toInt(),12);
    else if (name=="crossfade") v=qBound(0.,v.toDouble(),12.);
    else if (name=="crossfadeIntro") v=qBound(0.,v.toDouble(),10.);
    else if (name=="minDuration") v=qBound(0,v.toInt(),3600);
    else if (name=="repeat") v=qBound(0,v.toInt(),2);
    else if (name=="lyricsSources") v=Lyrics::cleanSources(v.toStringList());
    else if (name=="theme") v=Profile::theme(v.toMap());
    else if (name=="userThemes") v=Profile::themes(v.toList(),m);
    else if (name=="lyricOffset") v=qBound(-500,v.toInt(),500);
    else if (name=="language") v=v.toString()=="EN" ? "EN" : "RU";
    if (m.value(name)==v) return;
    m.insert(name,v);
    if (name=="interfaceFont") m["interfaceFontFile"]=v==fontFamily ? fontFile : QString();
    if (appearanceField || name=="theme" || name=="userThemes") state.refreshTheme();
    if (name=="dotaVictory" || name=="dotaTrackFile") configureDota();
    if (name=="dotaCelebration") dota.setCelebrationEnabled(v.toBool());
    if (name=="scLocalProxy" || name=="scLocalProxyPort") {
        resetHover();
        invalidateLikeBrowser();
        // finishHapp takes its callback before applying a detected port. Any
        // callback still pending here belongs to the previous user settings.
        manualHapp=false;
        playbackRetry={};
        if (afterHapp) cancelChange();
        const auto proxy=m.value("scLocalProxy").toBool()
            ? QNetworkProxy(QNetworkProxy::HttpProxy,"127.0.0.1",m.value("scLocalProxyPort").toUInt())
            : QNetworkProxy();
        cloud.setProxy(proxy);
        artwork.setProxy(proxy);
        if (loginWindow && !deletingSoundCloud) finishSoundCloudLogin(recoveringAccount ? "network" : "");
        if (accountRetry.isActive()) accountRetry.start(500);
        if (!likeWrites.isEmpty()) likeRetry.start(500);
        Media::setCloudProxyPort(m.value("scLocalProxy").toBool() ? proxy.port() : 0);
    }
    if (name=="shuffle") {
        auto tracks=upcoming.tracks().mid(state.manualCount);
        // Leave an in-flight selection and the rows it skips in place.
        const auto first=tracks.begin()+(std::max)(0,pendingRow.row()+1-state.manualCount);
        if (v.toBool()) std::shuffle(first,tracks.end(),*QRandomGenerator::global());
        else {
            QHash<QString,int> rank;
            for (int i=0;i<state.cycle.size();++i) rank.insert(state.cycle.at(i).key(),i);
            std::stable_sort(first,tracks.end(),[&](const auto &a,const auto &b){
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
    if (name=="volume" || name=="muted" || name=="speed" || name=="pitch" ||
        name=="shiftPitch" || name=="spatial" || name=="eqOn" || name=="eqGains" ||
        name.startsWith("crossfade")) effects();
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
QVariantMap Player::eqPresets() const {
    QVariantMap result;
    for (const auto name : {"flat","bass","vocal","treble","punch","air","rock","electro"})
        result.insert(QString::fromLatin1(name),Effects::preset(name));
    return result;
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
    audio.setLyricsActive(false);
    lyricsDeferred=enabled && inBackground && !refresh;
    if (!enabled || lyricsDeferred) { lyrics.cancel(); return; }
    auto track=state.current;
    const auto query=lyricsQuery();
    track.artist=query.value("artist").toString();
    track.title=query.value("title").toString();
    const auto sources=state.prefs["lyricsSources"].toStringList();
    const auto stream=!track.local() && audio.loaded() && sources.contains("genius")
        ? audio.currentSource() : QUrl{};
    lyrics.fetch(track,state.base+"/lyrics",state.prefs["lyricsOnline"].toBool(),refresh,
                 state.legacy,query.value("manual").toBool(),sources,stream);
}
QVariantMap Player::lyricWord() const {
    if (currentWord<0) return {{"waiting",!wordTimes.isEmpty()}};
    const auto &cue=wordTimes.at(currentWord);
    const auto finish=currentWord+1<wordTimes.size() ? wordTimes.at(currentWord+1).first : lastWordFinish;
    return {{"from",currentWord ? wordTimes.at(currentWord-1).second : 0},
            {"to",cue.second},{"start",cue.first},{"finish",finish}};
}

void Player::updateLine(bool newText) {
    const auto at=lyricPosition()+state.prefs.value("lyricOffset").toInt();
    auto it=std::upper_bound(stamps.cbegin(),stamps.cend(),QPair<qint64,int>{at,INT_MAX});
    auto index=it==stamps.cbegin() ? -1 : (it-1)->second;
    const bool changedLine=newText || line!=index;
    if (changedLine) {
        line=index;
        wordTimes=Lyrics::words(text.value(line).toMap(),it!=stamps.cend() ? it->first : duration(),&lastWordFinish);
    }
    const auto word=std::upper_bound(wordTimes.cbegin(),wordTimes.cend(),QPair<qint64,int>{at,INT_MAX});
    const int nextWord=int(word-wordTimes.cbegin())-1;
    const bool changedWord=changedLine || currentWord!=nextWord;
    currentWord=nextWord;
    litCharacters=currentWord<0 ? 0 : wordTimes.at(currentWord).second;
    if (changedLine) emit lineChanged();
    if (changedWord) emit wordChanged();
}

void Player::setBackground(bool hidden) {
    if (inBackground==hidden) return;
    inBackground=hidden;
    if (hidden) resetHover();
    audio.setBackground(hidden);
    if (!hidden) {
        if (lyricsDeferred) requestLyrics(true);
        else if (wantsLyrics) updateLine();
        if (!hasColor()) updateArt();
        updateWaveform();
        emit progress();
    }
    emit backgroundChanged();
}

void Player::trimVisuals() {
    if (!inBackground) return;
    ++artGeneration;
    coverRequests.clear();
    pendingCovers.clear();
    activeThumbnails=0;
    for (auto *job : std::as_const(artJobs)) {
        disconnect(job,nullptr,this,nullptr);
        job->deleteLater();
    }
    artJobs.clear();
    artPool.clear();
    covers.clear();
    waveforms.clear();
    emit releaseCovers();
}

void Player::updateArt() {
    const QUrl url(state.current.art);
    const auto *known=coverColors.object(url);
    artworkPalette=known ? *known : Media::CoverPalette{};
    emit colorChanged();
    if (known || inBackground || url.isEmpty()) return;
    requestCover(url,900,this,[this,url](const QImage &,Media::CoverPalette palette) {
        if (url!=QUrl(state.current.art) || !palette.accent.isValid()) return;
        artworkPalette=palette;
        emit colorChanged();
    });
}

void Player::requestCover(const QUrl &url,int pixels,QObject *owner,CoverCallback callback,bool overlay) {
    if (url.isEmpty() || (inBackground && !overlay)) return;
    const auto key=QString::number(pixels)+":"+url.toString(QUrl::FullyEncoded);
    if (auto *cached=covers.object(key)) {
        const auto copy=*cached;
        callback(copy.image,copy.palette);
        return;
    }
    auto &subscribers=coverRequests[key];
    subscribers.append({owner,std::move(callback)});
    if (subscribers.size()>1) return;
    // Let the player bypass long grids. Recycled delegates release their
    // subscription before we start I/O for rows that have already scrolled by.
    if (pixels>=500 || overlay) {
        startCover({key,url,pixels},false);
        return;
    }
    pendingCovers.append({key,url,pixels});
    // Let the view finish rebinding recycled rows before scheduling their work.
    if (pendingCovers.size()==1)
        QMetaObject::invokeMethod(this,&Player::pumpCovers,Qt::QueuedConnection);
}

void Player::pumpCovers() {
    // Leave a connection for the current song even during a long flick.
    while (activeThumbnails<5 && !pendingCovers.isEmpty()) {
        const auto job=pendingCovers.takeFirst();
        auto it=coverRequests.find(job.key);
        if (it==coverRequests.end()) continue;
        it->removeIf([](const auto &sub) { return !sub.first; });
        if (it->isEmpty()) { coverRequests.erase(it); continue; }
        ++activeThumbnails;
        startCover(job,true);
    }
}

void Player::finishCover(const QString &key,bool thumbnail,const CoverImage &result) {
    const auto callbacks=coverRequests.take(key);
    if (thumbnail) {
        --activeThumbnails;
        if (!pendingCovers.isEmpty())
            QMetaObject::invokeMethod(this,&Player::pumpCovers,Qt::QueuedConnection);
    }
    for (const auto &[owner,callback] : callbacks)
        if (owner) callback(result.image,result.palette);
}

static QUrl artworkMirror(QUrl url) {
    if (url.host()!="i1.sndcdn.com" || url.hasQuery()) return {};
    url.setHost("i2.sndcdn.com");
    return url;
}

void Player::startCover(const PendingCover &job,bool thumbnail) {
    const auto &[key,url,pixels]=job;
    auto decode=[this,url,key,pixels,thumbnail,generation=artGeneration](QByteArray data,QString path) {
        if (generation!=artGeneration) return;
        const auto it=coverRequests.constFind(key);
        if ((path.isEmpty() && data.isEmpty()) || it==coverRequests.cend() ||
            std::none_of(it->cbegin(),it->cend(),[](const auto &sub) { return !sub.first.isNull(); })) {
            finishCover(key,thumbnail,{});
            return;
        }
        auto *watch=new QFutureWatcher<CoverImage>(this);
        artJobs.insert(watch);
        connect(watch,&QFutureWatcher<CoverImage>::finished,this,[this,watch,key,url,generation,thumbnail] {
            artJobs.remove(watch);
            watch->deleteLater();
            if (generation!=artGeneration) return;
            if (watch->isCanceled()) { finishCover(key,thumbnail,{}); return; }
            auto result=watch->result();
            if (!result.image.isNull()) {
                // A thumbnail and the full sleeve can finish out of order.
                // Publish one palette per URL, including to both image caches.
                if (const auto *known=coverColors.object(url)) result.palette=*known;
                else if (result.palette.accent.isValid()) coverColors.insert(url,new Media::CoverPalette(result.palette));
                if (!inBackground) covers.insert(key,new CoverImage(result),int(result.image.sizeInBytes()/1024)+1);
            } else if (url.scheme()=="https" && artwork.cache()) {
                // A truncated cached image must not poison later attempts.
                artwork.cache()->remove(url);
                const auto mirror=artworkMirror(url);
                if (!mirror.isEmpty()) artwork.cache()->remove(mirror);
            }
            finishCover(key,thumbnail,result);
        });
        const auto *cached=coverColors.object(url);
        const auto known=cached ? *cached : Media::CoverPalette{};
        watch->setFuture(QtConcurrent::run(&artPool,[data=std::move(data),path=std::move(path),pixels,known] {
            QBuffer buffer;
            QImageReader reader;
            if (path.isEmpty()) {
                buffer.setData(data);
                buffer.open(QIODevice::ReadOnly);
                reader.setDevice(&buffer);
            } else reader.setFileName(path);
            reader.setAutoTransform(true);
            const auto size=reader.size();
            if (pixels>0 && size.width()>pixels && size.height()>pixels)
                reader.setScaledSize(size.scaled(pixels,pixels,Qt::KeepAspectRatioByExpanding));
            auto image=reader.read();
            if (image.isNull()) return CoverImage{};
            return CoverImage{image,known.accent.isValid() ? known : Media::coverPalette(image)};
        }));
    };
    if (url.isLocalFile()) decode({},url.toLocalFile());
    else if (url.scheme()=="qrc") decode({},":"+url.path());
    else loadArtwork(url,this,[decode](QByteArray data) { decode(std::move(data),{}); });
}

static void fetchArtwork(QNetworkAccessManager &artwork,QNetworkRequest req,QUrl fallback,
                         Player::ArtworkCallback done) {
    req.setAttribute(QNetworkRequest::CacheLoadControlAttribute,QNetworkRequest::PreferCache);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::UserVerifiedRedirectPolicy);
    req.setAttribute(QNetworkRequest::CookieLoadControlAttribute,QNetworkRequest::Manual);
    req.setAttribute(QNetworkRequest::CookieSaveControlAttribute,QNetworkRequest::Manual);
    req.setMaximumRedirectsAllowed(3);
    req.setTransferTimeout(fallback.isEmpty() ? 10000 : 3000);
    auto *r=artwork.get(req);
    QObject::connect(r,&QNetworkReply::redirected,r,[r](const QUrl &target) {
        if (!cloudAsset(r->url().resolved(target).toString()).isEmpty()) r->redirectAllowed();
        else r->abort();
    });
    QObject::connect(r,&QNetworkReply::readyRead,r,[r]{if (r->bytesAvailable()>8*1024*1024) r->abort();});
    QObject::connect(r,&QNetworkReply::finished,&artwork,[&artwork,req,fallback,r,done=std::move(done)]() mutable {
        r->deleteLater();
        const auto data=r->error()==QNetworkReply::NoError && r->bytesAvailable()<=8*1024*1024 &&
            (r->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt()==200 ||
             r->attribute(QNetworkRequest::SourceIsFromCacheAttribute).toBool())
            ? r->readAll() : QByteArray{};
        if (data.isEmpty() && !fallback.isEmpty()) {
            req.setUrl(fallback);
            fetchArtwork(artwork,req,{},std::move(done));
            return;
        }
        done(data);
    });
}

void Player::loadArtwork(const QUrl &url,QObject *owner,ArtworkCallback callback) {
    if (cloudAsset(url.toString()).isEmpty()) { callback({}); return; }
    auto &waiting=artRequests[url];
    waiting.append({owner,std::move(callback)});
    if (waiting.size()>1) return;
    // Keep existing cache hits. On a miss i1 can stall during TLS while i2 works.
    const auto mirror=artworkMirror(url);
    const bool useMirror=!mirror.isEmpty() && !(artwork.cache() && artwork.cache()->metaData(url).isValid());
    QNetworkRequest req(useMirror ? mirror : url);
    if (url==QUrl(state.current.art)) req.setPriority(QNetworkRequest::HighPriority);
    fetchArtwork(artwork,req,useMirror ? url : mirror,[this,url](const QByteArray &data) {
        const auto listeners=artRequests.take(url);
        for (const auto &[owner,callback] : listeners) if (owner) callback(data);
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
