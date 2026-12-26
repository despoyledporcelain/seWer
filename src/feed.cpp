#include "feed.h"
#include "player.h"
#include "waveform.h"
#include <QtConcurrentRun>

namespace {
QVariantMap feedProfile(const QVariantMap &event) {
    auto user=event.value("user").toMap();
    if (user.isEmpty()) user=event.value("actor").toMap();
    if (user.value("id").toString().isEmpty() && user.value("urn").toString().isEmpty())
        user["id"]=event.value("user_id");
    return Cloud::mapArtists({user}).value(0).toMap();
}

QList<FeedEntry> parseEntries(const QVariantList &events) {
    QList<FeedEntry> parsed;
    for (const auto &event : events) {
        const auto activity=event.toMap();
        const auto type=activity.value("type").toString();
        const bool repost=type=="track-repost" || type=="track:repost";
        if (!repost && type!="track") continue;
        auto raw=activity.value("track").toMap();
        if (raw.isEmpty()) continue;
        if (raw.value("id").toString().isEmpty()) {
            const auto urn=raw.value("urn").toString();
            if (urn.startsWith("soundcloud:tracks:")) raw["id"]=urn.section(':',2,2);
        }
        auto rows=Cloud::mapTracks({raw});
        if (rows.isEmpty()) continue;
        auto &track=rows.first();
        auto author=feedProfile(raw);
        if (!repost && author.isEmpty()) author=feedProfile(activity);
        track.artistId=author.value("id").toString();
        if (track.uploader.isEmpty()) track.uploader=author.value("name").toString();
        const auto reposter=repost ? feedProfile(activity) : QVariantMap{};
        const auto actor=repost ? reposter.value("name",activity.value("user").toMap().value("username")).toString()
                                : track.uploader;
        parsed.append({std::move(track),actor.trimmed().left(160),repost,{},reposter});
    }
    return parsed;
}
}

FeedModel::FeedModel(Player *owner) : QAbstractListModel(owner),player(owner) {
    connect(player,&Player::accountChanged,this,&FeedModel::reset);
    connect(player,&Player::likesChanged,this,[this] {
        if (!rows.isEmpty()) emit dataChanged(index(0),index(rowCount()-1),{Liked});
    });
}

int FeedModel::rowCount(const QModelIndex &parent) const {
    return parent.isValid() ? 0 : int(rows.size());
}

QHash<int,QByteArray> FeedModel::roleNames() const {
    return {{Song,"song"},{Actor,"actor"},{Repost,"repost"},{Samples,"samples"},{Liked,"liked"},
            {Key,"trackKey"},{Title,"trackTitle"},{Artist,"artist"},{Artwork,"artwork"},{Length,"timeText"},
            {ActorId,"actorId"}};
}

int FeedModel::indexOfKey(const QString &key) const {
    if (!key.startsWith("sc:")) return -1;
    for (int i=0;i<rows.size();++i)
        if (entries.at(rows.at(i)).track.id==QStringView(key).sliced(3)) return i;
    return -1;
}

QVariant FeedModel::data(const QModelIndex &index,int role) const {
    if (!checkIndex(index,CheckIndexOption::IndexIsValid)) return {};
    const auto &entry=entries.at(rows.at(index.row()));
    switch (role) {
    case Song: return entry.track.snapshot();
    case Actor: return entry.actor;
    case ActorId: return entry.repost ? entry.reposter.value("id").toString() : entry.track.artistId;
    case Repost: return entry.repost;
    case Samples: return entry.samples;
    case Liked: return player->isLiked(entry.track.key());
    case Key: return entry.track.key();
    case Title: return entry.track.title;
    case Artist: return entry.track.artist;
    case Artwork: return entry.track.art;
    case Length: return entry.track.duration ? timeLabel(entry.track.duration) : QString();
    default: return {};
    }
}

void FeedModel::reset() {
    ++generation;
    ++revision;
    busy=failedAppend=false;
    next.clear();
    visited.clear();
    failure.clear();
    seen.clear();
    waiting.clear();
    requested.clear();
    beginResetModel();
    entries.clear();
    rows.clear();
    endResetModel();
    emit statusChanged();
}

void FeedModel::refresh() { fetch(false); }
void FeedModel::loadMore() { if (hasMore() && failure.isEmpty()) fetch(true); }
void FeedModel::retry() { if (!failure.isEmpty()) fetch(failedAppend); }

void FeedModel::fetch(bool append) {
    if (!player->online() || busy) return;
    busy=true;
    failure.clear();
    const auto request=++generation;
    const auto cursor=append ? next : QUrl{};
    emit statusChanged();
    player->cloud.streamPage(cursor,[this,request,append,cursor](QVariantList events,QUrl more,QString error) {
        if (request!=generation) return;
        if (append && visited.contains(more)) error="feed_format";
        if (!error.isEmpty()) {
            busy=false;
            failedAppend=append;
            failure=error;
            emit statusChanged();
            return;
        }
        if (!append) {
            ++revision;
            visited.clear();
            seen.clear();
            waiting.clear();
            requested.clear();
        } else visited.insert(cursor);
        next=more;
        QList<FeedEntry> page;
        for (auto &entry : parseEntries(events)) {
            if (seen.contains(entry.track.id)) continue;
            seen.insert(entry.track.id);
            player->state.applyTitle(entry.track);
            if (auto *peaks=player->waveforms.object(entry.track.key())) entry.samples=*peaks;
            page.append(std::move(entry));
        }
        if (!append) {
            beginResetModel();
            entries=std::move(page);
            rebuild();
            endResetModel();
        } else {
            QList<int> added;
            Tracks tracks;
            for (auto &entry : page) {
                if (matches(entry)) {
                    added.append(int(entries.size()));
                    tracks.append(entry.track);
                }
                entries.append(std::move(entry));
            }
            if (!added.isEmpty()) {
                beginInsertRows({},rowCount(),rowCount()+int(added.size())-1);
                rows.append(added);
                endInsertRows();
                const auto &origin=player->state.origin;
                if (origin.source=="feed" && origin.key==sourceKey()) player->extendPlayingSource(tracks);
            }
        }
        busy=false;
        emit statusChanged();
    });
}

void FeedModel::requestWaveform(int row) {
    if (row<0 || row>=rows.size()) return;
    const int i=rows.at(row);
    const auto &entry=entries.at(i);
    if (!entry.samples.isEmpty() || requested.contains(i) || !Waveform::validUrl(QUrl(entry.track.waveform))) return;
    requested.insert(i);
    waiting.append(i);
    pumpWaveforms();
}

void FeedModel::pumpWaveforms() {
    while (activeWaves<3 && !waiting.isEmpty()) {
        const int i=waiting.takeLast();
        const QUrl url(entries.at(i).track.waveform);
        ++activeWaves;
        player->loadArtwork(url,this,[this,i,url,version=revision](QByteArray data) {
            if (version!=revision || data.isEmpty()) {
                --activeWaves;
                pumpWaveforms();
                return;
            }
            auto *job=new QFutureWatcher<QVariantList>(this);
            connect(job,&QFutureWatcher<QVariantList>::finished,this,[this,i,job,version] {
                job->deleteLater();
                --activeWaves;
                if (version==revision && !job->isCanceled() && !job->result().isEmpty()) {
                    auto &entry=entries[i];
                    entry.samples=job->result();
                    player->waveforms.insert(entry.track.key(),new QVariantList(entry.samples));
                    const int row=int(rows.indexOf(i));
                    if (row>=0) emit dataChanged(index(row),index(row),{Samples});
                }
                pumpWaveforms();
            });
            job->setFuture(QtConcurrent::run(Waveform::decode,std::move(data),url.path().endsWith(".png")));
        });
    }
}

void FeedModel::setFilter(int value) {
    if (selected==value || value<Originals || value>Mixes) return;
    beginResetModel();
    selected=value;
    rebuild();
    endResetModel();
    emit filterChanged();
}

bool FeedModel::matches(const FeedEntry &entry) const {
    const auto duration=entry.track.duration;
    switch (selected) {
    case Originals: return !entry.repost;
    case ShortTracks: return duration>0 && duration<600000;
    case Mixes: return duration>900000;
    default: return true;
    }
}

void FeedModel::rebuild() {
    rows.clear();
    for (int i=0;i<entries.size();++i)
        if (matches(entries.at(i))) rows.append(i);
}

QString FeedModel::sourceKey() const {
    return QString::number(revision)+":"+QString::number(selected);
}

Tracks FeedModel::visibleTracks() const {
    Tracks order;
    order.reserve(rows.size());
    for (int i : rows) order.append(entries.at(i).track);
    return order;
}

bool FeedModel::openProfile(int row,bool repost) {
    if (row<0 || row>=rows.size() || !player->online()) return false;
    const auto &entry=entries.at(rows.at(row));
    const auto &track=entry.track;
    const auto profile=repost ? entry.reposter :
        QVariantMap{{"id",track.artistId},{"name",track.uploader},{"avatar",track.avatar}};
    if (profile.value("id").toString().isEmpty()) return false;
    player->showArtist(profile);
    return true;
}

void FeedModel::play(int row,qint64 at) {
    if (row<0 || row>=rows.size() || !player->online()) return;
    if (!player->room()->guest()) emit trackRequested();
    const auto &track=entries.at(rows.at(row)).track;
    if (track.key()==player->currentKey() && !player->room()->guest()) {
        if (at>=0) player->seek(at);
        else player->toggle();
        return;
    }
    if (player->pendingTrackKey()==track.key() && at<0) return;
    const auto start=qBound<qint64>(0,at,qMax<qint64>(0,track.duration-1));
    player->playFrom(visibleTracks(),row,{"feed",sourceKey(),{}},start);
}

void FeedModel::enqueue(int row) {
    if (row>=0 && row<rows.size() && player->online())
        player->enqueueTrack(entries.at(rows.at(row)).track,false);
}

void FeedModel::toggleLike(int row) {
    if (row>=0 && row<rows.size() && player->online())
        player->toggleTrackLike(entries.at(rows.at(row)).track);
}
