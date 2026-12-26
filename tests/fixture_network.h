#pragma once
#include "player.h"
#include <QJsonDocument>
#include <QNetworkReply>
#include <QDateTime>
#include <QUrlQuery>
#include <cstring>

// Return canned replies through the production JSON and pagination callbacks.
class FixtureReply final : public QNetworkReply {
public:
    FixtureReply(const QNetworkRequest &req, QObject *parent) : QNetworkReply(parent) {
        setRequest(req);
        setUrl(req.url());
        open(ReadOnly | Unbuffered);
    }
    void complete(QByteArray data, int status=200,QByteArray retryAfter={}) {
        if (isFinished()) return;
        bytes=std::move(data);
        if (!retryAfter.isEmpty()) setRawHeader("Retry-After",retryAfter);
        setAttribute(QNetworkRequest::HttpStatusCodeAttribute,status);
        setFinished(true);
        emit readyRead();
        emit finished();
    }
    void abort() override {
        setError(OperationCanceledError,"cancelled");
        complete({},499);
    }
    qint64 bytesAvailable() const override { return bytes.size()+QIODevice::bytesAvailable(); }
protected:
    qint64 readData(char *data,qint64 max) override {
        if (bytes.isEmpty()) return -1;
        const auto size=qMin(max,bytes.size());
        std::memcpy(data,bytes.constData(),size);
        bytes.remove(0,size);
        return size;
    }
private:
    QByteArray bytes;
};

class FixtureNetwork final : public QNetworkAccessManager {
public:
    static FixtureNetwork *attach(Cloud &cloud) {
        auto *fake=new FixtureNetwork;
        cloud.net.reset(fake);
        cloud.setSession(QString(24,'a'),QString(32,'b'),"91","Test");
        return fake;
    }
    static FixtureNetwork *attach(Lyrics &lyrics) {
        auto *fake=new FixtureNetwork;
        lyrics.net.reset(fake);
        return fake;
    }
    static FixtureNetwork *attach(Player &player) {
        auto *fake=new FixtureNetwork;
        player.cloud.net.reset(fake);
        player.cloud.setSession(QString(24,'a'),QString(32,'b'),"91","Test");
        emit player.accountChanged();
        return fake;
    }
    static void detach(Player &player) {
        player.cloud.setSession();
        emit player.accountChanged();
    }
    static Cloud &session(Player &player) { return player.cloud; }
    static void setLocalTracks(Player &player, Tracks tracks) {
        player.local=std::move(tracks);
        player.applyFilter();
    }
    static void showArtist(Player &player) {
        player.showArtist({{"id","42"},{"name","Band"},{"followers",10}});
    }
    FixtureReply *pending(const QString &path) const {
        for (auto reply : delayed)
            if (reply && !reply->isFinished() && reply->url().path()==path) return reply;
        return nullptr;
    }
    static void holdHappCheck(Player &player) { player.proxyStatus="checking"; }
    static bool waitingForHapp(const Player &player) { return bool(player.afterHapp); }
    static void finishHappCheck(Player &player,quint16 port) { player.finishHapp("ready",port); }
    static void logPlay(Player &player,const Track &track,qint64 at) {
        player.state.remember(track,at);
        player.recordRecap(false);
        player.applyFilter();
    }
    static void pausedTrack(Player &player,const Track &track,qint64 at) {
        player.state.current=track;
        player.state.position=at;
        // A standalone fixture track has no browsing origin. Use the same
        // queue handoff as playback so a previous feed cannot follow it.
        player.adoptSource(Tracks{track},0,{},{});
        emit player.trackChanged();
        emit player.progress();
    }
    static void replaceArtwork(Player &player,const QString &url) {
        player.state.current.art=url;
        player.updateArt();
        emit player.trackChanged();
    }
    static void interruptStream(Player &player,const Track &track,qint64 at) {
        player.state.current=track;
        player.cloud.recent.insert(track.id,{QUrl("https://cf.sndcdn.com/stale.m3u8"),
            QDateTime::currentMSecsSinceEpoch()+60000});
        emit player.audio.failed("network",at);
    }
    static void startWaveform(Player &player) {
        player.loadingPeaks=true;
        emit player.waveformChanged();
    }
    static void completeWaveform(Player &player,QVariantList samples) {
        player.finishPeaks(std::move(samples));
        player.waveforms.remove(player.peakKey);
    }
    QList<QUrl> requests;
    QList<QVariantMap> likeVariables;
    QList<QPointer<FixtureReply>> delayed;
    bool delay=false,failTracks=false,stallFirst=false,playlistLiked=false;
    int hits(QString path) const {
        return std::count_if(requests.begin(),requests.end(),[&](const QUrl &url){return url.path()==path;});
    }
    int likeHits(const QString &id) const {
        return std::count_if(likeVariables.cbegin(),likeVariables.cend(),[&](const QVariantMap &vars) {
            return vars.value("trackUrn").toString()=="soundcloud:tracks:"+id;
        });
    }
    static QByteArray likeSuccess(bool liked) {
        return liked ? R"({"data":{"likeTrack":{"__typename":"LikeTrackPayload"}}})"
                     : R"({"data":{"unlikeTrack":{"__typename":"UnlikeTrackPayload"}}})";
    }
    QByteArray response(const QUrl &url) {
        const auto path=url.path();
        const QUrlQuery q(url);
        if (path=="/me/playlist_likes/ids")
            return playlistLiked ? R"({"collection":[301]})" : R"({"collection":[]})";
        if (path=="/stations/soundcloud:track-stations:71/tracks")
            return R"({"collection":[{"id":72,"title":"Next"},{"id":71,"title":"Seed"},{"id":72,"title":"Next"}]})";
        if (path=="/stream") {
            if (q.hasQueryItem("cursor"))
                return R"({"collection":[{"type":"track","track":{"id":45,"title":"Duplicate"}},
                        {"type":"track","track":{"id":50,"title":"Next page","duration":130000}}]})";
            return R"({"collection":[
                {"type":"track","track":{"id":45,"title":"лишние воспоминания","user":{"id":151,"username":"12.15"},"genre":"Hip-hop & Rap","duration":94000,"playback_count":29}},
                {"type":"track-repost","user":{"urn":"soundcloud:users:152","username":"3umph"},"track":{"id":46,"title":"ночной эфир","user":{"id":153,"username":"studio"},"genre":"Electronic","duration":910000,"playback_count":13200}},
                {"type":"track","track":{"id":47,"title":"Ten","duration":600000}},
                {"type":"track-repost","track":{"id":48,"title":"Fifteen","duration":900000}},
                {"type":"track","track":{"urn":"soundcloud:tracks:49","title":"Unknown length"}},
                {"type":"playlist","playlist":{"id":120,"title":"Set"}},
                {"type":"track","track":{"id":46,"title":"Older"}},
                {"type":"track","track":{"id":"invalid","title":"Bad"}}
            ],"next_href":"/stream?cursor=more"})";
        }
        if (path=="/users/91/likes")
            return R"({"collection":[{"track":{"id":987,"title":"Saved","artwork_url":"https://i1.sndcdn.com/test-large.jpg"}}]})";
        if (path=="/tracks/7") return R"({"downloadable":true,"has_downloads_left":true,"media":{"transcodings":[{"preset":"aac_160k","format":{"protocol":"hls"},"snipped":false,"url":"https://api-v2.soundcloud.com/media/soundcloud:tracks:7/high/stream/hls"},{"preset":"aac_96k","format":{"protocol":"hls"},"snipped":false,"url":"https://api-v2.soundcloud.com/media/soundcloud:tracks:7/low/stream/hls"}]}})";
        if (path=="/tracks/7/download") return R"({"redirectUri":"https://cf.sndcdn.com/original.flac"})";
        if (path=="/original.flac") return "fLaC-test";
        if (path=="/stream/a") return R"({"url":"https://cf.sndcdn.com/a"})";
        if (path=="/tracks/4901")
            return R"({"media":{"transcodings":[{"url":"https://api-v2.soundcloud.com/stream/a","format":{"protocol":"hls"}}]}})";
        if (path=="/stream/b") return R"({"url":"https://cf.sndcdn.com/b"})";
        if (path=="/stream/proxied") return R"({"url":"https://cf.sndcdn.com/test.m3u8"})";
        if (path=="/api/search") return R"([{"trackName":"Echo","artistName":"Band","plainLyrics":"Alternate"}])";
        if (path=="/api/search/song") return R"({"response":{"sections":[{"type":"song","hits":[{"result":{"id":2,"title":"Echo","primary_artist_names":"Other"}},{"result":{"id":3,"title":"Echo","primary_artist_names":"Band"}}]}]}})";
        if (path=="/songs/3") return R"(<div data-lyrics-container="true"><div data-exclude-from-selection="true"><div>Hidden</div></div>[A]<br/>One &amp; two</div><div data-lyrics-container="true">Three&#x21;</div>)";
        if (path=="/playlists/301")
            return R"({"id":301,"track_count":2,"tracks":[{"id":81,"title":"Nightfall"},{"id":82,"title":"Blue"}]})";
        if (path=="/search/playlists") {
            if (q.queryItemValue("q")=="grid") {
                QVariantList hits;
                for (int i=0;i<20;++i)
                    hits.append(QVariantMap{{"id",i+401},{"title",QString("Playlist %1").arg(i+1)}});
                return QJsonDocument::fromVariant(QVariantMap{{"collection",hits},{"total_results",20}}).toJson();
            }
            if (q.queryItemValue("q")=="nobody") return R"({"collection":[]})";
            if (q.queryItemValue("offset")=="8")
                return R"({"collection":[{"id":301,"title":"Duplicate"},{"id":306,"title":"After hours"}]})";
            return R"({"collection":[
                {"id":301,"title":"Midnight radio","user":{"username":"Echo"},"track_count":2},
                {"id":301,"title":"Repeated"},
                {"id":"1/2","title":"Invalid"},
                {"id":333,"title":"Album","is_album":true},
                {"urn":"soundcloud:playlists:302","title":"Slow motion","user":{"username":"Blue Hour"},"track_count":18},
                {"id":303,"title":"On repeat","user":{"username":"mira"},"track_count":54},
                {"id":304,"title":"Songs for late night drives","user":{"username":"Band"},"track_count":104},
                {"id":305,"title":"Night shift","user":{"username":"Waves"},"track_count":21}
            ],"total_results":10})";
        }
        if (path=="/playlists/409") return R"({"id":409,"track_count":1,"tracks":[{"id":91,"title":"Track nine"}]})";
        if (path=="/search/users")
            return R"json({"collection":[{"id":42,"username":"Band (archive)","permalink":"band","followers_count":12345}]})json";
        if (path=="/search/tracks") {
            if (q.queryItemValue("q")=="nobody") return R"({"collection":[]})";
            if (q.queryItemValue("offset")=="2") return R"({"collection":[{"id":9,"title":"Third"}]})";
            return R"({"collection":[{"id":7,"title":"Band - Hello #test","playback_count":830000,"likes_count":24,"created_at":"2020-06-02"},{"id":8,"title":"Second"}],"total_results":3})";
        }
        if (path=="/users/42") return R"({"id":42,"username":"Band","followers_count":12345})";
        if (path=="/users/42/toptracks") {
            if (q.hasQueryItem("offset")) return R"({"collection":[{"id":10,"title":"More"}]})";
            return R"({"collection":[{"id":7,"title":"Popular"}],"next_href":"/users/42/toptracks?offset=1"})";
        }
        if (path=="/users/42/tracks") return R"({"collection":[{"id":8,"title":"New"}]})";
        return R"({"collection":[]})";
    }
protected:
    QNetworkReply *createRequest(Operation,const QNetworkRequest &req,QIODevice *outgoing) override {
        requests.append(req.url());
        if (!delay && req.url().path()=="/users/91/playlist_likes/301")
            playlistLiked=req.attribute(QNetworkRequest::CustomVerbAttribute).toByteArray()=="PUT";
        const bool like=Cloud::validLikeEndpoint(req.url()) && outgoing;
        if (like) likeVariables.append(QJsonDocument::fromJson(outgoing->readAll()).toVariant().toMap()
                                      .value("variables").toMap());
        auto *reply=new FixtureReply(req,this);
        if (delay || (stallFirst && req.url().path()=="/stream/a")) delayed.append(reply);
        else QTimer::singleShot(0,reply,[this,reply,like,liked=like && likeVariables.last().value("like").toBool()]{
            const auto url=reply->url();
            const bool failed=(failTracks && url.path().endsWith("/tracks")) || url.path()=="/stream/down";
            reply->complete(like ? likeSuccess(liked) : response(url),failed ? 503 : 200);
        });
        return reply;
    }

};
