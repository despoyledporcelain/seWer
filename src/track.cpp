#include "track.h"
#include <QDir>
#include <QDateTime>
#include <QSet>
#include <QFileInfo>
#include <QRegularExpression>
#include <algorithm>

bool Track::valid() const {
    static const QRegularExpression numeric("^[1-9][0-9]{0,19}$");
    return local() ? QFileInfo(path).isAbsolute() : numeric.match(id).hasMatch();
}

QString cloudAsset(const QString &url) {
    QUrl u(url);
    if (u.scheme() != "https" || !u.userInfo().isEmpty() || u.port(-1) != -1 ||
        !(u.host().endsWith(".sndcdn.com") || u.host() == "sndcdn.com")) return {};
    return u.adjusted(QUrl::RemoveQuery | QUrl::RemoveFragment).toString();
}

QString soundCloudTrackPermalink(const QString &value) {
    if (value.isEmpty()) return {};
    const QUrl url(value,QUrl::StrictMode);
    static const QRegularExpression trackPath("^/[a-zA-Z0-9_-]+/[a-zA-Z0-9_-]+/?$");
    if (!url.isValid() || url.scheme()!="https" || !url.userInfo().isEmpty() || url.port()!=-1 ||
        (url.host()!="soundcloud.com" && url.host()!="www.soundcloud.com") ||
        !trackPath.match(url.path()).hasMatch()) return {};
    return QStringLiteral("https://soundcloud.com")+url.path();
}

QVariantMap Track::snapshot() const {
    QVariantMap v{{"id", id}, {"path", path}, {"title", title}, {"artist", artist},
            {"genre", genre}, {"coverUrl", local() ? art : cloudAsset(art)},{"duration", duration / 1000.0}};
    if (!local()) {
        if (!permalink.isEmpty()) v["permalinkUrl"]=permalink;
        if (playCount) v["playCount"]=playCount;
        if (likesCount) v["likesCount"]=likesCount;
        if (releaseYear) v["releaseYear"]=releaseYear;
        if (publisherArtist) v["artistReal"]=artist;
        if (!waveform.isEmpty()) v["waveformUrl"]=cloudAsset(waveform);
        if (!artistId.isEmpty()) v["artistId"]=artistId;
        if (!avatar.isEmpty()) v["artistAvatarUrl"]=cloudAsset(avatar);
        if (!uploader.isEmpty()) v["uploaderUsername"]=uploader.left(160);
        if (!tags.isEmpty()) v["waveTags"]=tags.left(512);
    }
    return v;
}

Track Track::fromMap(const QVariantMap &v) {
    Track t;
    t.id = v.value("id").toString();
    t.path = QDir::fromNativeSeparators(v.value("path").toString());
    t.title = v.value("title").toString();
    t.artist = v.value("artist").toString();
    t.genre = v.value("genre").toString();
    t.duration = qRound64(qBound(0., v.value("duration").toDouble(), 86400.) * 1000);
    t.art = v.value("coverUrl").toString();
    if (!t.local()) {
        t.permalink=soundCloudTrackPermalink(v.value("permalinkUrl").toString());
        t.playCount=qMax(0LL,v.value("playCount").toLongLong());
        t.likesCount=qMax(0LL,v.value("likesCount").toLongLong());
        t.releaseYear=v.value("releaseYear").toInt();
        t.publisherArtist=!v.value("artistReal").toString().isEmpty();
        t.waveform=cloudAsset(v.value("waveformUrl").toString());
        t.artistId=v.value("artistId").toString();
        t.avatar=cloudAsset(v.value("artistAvatarUrl").toString());
        t.uploader=v.value("uploaderUsername").toString().left(160);
        t.tags=v.value("waveTags").toString().left(512);
    }
    if (!t.local()) t.art = cloudAsset(t.art);
    else if (!QUrl(t.art).isLocalFile()) t.art.clear();
    return t;
}

Track Track::fromCloud(const QVariantMap &v) {
    Track t;
    t.id = v.value("id").toString();
    t.title = v.value("title").toString();
    t.artist = v.value("publisher_metadata").toMap().value("artist").toString();
    t.publisherArtist=!t.artist.trimmed().isEmpty();
    if (v.value("sharing").toString()!="private" && v.value("secret_token").toString().isEmpty())
        t.permalink=soundCloudTrackPermalink(v.value("permalink_url").toString());
    t.playCount=qMax(0LL,v.value("playback_count").toLongLong());
    t.likesCount=qMax(0LL,v.value("likes_count").toLongLong());
    for (auto key : {"display_date","release_date","published_at","created_at"}) {
        const auto raw=v.value(key).toString().trimmed();
        if (raw.isEmpty()) continue;
        const int year=QDate::fromString(raw.left(10),Qt::ISODate).year();
        if (year<1990 || year>QDate::currentDate().year()+1) continue;
        t.releaseYear=year;
        break;
    }
    const auto user=v.value("user").toMap();
    t.artistId=user.value("id").toString();
    t.avatar=cloudAsset(user.value("avatar_url").toString());
    t.uploader=user.value("username").toString().left(160);
    if (t.artist.isEmpty()) t.artist=t.uploader;
    t.genre = v.value("genre").toString();
    t.tags=(t.genre+" "+v.value("tag_list").toString()).trimmed().left(512);
    t.duration = std::clamp<qint64>(v.value("duration").toLongLong(), 0, 86400000);
    t.art = cloudAsset(v.value("artwork_url").toString()).replace("-large.", "-t500x500.");
    t.waveform=cloudAsset(v.value("waveform_url").toString());
    return t;
}

QVariantList snapshots(const Tracks &tracks) {
    QVariantList list;
    list.reserve(tracks.size());
    for (const auto &t : tracks) list << t.snapshot();
    return list;
}

Tracks readTracks(const QVariantList &list) {
    Tracks tracks;
    for (const auto &entry : list) {
        auto t = Track::fromMap(entry.toMap());
        if (t.valid()) tracks << t;
    }
    return tracks;
}

Tracks unseenTracks(const Tracks &existing,const Tracks &incoming) {
    QSet<QString> keys;
    for (const auto &t : existing) keys.insert(t.key());
    Tracks rows;
    for (const auto &t : incoming) {
        if (!t.valid() || keys.contains(t.key())) continue;
        keys.insert(t.key());
        rows.append(t);
    }
    return rows;
}

QString timeLabel(qint64 ms) {
    const auto seconds = std::max<qint64>(ms, 0) / 1000;
    return QString("%1:%2").arg(seconds / 60).arg(seconds % 60, 2, 10, QChar('0'));
}

QHash<int, QByteArray> TrackModel::roleNames() const {
    return {{Key, "trackKey"}, {Title, "trackTitle"}, {Artist, "artist"},
            {Artwork, "artwork"}, {Length, "timeText"}, {Local, "isLocal"}, {Genre, "genre"},
            {Plays,"playCount"}, {Likes,"likesCount"}, {Year,"releaseYear"}, {Day, "day"}, {PlayedTime, "playedTime"}};
}

int TrackModel::indexOfKey(const QString &key) const {
    if (key.isEmpty()) return -1;
    for (int i=0;i<count();++i)
        if (items.at(i).key()==key) return i;
    return -1;
}

QVariant TrackModel::data(const QModelIndex &index, int role) const {
    if (!index.isValid() || index.row() < 0 || index.row() >= count()) return {};
    const auto &t = items.at(index.row());
    switch (role) {
    case Key: return t.key();
    case Title: return t.title;
    case Artist: return t.artist;
    case Artwork: return t.art;
    case Length: return t.duration ? timeLabel(t.duration) : QString();
    case Local: return t.local();
    case Plays: return t.playCount;
    case Likes: return t.likesCount;
    case Year: return t.releaseYear;
    case Genre: return t.genre;
    case Day:
    case PlayedTime: {
        if (index.row()>=timestamps.size()) return QString();
        const auto stamp=QDateTime::fromMSecsSinceEpoch(timestamps.at(index.row()));
        return role==Day ? stamp.date().toString(Qt::ISODate) : stamp.time().toString("HH:mm");
    }
    default: return {};
    }
}

QVariantMap TrackModel::first() const {
    QVariantMap row;
    if (items.isEmpty()) return row;
    const auto names=roleNames();
    for (auto it=names.cbegin();it!=names.cend();++it)
        row.insert(QString::fromLatin1(it.value()),data(index(0),it.key()));
    return row;
}

QVariantList TrackModel::recent() const {
    QVariantList result;
    QSet<QString> seen;
    for (int i=0;i<timestamps.size() && i<count() && result.size()<5;++i) {
        const auto &track=items.at(i);
        if (seen.contains(track.key())) continue;
        auto entry=track.snapshot();
        entry["row"]=i;
        entry["key"]=track.key();
        result.append(entry);
        seen.insert(track.key());
    }
    return result;
}

QVariantMap TrackModel::historyStats(int days,const QDateTime &now,int selectedDay) const {
    if ((days!=7 && days!=30) || !now.isValid() || selectedDay < -1 || selectedDay>=days) return {};
    const auto first=now.toLocalTime().date().addDays(1-days);
    QList<int> daily(days,0);
    struct Rank { int row, plays; };
    QHash<QString,int> trackIndex,artistIndex;
    QList<Rank> tracks,artists;
    auto record=[](const QString &key,int row,QHash<QString,int> &index,QList<Rank> &ranks) {
        auto it=index.constFind(key);
        if (it==index.cend()) {
            index.insert(key,int(ranks.size()));
            ranks.append(Rank{row,1});
        } else ++ranks[*it].plays;
    };
    int total=0;
    for (int i=0;i<timestamps.size();++i) {
        const auto timestamp=timestamps.at(i);
        if (timestamp<=0 || timestamp>now.toMSecsSinceEpoch()) continue;
        const auto day=first.daysTo(QDateTime::fromMSecsSinceEpoch(timestamp).date());
        if (day<0 || day>=days) continue;
        ++daily[day];
        if (selectedDay>=0 && selectedDay!=day) continue;
        ++total;
        const auto &track=items.at(i);
        record(track.key(),i,trackIndex,tracks);
        const auto artist=track.artist.simplified().toCaseFolded();
        if (!artist.isEmpty()) record(artist,i,artistIndex,artists);
    }

    // History arrives newest first. Keep that order for ties and use the
    // latest occurrence in the selected range as the playback target.
    auto top=[this](QList<Rank> &ranks,bool songs) {
        std::stable_sort(ranks.begin(),ranks.end(),[](const Rank &a,const Rank &b){ return a.plays>b.plays; });
        QVariantList result;
        for (const auto &rank : std::as_const(ranks)) {
            const auto &track=items.at(rank.row);
            QVariantMap entry{{"artist",track.artist.trimmed()},{"plays",rank.plays}};
            if (songs) {
                entry["title"]=track.title;
                entry["key"]=track.key();
                entry["row"]=rank.row;
                entry["local"]=track.local();
                entry["coverUrl"]=track.local() ? track.art : cloudAsset(track.art);
            }
            result.append(entry);
            if (result.size()==5) break;
        }
        return result;
    };
    QVariantList counts;
    for (int n : std::as_const(daily)) counts.append(n);
    return {{"daily",counts},{"peak",*std::max_element(daily.cbegin(),daily.cend())},
            {"plays",total},{"trackCount",tracks.size()},{"artistCount",artists.size()},
            {"tracks",top(tracks,true)},{"artists",top(artists,false)}};
}

void TrackModel::replace(Tracks list,QList<qint64> times,bool preserveRows) {
    if (preserveRows && times.isEmpty() && timestamps.isEmpty() && list.size()==items.size() &&
        std::equal(items.cbegin(),items.cend(),list.cbegin(),[](const Track &a,const Track &b) {
            return a.id==b.id && a.path==b.path;
        })) {
        if (list==items) return;
        items=std::move(list);
        if (!items.isEmpty()) emit dataChanged(index(0),index(count()-1));
        return;
    }
    beginResetModel();
    items = std::move(list);
    timestamps = times.size()==items.size() ? std::move(times) : QList<qint64>{};
    endResetModel();
    emit countChanged();
}

void TrackModel::move(int from, int to) {
    if (from < 0 || from >= count() || to < 0 || to >= count() || from == to) return;
    if (!beginMoveRows({}, from, from, {}, to + (to > from))) return;
    items.move(from, to);
    if (!timestamps.isEmpty()) timestamps.move(from,to);
    endMoveRows();
}

void TrackModel::remove(int index,int length) {
    if (index < 0 || index >= count() || length<=0 || length>count()-index) return;
    beginRemoveRows({}, index, index+length-1);
    items.remove(index,length);
    if (!timestamps.isEmpty()) timestamps.remove(index,length);
    endRemoveRows();
    emit countChanged();
}

void TrackModel::append(const Track &track, int pos) {
    if (pos < 0 || pos > count()) pos = count();
    beginInsertRows({}, pos, pos);
    items.insert(pos, track);
    if (!timestamps.isEmpty()) timestamps.insert(pos,0);
    endInsertRows();
    emit countChanged();
}

void TrackModel::extend(const Tracks &tracks) {
    if (tracks.isEmpty() || !timestamps.isEmpty()) return;
    beginInsertRows({},count(),count()+int(tracks.size())-1);
    items.append(tracks);
    endInsertRows();
    emit countChanged();
}

void TrackModel::rename(const QString &key, const QString &title) {
    for (int i = 0; i < count(); ++i) {
        if (items.at(i).key() != key) continue;
        items[i].title = title;
        emit dataChanged(index(i), index(i), {Title});
    }
}
