#include "playlisteditor.h"
#include "player.h"
#include <QBuffer>
#include <QFileInfo>
#include <QImageReader>
#include <QPainter>
#include <QtConcurrentRun>
#include <algorithm>

PlaylistEditor::PlaylistEditor(Player *owner):player(owner) {
    delay.setSingleShot(true);
    delay.setInterval(350);
    connect(&delay,&QTimer::timeout,this,&PlaylistEditor::refresh);
    connect(player,&Player::likesChanged,this,[this] {
        if (opened && loadedOk && !waiting && mode==0) filter();
    });
}

bool PlaylistEditor::dirty() const {
    return opened && loadedOk && (name.trimmed()!=oldName || (online ? !image.isEmpty() : preview!=art)
                                 || draft.tracks()!=original);
}
QString PlaylistEditor::duration() const {
    qint64 ms=0;
    for (const auto &t : draft.tracks()) ms+=t.duration;
    return timeLabel(ms);
}
QString PlaylistEditor::cover() const {
    if (!preview.isEmpty()) return preview;
    if (online && !art.isEmpty()) return art;
    for (const auto &t : draft.tracks()) if (!t.art.isEmpty()) return t.art;
    return {};
}

void PlaylistEditor::begin(bool cloud,const QString &id,int sourceRow) {
    if (opened || (cloud && !player->online())) return;
    Track extra;
    if (sourceRow>=-1) {
        extra=player->item(sourceRow);
        if (!extra.valid() || (cloud && extra.local())) return;
    }
    if (!id.isEmpty()) {
        if (cloud) {
            bool own=player->openedHit.value("id")==id && player->openedHit.value("own").toBool();
            for (const auto &row : std::as_const(player->remoteLists)) {
                const auto entry=row.toMap();
                if (entry.value("id")==id && entry.value("own").toBool()) { own=true; break; }
            }
            if (!own) return;
        } else if (id==player->favorites || !player->state.lists.contains(id)) return;
    }
    ++serial;
    opened=true;
    key=id;
    online=cloud;
    mode=0;
    if (!cloud || id.isEmpty()) {
        name=oldName=id;
        if (!cloud) preview=art=player->state.listArtwork.value(id);
        loaded(cloud ? Tracks{} : player->state.lists.value(id),extra);
        return;
    }
    waiting=true;
    emit changed();
    player->cloud.editList(key,[this,request=serial,extra](QVariantMap info,Tracks tracks,QString err) {
        if (request!=serial) return;
        if (!err.isEmpty()) {
            waiting=false;
            discard();
            emit player->notice(err);
            return;
        }
        name=oldName=info.value("title").toString();
        art=cloudAsset(info.value("artwork_url").toString());
        for (auto &row : tracks) player->state.applyTitle(row);
        loaded(std::move(tracks),extra);
    });
}
void PlaylistEditor::loaded(Tracks tracks,Track extra) {
    original=tracks;
    if (extra.valid()) {
        if (unseenTracks(tracks,{extra}).isEmpty()) problem="duplicate";
        else tracks.append(extra);
    }
    draft.replace(std::move(tracks));
    loadedOk=true;
    waiting=false;
    refresh();
}
void PlaylistEditor::detached() {
    if (opened && online) { waiting=false; discard(); }
}
void PlaylistEditor::discard() {
    if (waiting && loadedOk) return;
    ++serial;
    ++searchSerial;
    ++filterSerial;
    filterQueued=false;
    delay.stop();
    opened=waiting=looking=loadedOk=online=false;
    oldName.clear(); key.clear(); term.clear(); name.clear(); image.clear();
    problem.clear(); preview.clear(); art.clear(); original.clear(); candidates.clear();
    past.clear(); future.clear();
    draft.replace({}); pool.replace({});
    emit changed();
}
void PlaylistEditor::rename(const QString &value) {
    if (!opened || waiting || !loadedOk) return;
    name=value.left(100);
    problem.clear();
    emit changed();
}
void PlaylistEditor::find(const QString &query,int source) {
    if (!opened || waiting || !loadedOk || source<0 || source>2) return;
    if (source==1 && !player->online()) return;
    if (source==2 && !(online && existing())) return;
    term=query;
    mode=source;
    ++filterSerial;
    filterQueued=false;
    problem.clear();
    delay.stop();
    ++searchSerial;
    if (mode==1 && !term.trimmed().isEmpty()) {
        looking=true;
        candidates.clear();
        pool.replace({});
        emit changed();
        delay.start();
    } else refresh();
}
void PlaylistEditor::refresh() {
    if (!opened || !loadedOk) return;
    const auto request=++searchSerial;
    if (mode==0 || (mode==1 && term.trimmed().isEmpty())) {
        looking=false;
        candidates.clear();
        filter();
        return;
    }
    looking=true;
    candidates.clear();
    pool.replace({});
    emit changed();
    auto receive=[this,request](Tracks rows,QString error) {
        if (request!=searchSerial) return;
        looking=false;
        if (!waiting && loadedOk) problem=error;
        candidates=std::move(rows);
        for (auto &t : candidates) player->state.applyTitle(t);
        filter();
    };
    if (mode==2) player->cloud.recommendations(key,receive);
    else player->cloud.search(term.trimmed(),0,[receive](Tracks tracks,int,QString err){ receive(std::move(tracks),err); });
}
void PlaylistEditor::filter() {
    const auto revision=++filterSerial;
    filterQueued=false;
    if (mode!=0) {
        pool.replace(unseenTracks(draft.tracks(),candidates));
        emit changed();
        return;
    }
    const auto local=online ? Tracks{} : player->local;
    auto collect=[local,likes=player->likes,existing=draft.tracks(),match=term.trimmed()] {
        QSet<QString> seen;
        for (const auto &track : existing) seen.insert(track.key());
        Tracks options;
        for (const auto *source : {&local,&likes}) {
            for (const auto &track : *source) {
                if (!match.isEmpty() && !track.title.contains(match,Qt::CaseInsensitive) &&
                    !track.artist.contains(match,Qt::CaseInsensitive)) continue;
                const auto key=track.key();
                if (seen.contains(key) || !track.valid()) continue;
                seen.insert(key);
                options.append(track);
            }
        }
        return options;
    };
    if (local.size()+player->likes.size()+draft.count()<512) {
        looking=false;
        pool.replace(collect());
    } else {
        looking=true;
        if (pool.count()) pool.replace({});
        if (filtering) filterQueued=true;
        else {
            filtering=true;
            auto *job=new QFutureWatcher<Tracks>(this);
            connect(job,&QFutureWatcher<Tracks>::finished,this,[this,job,revision] {
                job->deleteLater();
                filtering=false;
                if (filterQueued) { filter(); return; }
                if (!opened || filterSerial!=revision) return;
                looking=false;
                pool.replace(job->result());
                emit changed();
            });
            job->setFuture(QtConcurrent::run(std::move(collect)));
        }
    }
    emit changed();
}
void PlaylistEditor::checkpoint() {
    // Implicit sharing keeps a snapshot cheap until the next mutation.
    // Bound the retained track count as well as the number of undo steps.
    future.clear();
    past.append(draft.tracks());
    qsizetype count=0;
    for (const auto &rows : std::as_const(past)) count+=rows.size();
    while (past.size()>1 && (past.size()>32 || count>50000)) count-=past.takeFirst().size();
    problem.clear();
}
void PlaylistEditor::restore(QList<Tracks> &source,QList<Tracks> &destination) {
    if (!ready() || source.isEmpty()) return;
    destination.append(draft.tracks());
    draft.replace(source.takeLast());
    problem.clear();
    filter();
}
void PlaylistEditor::undo() { restore(past,future); }
void PlaylistEditor::redo() { restore(future,past); }

int PlaylistEditor::matchRow(const QString &query,int start,int step) const {
    const auto term=query.trimmed();
    if (term.isEmpty() || !draft.count()) return -1;
    int i=qBound(0,start,draft.count()-1);
    for (int n=0;n<draft.count();++n) {
        const auto &t=draft.tracks().at(i);
        if (t.title.contains(term,Qt::CaseInsensitive) || t.artist.contains(term,Qt::CaseInsensitive)) return i;
        i=(i+(step<0 ? -1 : 1)+draft.count())%draft.count();
    }
    return -1;
}

void PlaylistEditor::add(int index) {
    if (!ready() || looking || index<0 || index>=pool.count()) return;
    const auto track=pool.tracks().at(index);
    if (!track.valid() || (online && track.local())) return;
    checkpoint();
    draft.append(track);
    pool.remove(index);
    emit changed();
}
void PlaylistEditor::remove(int index) {
    if (!ready() || index<0 || index>=draft.count()) return;
    checkpoint();
    draft.remove(index);
    filter();
}
void PlaylistEditor::move(int from,int to) {
    if (!ready() || from==to || from<0 || to<0 || from>=draft.count() || to>=draft.count()) return;
    checkpoint();
    draft.move(from,to);
    emit changed();
}
void PlaylistEditor::addMany(const QList<int> &indexes) {
    if (!ready() || looking || indexes.isEmpty()) return;
    const QSet<int> selected(indexes.cbegin(),indexes.cend());
    Tracks additions;
    for (int i=0;i<pool.count();++i) {
        const auto &t=pool.tracks().at(i);
        if (selected.contains(i) && t.valid() && !(online && t.local())) additions.append(t);
    }
    if (additions.isEmpty()) return;
    checkpoint();
    draft.extend(additions);
    filter();
}
void PlaylistEditor::removeMany(const QList<int> &indexes) {
    if (!ready() || indexes.isEmpty()) return;
    const QSet<int> selected(indexes.cbegin(),indexes.cend());
    Tracks kept;
    for (int i=0;i<draft.count();++i)
        if (!selected.contains(i)) kept.append(draft.tracks().at(i));
    if (kept.size()==draft.count()) return;
    checkpoint();
    draft.replace(std::move(kept));
    filter();
}

void PlaylistEditor::save() {
    if (!opened || waiting || !loadedOk || !dirty()) return;
    name=name.trimmed();
    if (name.isEmpty() || (!online && (name==player->favorites || (key!=name && player->state.lists.contains(name))))) {
        problem="list_name"; emit changed(); return;
    }
    waiting=true;
    problem.clear();
    emit changed();
    if (!online) {
        auto &state=player->state;
        const auto previous=state.lists.value(key);
        if (!key.isEmpty() && (!state.lists.contains(key) ||
            !std::equal(previous.cbegin(),previous.cend(),original.cbegin(),original.cend(),
                        [](const Track &a,const Track &b) { return a.key()==b.key(); }))) {
            finish("list_changed");
            return;
        }
        // A rescan or a rename can update metadata while the draft is open.
        // Apply the user's new order to the latest copies of those tracks.
        if (previous!=original) {
            QHash<QString,Track> updated;
            for (const auto &track : previous) updated.insert(track.key(),track);
            auto rows=draft.tracks();
            for (auto &row : rows) row=updated.value(row.key(),row);
            draft.replace(std::move(rows));
        }
        if (!key.isEmpty()) state.lists.remove(key);
        const auto previousArt=state.listArtwork.take(key);
        if (!preview.isEmpty()) state.listArtwork.insert(name,preview);
        const auto spotify=state.spotifyLists.take(key);
        if (spotify.isValid()) state.spotifyLists.insert(name,spotify);
        state.lists[name]=draft.tracks();
        auto complete=[this,previous,spotify,previousArt](bool ok) {
            if (!ok) {
                player->state.listArtwork.remove(name);
                if (!previousArt.isEmpty()) player->state.listArtwork.insert(key,previousArt);
                if (spotify.isValid()) {
                    player->state.spotifyLists.remove(name);
                    player->state.spotifyLists.insert(key,spotify);
                }
                player->state.lists.remove(name);
                if (!key.isEmpty()) player->state.lists[key]=previous;
                finish("profile");
                return;
            }
            finish({});
        };
        if (player->largeProfile()) player->saveInBackground(std::move(complete));
        else complete(player->persistNow());
        return;
    }
    if (!key.isEmpty() && name==oldName && draft.tracks()==original) { upload(); return; }
    player->cloud.updateList(key,name,draft.tracks(),oldName,original,false,
        [this,request=serial](QVariant result,QString err) {
            if (request!=serial) return;
            if (err=="list_unverified") {
                player->loadPlaylists();
                loadedOk=false;
                waiting=false;
                problem=err;
                emit changed();
                return;
            }
            if (!err.isEmpty()) { finish(err); return; }
            key=result.toString();
            original=draft.tracks();
            oldName=name;
            upload();
        });
}
void PlaylistEditor::upload() {
    if (image.isEmpty()) { finish({}); return; }
    player->cloud.artwork(key,image,[this,request=serial](QVariant,QString err) {
        if (request!=serial) return;
        if (!err.isEmpty()) { finish("art_failed"); return; }
        finish({});
    });
}
void PlaylistEditor::erase() {
    if (!opened || waiting || !existing() || !online || !loadedOk) return;
    waiting=true;
    emit changed();
    player->cloud.updateList(key,oldName,original,oldName,original,true,[this,request=serial](QVariant,QString err){
        if (request==serial) finish(err,true);
    });
}
void PlaylistEditor::finish(QString failure,bool deleted) {
    waiting=false;
    // The title and tracks may have been committed even if the cover upload failed.
    if (!failure.isEmpty() && failure!="art_failed") { problem=failure; emit changed(); return; }
    const auto source=online ? QStringLiteral("cloudList") : QStringLiteral("list");
    const bool wasPlaying=player->playingSource()==source && player->playingList()==key;
    player->playlistChanged(source,key,deleted ? QString{} : (online ? key : name),draft.tracks());
    if (!online && wasPlaying) {
        if (player->largeProfile()) player->saveInBackground();
        else player->save();
    }
    if (online && deleted) {
        player->deletedPlaylists.insert(key);
        player->remoteLists.removeIf([this](const QVariant &entry){return entry.toMap().value("id")==key;});
        player->playlistMembers.remove(key);
        emit player->listsChanged();
        emit player->playlistMembershipChanged();
    }
    if (online) player->loadPlaylists();
    else emit player->listsChanged();
    if (player->view==(online ? "cloudList" : "list") && player->selected==key) {
        if (deleted) player->selectSource("sc");
        else {
            if (online) {
                ++player->viewSerial;
                player->busy=false;
                player->results=draft.tracks();
            } else player->selected=name;
            player->applyFilter();
        }
    }
    if (!failure.isEmpty()) { problem=failure; emit changed(); return; }
    discard();
    emit player->notice(deleted ? "list_deleted" : "list_saved");
}

void PlaylistEditor::resetArtwork() {
    if (!ready() || !customCover()) return;
    preview.clear();
    image.clear();
    problem.clear();
    emit changed();
}
void PlaylistEditor::artwork(const QUrl &file) {
    if (!ready() || !file.isLocalFile() || !file.host().isEmpty()) return;
    const auto path=file.toLocalFile();
    waiting=true;
    emit changed();
    auto *watch=new QFutureWatcher<QByteArray>(this);
    connect(watch,&QFutureWatcher<QByteArray>::finished,this,[this,watch,path,request=serial] {
        watch->deleteLater();
        if (request!=serial) return;
        waiting=false;
        auto bytes=watch->result();
        if (bytes.isEmpty()) problem="art_error";
        else {
            if (online) image=std::move(bytes);
            preview=QUrl::fromLocalFile(path).toString();
            problem.clear();
        }
        emit changed();
    });
    watch->setFuture(QtConcurrent::run([path]() -> QByteArray {
        if (QFileInfo(path).size()>24*1024*1024) return {};
        QImageReader reader(path);
        reader.setAutoTransform(true);
        const auto size=reader.size();
        if (!size.isValid() || qint64(size.width())*size.height()>42000000) return {};
        const auto source=reader.read();
        if (source.isNull()) return {};
        const int crop=qMin(source.width(),source.height()), target=qMin(1600,crop);
        QImage cover(target,target,QImage::Format_RGB32);
        cover.fill(QColor("#101014"));
        QPainter painter(&cover);
        painter.setRenderHint(QPainter::SmoothPixmapTransform);
        painter.drawImage(cover.rect(),source,QRect((source.width()-crop)/2,(source.height()-crop)/2,crop,crop));
        painter.end();
        QByteArray bytes;
        QBuffer buffer(&bytes);
        if (!buffer.open(QIODevice::WriteOnly)) return {};
        if (!cover.save(&buffer,"JPEG",90)) return {};
        return bytes;
    }));
}
