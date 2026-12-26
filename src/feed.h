#pragma once
#include "track.h"
#include <QSet>

class Player;

struct FeedEntry {
    Track track;
    QString actor;
    bool repost=false;
    QVariantList samples;
    QVariantMap reposter;
};

class FeedModel final : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(int filter READ filter WRITE setFilter NOTIFY filterChanged)
    Q_PROPERTY(bool loading READ loading NOTIFY statusChanged)
    Q_PROPERTY(bool hasMore READ hasMore NOTIFY statusChanged)
    Q_PROPERTY(QString error READ error NOTIFY statusChanged)
public:
    explicit FeedModel(Player *player);
    enum Filter { Originals, All, ShortTracks, Mixes };
    Q_ENUM(Filter)
    int filter() const { return selected; }
    bool loading() const { return busy; }
    bool hasMore() const { return !next.isEmpty(); }
    QString error() const { return failure; }
    void setFilter(int value);
    int rowCount(const QModelIndex &parent={}) const override;
    QVariant data(const QModelIndex &index,int role) const override;
    QHash<int,QByteArray> roleNames() const override;
    Q_INVOKABLE int indexOfKey(const QString &key) const;
    Q_INVOKABLE void refresh();
    Q_INVOKABLE void loadMore();
    Q_INVOKABLE void retry();
    Q_INVOKABLE void requestWaveform(int row);
    Q_INVOKABLE void play(int row,qint64 at=-1);
    Q_INVOKABLE bool openProfile(int row,bool repost);
    Q_INVOKABLE void enqueue(int row);
    Q_INVOKABLE void toggleLike(int row);
signals:
    void trackRequested();
    void filterChanged();
    void statusChanged();
private:
    friend class Player;
    enum Role { Song=Qt::UserRole+1, Actor, Repost, Samples, Liked, Key, Title, Artist, Artwork, Length, ActorId };
    void rebuild();
    bool matches(const FeedEntry &entry) const;
    void fetch(bool append);
    void reset();
    void pumpWaveforms();
    Tracks visibleTracks() const;
    QString sourceKey() const;
    Player *player;
    QList<FeedEntry> entries;
    QList<int> rows;
    int selected=All;
    QUrl next;
    QSet<QUrl> visited;
    QSet<QString> seen;
    QString failure;
    bool busy=false,failedAppend=false;
    int generation=0,revision=0;
    QList<int> waiting;
    QSet<int> requested;
    int activeWaves=0;
};
