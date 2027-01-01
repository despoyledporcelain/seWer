#include "player.h"
#include "searchtext.h"
#include <QCollator>
#include <QClipboard>
#include <QGuiApplication>
#include <QDir>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonObject>
#include <QRandomGenerator>
#include <QRegularExpression>
#include <QStandardPaths>
#include <QtConcurrentRun>
#include <array>

namespace {
QString folded(QString s) {
    return s.toCaseFolded().replace(u'ё',u'е').replace(u'-',u' ').replace(u'–',u' ').simplified();
}

QVariantList quickMatches(const Tracks &files,const Tracks &saved,const QString &query,
                          const Media::Cancel &cancel) {
    const auto text=folded(query);
    if (text.size()<2) return {};
    const auto terms=text.split(u' ');
    std::array<QVariantList,3> ranks;
    for (const auto *tracks : {&files,&saved}) {
        std::array<int,3> counts{};
        for (const auto &t : *tracks) {
            if (cancel->load()) return {};
            const auto title=folded(t.title);
            const int rank=title==text ? 0 : title.startsWith(text) ? 1 : 2;
            if (counts[rank]>=4) continue;
            if (rank==2) {
                const auto artist=folded(t.artist);
                if (!std::all_of(terms.cbegin(),terms.cend(),[&](const QString &term) {
                    return title.contains(term) || artist.contains(term);
                })) continue;
            }
            ++counts[rank];
            ranks[rank].append(QVariantMap{{"key",t.key()},{"title",t.title},{"artist",t.artist},{"local",t.local()}});
        }
    }
    QVariantList result;
    int filesLeft=4,savedLeft=4;
    for (const auto &rank : ranks) {
        for (const auto &row : rank) {
            auto &left=row.toMap().value("local").toBool() ? filesLeft : savedLeft;
            if (left>0) { result.append(row); --left; }
        }
    }
    return result;
}
}

bool Player::canQueueNext(bool localSource) const {
    return (!state.current.valid() && !upcoming.count()) || state.queueLocal==localSource;
}

int Player::findQuickTracks(const QString &query,const QString &alternative) {
    if (quickCancel) quickCancel->store(true);
    quickCancel=std::make_shared<std::atomic_bool>(false);
    const auto revision=++quickRevision;
    auto *job=new QFutureWatcher<QVariantList>(this);
    connect(job,&QFutureWatcher<QVariantList>::finished,this,[this,job,revision] {
        job->deleteLater();
        if (revision!=quickRevision) return;
        QVariantList rows;
        if (!party.active()) for (const auto &entry : job->result()) {
            auto row=entry.toMap();
            const bool file=row.value("local").toBool();
            if (!file && !online()) continue;
            row.insert("canQueue",canQueueNext(file));
            rows.append(row);
        }
        emit quickTracksReady(revision,rows);
    });
    job->setFuture(QtConcurrent::run([files=local,saved=online() ? likes : Tracks{},query,alternative,cancel=quickCancel] {
        auto rows=quickMatches(files,saved,query,cancel);
        if (rows.isEmpty() && !cancel->load() && alternative!=query)
            return quickMatches(files,saved,alternative,cancel);
        return rows;
    }));
    return revision;
}

bool Player::useQuickTrack(const QString &key,bool next) {
    // Resolve against the live library again. A scan or sign-out may have
    // invalidated a result between the worker finishing and the click.
    const bool file=key.startsWith("local:");
    if (party.active() || (!file && !online()) || (next && !canQueueNext(file))) return false;
    const auto &tracks=file ? local : likes;
    for (int i=0;i<tracks.size();++i) {
        const auto &track=tracks.at(i);
        if (track.key()!=key) continue;
        if (next) enqueueTrack(track,true);
        else if (loading && pendingKey==key) return true;
        else if (!loading && key==currentKey() && playbackLoaded()) {
            if (!playing()) toggle();
        } else playFrom(tracks,i,{file ? "local" : "sc",{}, {},0,false});
        return true;
    }
    return false;
}

void Player::setFolder(const QUrl &path) {
    if (!path.isEmpty() && (!path.isLocalFile() || !QFileInfo(path.toLocalFile()).isDir())) return;
    setOption("musicFolder",path.toLocalFile());
    selectSource("local");
    scan();
}
void Player::setDownloads(const QUrl &path) {
    if (path.isLocalFile()) setOption("downloadsFolder",path.toLocalFile());
}
void Player::addFiles(const QList<QUrl> &paths) {
    QStringList files;
    for (const auto &url : paths) if (url.isLocalFile()) files << url.toLocalFile();
    addPaths(files,true);
}
void Player::addPaths(const QStringList &paths,bool playFirst) {
    QString first;
    // Keep single-file opens cheap and avoid rescanning the growing list for each drop.
    const bool batch=paths.size()>1;
    QSet<QString> known;
    if (batch) {
        known.reserve(state.files.size()+paths.size());
        for (const auto &file : std::as_const(state.files)) known.insert(file.toCaseFolded());
    }
    for (const auto &path : paths) {
        auto info=QFileInfo(path);
        if (!info.isFile() || !Media::supported(path)) continue;
        auto file=info.absoluteFilePath();
        if (first.isEmpty()) first=file;
        if (batch) {
            const auto key=file.toCaseFolded();
            if (known.contains(key)) continue;
            known.insert(key);
        } else if (state.files.contains(file,Qt::CaseInsensitive)) continue;
        state.files.append(file);
    }
    if (first.isEmpty()) { emit notice("format"); return; }
    selectSource("local");
    reindex(playFirst ? first : QString());
    scheduleSave();
}

void Player::scan() { reindex(); }
void Player::reindex(QString request) {
    if (cancellation) cancellation->store(true);
    cancellation=std::make_shared<std::atomic_bool>(false);
    auto cancel=cancellation;
    auto *w=new QFutureWatcher<ScanResult>(this);
    indexing=true;
    emit libraryChanged();
    auto folder=state.prefs["musicFolder"].toString();
    auto min=state.prefs["minDuration"].toInt();
    auto cache=state.base+"/covers";
    connect(w,&QFutureWatcher<ScanResult>::finished,this,[this,w,cancel,request,playback=serial] {
        w->deleteLater();
        if (cancel->load() || w->isCanceled()) return;
        // Take ownership before editing rows so the future doesn't force a full copy.
        auto result=w->future().takeResult();
        indexing=false;
        if (!result.readable) {
            emit notice("folder");
            if (result.tracks.isEmpty()) { emit libraryChanged(); return; }
            result.tracks.append(unseenTracks(result.tracks,local));
        }
        local=std::move(result.tracks);
        QHash<QString,int> localIndex;
        localIndex.reserve(local.size());
        const auto playingKey=currentKey();
        const bool customTitles=!state.prefs.value("customTitles").toMap().isEmpty();
        int row=0;
        for (auto &t : local) {
            if (customTitles) state.applyTitle(t);
            const auto key=t.key();
            localIndex.insert(key,row++);
            if (key==playingKey) {
                state.current=t;
                emit trackChanged();
                updateArt();
            }
        }
        // The Tauri history intentionally omits local artwork. Rejoin it by
        // path, without turning a missing file into a different recording.
        auto refreshLocal=[&](Tracks &tracks) {
            for (auto &track : tracks) {
                if (!track.local()) continue;
                const int i=localIndex.value(track.key(),-1);
                if (i>=0) track=local.at(i);
            }
        };
        refreshLocal(state.history);
        for (auto &list : state.lists) refreshLocal(list);
        emit listsChanged();
        if (view=="local" || view=="history" || view=="favorites" || view=="list") applyFilter(true);
        else emit libraryChanged();
        if (!request.isEmpty()) {
            if (playback!=serial) return;
            const int i=localIndex.value("local:"+request.toCaseFolded(),-1);
            if (i>=0) {
                playFrom(local,i);
                return;
            }
            emit notice("decode");
        } else if (local.isEmpty() && result.skipped>0) emit notice("filtered");
    });
    std::function<void(Tracks)> preview;
    if (local.isEmpty() && request.isEmpty()) {
        preview=[this,cancel](Tracks cached) {
            QMetaObject::invokeMethod(this,[this,cancel,cached=std::move(cached)]() mutable {
                if (cancel->load() || !indexing || !local.isEmpty()) return;
                local=std::move(cached);
                if (!state.prefs.value("customTitles").toMap().isEmpty())
                    for (auto &t : local) state.applyTitle(t);
                if (view=="local") applyFilter(true);
            },Qt::QueuedConnection);
        };
    }
    w->setFuture(QtConcurrent::run(&scanner,[folder,cache,min,cancel,files=state.files,preview] {
        return Media::scan(folder,cache,min,cancel,files,preview);
    }));
}

void Player::clearSearchResults() {
    matches.clear();
    playlistHits.clear();
    playlistOffset=-1;
    artistsPending=listsPending=artistSearchError=listSearchError=false;
    openedHit.clear();
    playlistBack={};
}

// The browser is shared by the library and the player. Rebuild the playing
// page from its original, unshuffled rows without touching the upcoming queue.
// Return true only for the live feed, which has its own model and pagination.
bool Player::restorePlayerSource() {
    const auto &origin=state.origin;
    const auto library=state.prefs.value("sourceMode").toString()=="sc" ? QStringLiteral("sc") : QStringLiteral("local");
    if (loading && !pendingOrigin.source.isEmpty() && dismissedRequest!=serial) {
        if (pendingOrigin.source=="feed" && pendingOrigin.key==feedModel.sourceKey()) return true;
        if (pendingOrigin==currentOrigin()) return false;
    }
    if (state.sidebarClosed || origin.source.isEmpty() ||
        (origin.source=="list" && !state.lists.contains(origin.key))) {
        if (view!=library || !filter.isEmpty()) selectSource(library);
        return false;
    }
    if (origin.source=="feed" && origin.key==feedModel.sourceKey()) return true;
    const bool remote=origin.source=="artist" || origin.source=="search" ||
        origin.source=="cloudList" || origin.source=="station" || origin.source=="feed";
    if (origin==currentOrigin() && (!remote || !results.isEmpty())) {
        // Expanding a saved page can reload only its first page. Keep a
        // later playing row reachable when coming back to the sidebar.
        const auto key=currentKey();
        if (!remote || visible.indexOfKey(key)>=0 ||
            std::none_of(state.cycle.cbegin(),state.cycle.cend(),
                         [&key](const Track &row){ return row.key()==key; })) return false;
    }

    if (view=="artist") leaveArtist();
    searchDelay.stop();
    clearSearchResults();
    openedList.clear();
    if (origin.source=="artist") {
        artistBack.view=library;
        artistInfo={{"id",origin.key},{"name",state.originTitle},{"popular",origin.popular}};
    } else if (origin.source=="cloudList") {
        openedList={{"id",origin.key},{"title",state.originTitle}};
    } else if (origin.source=="station") {
        stationSeed={};
        stationSeed.id=origin.key;
        stationSeed.title=state.originTitle;
        for (const auto &row : std::as_const(state.cycle))
            if (row.id==origin.key) { stationSeed=row; break; }
    }
    restorePage({origin.source,origin.key,origin.query,remote ? state.cycle : Tracks{},-1,origin.order});
    restoredSerial=viewSerial;
    if (view=="sc" && online() && !likesSynced && !readingLikes) refreshLikes();
    return false;
}

void Player::closePlayerSource() {
    state.sidebarClosed=true;
    if (loading) dismissedRequest=serial;
    selectSource(state.prefs.value("sourceMode").toString()=="sc" ? "sc" : "local");
    scheduleSave();
}

void Player::expandPlayerSource() {
    if (view=="feed") {
        feedModel.setFilter(selected.section(':',-1).toInt());
        return;
    }
    if (restoredSerial!=viewSerial || !online()) return;
    restoredSerial=-1;
    if (view=="artist") fetchArtistDetails();
    if (view=="search" || view=="artist" || view=="cloudList") refresh();
}

void Player::selectSource(const QString &name,const QString &list,bool play) {
    static const QStringList sources{"local","sc","history","list","cloudList","search","station","favorites"};
    if (!sources.contains(name) || (name=="list" && (list==favorites || !state.lists.contains(list)))) return;
    if (view=="artist") leaveArtist();
    clearSearchResults();
    pageFailed=false;
    ++viewSerial;
    nextOffset=prefetchedOffset=-1;
    busy=false;
    searchDelay.stop();
    filter.clear(); selected=list; view=name;
    openedList.clear();
    if (name=="cloudList") {
        for (const auto &row : std::as_const(remoteLists))
            if (row.toMap().value("id")==list) { openedList=row.toMap(); break; }
    }
    if (name=="local" || name=="sc") setOption("sourceMode",name);
    if (name=="search" || name=="cloudList") results.clear();
    if (name=="cloudList" || name=="list" || name=="search" || name=="station" || name=="sc") sorting=0;
    applyFilter();
    if (name=="cloudList") refreshView(play);
    else if (name=="list" && play) playFirst();
    else if (name=="sc" && online() && !likesSynced) refresh();
}

static bool matchesTerm(const Track &t,const QString &term) {
    return t.title.contains(term,Qt::CaseInsensitive) || t.artist.contains(term,Qt::CaseInsensitive)
        || t.genre.contains(term,Qt::CaseInsensitive);
}

static Tracks orderedRows(Tracks rows,const QString &term,int sorting) {
    if (!term.isEmpty()) {
        Tracks matches;
        for (const auto &t : std::as_const(rows))
            if (matchesTerm(t,term)) matches.append(t);
        rows=std::move(matches);
    }
    if (sorting>0) {
        QCollator collator;
        collator.setCaseSensitivity(Qt::CaseInsensitive);
        collator.setNumericMode(true);
        std::stable_sort(rows.begin(),rows.end(),[&](const Track &a,const Track &b) {
            if (sorting==3) return a.duration>b.duration;
            return collator.compare(sorting==1 ? a.title : a.artist,sorting==1 ? b.title : b.artist)<0;
        });
    }
    return rows;
}

namespace {
struct FilterResult {
    Tracks rows;
    QList<qint64> times;
};
FilterResult filtered(Tracks rows,QList<qint64> times,const PlaybackOrigin &origin) {
    if (origin.source!="history")
        return {orderedRows(std::move(rows),origin.source=="search" ? QString{} : origin.query,origin.order),{}};
    if (origin.query.isEmpty()) return {std::move(rows),std::move(times)};
    FilterResult result;
    for (qsizetype i=0;i<rows.size();++i) {
        if (!matchesTerm(rows.at(i),origin.query)) continue;
        result.rows.append(rows.at(i));
        result.times.append(times.value(i));
    }
    return result;
}
}

void Player::applyFilter(bool interactive) {
    ++filterRevision;
    filterQueued=false;
    Tracks rows;
    if (view=="local") rows=local;
    else if (view=="history") rows=state.history;
    else if (view=="sc") rows=likes;
    else if (view=="list") rows=state.lists.value(selected);
    else if (view=="favorites") rows=state.lists.value(favorites);
    else rows=results;
    auto times=view=="history" ? state.times : QList<qint64>{};
    const auto origin=currentOrigin();
    const bool preserve=view=="local" || view=="sc";
    auto commit=[this,origin,preserve](FilterResult result) {
        visibleOrigin=origin;
        visible.replace(std::move(result.rows),std::move(result.times),preserve);
        // The source or its unfiltered membership can change even when both
        // filtered views have exactly the same rows.
        emit pinChanged();
        emit libraryChanged();
    };
    // Source changes and queue mutations need an immediately usable model.
    // Repeated searches keep the last visible rows clickable with their own
    // playback origin. At most one job and one newer request can exist.
    if (interactive && rows.size()>=512 && (sorting || !origin.query.isEmpty()) &&
        (preserve || view=="list" || view=="favorites" || view=="history")) {
        if (filterRunning) {
            filterQueued=true;
        } else {
            filterRunning=true;
            auto *job=new QFutureWatcher<FilterResult>(this);
            connect(job,&QFutureWatcher<FilterResult>::finished,this,[this,job,commit,revision=filterRevision] {
                job->deleteLater();
                filterRunning=false;
                if (filterQueued) { applyFilter(true); return; }
                if (revision==filterRevision && !job->isCanceled()) commit(job->result());
            });
            job->setFuture(QtConcurrent::run([rows=std::move(rows),times=std::move(times),origin]() mutable {
                return filtered(std::move(rows),std::move(times),origin);
            }));
        }
        emit libraryChanged();
        return;
    }
    commit(filtered(std::move(rows),std::move(times),origin));
}

void Player::prepareSearch(Tracks &tracks) const {
    const auto custom=state.prefs.value("scTitles").toMap();
    for (auto &t : tracks) {
        const auto title=custom.value(t.id).toString().trimmed();
        if (title.isEmpty()) SearchText::clean(t);
        else t.title=title;
    }
}

void Player::search(const QString &term) {
    if (filter==term) return;
    filter=term;
    if (view=="search") {
        clearSearchResults();
        ++viewSerial;
        nextOffset=prefetchedOffset=-1;
        busy=false;
        searchDelay.stop();
        pageFailed=false;
        results.clear();
        if (!term.trimmed().isEmpty() && online()) searchDelay.start();
        applyFilter();
    } else applyFilter(true);
}
void Player::sortBy(int mode) { sorting=qBound(0,mode,3); applyFilter(true); }

void Player::refresh() { refreshView(false); }

void Player::refreshView(bool play) {
    searchDelay.stop();
    if (view=="local") { scan(); return; }
    if (view=="artist") { fetchArtistTracks(false); return; }
    if (view!="sc" && view!="search" && view!="cloudList") { applyFilter(); return; }
    if (!online()) { applyFilter(); emit notice("login"); return; }
    if (view=="sc") { refreshLikes(); return; }
    auto generation=++viewSerial;
    pageFailed=false;
    artistsPending=view=="search" && !filter.trimmed().isEmpty();
    listsPending=artistsPending;
    if (view=="search") listSearchError=artistSearchError=false;
    busy=true; emit libraryChanged();
    auto finish=[this,generation,play,request=serial](Tracks tracks,QString err) {
        if (generation!=viewSerial) return;
        busy=false;
        if (!err.isEmpty()) { pageFailed=true; emit libraryChanged(); emit notice(err); return; }
        if (view=="search") prepareSearch(tracks);
        else for (auto &t : tracks) state.applyTitle(t);
        results=std::move(tracks);
        if (view=="search" && !results.isEmpty()) rememberSearch();
        applyFilter();
        if (view=="cloudList" && play && request==serial) playFirst();
        // A browse request must never replace a playing search or its queue.
        if (view=="search" && !party.active()) appendPlayingPage(visible.tracks());
    };
    if (view=="cloudList") cloud.playlistTracks(selected,finish);
    else if (!filter.trimmed().isEmpty()) {
        const auto query=SearchText::query(filter);
        fetchSearchPlaylists(0);
        cloud.artists(query,[this,generation](QVariant rows,QString err) {
            if (generation!=viewSerial) return;
            artistsPending=false;
            artistSearchError=!err.isEmpty();
            if (err.isEmpty()) matches=rows.toList();
            if (!matches.isEmpty()) rememberSearch();
            emit libraryChanged();
        });
        cloud.search(query,0,[this,generation,finish](Tracks tracks,int offset,QString err) {
            if (generation!=viewSerial) return;
            nextOffset=offset;
            prefetchedOffset=-1;
            finish(unseenTracks({},tracks),err);
        });
    } else finish({},{});
}

void Player::fetchSearchPlaylists(int offset) {
    cloud.searchPlaylists(SearchText::query(filter),offset,
        [this,generation=viewSerial,offset](QVariantList rows,int next,QString err) {
            if (generation!=viewSerial) return;
            listsPending=false;
            listSearchError=!err.isEmpty();
            if (!listSearchError) {
                if (!offset) playlistHits.clear();
                QSet<QString> seen;
                for (const auto &hit : std::as_const(playlistHits)) seen.insert(hit.toMap().value("id").toString());
                for (const auto &row : std::as_const(rows)) {
                    const auto id=row.toMap().value("id").toString();
                    if (seen.contains(id)) continue;
                    seen.insert(id);
                    playlistHits.append(row);
                }
                playlistOffset=next;
                if (!playlistHits.isEmpty()) rememberSearch();
            }
            emit libraryChanged();
        });
}

void Player::loadMorePlaylists() {
    if (!morePlaylists() || listsPending || !online()) return;
    listsPending=true;
    listSearchError=false;
    emit libraryChanged();
    fetchSearchPlaylists(playlistOffset);
}

void Player::openSearchPlaylist(int index) {
    if (view!="search" || !online() || index<0 || index>=playlistHits.size()) return;
    playlistBack=savePage();
    openedHit=playlistHits.at(index).toMap();
    searchDelay.stop();
    artistsPending=listsPending=false;
    view="cloudList";
    selected=openedHit.value("id").toString();
    filter.clear();
    sorting=0;
    nextOffset=prefetchedOffset=-1;
    results.clear();
    ++viewSerial;
    applyFilter();
    refresh();
}

void Player::backFromPlaylist() {
    if (view!="cloudList" || openedHit.isEmpty()) return;
    openedHit.clear();
    restorePage(std::exchange(playlistBack,{}));
}

void Player::loadMore() {
    if (view=="artist") { fetchArtistTracks(true); return; }
    if (!hasMore() || busy || !online() || filter.trimmed().isEmpty()) return;
    const auto generation=viewSerial;
    const int offset=nextOffset;
    busy=true;
    pageFailed=false;
    prefetchedOffset=offset;
    emit libraryChanged();
    cloud.search(SearchText::query(filter),offset,[this,generation](Tracks tracks,int offset,QString err) {
        if (generation!=viewSerial) return;
        busy=false;
        if (!err.isEmpty()) { pageFailed=true; emit libraryChanged(); emit notice(err); return; }
        auto added=unseenTracks(results,tracks);
        nextOffset=offset;
        // A page of duplicates can still have a valid continuation. Keep
        // "Load more" available without auto-fetching on every audio tick.
        if (added.isEmpty()) prefetchedOffset=nextOffset;
        prepareSearch(added);
        results.append(added);
        if (sorting==0) { visible.extend(added); emit libraryChanged(); }
        else applyFilter();
        appendPlayingPage(sorting ? visible.tracks() : added);
    });
}

void Player::appendPlayingPage(const Tracks &page) {
    if (state.origin==currentOrigin()) extendPlayingSource(page);
}

void Player::extendPlayingSource(const Tracks &page) {
    if (party.active()) return;
    auto tail=unseenTracks(state.cycle,page);
    if (tail.isEmpty()) return;
    state.cycle.append(tail);
    if (state.prefs["shuffle"].toBool()) std::shuffle(tail.begin(),tail.end(),*QRandomGenerator::global());
    if (upcoming.count()==0 && !loopPreview.isEmpty()) resetPrime();
    upcoming.extend(tail);
    scheduleSave();
}

void Player::loadPlaylists() {
    if (!online()) return;
    listStatus="loading";
    emit listsStatusChanged();
    cloud.playlists([this,request=++listsSerial](QVariant rows,QString err) {
        if (request!=listsSerial) return;
        listStatus=err;
        if (err.isEmpty() || err=="own_failed" || err=="liked_failed") {
            auto next=rows.toList();
            if (!deletedPlaylists.isEmpty() && err!="own_failed") {
                // SoundCloud can briefly list a playlist even after DELETE 204.
                QSet<QString> stale;
                next.removeIf([this,&stale](const QVariant &entry) {
                    const auto id=entry.toMap().value("id").toString();
                    if (!deletedPlaylists.contains(id)) return false;
                    stale.insert(id);
                    return true;
                });
                deletedPlaylists=std::move(stale);
            }
            if (!err.isEmpty()) {
                // Preserve the last successful half of the library on a partial outage.
                for (const auto &entry : std::as_const(remoteLists)) {
                    if (entry.toMap().value("own").toBool()==(err=="own_failed")) next.append(entry);
                }
            }
            ++memberGeneration;
            memberReads.clear();
            memberErrors.clear();
            if (err!="own_failed") playlistMembers.clear();
            remoteLists=std::move(next);
            for (auto &row : remoteLists) {
                auto info=row.toMap();
                if (!info.contains("members")) continue;
                const auto keys=info.take("members").toStringList();
                playlistMembers.insert(info.value("id").toString(),QSet<QString>(keys.cbegin(),keys.cend()));
                row=info;
            }
            emit listsChanged();
            emit playlistMembershipChanged();
        }
        emit listsStatusChanged();
    });
}

void Player::togglePlaylistLike(const QString &id) {
    if (!online() || id.isEmpty() || playlistLikeWrites.contains(id) || listStatus=="loading") return;
    if (!listStatus.isEmpty() && listStatus!="own_failed") { loadPlaylists(); return; }
    auto find=[&id](const QVariantList &rows) {
        for (const auto &row : rows)
            if (row.toMap().value("id")==id) return row.toMap();
        return QVariantMap{};
    };
    auto info=find(remoteLists);
    const bool add=info.isEmpty();
    if (add) {
        info=find(playlistHits);
        if (info.isEmpty() && openedList.value("id")==id) info=openedList;
    }
    if (info.isEmpty() || info.value("own").toBool()) return;
    playlistLikeWrites.insert(id);
    emit playlistLikesChanged();
    cloud.setPlaylistLike(id,add,[this,id,info,add](QVariant,QString error) {
        playlistLikeWrites.remove(id);
        if (error.isEmpty()) {
            remoteLists.removeIf([&id](const QVariant &row){ return row.toMap().value("id")==id; });
            if (add) remoteLists.append(info);
            emit listsChanged();
        } else emit notice(error);
        emit playlistLikesChanged();
        if (listStatus=="loading" || error=="unverified") loadPlaylists();
    });
}

// Only the visible picker rows need membership. Most lists already supplied
// their IDs in the catalog response, including empty playlists.
void Player::requestPlaylistMembers(const QString &id) {
    if (!online() || playlistMembers.contains(id) || memberReads.contains(id) || memberWrites.contains(id)) return;
    if (std::none_of(remoteLists.cbegin(),remoteLists.cend(),[&](const QVariant &entry) {
        const auto info=entry.toMap();
        return info.value("own").toBool() && info.value("id").toString()==id;
    })) return;
    memberErrors.remove(id);
    memberReads.insert(id);
    cloud.playlistMembers(id,[this,id,generation=memberGeneration](QVariant data,QString err) {
        if (generation!=memberGeneration) return;
        memberReads.remove(id);
        if (err.isEmpty()) {
            const auto keys=data.toStringList();
            playlistMembers.insert(id,QSet<QString>(keys.cbegin(),keys.cend()));
        } else memberErrors.insert(id);
        emit playlistMembershipChanged();
    });
}

int Player::playlistMembership(bool remote,const QString &id,const QString &key) const {
    if (!remote) {
        const auto list=state.lists.constFind(id);
        if (list==state.lists.cend() || id==favorites) return -2;
        return std::any_of(list->cbegin(),list->cend(),[&](const Track &t){return t.key()==key;});
    }
    if (memberWrites.contains(id)) return 2;
    if (memberErrors.contains(id)) return -2;
    const auto members=playlistMembers.constFind(id);
    if (members==playlistMembers.cend()) return -1;
    return members->contains(key);
}

void Player::setPlaylistMembership(bool remote,const QString &id,int index,const QString &key,bool include) {
    const auto track=item(index);
    if (!track.valid() || track.key()!=key || playlistMembership(remote,id,key)!=(include ? 0 : 1)) return;
    if (!remote) {
        if (include) { addToList(id,index); return; }
        auto &list=state.lists[id];
        list.removeIf([&](const Track &t){return t.key()==key;});
        playlistChanged("list",id,id,list);
        if (view=="list" && selected==id) applyFilter();
        emit listsChanged();
        scheduleSave();
        return;
    }
    if (!online() || track.local()) return;
    memberWrites.insert(id);
    emit playlistMembershipChanged();
    auto finish=[this,id](const Tracks &tracks,const QString &err) {
        memberWrites.remove(id);
        if (!err.isEmpty()) {
            playlistMembers.remove(id);
            memberErrors.insert(id);
            emit playlistMembershipChanged();
            emit notice(err);
            if (err=="list_unverified" || err=="list_changed") loadPlaylists();
            return;
        }
        QSet<QString> keys;
        for (const auto &t : tracks) keys.insert(t.key());
        playlistMembers.insert(id,std::move(keys));
        for (auto &entry : remoteLists) {
            auto info=entry.toMap();
            if (info.value("id").toString()!=id) continue;
            info["count"]=int(tracks.size());
            entry=info;
            break;
        }
        playlistChanged("cloudList",id,id,tracks);
        if (view=="cloudList" && selected==id) {
            ++viewSerial;
            busy=false;
            results=tracks;
            applyFilter();
        }
        emit listsChanged();
        emit playlistMembershipChanged();
        if (listStatus=="loading") loadPlaylists();
    };
    // Read a fresh, complete list and apply the requested state, never a blind
    // toggle. updateList checks for concurrent edits and verifies the write.
    cloud.editList(id,[this,id,track,include,finish](QVariantMap info,Tracks original,QString err) {
        if (!err.isEmpty()) { finish({},err); return; }
        const auto matches=[&](const Track &t){return t.id==track.id;};
        if (std::any_of(original.cbegin(),original.cend(),matches)==include) { finish(original,{}); return; }
        auto updated=original;
        if (include) updated.append(track);
        else updated.removeIf(matches);
        const auto title=info.value("title").toString();
        cloud.updateList(id,title,updated,title,original,false,[updated,finish](QVariant,QString error) {
            finish(updated,error);
        });
    });
}

void Player::copyLink(int index) {
    const auto track=item(index);
    if (!track.valid() || track.local() || track.permalink.isEmpty()) return;
    if (auto *clipboard=QGuiApplication::clipboard()) {
        clipboard->setText(track.permalink);
        emit notice("link_copied");
    }
}

QVariantMap Player::rowInfo(int index) const {
    auto t=item(index);
    if (!t.valid()) return {};
    return {{"key",t.key()},{"id",t.id},{"title",t.title},{"artist",t.artist},{"cover",t.art},
            {"local",t.local()},{"canCopyLink",!t.permalink.isEmpty()},{"permalink",t.permalink},
            {"liked",likedKeys.contains(t.key())}};
}

bool Player::pinCurrent() const {
    const auto &track=state.current;
    if (!track.valid()) return false;
    if (view!=(track.local() ? "local" : "sc")) return false;
    // A search filter alone must never create a second current row.
    const auto &all=track.local() ? local : likes;
    return std::none_of(all.cbegin(),all.cend(),[&track](const Track &t) {
        return track.local() ? t.path.compare(track.path,Qt::CaseInsensitive)==0 : t.id==track.id;
    });
}

QVariantMap Player::collection() const {
    if (view=="station") return {{"title",stationSeed.title},{"cover",stationSeed.art}};
    if (view!="list" && view!="cloudList") return {};
    const auto tracks=view=="list" ? state.lists.value(selected) : results;
    qint64 ms=0;
    QString cover=view=="list" ? state.listArtwork.value(selected) : QString{};
    for (const auto &t : tracks) {
        ms+=t.duration;
        if (cover.isEmpty()) cover=t.art;
    }
    const auto duration=QString("%1:%2:%3").arg(ms/3600000).arg(ms/60000%60,2,10,QChar('0'))
        .arg(ms/1000%60,2,10,QChar('0'));
    return {{"count",int(tracks.size())},{"duration",ms>0 ? duration : QString{}},{"cover",cover}};
}

QVariantList Player::localLists() const {
    QVariantList result;
    for (auto it=state.lists.cbegin();it!=state.lists.cend();++it) {
        if (it.key()==favorites) continue;
        const auto &tracks=it.value();
        qint64 duration=0;
        QString cover=state.listArtwork.value(it.key());
        bool cloudOnly=!tracks.isEmpty();
        for (const auto &t : tracks) {
            duration+=t.duration;
            if (cover.isEmpty()) cover=t.art;
            if (t.local()) cloudOnly=false;
        }
        result.append(QVariantMap{{"title",it.key()},{"count",int(tracks.size())},
            {"duration",timeLabel(duration)},{"cover",cover},{"cloudOnly",cloudOnly},
            {"spotify",state.spotifyLists.contains(it.key())}});
    }
    return result;
}

void Player::detachPlaylist() {
    state.origin={};
    state.playlistCursor.clear();
    state.cycle.clear();
    resetPrime();
    setTail({});
}

void Player::exitPlaylist() {
    if (view!="list" && view!="cloudList" && view!="station") return;
    const bool remote=view!="list";
    if (loading && pendingOrigin.source==view && pendingOrigin.key==selected) cancelChange();
    if (state.origin.source==view && state.origin.key==selected) {
        state.allowStation=false;
        detachPlaylist();
    }
    selectSource(remote ? "sc" : "local");
}

void Player::playlistChanged(const QString &source,const QString &key,const QString &newKey,const Tracks &rows) {
    if (key.isEmpty()) return;
    if (artistBack.view==source && artistBack.selected==key) {
        if (newKey.isEmpty()) {
            artistBack={};
            artistBack.view=source=="cloudList" ? "sc" : "local";
        } else {
            artistBack.selected=newKey;
            artistBack.rows=rows;
            artistBack.pending=false;
        }
    }
    if (loading && pendingOrigin.source==source && pendingOrigin.key==key) cancelChange();
    auto &origin=state.origin;
    if (origin.source!=source || origin.key!=key) return;
    if (newKey.isEmpty()) {
        state.allowStation=false;
        detachPlaylist();
        return;
    }
    const bool renamed=origin.key!=newKey;
    origin.key=newKey;
    auto cycle=orderedRows(rows,origin.query,origin.order);
    if (cycle==state.cycle) {
        if (renamed) { emit queueChanged(); scheduleSave(); }
        return;
    }

    // A manually requested track can be playing between two playlist entries.
    // Keep the last playlist position independent of the current audio.
    const auto cursor=std::find_if(cycle.cbegin(),cycle.cend(),
        [this](const Track &t){return t.key()==state.playlistCursor;});
    const bool shuffle=state.prefs.value("shuffle").toBool();
    Tracks tail;
    if (!shuffle && cursor!=cycle.cend()) {
        tail=cycle.mid(cursor-cycle.cbegin()+1);
    } else {
        const auto remaining=upcoming.tracks().mid(state.manualCount);
        auto added=unseenTracks(state.cycle,cycle);
        if (shuffle) {
            QHash<QString,Track> kept;
            for (const auto &t : std::as_const(cycle)) kept.insert(t.key(),t);
            for (const auto &t : remaining) if (kept.contains(t.key())) tail.append(kept.value(t.key()));
            std::shuffle(added.begin(),added.end(),*QRandomGenerator::global());
            tail.append(added);
        } else {
            QSet<QString> pending;
            for (const auto &t : remaining) pending.insert(t.key());
            for (const auto &t : std::as_const(added)) pending.insert(t.key());
            for (const auto &t : std::as_const(cycle)) if (pending.contains(t.key())) tail.append(t);
        }
    }
    state.cycle=std::move(cycle);
    if (!loopPreview.isEmpty()) resetPrime();
    setTail(std::move(tail));
}

void Player::moveInList(int from,int to) {
    if (view!="list" || sorting || !filter.trimmed().isEmpty() || selected==favorites ||
        !state.lists.contains(selected) || from==to || from<0 || to<0) return;
    auto &list=state.lists[selected];
    if (from>=list.size() || to>=list.size()) return;
    list.move(from,to);
    visible.move(from,to);
    playlistChanged("list",selected,selected,list);
    emit listsChanged();
    scheduleSave();
}

void Player::saveList(const QString &name,const QString &oldName) {
    auto clean=name.trimmed().left(96);
    if (clean.isEmpty() || clean==favorites || state.lists.contains(clean)) { emit notice("list_name"); return; }
    if (oldName==favorites || (!oldName.isEmpty() && !state.lists.contains(oldName))) return;
    state.lists[clean]=oldName.isEmpty() ? Tracks{} : state.lists.take(oldName);
    if (state.spotifyLists.contains(oldName)) state.spotifyLists.insert(clean,state.spotifyLists.take(oldName));
    if (state.listArtwork.contains(oldName)) state.listArtwork.insert(clean,state.listArtwork.take(oldName));
    playlistChanged("list",oldName,clean,state.lists.value(clean));
    if (view=="list" && selected==oldName) selectSource("list",clean);
    emit listsChanged(); scheduleSave();
}
void Player::deleteList(const QString &name) {
    if (name==favorites || !state.lists.remove(name)) return;
    state.spotifyLists.remove(name);
    state.listArtwork.remove(name);
    playlistChanged("list",name,{},{});
    if (view=="list" && selected==name) selectSource("local");
    emit listsChanged(); scheduleSave();
}
void Player::addToList(const QString &name,int index) {
    if (!state.lists.contains(name) || name==favorites) return;
    auto track=item(index);
    if (!track.valid()) return;
    auto &list=state.lists[name];
    for (const auto &entry : std::as_const(list)) if (entry.key()==track.key()) {emit notice("duplicate"); return;}
    list << track;
    playlistChanged("list",name,name,list);
    if (view=="list" && selected==name) applyFilter();
    emit listsChanged();
    scheduleSave();
    emit notice("added");
}
void Player::removeFromList(int index) {
    if (view!="list") return;
    auto t=item(index);
    state.lists[selected].removeIf([&](auto &entry){return entry.key()==t.key();});
    playlistChanged("list",selected,selected,state.lists.value(selected));
    emit listsChanged();
    applyFilter(); scheduleSave();
}
void Player::publishList(const QString &name) {
    if (name==favorites || !state.lists.contains(name)) return;
    cloud.savePlaylist({},name,state.lists.value(name),[this](QVariant,QString err) {
        if (!err.isEmpty()) { emit notice(err); return; }
        loadPlaylists(); emit notice("added");
    });
}

void Player::renameTrack(int index,const QString &title) {
    const auto t=item(index);
    auto label=title.trimmed().left(240);
    if (!t.valid() || label.isEmpty()) return;
    auto kind=t.local() ? "customTitles" : "scTitles";
    auto map=state.prefs[kind].toMap();
    map[t.local()?QDir::toNativeSeparators(t.path):t.id]=label;
    state.prefs[kind]=map;
    auto rename=[&](Tracks &list) {
        for (auto &entry : list) if (entry.key()==t.key()) entry.title=label;
    };
    ++titleRevision;
    for (Tracks *rows : {&local,&likes,&results,&state.cycle,&state.past,&state.parked,&state.history,&loopPreview}) rename(*rows);
    for (auto &list : state.lists) rename(list);
    if (stationSeed.valid() && stationSeed.key()==t.key()) stationSeed.title=label;
    if (state.origin.source=="station" && state.origin.key==t.id) state.originTitle=label;
    upcoming.rename(t.key(),label);
    if (currentKey()==t.key()) {
        state.current.title=label;
        emit trackChanged();
        if (wantsLyrics) requestLyrics(true);
        updateDiscord();
    }
    emit listsChanged();
    applyFilter(); scheduleSave();
}
QString Player::downloadFolder() const {
    auto dir=state.prefs["downloadsFolder"].toString();
    if (dir.isEmpty()) dir=QStandardPaths::writableLocation(QStandardPaths::DownloadLocation);
    return QDir::toNativeSeparators(dir);
}

QString Player::fileStem(QString name) const {
    static const QRegularExpression illegal(R"([\\/:*?"<>|\x00-\x1f])");
    static const QRegularExpression trailing(R"([. ]+$)");
    static const QRegularExpression reserved(R"(^(con|prn|aux|nul|com[1-9]|lpt[1-9]) *(\.|$))",
                                             QRegularExpression::CaseInsensitiveOption);
    name=name.replace(illegal,"_").simplified().left(160);
    if (!name.isEmpty() && name.back().isHighSurrogate()) name.chop(1);
    name.remove(trailing);
    if (reserved.match(name).hasMatch()) name.prepend('_');
    return name;
}

void Player::prepareDownload(const QString &id) {
    if (downloading) { emit downloadReady({},QStringLiteral("busy")); return; }
    downloadId=id;
    downloadOptions.clear();
    const auto request=++downloadSerial;
    cloud.downloadOptions(id,[this,request,id](QVariant info,QString err) {
        if (request!=downloadSerial || id!=downloadId) return;
        downloadOptions=err.isEmpty() ? info.toMap() : QVariantMap{};
        emit downloadReady(downloadOptions,err);
    });
}

void Player::download(const QString &id,const QString &name,const QString &mode) {
    if (downloading) return;
    if (id!=downloadId) { emit downloadFinished("no_download"); return; }
    const auto stem=fileStem(name);
    if (stem.isEmpty()) { emit downloadFinished("file_name"); return; }
    QString extension;
    if (mode=="original") extension=downloadOptions.value("originalExtension").toString();
    else if (mode=="mp3") extension=QStringLiteral("mp3");
    else if (mode=="high" || mode=="low") extension=QStringLiteral("m4a");
    if (mode!="original" && !downloadOptions.value(mode).toBool()) { emit downloadFinished("no_download"); return; }
    if (extension.isEmpty()) { emit downloadFinished("format"); return; }
    const auto suffix="."+extension;
    const auto target=QDir(QDir::fromNativeSeparators(downloadFolder())).filePath(stem.endsWith(suffix,Qt::CaseInsensitive) ? stem : stem+suffix);
    downloading=true;
    cloud.download(id,target,mode,[this,request=downloadSerial](QVariant,QString err) {
        if (request!=downloadSerial) return;
        downloading=false;
        emit downloadFinished(err);
        if (err.isEmpty()) emit notice("downloaded");
    },[this,request=downloadSerial](qint64 received,qint64 total) {
        if (request==downloadSerial) emit downloadProgress(received,total);
    });
}

void Player::cancelDownload() {
    if (downloading) cloud.cancelDownload();
}
void Player::station(int index) {
    auto t=item(index);
    if (!t.valid() || t.local() || party.active()) return;
    searchDelay.stop();
    artistsPending=listsPending=false;
    const auto id=++viewSerial;
    busy=true;
    emit libraryChanged();
    cloud.related(t,[this,t,id,request=serial,previous=currentKey()](Tracks tracks,QString err) {
        if (id!=viewSerial) return;
        busy=false;
        if (request!=serial || previous!=currentKey() || party.active()) { emit libraryChanged(); return; }
        if (!err.isEmpty() || tracks.isEmpty()) {
            emit notice(err.isEmpty() ? QStringLiteral("station_empty") : err);
            emit libraryChanged();
            return;
        }
        prepareSearch(tracks);
        stationSeed=t;
        results=unseenTracks({},tracks);
        if (currentKey()==t.key()) {
            results.removeIf([&](const Track &row){return row.key()==t.key();});
            results.prepend(t);
        }
        selectSource("station",t.id);
        if (currentKey()==t.key()) {
            if (loading) cancelChange();
            adoptSource(results,0,currentOrigin(),stationSeed.title);
        } else playFirst();
        emit stationOpened();
    });
}


