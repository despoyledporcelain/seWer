#include "player.h"
#include <QDateTime>
#include <QElapsedTimer>
#include <QFileInfo>
#include <QRandomGenerator>
#include <algorithm>

void Player::resetPrime() {
    ++primeSerial;
    primed.clear();
    loopPreview.clear();
    audio.discard();
}

void Player::resetHover() {
    if (hoverKey.isEmpty()) return;
    ++hoverSerial;
    hoverExpiry.stop();
    hoverKey.clear();
    audio.discard(Preparation::Hover);
}

void Player::warmTrack(const QString &key) {
    if (!online() || loading || inBackground || party.active() || !key.startsWith("sc:") ||
        key==currentKey() || key==primed || key==hoverKey ||
        (lastHover.isValid() && lastHover.elapsed()<1500)) return;
    if (playing() && nextTrack().key()==key) {
        primed=key;
        resolvePrime(nextTrack(),++primeSerial,1);
        return;
    }
    // Resolve the stable key again after the hover delay. List delegates can be recycled.
    Track t;
    if (const int row=visible.indexOfKey(key); row>=0) t=visible.tracks().at(row);
    else if (const int row=upcoming.indexOfKey(key); row>=0) t=upcoming.tracks().at(row);
    else if (const int row=feedModel.indexOfKey(key); row>=0)
        t=feedModel.entries.at(feedModel.rows.at(row)).track;
    if (!t.valid()) return;
    resetHover();
    lastHover.start();
    hoverKey=key;
    hoverExpiry.start(20000);
    const auto current=[this,id=++hoverSerial] { return id==hoverSerial && !loading; };
    cloud.resolve(t,[this,t,current](QUrl url,QString error) {
        if (!current()) return;
        // Avoid speculative progressive downloads. HLS buffers only the opening parts.
        if (!error.isEmpty() || !url.path().endsWith(".m3u8",Qt::CaseInsensitive)) {
            resetHover();
            return;
        }
        audio.prime(url,t.duration,Preparation::Hover);
    },{},current);
}

Track Player::item(int index) const {
    return index==-1 ? state.current : visible.tracks().value(index);
}

int Player::locate() const {
    const auto &track=state.current;
    if (!track.valid()) return -1;
    for (int i=0;i<visible.count();++i) {
        const auto &row=visible.tracks().at(i);
        if (track.local()!=row.local()) continue;
        if (track.local() ? row.path.compare(track.path,Qt::CaseInsensitive)==0 : row.id==track.id)
            return i;
    }
    return -1;
}

void Player::setTail(Tracks tracks) {
    // Keep user requests ahead of the remainder of the playing source.
    int pending=pendingRow.row();
    auto rows=upcoming.tracks().mid(0,state.manualCount);
    rows.append(std::move(tracks));
    // A queued selection consumes the source through its row on success.
    // Preserve it only if the entire range it would consume is unchanged.
    if (pending>=state.manualCount && (pending>=rows.size() ||
        !std::equal(upcoming.tracks().cbegin()+state.manualCount,upcoming.tracks().cbegin()+pending+1,
                    rows.cbegin()+state.manualCount))) {
        cancelChange();
        pending=-1;
    }
    upcoming.replace(std::move(rows));
    if (pending>=0) pendingRow=upcoming.index(pending);
    if (primed!=nextTrack().key()) resetPrime();
    scheduleSave();
}

PlaybackOrigin Player::currentOrigin() const {
    return {view,selected,filter.trimmed(),sorting,view=="artist" && artistInfo.value("popular").toBool()};
}

QString Player::sourceTitle(const PlaybackOrigin &origin) const {
    if (origin.source=="station") return stationSeed.title;
    if (origin.source=="artist") return artistInfo.value("name").toString();
    if (origin.source=="cloudList")
        return (openedHit.isEmpty() ? openedList : openedHit).value("title").toString();
    return {};
}

void Player::playFrom(const Tracks &tracks,int index,PlaybackOrigin origin,qint64 at) {
    if (index<0 || index>=tracks.size()) return;
    const auto t=tracks.at(index);
    if (party.guest()) { party.suggest(t); return; }
    if (party.active() && t.local()) { emit notice("cloud_only"); return; }
    // A quick command can start a library track while the user is browsing
    // a different list. Only follow a page the user actually played from.
    const bool followPage=origin.source=="feed" || origin==currentOrigin();
    change(t,at,false,true,[this,rows=tracks,index,origin,followPage,title=sourceTitle(origin),revision=titleRevision]() mutable {
        // Keep the clicked order, but honor edits made while decoding.
        if (revision!=titleRevision)
            for (auto &row : rows) state.applyTitle(row);
        adoptSource(rows,index,origin,title);
        if (dismissedRequest==serial) state.sidebarClosed=true;
        else if (followPage && origin!=currentOrigin()) emit playbackSourceReady();
    });
    if (loading) pendingOrigin=origin;
}

void Player::adoptSource(const Tracks &tracks,int index,const PlaybackOrigin &origin,const QString &title) {
    const auto localSource=tracks.at(index).local();
    state.origin=origin;
    state.originTitle=title;
    state.sidebarClosed=false;
    state.playlistCursor=origin.playlist() ? tracks.at(index).key() : QString{};
    state.allowStation=!localSource;
    state.cycle=tracks;
    if (state.queueLocal!=localSource) {
        auto saved=upcoming.tracks().mid(0,state.manualCount);
        state.manualCount=int(state.parked.size());
        upcoming.replace(std::exchange(state.parked,std::move(saved)));
        state.queueLocal=localSource;
    }
    auto tail=tracks.mid(index+1);
    if (state.prefs["shuffle"].toBool()) {
        tail.append(tracks.mid(0,index));
        std::shuffle(tail.begin(),tail.end(),*QRandomGenerator::global());
    }
    setTail(std::move(tail));
    // The next page may have arrived while the first track was decoding.
    if ((origin.source=="artist" || origin.source=="search") && origin==currentOrigin())
        appendPlayingPage(visible.tracks());
    if (origin.source=="feed" && origin.key==feedModel.sourceKey())
        extendPlayingSource(feedModel.visibleTracks());
}

void Player::playFirst() {
    if (visible.count()) playFrom(visible.tracks(),0,visibleOrigin);
    else emit notice("no_track");
}

// Opening the current song from another page changes its context without
// restarting the decoder, losing the position or toggling pause.
void Player::openRow(int index,bool feed) {
    if (feed && !online()) return;
    const auto &rows=feed ? feedModel.visibleTracks() : visible.tracks();
    if (index<0 || index>=rows.size()) return;
    const auto &track=rows.at(index);
    if (party.guest() || track.key()!=currentKey()) {
        if (feed) feedModel.play(index);
        else playRow(index);
        return;
    }
    if (party.active() && track.local()) return;
    if (loading && pendingKey!=track.key()) cancelChange();
    const auto origin=feed ? PlaybackOrigin{"feed",feedModel.sourceKey(),{}} : visibleOrigin;
    if (state.origin!=origin) adoptSource(rows,index,origin,sourceTitle(origin));
    else if (state.sidebarClosed) {
        state.sidebarClosed=false;
        scheduleSave();
    }
}

void Player::playRow(int index) {
    if (index<0 || index>=visible.count()) return;
    auto t=item(index);
    if (party.guest()) { party.suggest(t); return; }
    if (party.active() && t.local()) { emit notice("cloud_only"); return; }
    if (loading && pendingKey==t.key()) return;
    const auto origin=visibleOrigin;
    if (t.key()==currentKey() && playbackLoaded() && !loading &&
        ((!origin.playlist() && view!="artist" && view!="search") || state.origin==origin)) { toggle(); return; }
    playFrom(visible.tracks(),index,origin);
}

void Player::enqueue(int index,bool next) {
    enqueueTrack(item(index),next);
}

void Player::enqueueTrack(const Track &t,bool next) {
    if (!t.valid()) return;
    if (party.active()) { party.suggest(t,next); return; }
    if (!state.current.valid() && !upcoming.count()) state.queueLocal=t.local();
    if (state.queueLocal!=t.local()) {
        if (next) state.parked.prepend(t);
        else state.parked.append(t);
    } else {
        const int pos=next ? 0 : state.manualCount;
        ++state.manualCount;
        upcoming.append(t,pos);
        if (pos==0) resetPrime();
    }
    scheduleSave(); emit notice(next ? "queued_next" : "queued");
}
void Player::moveQueued(int from,int to) {
    if (from<0 || from>=upcoming.count() || to<0 || to>=upcoming.count() ||
        (from<state.manualCount)!=(to<state.manualCount)) return;
    upcoming.move(from,to);
    if (from==0 || to==0) resetPrime();
    scheduleSave();
}
void Player::removeQueued(int index) {
    if (index<0 || index>=upcoming.count()) return;
    if (pendingRow.row()==index) cancelChange();
    if (index<state.manualCount) --state.manualCount;
    upcoming.remove(index);
    if (index==0) resetPrime();
    scheduleSave();
}
void Player::playQueued(int index) {
    requestQueued(index,false);
}
void Player::consumeQueued(int index) {
    if (index<0 || index>=upcoming.count()) return;
    if (index<state.manualCount) {
        --state.manualCount;
        upcoming.remove(index);
    } else {
        if (state.origin.playlist()) state.playlistCursor=upcoming.tracks().at(index).key();
        upcoming.remove(state.manualCount,index-state.manualCount+1);
    }
}
void Player::requestQueued(int index,bool skipUnavailable) {
    if (party.guest() || index<0 || index>=upcoming.count()) return;
    if (loading && pendingRow.row()==index) return;
    auto t=upcoming.tracks().at(index);
    if (party.active() && t.local()) { emit notice("cloud_only"); return; }
    change(t,0,false,true,[this] { consumeQueued(pendingRow.row()); },[this,skipUnavailable] {
        if (!skipUnavailable || !pendingRow.isValid()) return;
        int index=pendingRow.row();
        pendingRow=QPersistentModelIndex();
        removeQueued(index);
        // A broken list must not spin through repeat-all forever.
        if (upcoming.count()) {
            const auto request=serial;
            QTimer::singleShot(0,this,[this,request] {
                if (serial==request && upcoming.count()) requestQueued(0,true);
            });
        }
    });
    if (loading) pendingRow=upcoming.index(index);
}
void Player::clearQueue() {
    if (party.active()) { if (!party.guest()) party.action("clear",0); return; }
    cancelChange();
    state.allowStation=false;
    state.origin={};
    state.playlistCursor.clear();
    state.cycle.clear();
    state.manualCount=0;
    upcoming.replace({});
    resetPrime();
    scheduleSave();
    emit playbackChanged();
}
void Player::clearHistory() {
    recordRecap(false,true);
    ++recapRevision;
    recapSongs.clear();
    state.history.clear(); state.times.clear();
    if (view=="history") applyFilter();
    scheduleSave();
}

void Player::toggle() {
    if (dota.active()) { dota.stop(); return; }
    if (party.guest()) return;
    if (loading) {
        cancelChange();
    } else if (playbackLoaded()) {
        audio.pause(playing());
        if (party.active()) party.update(state.current,position(),playing());
    } else if (state.current.valid()) {
        change(state.current,state.position,false,false);
    } else if (upcoming.count()) playQueued(0);
    else if (visible.count()) playRow(0);
    else emit notice("no_track");
}
void Player::previous() {
    if (party.guest()) return;
    if (position()>3500 || state.past.isEmpty()) { seek(0); return; }
    const auto previous=state.past.last();
    if (party.active() && previous.local()) { emit notice("cloud_only"); return; }
    change(previous,0,false,false,[this] {
        state.past.removeLast();
        if (!state.current.valid()) return;
        ++state.manualCount;
        upcoming.append(state.current,0);
    });
}
void Player::next() {
    if (party.guest()) return;
    advance(false);
}
void Player::seek(qint64 at) {
    if (party.guest() || !state.current.valid()) return;
    cancelChange();
    at=std::clamp<qint64>(at,0,std::max<qint64>(0,duration()-1));
    if (logged && at<1000 && position()>at+50) { listened=0; logged=false; }
    previousPosition=at;
    listenClock.invalidate();
    if (playbackLoaded()) audio.seek(at);
    else { resetPrime(); state.position=at; if (wantsLyrics) updateLine(); emit progress(); }
    updateDiscord();
    if (party.active()) party.update(state.current,at,playing());
    scheduleSave();
}

void Player::cancelChange() {
    ++serial;
    playbackDeadline.stop();
    playbackRetry={};
    afterHapp={};
    pendingOrigin={};
    audio.cancelStage();
    pendingRow=QPersistentModelIndex();
    pendingKey.clear();
    if (std::exchange(loading,false)) emit playbackChanged();
}

void Player::change(Track t,qint64 at,bool paused,bool remember,
                    std::function<void()> commit,std::function<void()> failed,bool resuming) {
    if (!t.valid()) return;
    if (dota.active()) dota.stop();
    cancelChange();
    const auto request=++serial;
    const bool canReuse=!resuming && !party.active();
    failedKey.clear();
    protectedFailure=false;
    pendingKey=t.key();
    loading=true;
    emit playbackChanged();
    if (!t.local()) playbackDeadline.start();
    QElapsedTimer startup;
    if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING")) startup.start();
    const bool throughProxy=!t.local() && state.prefs.value("scLocalProxy").toBool();
    auto complete=[this,t,request,at,remember,commit,failed,startup,resuming](bool ok,const QString &error) {
        if (startup.isValid()) qInfo()<<"track ready ms"<<startup.elapsed()<<"success"<<ok;
        if (request!=serial) return;
        playbackDeadline.stop();
        playbackRetry={};
        loading=false;
        pendingKey.clear();
        if (ok) {
            if (commit) commit();
            if (!resuming) accept(t,remember);
            else if (wantsLyrics && !t.local()) lyrics.resumeGenius(audio.currentSource());
            previousPosition=at;
            state.position=at;
            if (party.active() && !party.guest()) party.update(t,at,playing());
        } else {
            failedKey=t.key();
            protectedFailure=error=="stream_protected";
            if (protectedFailure || (failed && (t.local() || error=="unavailable" || error=="denied" || error=="decode"))) {
                if (failed) failed();
                emit trackUnavailable(!t.title.isEmpty() ? t.title :
                                      t.local() ? QFileInfo(t.path).completeBaseName() : t.id);
            } else if (error=="unavailable" && !t.local()) emit notice("stream_unavailable");
            else if (error=="decode" && !t.local() && state.prefs.value("scLocalProxy").toBool())
                emit notice("stream_proxy_failed");
            else emit notice(error.isEmpty() ? QStringLiteral("decode") : error);
        }
        pendingRow=QPersistentModelIndex();
        emit playbackChanged();
    };
    const auto resolved=[this,t,request,at,paused,complete](QUrl url,QString error) {
        if (request!=serial) return;
        auto finish=[complete,error](bool ok){complete(ok,error);};
        // Unsupported protected streams are unavailable. Do not start a
        // hidden browser or wait for an embed that cannot play them.
        if (!error.isEmpty()) {
            QTimer::singleShot(0,this,[finish]{finish(false);});
        } else if (t.local()) audio.stage(url,at,t.duration,paused,finish);
        else finish(true);
    };
    const auto probe=[this,at,length=t.duration,paused,startup,throughProxy,resuming]
        (QUrl url,bool hasFallback,std::function<void(bool)> ready) {
        if (startup.isValid()) qInfo()<<"stream resolved ms"<<startup.elapsed();
        int timeout=0;
        if (hasFallback) timeout=3600;
        else if (throughProxy && !resuming && playbackRetry) timeout=5500;
        audio.stage(url,at,length,paused,std::move(ready),timeout);
    };
    const auto current=[this,request] { return serial==request && loading; };
    const auto resolve=[this,t,resolved,probe,current] {
        const auto attempt=++streamAttempt;
        const auto active=[this,current,attempt] { return attempt==streamAttempt && current(); };
        cloud.resolve(t,[this,resolved,active](QUrl url,QString error) {
            if (!active()) return;
            if (error=="decode" || error=="network") {
                if (auto retry=std::exchange(playbackRetry,{})) {
                    retry();
                    return;
                }
            }
            resolved(std::move(url),std::move(error));
        },probe,active);
    };
    const auto rediscover=[this,current,resolve] {
        ++streamAttempt;
        audio.cancelStage();
        playbackDeadline.start();
        detectHapp([this,current,resolve](bool found) {
            if (!current()) return;
            if (!found) reconnectCloudProxy();
            playbackDeadline.start();
            resolve();
        });
    };
    if (throughProxy && !resuming) playbackRetry=rediscover;
    // Promote an in-flight decoder too. If it fails, run the usual variant
    // selection and proxy recovery without committing the queue twice.
    const auto prepared=[complete,current,resolve](bool ok) {
        if (!current()) return;
        if (ok) complete(true,{});
        else resolve();
    };
    const bool reused=canReuse &&
        ((primed==t.key() && audio.stagePrepared(at,paused,prepared)) ||
         (hoverKey==t.key() && audio.stagePrepared(at,paused,prepared,Preparation::Hover)));
    resetPrime();
    resetHover();
    if (reused) return;
    if (resuming && throughProxy) {
        rediscover();
        return;
    }
    resolve();
}

void Player::finishPlayback() {
    if (dota.phase()=="playing") return;
    state.position=0;
    if (wantsLyrics) updateLine();
    emit progress();
    updateDiscord();
    scheduleSave();
    advance(true);
}

void Player::accept(const Track &track,bool remember) {
    if (remember && state.current.valid() && state.current.key()!=track.key()) {
        state.past.append(state.current);
        if (state.past.size()>200) state.past.removeFirst();
    }
    primed.clear(); loopPreview.clear(); ++primeSerial;
    state.current=track;
    state.applyTitle(state.current);
    lastRecovery.invalidate();
    state.position=0;
    previousPosition=0;
    listened=0; logged=false;
    listenClock.invalidate();
    emit trackChanged();
    emit likesChanged();
    updateArt();
    if (wantsLyrics) requestLyrics(true);
    updateDiscord();
    scheduleSave();
}

Track Player::nextTrack() const {
    if (state.prefs.value("repeat").toInt()==2) return state.current;
    if (upcoming.count()) return upcoming.tracks().first();
    return loopPreview.value(0);
}

void Player::prime() {
    if (!playing() || loading || party.active() || !primed.isEmpty() || duration()<=0) return;
    if (hasMore() && !busy && upcoming.count()<=3 && state.origin==currentOrigin() &&
        ((view=="search" && prefetchedOffset!=nextOffset) ||
         (view=="artist" && prefetchedArtist!=artistNext))) loadMore();
    if (duration()-position()>std::max(12000.,state.prefs.value("crossfade").toDouble()*1250+6500)
        && (state.current.local() || position()<700 || upcoming.count()==0)) return;
    previewLoop();
    const auto t=nextTrack();
    if (!t.valid()) return;
    if (hoverKey==t.key()) resetHover();
    primed=t.key();
    resolvePrime(t,++primeSerial,1);
}

void Player::resolvePrime(const Track &t,int id,int retries) {
    cloud.resolve(t,[this,t,id,retries](QUrl url,QString error) {
        if (id!=primeSerial || !audio.loaded()) return;
        if (error.isEmpty()) audio.prime(url,t.duration);
        else if (error=="network" && retries>0) {
            // Hold the key during backoff so audio ticks cannot start more requests.
            QTimer::singleShot(1500,this,[this,t,id,retries] {
                if (id==primeSerial && audio.loaded() && !loading && nextTrack().key()==t.key())
                    resolvePrime(t,id,retries-1);
            });
        }
    },{},[this,id] { return id==primeSerial; });
}

void Player::previewLoop() {
    if (upcoming.count() || !loopPreview.isEmpty() || state.prefs["repeat"].toInt()!=1 || state.cycle.isEmpty()) return;
    // Priming a fade must not change the persisted queue before the switch.
    loopPreview=state.cycle;
    if (state.prefs["shuffle"].toBool()) {
        std::shuffle(loopPreview.begin(),loopPreview.end(),*QRandomGenerator::global());
        if (loopPreview.size()>1 && loopPreview.first().key()==currentKey()) loopPreview.swapItemsAt(0,1);
    }
}

void Player::advance(bool automatic) {
    if (party.guest()) return;
    if (party.active() && party.pick()) return;
    if (automatic && loading) return;
    if (automatic && state.prefs["repeat"].toInt()==2 && state.current.valid()) {
        change(state.current,0,false,false);
        return;
    }
    previewLoop();
    if (!upcoming.count() && !loopPreview.isEmpty()) setTail(std::exchange(loopPreview,{}));
    if (upcoming.count()) { requestQueued(0,true); return; }
    if (state.allowStation && state.prefs["stationAutoplay"].toBool() && online() &&
        !state.current.local() && state.current.valid() && !party.active()) {
        // A station lookup has no selected track yet. Reuse it on repeated
        // Next presses and cancel any older decoder before it can go live.
        if (loading && pendingKey.isEmpty()) return;
        if (loading) cancelChange();
        if (!primed.isEmpty()) resetPrime();
        const auto request=++serial;
        loading=true; emit playbackChanged();
        cloud.related(state.current,[this,request,automatic](Tracks feed,QString err) {
            if (request!=serial) return;
            loading=false; emit playbackChanged();
            if (party.active()) return;
            if (upcoming.count() || (automatic && state.prefs["repeat"].toInt()==2)) {
                advance(automatic);
                return;
            }
            if (!state.allowStation || !state.prefs["stationAutoplay"].toBool()) return;
            if (!err.isEmpty()) { emit notice(err); return; }
            for (const auto &t : feed) {
                if (t.key()==currentKey() || std::any_of(state.past.cbegin(),state.past.cend(),
                    [&](auto &seen){return seen.key()==t.key();})) continue;
                change(t,0,false,true,[this,seed=state.current,t] {
                    // Automatic radio picks arrive one at a time. Keep them
                    // in the station list too, including across restarts.
                    if (state.origin.source!="station") {
                        state.origin={"station",seed.id,{}};
                        state.originTitle=seed.title;
                        state.playlistCursor.clear();
                        state.cycle={seed};
                    }
                    if (std::none_of(state.cycle.cbegin(),state.cycle.cend(),
                                     [&t](const Track &row){ return row.key()==t.key(); }))
                        state.cycle.append(t);
                    if (view=="station" && selected==state.origin.key) {
                        results=state.cycle;
                        applyFilter();
                    }
                    emit queueChanged();
                    if (!state.sidebarClosed) emit playbackSourceReady();
                });
                return;
            }
            emit notice("no_track");
        });
        return;
    }
    if (automatic) discord.clear();
    else emit notice("end");
}

void Player::sync() {
    auto at=position();
    if (audio.duration()>0 && state.current.duration!=audio.duration()) {
        state.current.duration=audio.duration();
        emit trackChanged();
    }
    if (playing() && state.current.valid()) {
        const double elapsed=listenClock.isValid() ? listenClock.elapsed() : 0.;
        listenClock.start();
        const double speed=party.active() ? 1. : qBound(.75,state.prefs["speed"].toDouble(),1.25);
        const auto delta=at-previousPosition;
        if (logged && at<1000 && delta < -50) { listened=0; logged=false; }
        if (!logged && delta>0 && delta<=(elapsed+300)*speed+500)
            listened+=std::min(delta/speed,elapsed);
        const auto threshold=duration()>0 ? std::min(5000.,duration()/(2*speed)) : 5000.;
        if (!logged && listened>=threshold) {
            state.remember(state.current,QDateTime::currentMSecsSinceEpoch());
            recordRecap(false);
            logged=true;
            if (view=="history") applyFilter();
            scheduleSave();
        }
    } else listenClock.invalidate();
    previousPosition=at;
    if (!inBackground) {
        if (wantsLyrics) updateLine();
        emit progress();
    }
    prime();
}
