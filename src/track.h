#pragma once
#include <QAbstractListModel>
#include <QDateTime>
#include <QUrl>
#include <QVariantMap>

struct Track {
    QString id, path, title, artist, genre, art;
    qint64 duration = 0; // milliseconds
    QString waveform,artistId,avatar,uploader,tags;
    QList<QUrl> streamEndpoints;
    qint64 playCount=0,likesCount=0;
    int releaseYear=0;
    bool publisherArtist=false;
    QString permalink;
    bool local() const { return !path.isEmpty(); }
    QString key() const { return local() ? "local:" + path.toCaseFolded() : "sc:" + id; }
    bool valid() const;
    QVariantMap snapshot() const;
    static Track fromMap(const QVariantMap &data);
    static Track fromCloud(const QVariantMap &data);
    bool operator==(const Track &other) const = default;
};
using Tracks = QList<Track>;
QVariantList snapshots(const Tracks &tracks);
Tracks readTracks(const QVariantList &list);
Tracks unseenTracks(const Tracks &existing,const Tracks &incoming);
QString cloudAsset(const QString &url);
QString soundCloudTrackPermalink(const QString &url);
QString timeLabel(qint64 ms);

class TrackModel : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(int count READ count NOTIFY countChanged)
    Q_PROPERTY(QVariantMap first READ first NOTIFY countChanged)
    Q_PROPERTY(QVariantList recent READ recent NOTIFY countChanged)
public:
    using QAbstractListModel::QAbstractListModel;
    int count() const { return int(items.size()); }
    int rowCount(const QModelIndex &parent = {}) const override { return parent.isValid() ? 0 : count(); }
    enum Role { Key = Qt::UserRole + 1, Title, Artist, Artwork, Length, Local, Genre, Day, PlayedTime, Plays, Likes, Year };
    QVariant data(const QModelIndex &index, int role) const override;
    QHash<int, QByteArray> roleNames() const override;
    Q_INVOKABLE int indexOfKey(const QString &key) const;
    Q_INVOKABLE QVariantMap historyStats(int days, const QDateTime &now, int selectedDay) const;
    const Tracks &tracks() const { return items; }
    void replace(Tracks list, QList<qint64> times={},bool preserveRows=false);
    QVariantList recent() const;
    QVariantMap first() const;
    void move(int from, int to);
    void remove(int index,int length=1);
    void append(const Track &track, int pos = -1);
    void extend(const Tracks &tracks);
    void rename(const QString &key, const QString &title);
signals:
    void countChanged();
private:
    Tracks items;
    QList<qint64> timestamps;
};
