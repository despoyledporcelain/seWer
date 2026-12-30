#include "spotifyimport.h"
#include "spotifyaccount.h"
#include "player.h"
#include <QWidget>
#include <QGuiApplication>
#include <QNetworkReply>
#include <QRegularExpression>
#include <QtConcurrentRun>
#include <algorithm>

namespace {
QString normalized(QString value) {
    static const QRegularExpression punctuation(R"([^\p{L}\p{N}]+)");
    return value.normalized(QString::NormalizationForm_KC).toCaseFolded().replace(punctuation," ").simplified();
}

int overlap(const QString &a,const QString &b) {
    if (a.isEmpty() || b.isEmpty()) return 0;
    if (a==b) return 100;
    const auto left=a.split(' '),right=b.split(' ');
    int hits=0;
    for (const auto &word : left) hits+=right.contains(word);
    return 100*hits/qMax(left.size(),right.size());
}

// Rank the raw titles so remixes stay distinguishable. Flag uncertain first
// choices for optional review instead of blocking the import on each one.
int rank(const SpotifyArchive::Song &song,Tracks &tracks,bool manual=false) {
    const auto artist=normalized(song.artist),title=normalized(song.title);
    static const QRegularExpression separator(R"(\s+[-–—]\s+)");
    static const QRegularExpression escapedGlyph(R"((?:%u[0-9A-Fa-f]{4})+$)");
    struct Scored { int score; bool exact; Track track; };
    QList<Scored> ranked;
    QSet<QString> seen;
    for (const auto &t : std::as_const(tracks)) {
        if (seen.contains(t.id)) continue;
        seen.insert(t.id);
        const auto by=normalized(t.artist);
        auto name=normalized(QString(t.title).remove(escapedGlyph));
        const auto parts=t.title.split(separator);
        const bool credited=parts.size()==2 &&
            ((normalized(parts.first())==artist && normalized(parts.last())==title) ||
             (normalized(parts.last())==artist && normalized(parts.first())==title));
        if (credited) name=title;
        else if (by==artist && !artist.isEmpty() && name.startsWith(artist+" ") && name!=title)
            name=name.mid(artist.size()+1);
        const auto delta=qAbs(song.duration-t.duration);
        const bool timed=song.duration>0 && t.duration>0;
        // Reuploads can name the original artist in the title. Require
        // independent duration evidence before accepting that attribution.
        const bool same=!artist.isEmpty() && !title.isEmpty() && name==title &&
                        (by==artist || (credited && timed && delta<=1500 && !t.publisherArtist));
        const bool exact=same && t.duration>0 && (!timed || delta<=3000);
        const auto titleScore=overlap(title,name);
        if (!manual && !titleScore && !title.isEmpty()) continue;
        int score=titleScore*2+(credited && by!=artist ? 75 : overlap(artist,by));
        if (exact) score+=200;
        if (t.publisherArtist && by==artist) score+=20;
        if (normalized(t.uploader)==artist) score+=8;
        if (timed) score+=delta<=3000 ? 45 : delta<=10000 ? -10 : -80;
        ranked.append({score,exact,t});
    }
    std::stable_sort(ranked.begin(),ranked.end(),[](const Scored &a,const Scored &b){return a.score>b.score;});
    tracks.clear();
    for (const auto &row : std::as_const(ranked)) {
        tracks.append(row.track);
        if (tracks.size()==6) break;
    }
    if (ranked.isEmpty() || !ranked.first().exact) return -1;
    if (ranked.size()>1 && ranked.at(1).exact && ranked.first().score==ranked.at(1).score) return -1;
    return 0;
}
}

SpotifyImport::SpotifyImport(Player *owner) : player(owner) {
    delay.setSingleShot(true);
    connect(&delay,&QTimer::timeout,this,&SpotifyImport::next);
    connect(player,&Player::accountChanged,this,[this] {
        if (phase=="search" || looking) {
            problem="login";
            pause();
        }
    });
}

QString SpotifyImport::listName(int i) const {
    const auto &list=archive.lists.at(i);
    if (!list.likes) return list.name;
    return player->state.prefs.value("language")=="EN" ? "Spotify · Liked Songs" : "Spotify · Лайки";
}

QString SpotifyImport::current() const {
    if (phase!="search" || !dispatch || dispatch>jobs.size()) return {};
    const auto &song=jobs.at(dispatch-1).song;
    return song.artist+" — "+song.title;
}

int SpotifyImport::rowCount(const QModelIndex &parent) const {
    if (parent.isValid()) return 0;
    return phase=="select" ? groups() : rows.size();
}

QHash<int,QByteArray> SpotifyImport::roleNames() const {
    return {{Source,"sourceName"},{Detail,"detail"},{Included,"included"},{JobId,"jobId"},
            {Choice,"choice"},{Empty,"missingTrack"},{Uncertain,"uncertainTrack"}};
}

QVariant SpotifyImport::data(const QModelIndex &idx,int role) const {
    if (!checkIndex(idx,CheckIndexOption::IndexIsValid)) return {};
    const int i=idx.row();
    if (phase=="select") {
        if (role==Source) return listName(i);
        if (role==Detail) return QString::number(archive.lists.at(i).tracks.size());
        if (role==Included) return checked.contains(i);
        if (role==Empty || role==Uncertain) return false;
        return -1;
    }
    const int id=rows.at(i);
    const auto &job=jobs.at(id);
    switch (role) {
    case Source: return job.song.artist+" — "+job.song.title+
        (job.song.duration ? " · "+timeLabel(job.song.duration) : QString{});
    case Detail: {
        if (job.choice<0) return QString{};
        const auto &t=job.candidates.at(job.choice);
        return t.artist+" — "+t.title+" · "+timeLabel(t.duration);
    }
    case JobId: return id;
    case Included: return job.choice>=0;
    case Choice: return job.choice;
    case Empty: return job.candidates.isEmpty();
    case Uncertain: return job.check;
    default: return {};
    }
}

void SpotifyImport::reset() {
    if (phase=="saving") return;
    ++serial;
    delay.stop();
    if (download) download->abort();
    linkedId.clear();
    beginResetModel();
    archive={};
    checked.clear();
    plans.clear();
    jobs.clear();
    rows.clear();
    names.clear();
    cursor=chosen=absent=unsure=dispatch=inFlight=retries=0;
    editing.clear();
    original.clear();
    pendingOnly=looking=false;
    phase="idle";
    problem.clear();
    endResetModel();
    emit changed();
}

SpotifyImport::~SpotifyImport() {
    delete browser.data();
}

void SpotifyImport::openBrowser(const QString &input) {
    if (browser) { browser->showNormal(); browser->raise(); browser->activateWindow(); return; }
    if (phase!="idle" && phase!="done" && phase!="select") return;
    if (QGuiApplication::platformName()!="windows") { emit player->notice("webview_failed"); return; }
    const auto id=phase=="select" && fromLink() ? linkedId : SpotifyArchive::playlistId(input);
    if (!input.trimmed().isEmpty() && id.isEmpty()) { emit player->notice("spotify_link"); return; }
    player->configureBrowserProxy();
    browser=openSpotifyBrowser(player->state.base+"/spotify-webview",id,player->state.prefs.value("language")!="EN",
        [this,request=serial](SpotifyArchive::Result result) {
            if (request!=serial || (phase!="idle" && phase!="select" && phase!="done")) return;
            reset();
            loaded(std::move(result));
            if (player->online()) start();
            else emit player->notice("login");
        });
}

void SpotifyImport::loadLink(const QString &input) {
    if (phase=="saving" || phase=="reading") return;
    reset();
    const auto id=SpotifyArchive::playlistId(input);
    if (id.isEmpty()) { problem="link"; emit changed(); return; }
    linkedId=id;
    phase="reading";
    // Use the configured connection, but never share SoundCloud cookies,
    // credentials or the tracking parameters from a pasted URL.
    auto *net=new QNetworkAccessManager(this);
    if (player->state.prefs.value("scLocalProxy").toBool())
        net->setProxy(QNetworkProxy(QNetworkProxy::HttpProxy,"127.0.0.1",
                                   player->state.prefs.value("scLocalProxyPort").toUInt()));
    QNetworkRequest req{QUrl("https://open.spotify.com/embed/playlist/"+id)};
    req.setTransferTimeout(15000);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::ManualRedirectPolicy);
    req.setRawHeader("Accept-Language","en");
    auto *reply=net->get(req);
    download=reply;
    constexpr qint64 limit=8*1024*1024;
    reply->setReadBufferSize(limit+1);
    connect(reply,&QNetworkReply::readyRead,this,[reply] {
        if (reply->bytesAvailable()>limit) reply->abort();
    });
    connect(reply,&QNetworkReply::finished,this,[this,request=serial,net,reply,id] {
        net->deleteLater();
        if (request!=serial) return;
        download.clear();
        const auto status=reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        if (status==404 || status==403) loaded({{},0,"unavailable"});
        else if (reply->error()!=QNetworkReply::NoError || status!=200) loaded({{},0,"spotify_network"});
        else {
            loaded(SpotifyArchive::publicPlaylist(reply->readAll(),id));
            if (phase=="select" && player->online() && archive.lists.first().tracks.size()+archive.skipped<100) start();
        }
    });
    emit changed();
}

void SpotifyImport::loaded(SpotifyArchive::Result result) {
    beginResetModel();
    archive=std::move(result);
    problem=archive.error;
    phase=problem.isEmpty() ? "select" : "idle";
    for (int i=0;i<groups();++i) checked.insert(i);
    endResetModel();
    emit changed();
}

void SpotifyImport::load(const QList<QUrl> &paths) {
    if (paths.isEmpty() || phase=="saving" || phase=="reading") return;
    reset();
    phase="reading";
    emit changed();
    auto *reader=new QFutureWatcher<SpotifyArchive::Result>(this);
    connect(reader,&QFutureWatcherBase::finished,this,[this,reader,request=serial] {
        reader->deleteLater();
        if (request!=serial) return;
        loaded(reader->result());
    });
    reader->setFuture(QtConcurrent::run([paths]{return SpotifyArchive::read(paths);}));
}

void SpotifyImport::toggle(int row) {
    if (phase!="select" || row<0 || row>=groups()) return;
    if (!checked.remove(row)) checked.insert(row);
    emit dataChanged(index(row),index(row),{Included});
    emit changed();
}

void SpotifyImport::selectAll(bool on) {
    if (phase!="select") return;
    checked.clear();
    if (on) for (int i=0;i<groups();++i) checked.insert(i);
    emit dataChanged(index(0),index(groups()-1),{Included});
    emit changed();
}

void SpotifyImport::start() {
    if ((phase!="select" && phase!="paused") || checked.isEmpty()) return;
    if (!player->online()) { problem="login"; emit changed(); return; }
    beginResetModel();
    if (phase=="select") {
        QHash<QString,int> lookup;
        for (int i=0;i<groups();++i) {
            if (!checked.contains(i)) continue;
            Group plan{listName(i),{}};
            for (const auto &song : archive.lists.at(i).tracks) {
                const auto key=song.uri.isEmpty() ? song.artist.toCaseFolded()+'\n'+song.title.toCaseFolded()+
                    '\n'+QString::number(song.duration) : song.uri;
                if (!lookup.contains(key)) {
                    lookup.insert(key,jobs.size());
                    jobs.append({song,{},-1});
                }
                plan.jobs.append(lookup.value(key));
            }
            plans.append(std::move(plan));
        }
    }
    phase="search";
    problem.clear();
    endResetModel();
    emit changed();
    next();
}

void SpotifyImport::next() {
    if (phase!="search") return;
    if (cursor==jobs.size()) { finishSearch(); return; }
    // Keep room for normal playback and interactive search. Responses may
    // arrive out of order, so only advance a separate completion counter.
    while (dispatch<jobs.size() && jobs.at(dispatch).complete) ++dispatch;
    if (dispatch>=jobs.size() || inFlight>=4) return;
    const int id=dispatch++;
    const auto &song=jobs.at(id).song;
    ++inFlight;
    delay.start(85);
    player->cloud.search((song.artist+" "+song.title).left(200),0,
        [this,id,request=serial](Tracks tracks,int,QString error) {
            if (request!=serial) return;
            --inFlight;
            if (!error.isEmpty()) {
                if ((error=="network" || error=="limited") && ++retries<=3) {
                    ++serial;
                    inFlight=dispatch=0;
                    problem=error;
                    delay.start(qMax(player->cloud.searchDelay(),1000*retries));
                    emit changed();
                } else {
                    problem=error;
                    pause();
                    emit player->notice("spotify_paused");
                }
                return;
            }
            problem.clear();
            auto &job=jobs[id];
            job.check=rank(job.song,tracks)<0 && !tracks.isEmpty();
            job.choice=tracks.isEmpty() ? -1 : 0;
            job.complete=true;
            ++cursor;
            unsure+=job.check;
            job.candidates=std::move(tracks);
            chosen+=job.choice>=0;
            absent+=job.candidates.isEmpty();
            if (cursor==jobs.size()) { finishSearch(); return; }
            if (!delay.isActive()) delay.start(0);
            emit changed();
        },true);
}

void SpotifyImport::pause() {
    if (phase!="search" && !looking) return;
    ++serial;
    delay.stop();
    inFlight=dispatch=retries=0;
    looking=false;
    if (phase=="search") phase="paused";
    emit changed();
}

void SpotifyImport::finishSearch() {
    delay.stop();
    if (player->editor()->busy()) { delay.start(350); return; }
    review();
    if (chosen) save();
    else emit player->notice("spotify_empty");
}

void SpotifyImport::review() {
    if ((phase!="paused" && phase!="search") || !cursor) return;
    ++serial;
    delay.stop();
    problem.clear();
    phase="review";
    updateRows();
}

void SpotifyImport::updateRows() {
    beginResetModel();
    rows.clear();
    for (int i=0;i<jobs.size();++i)
        if (jobs.at(i).complete && (!pendingOnly || jobs.at(i).choice<0 || jobs.at(i).check)) rows.append(i);
    endResetModel();
    emit changed();
}

void SpotifyImport::filter(bool unresolved) {
    if (phase!="review") return;
    pendingOnly=unresolved;
    updateRows();
}

QVariantList SpotifyImport::options(int id) const {
    if (phase!="review" || id<0 || id>=jobs.size() || !jobs.at(id).complete) return {};
    QVariantList list;
    for (const auto &t : jobs.at(id).candidates)
        list.append(QVariantMap{{"key",t.key()},{"title",t.title},{"artist",t.artist},{"uploader",t.uploader},
                                {"art",t.art},{"length",timeLabel(t.duration)}});
    return list;
}

void SpotifyImport::choose(int id,int option) {
    if (phase!="review" || looking || id<0 || id>=jobs.size() || !jobs.at(id).complete || option< -1) return;
    auto &job=jobs[id];
    if (option>=job.candidates.size()) return;
    chosen+=(option>=0)-(job.choice>=0);
    if (job.check) --unsure;
    job.check=false;
    job.choice=option;
    problem.clear();
    if (pendingOnly) updateRows();
    else {
        const auto row=rows.indexOf(id);
        emit dataChanged(index(row),index(row));
        emit changed();
    }
}

void SpotifyImport::listen(int id,int option) {
    if (phase!="review" || player->party.active() || id<0 || id>=jobs.size() ||
        option<0 || option>=jobs.at(id).candidates.size()) return;
    const auto &track=jobs.at(id).candidates.at(option);
    if (player->pendingTrackKey()==track.key() || (player->currentKey()==track.key() && player->playbackLoaded()))
        player->toggle();
    else player->change(track);
}

void SpotifyImport::search(int id,const QString &query) {
    if (phase!="review" || looking || id<0 || id>=jobs.size() || !jobs.at(id).complete || query.trimmed().isEmpty()) return;
    looking=true;
    problem.clear();
    emit changed();
    player->cloud.search(query.simplified().left(200),0,
        [this,id,request=serial](Tracks tracks,int,QString error) {
            if (request!=serial) return;
            looking=false;
            problem=error;
            if (error.isEmpty()) {
                auto &job=jobs[id];
                rank(job.song,tracks,true);
                if (tracks.isEmpty()) problem="no_results";
                else {
                    if (job.candidates.isEmpty()) --absent;
                    if (job.choice>=0) {
                        auto selected=job.candidates.at(job.choice);
                        tracks.removeIf([&](const Track &t){return t.id==selected.id;});
                        tracks.prepend(selected);
                        job.choice=0;
                    }
                    job.candidates=std::move(tracks);
                    const int row=rows.indexOf(id);
                    if (row>=0) emit dataChanged(index(row),index(row));
                    emit optionsChanged(id);
                }
            }
            emit changed();
        },true);
}

bool SpotifyImport::versions(const QString &name) {
    if (phase=="review" && editing==name) return true;
    if ((phase!="idle" && phase!="done") || !player->state.spotifyLists.contains(name)) return false;
    reset();
    editing=name;
    original=player->state.lists.value(name);
    const auto records=player->state.spotifyLists.value(name).toList();
    QHash<QString,QVariantMap> sources;
    QList<QPair<int,QVariantMap>> missing;
    for (const auto &record : records) {
        const auto row=record.toMap();
        const auto key=row.value("key").toString();
        if (key.isEmpty()) missing.append({row.value("position").toInt(),row});
        else sources.insert(key,row);
    }
    // Preserve user edits and ordering even after a restart. Candidates are
    // cached only in memory. Persist just enough metadata for another search.
    for (const auto &track : std::as_const(original)) {
        const auto row=sources.value(track.key());
        Match job;
        job.song={row.value("artist",track.artist).toString(),row.value("title",track.title).toString(),
                  {},row.value("ms",track.duration).toLongLong()};
        job.candidates=alternatives.value(track.key());
        job.candidates.removeIf([&](const Track &t){return t.key()==track.key();});
        job.candidates.prepend(track);
        job.choice=0;
        job.complete=true;
        job.check=row.value("check").toBool();
        unsure+=job.check;
        jobs.append(std::move(job));
    }
    chosen=jobs.size();
    for (const auto &[position,row] : std::as_const(missing)) {
        Match job;
        job.song={row.value("artist").toString(),row.value("title").toString(),{},row.value("ms").toLongLong()};
        job.complete=true;
        jobs.insert(qBound(0,position,int(jobs.size())),job);
        ++absent;
    }
    Group plan{name,{}};
    cursor=jobs.size();
    for (int i=0;i<cursor;++i) plan.jobs.append(i);
    plans.append(std::move(plan));
    phase="review";
    pendingOnly=unsure+absent>0;
    updateRows();
    return true;
}

void SpotifyImport::save() {
    if (phase!="review" || looking || !chosen || player->editor()->busy()) return;
    auto &lists=player->state.lists;
    auto &sources=player->state.spotifyLists;
    if (!editing.isEmpty() && (!sources.contains(editing) || lists.value(editing)!=original)) {
        problem="list_changed";
        emit changed();
        return;
    }
    const auto prior=sources.value(editing);
    if (editing.isEmpty()) alternatives.clear();
    for (const auto &group : std::as_const(plans)) {
        Tracks tracks;
        QVariantList metadata;
        QSet<QString> seen;
        QSet<int> unique;
        for (int id : group.jobs) {
            const auto &job=jobs.at(id);
            if (!job.complete || unique.contains(id)) continue;
            unique.insert(id);
            QVariantMap row{{"artist",job.song.artist},{"title",job.song.title},{"ms",job.song.duration},
                            {"check",job.check},{"position",int(metadata.size())}};
            if (job.candidates.isEmpty()) metadata.append(row);
            if (job.choice<0) continue;
            auto track=job.candidates.at(job.choice);
            if (seen.contains(track.key())) continue;
            seen.insert(track.key());
            row.insert("key",track.key());
            metadata.append(row);
            if (alternatives.size()<2000) alternatives.insert(track.key(),job.candidates);
            track.streamEndpoints.clear();
            player->state.applyTitle(track);
            tracks.append(std::move(track));
        }
        if (tracks.isEmpty()) continue;
        QString name=group.name;
        for (int n=2;editing.isEmpty() && (lists.contains(name) || name==player->favorites);++n) {
            const auto suffix=QString(" (%1)").arg(n);
            name=group.name.left(96-suffix.size())+suffix;
        }
        lists.insert(name,tracks);
        sources.insert(name,metadata);
        names.append(name);
    }
    phase="saving";
    problem.clear();
    emit changed();
    player->saveInBackground([this,prior](bool ok) {
        if (!ok) {
            for (const auto &name : std::as_const(names)) {
                player->state.lists.remove(name);
                player->state.spotifyLists.remove(name);
            }
            if (!editing.isEmpty()) {
                player->state.lists.insert(editing,original);
                player->state.spotifyLists.insert(editing,prior);
            }
            names.clear();
            problem="profile";
            phase="review";
            emit player->notice("profile");
        } else {
            beginResetModel();
            rows.clear();
            jobs.clear();
            plans.clear();
            archive={};
            checked.clear();
            phase="done";
            endResetModel();
            if (!editing.isEmpty()) {
                player->playlistChanged("list",editing,editing,player->state.lists.value(editing));
                if (player->view=="list" && player->selected==editing) player->applyFilter();
            }
            emit player->listsChanged();
            emit player->notice("spotify_ready");
        }
        emit changed();
    });
}
