#include "player.h"
#include <QFile>
#include <QJsonArray>
#include <QJsonObject>

void Player::restoreLikes() {
    likesSynced=false;
    const auto data=Profile::read(state.base+"/sc_likes.json").toVariant().toMap();
    if (data.value("account").toString()!=cloud.accountId()) return;
    likes=unseenTracks({},readTracks(data.value("tracks").toList()));
    likes.removeIf([](const Track &t){return t.local();});
    for (auto &t : likes) state.applyTitle(t);
    for (const auto &row : data.value("pending").toList()) {
        const auto entry=row.toMap();
        auto track=Track::fromMap(entry.value("track").toMap());
        if (!track.valid() || track.local() || likeWrites.contains(track.key()) ||
            entry.value("desired").typeId()!=QMetaType::Bool ||
            entry.value("confirmed").typeId()!=QMetaType::Bool) continue;
        state.applyTitle(track);
        likeOrder.append(track.key());
        likeWrites.insert(track.key(),{track,entry.value("position").toInt(),
            entry.value("confirmed").toBool(),entry.value("desired").toBool(),true});
    }
    cacheLikes(false);
}

void Player::refreshLikes() {
    if (readingLikes || !online()) return;
    if (sessionState()=="network") cloud.checkSession();
    readingLikes=true;
    changedDuringRead.clear();
    if (view=="sc") { pageFailed=false; emit libraryChanged(); }
    cloud.likes([this,request=++likeSerial](Tracks tracks,QString error) {
        if (request!=likeSerial) return;
        readingLikes=false;
        if (!error.isEmpty()) {
            likesSynced=false;
            if (view=="sc") {
                pageFailed=true;
                emit libraryChanged();
                if (sessionState().isEmpty()) emit notice(error);
            }
            flushLikes();
            return;
        }
        // A GET may have started before a PUT/DELETE finished. Only reconcile
        // older queued operations here. Never let a stale page undo a click.
        QSet<QString> remote;
        for (auto &t : tracks) {
            state.applyTitle(t);
            remote.insert(t.key());
        }
        auto protect=std::exchange(changedDuringRead,{});
        for (auto it=likeWrites.begin();it!=likeWrites.end();) {
            const auto key=it.key();
            if (key!=writingLike && !protect.contains(key)) {
                it->confirmed=remote.contains(key);
                it->uncertain=false;
                if (it->confirmed==it->desired) {
                    likeOrder.removeOne(key);
                    it=likeWrites.erase(it);
                    continue;
                }
            }
            protect.insert(key);
            ++it;
        }
        Tracks merged;
        for (const auto &t : std::as_const(likes))
            if (protect.contains(t.key())) merged.append(t);
        for (auto &t : tracks)
            if (!protect.contains(t.key())) merged.append(std::move(t));
        likes=std::move(merged);
        likesSynced=true;
        cacheLikes();
        if (view=="sc") { pageFailed=false; applyFilter(true); }
        flushLikes();
    });
}

void Player::cacheLikes(bool save) {
    likedKeys.clear();
    for (const auto &t : std::as_const(likes)) likedKeys.insert(t.key());
    for (const auto &t : state.lists.value(favorites)) if (t.local()) likedKeys.insert(t.key());
    if (save && state.writable) {
        const auto path=state.base+"/sc_likes.json";
        if (cancelLikesWrite) cancelLikesWrite->store(true);
        if (!online()) {
            // Sign-out also fences a write that has already started committing.
            std::lock_guard lock(likesCommit);
            QFile::remove(path);
        } else {
            cancelLikesWrite=std::make_shared<std::atomic_bool>(false);
            diskWrites.start([this,path,account=cloud.accountId(),rows=likes,changes=likeWrites,order=likeOrder,
                              cancel=cancelLikesWrite,gate=&likesCommit] {
                if (cancel->load()) return;
                QJsonArray entries,pending;
                for (const auto &row : rows) {
                    if (cancel->load()) return;
                    entries.append(QJsonObject::fromVariantMap(row.snapshot()));
                }
                for (const auto &key : order) {
                    const auto change=changes.value(key);
                    pending.append(QJsonObject{{"track",QJsonObject::fromVariantMap(change.track.snapshot())},
                        {"confirmed",change.confirmed},{"desired",change.desired},{"position",change.position}});
                }
                std::lock_guard lock(*gate);
                if (!cancel->load() && !Profile::write(path,QJsonDocument(
                        QJsonObject{{"account",account},{"tracks",entries},{"pending",pending}})))
                    QMetaObject::invokeMethod(this,[this,cancel] {
                        if (!cancel->load()) emit notice("likes_save_failed");
                    },Qt::QueuedConnection);
            });
        }
    }
    emit likesChanged();
}

bool Player::liked() const { return likedKeys.contains(currentKey()); }

void Player::setLiked(const Track &track,bool add,int position) {
    auto &rows=track.local() ? state.lists[favorites] : likes;
    const auto key=track.key();
    if (add) {
        if (!likedKeys.contains(key)) rows.insert(std::clamp(position,0,int(rows.size())),track);
        likedKeys.insert(key);
    } else {
        rows.removeIf([&](const Track &entry){return entry.key()==key;});
        likedKeys.remove(key);
    }
    if (track.local()) {
        scheduleSave();
        emit likesChanged();
    } else {
        if (readingLikes) changedDuringRead.insert(key);
        cacheLikes();
    }
    if (view==(track.local() ? "favorites" : "sc")) applyFilter(true);
}

void Player::toggleLike(int index) {
    toggleTrackLike(item(index));
}

void Player::toggleTrackLike(const Track &track) {
    if (!track.valid()) return;
    const auto key=track.key();
    const bool add=!likedKeys.contains(key);
    if (track.local()) { setLiked(track,add); return; }
    if (!online()) { emit notice("login"); return; }

    auto it=likeWrites.find(key);
    if (it==likeWrites.end()) {
        const auto row=std::find_if(likes.cbegin(),likes.cend(),[&](const Track &t){return t.key()==key;});
        const int position=row==likes.cend() ? 0 : int(row-likes.cbegin());
        it=likeWrites.insert(key,{row==likes.cend() ? track : *row,position,!add,add});
        likeOrder.append(key);
    }
    it->desired=add;
    const auto change=it.value();
    if (key!=writingLike && !change.uncertain && change.confirmed==add) {
        likeWrites.erase(it);
        likeOrder.removeOne(key);
    }
    setLiked(change.track,add,change.position);
    flushLikes();
}

void Player::flushLikes() {
    if (!online() || deletingSoundCloud || !sessionState().isEmpty() || !writingLike.isEmpty() || likeOrder.isEmpty() ||
        likeRetry.isActive()) return;
    if (const auto delay=cloud.writeDelay()) { likeRetry.start(delay); return; }
    const auto key=likeOrder.first();
    const auto change=likeWrites.value(key);
    if (change.uncertain && readingLikes) return;
    writingLike=key;
    cloud.setLike(change.track,change.desired,[this,key,sent=change.desired](QVariant,QString error) {
        if (writingLike!=key || !likeWrites.contains(key)) return;
        if (!error.isEmpty()) invalidateLikeBrowser();
        writingLike.clear();
        auto &write=likeWrites[key];
        if (readingLikes) changedDuringRead.insert(key);
        if (error=="network" || error=="limited" || error=="expired" ||
            (!error.isEmpty() && error==sessionState())) {
            if (error=="network") write.uncertain=true;
            if (sessionState().isEmpty()) {
                likeRetry.start(error=="limited" ? (std::max)(1000,cloud.writeDelay()) : likeBackoff);
                likeBackoff=(std::min)(likeBackoff*2,300000);
            }
            if (write.uncertain || write.desired!=write.confirmed) {
                cacheLikes();
                return;
            }
        }
        likeBackoff=5000;
        if (error.isEmpty()) {
            write.confirmed=sent;
            write.uncertain=false;
        }
        if (!error.isEmpty() || write.confirmed==write.desired) {
            const auto final=likeWrites.take(key);
            likeOrder.removeFirst();
            if (final.confirmed!=final.desired) {
                setLiked(final.track,final.confirmed,final.position);
                emit notice(error);
                if ((error=="like_web_403" || error=="like_verification" || error=="like_401" || error=="unverified") &&
                    !final.track.permalink.isEmpty())
                    emit likePageAvailable(final.track.permalink);
            } else cacheLikes();
        } else cacheLikes();
        // One write at a time, including replay after reconnect. Multiple
        // clicks on one track collapse to the most recent desired state.
        if (!likeOrder.isEmpty() && !likeRetry.isActive()) likeRetry.start(450);
    });
}
