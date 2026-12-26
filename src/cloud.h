#pragma once
#include "track.h"
#include <QCache>
#include <QNetworkAccessManager>
#include <QPointer>
#include <QSet>
#include <atomic>
#include <functional>
#include <thread>

class QNetworkReply;

class Cloud : public QObject {
    Q_OBJECT
public:
    using QObject::QObject;
    ~Cloud() override;
    using Result = std::function<void(Tracks,QString)>;
    using Json = std::function<void(QVariant,QString)>;
    using Url = std::function<void(QUrl,QString)>;
    using Probe = std::function<void(QUrl,bool,std::function<void(bool)>)>;
    using SearchResult = std::function<void(Tracks,int,QString)>;
    using LikeReply = std::function<void(int,QByteArray,QByteArray)>;
    using WriteTransport = std::function<bool(const QUrl &,const QByteArray &,const QVariantMap &,const QString &,const QString &,LikeReply)>;
    void setProxy(const QNetworkProxy &proxy) { resetStreams(); net->setProxy(proxy); }
    void reconnectProxy() { resetStreams(); net->clearConnectionCache(); }
    void invalidateStream(const QString &id) { recent.remove(id); }
    bool connected() const { return !user.isEmpty(); }
    QString accountId() const { return user; }
    QString accountAvatar() const { return avatarUrl; }
    void requestAccountAvatar();
    QString username() const { return displayName; }
    bool usesToken(const QString &value) const { return token==value; }
    void verifySession(const QString &token,const QString &client,Json done);
    void setSession(QString token={},QString client={},QString user={},QString name={},QString avatar={});
    QString sessionState() const { return sessionStatus; }
    void checkSession();
    bool renewSession(const QString &value,const QString &id,const QString &account,const QString &avatar={});
    void recoveryFailed(const QString &error);
    int writeDelay() const;
    int searchDelay() const;
    void likes(Result done);
    using StreamPage = std::function<void(QVariantList,QUrl,QString)>;
    void streamPage(QUrl next,StreamPage done);
    void search(const QString &query,int offset,SearchResult done,bool playableOnly=false);
    using PlaylistPage = std::function<void(QVariantList,int,QString)>;
    void searchPlaylists(const QString &query,int offset,PlaylistPage done);
    static QVariantList mapArtists(const QVariantList &items);
    void artists(const QString &query,Json done);
    void artist(const QString &id,Json done);
    using ArtistResult = std::function<void(Tracks,QUrl,QString)>;
    void artistTracks(const QString &id,bool popular,QUrl next,ArtistResult done);
    void checkFollowing(const QString &id,Json done);
    void follow(const QString &id,bool enabled,Json done);
    static int nextOffset(const QVariantMap &response,int offset);
    void related(const Track &track, Result done);
    void trackByLink(const QString &link,Result done);
    void resolve(const Track &track, Url done, Probe probe={}, std::function<bool()> current={});
    void waveform(const Track &track,Url done);
    void setLike(const Track &track, bool liked, Json done);
    void setWriteTransport(WriteTransport transport) { writeTransport=std::move(transport); }
    void setPlaylistLike(const QString &id,bool liked,Json done);
    void playlists(Json done);
    void playlistMembers(const QString &id,Json done);
    static QString validateList(const QVariantMap &data,const QString &account,const QString &id,
                                const QString &title,const Tracks &expected);
    static QVariantList trackIds(const Tracks &tracks);
    using ListResult=std::function<void(QVariantMap,Tracks,QString)>;
    void editList(const QString &id,ListResult done);
    void updateList(const QString &id,const QString &title,const Tracks &tracks,
                    const QString &prior,const Tracks &original,bool remove,Json done);
    void artwork(const QString &id,const QByteArray &image,Json done);
    void recommendations(const QString &id,Result done);
    void playlistTracks(const QString &id, Result done);
    void savePlaylist(const QString &id, const QString &name, const Tracks &tracks, Json done);
    void downloadOptions(const QString &id,Json done);
    void download(const QString &id,const QString &target,const QString &mode,Json done,
                  std::function<void(qint64,qint64)> progress);
    void cancelDownload();
    static bool validEndpoint(const QUrl &url);
    static bool validLikeEndpoint(const QUrl &url);
    static QList<QUrl> streams(const QVariantMap &data);
    static Tracks mapTracks(const QVariantList &items);
signals:
    void recoveryRequested();
    void avatarChanged();
    void sessionStateChanged();
private:
    void finishCheck(const QString &error);
    void followPage(const QString &id,int request,QUrl url,QSet<QUrl> visited,Json done);
    void fetch(QUrl url, Json done, const QByteArray &method="GET", const QVariantMap &body={},int timeout=15000,
               bool retried=false);
    void request(QUrl url,const QString &token,const QString &client,Json done,
                 const QByteArray &method="GET",const QVariantMap &body={},int timeout=15000);
    void pages(const QUrl &url, int count, QVariantList accumulated, Json done,QSet<QUrl> visited={});
    void searchUsers(const QString &query,int limit,Json done);
    void hydrate(QVariantList rows, int start, Result done);
    void resetStreams() { recent.clear(); variants.clear(); resolving.clear(); }
    void fetchStream(const QUrl &url,Json done,int timeout=15000,bool rerouted=false);
    void tryStream(QList<QUrl> urls, Url done, Probe probe, std::function<bool()> current,
                   QString previousFailure={});
    friend class FixtureNetwork;
    std::unique_ptr<QNetworkAccessManager> net=std::make_unique<QNetworkAccessManager>();
    struct Recent { QUrl url; qint64 expires=0; };
    QHash<QString,Recent> recent;
    QCache<QString,QList<QUrl>> variants{128};
    QHash<QUrl,std::shared_ptr<QList<Json>>> resolving;
    QString token,client,user,displayName,avatarUrl;
    bool avatarPending=false;
    int serial=0;
    int followSerial=0;
    QString sessionStatus;
    QList<std::function<void(QString)>> afterCheck;
    int credentialVersion=0;
    qint64 checkedUntil=0;
    QHash<QString,qint64> limitedUntil;
    void startStreamDownload(const QUrl &playlist,const QString &target,Json done,
                             std::function<void(qint64,qint64)> progress,
                             std::shared_ptr<std::atomic_bool> cancelled);
    void startMp3Download(const QUrl &playlist,const QString &target,const QString &title,
                          const QString &artist,const QByteArray &cover,const QString &coverExt,
                          Json done,std::function<void(qint64,qint64)> progress,
                          std::shared_ptr<std::atomic_bool> cancelled);
    void beginCover();
    void whenCoverReady(std::function<void(const QByteArray &,const QString &)> callback);
    void writeCoverSidecar(const QString &target);
    std::thread downloadThread;
    std::shared_ptr<std::atomic_bool> downloadCancel;
    QPointer<QNetworkReply> downloadReply,coverReply;
    QString originalId,originalExtension;
    QUrl originalUrl;
    QString trackTitle,trackArtist,trackCover;
    QByteArray coverBytes;
    QString coverExt,sidecarTarget;
    bool coverStarted=false,coverDone=false;
    QList<std::function<void(const QByteArray &,const QString &)>> coverWaiters;
    WriteTransport writeTransport;
    QList<std::function<void()>> queuedWrites;
    bool writing=false;
};
