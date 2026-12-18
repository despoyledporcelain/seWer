#pragma once
#include "player.h"
#include <QJsonDocument>
#include <QNetworkReply>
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
    bool delay=false,failTracks=false,stallFirst=false;
    void seedChats() {
        chatNames={"mira","sora.wav","polaroid","niko","lumi","lowkey","vesna","yun",
                   "oatmilk","shiro","aiko","sunday","toma","blur"};
        for (int i=0;i<chatNames.size();++i) {
            const auto peer=QString::number(100+i);
            for (int j=0;j<(i==0 ? 13 : 1);++j)
                addChat(peer,(j%2) ? "91" : peer,"A message from the fixture");
        }
    }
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
        if (path=="/stations/soundcloud:track-stations:71/tracks")
            return R"({"collection":[{"id":72,"title":"Next"},{"id":71,"title":"Seed"},{"id":72,"title":"Next"}]})";
        if (path=="/users/91/likes")
            return R"({"collection":[{"track":{"id":987,"title":"Saved","artwork_url":"https://i1.sndcdn.com/test-large.jpg"}}]})";
        if (path=="/tracks/7") return R"({"downloadable":true,"original_format":"FLAC"})";
        if (path=="/tracks/7/download") return R"({"redirectUri":"https://cf.sndcdn.com/original.flac"})";
        if (path=="/original.flac") return "fLaC-test";
        if (path=="/stream/a") return R"({"url":"https://cf.sndcdn.com/a"})";
        if (path=="/tracks/4901")
            return R"({"media":{"transcodings":[{"url":"https://api-v2.soundcloud.com/stream/a","format":{"protocol":"hls"}}]}})";
        if (path=="/stream/b") return R"({"url":"https://cf.sndcdn.com/b"})";
        if (path=="/stream/proxied") return R"({"url":"https://cf.sndcdn.com/test.m3u8"})";
        if (path=="/api/search") return R"([{"trackName":"Echo","artistName":"Band","plainLyrics":"Alternate"}])";
        if (path=="/api/search/multi") return R"({"response":{"sections":[{"type":"song","hits":[{"result":{"id":2,"title":"Echo","primary_artist_names":"Other"}},{"result":{"id":3,"title":"Echo","primary_artist_names":"Band"}}]}]}})";
        if (path=="/songs/3") return R"(<div data-lyrics-container="true"><div data-exclude-from-selection="true"><div>Hidden</div></div>[A]<br/>One &amp; two</div><div data-lyrics-container="true">Three&#x21;</div>)";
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
        const bool like=Cloud::validLikeEndpoint(req.url()) && outgoing;
        if (like) likeVariables.append(QJsonDocument::fromJson(outgoing->readAll()).toVariant().toMap()
                                      .value("variables").toMap());
        auto *reply=new FixtureReply(req,this);
        if (!chatNames.isEmpty() && req.url().path().startsWith("/users/91/conversations")) {
            const auto method=req.attribute(QNetworkRequest::CustomVerbAttribute).toByteArray();
            const auto payload=outgoing ? outgoing->readAll() : QByteArray{};
            QTimer::singleShot(0,reply,[this,reply,method,payload] {
                reply->complete(chatResponse(reply->url(),method,payload));
            });
            return reply;
        }
        if (delay || (stallFirst && req.url().path()=="/stream/a")) delayed.append(reply);
        else QTimer::singleShot(0,reply,[this,reply,like,liked=like && likeVariables.last().value("like").toBool()]{
            const auto url=reply->url();
            const bool failed=(failTracks && url.path().endsWith("/tracks")) || url.path()=="/stream/down";
            reply->complete(like ? likeSuccess(liked) : response(url),failed ? 503 : 200);
        });
        return reply;
    }
private:
    QStringList chatNames;
    QHash<QString,QVariantList> chatMessages;
    QSet<QString> readChats;
    int lastMessage=0;

    void addChat(const QString &peer,const QString &sender,const QString &contents) {
        const auto stamp=QDateTime::fromMSecsSinceEpoch(1700000000000+1000LL*++lastMessage,Qt::UTC);
        QVariantMap message={{"conversation_id","91:"+peer},{"content",contents},
            {"sent_at",stamp.toString(Qt::ISODate)},{"sender_urn","soundcloud:users:"+sender}};
        if (lastMessage%2) message["id"]=lastMessage;
        chatMessages[peer].prepend(message);
    }

    QByteArray chatResponse(const QUrl &url,const QByteArray &method,const QByteArray &payload) {
        const auto peer=url.path().section('/',4,4);
        if (method=="PUT") {
            if (payload!="read=true") return R"({"error":"unexpected form"})";
            readChats.insert(peer);
            return "true";
        }
        if (method=="POST") {
            const auto contents=QJsonDocument::fromJson(payload).toVariant().toMap().value("contents").toString();
            if (contents.isEmpty()) return R"({"error":"missing contents"})";
            addChat(peer,"91",contents);
            return QJsonDocument::fromVariant(QVariantMap{{"id","91:"+peer},
                {"last_message",chatMessages.value(peer).value(0)}}).toJson(QJsonDocument::Compact);
        }
        QVariantList rows;
        if (!peer.isEmpty()) {
            rows=chatMessages.value(peer);
        } else {
            if (chatMessages.contains("42"))
                rows.append(QVariantMap{{"id","91:42"},{"read",true},{"last_message",chatMessages.value("42").value(0)},
                    {"users",QVariantList{QVariantMap{{"id",42},{"username","Band (archive)"},{"permalink","band"}}}}});
            for (int i=0;i<chatNames.size();++i) {
                const auto participant=QString::number(100+i);
                const auto conversationId=i%2 ? participant+":91" : "91:"+participant;
                rows.append(QVariantMap{{"id",conversationId},{"read",readChats.contains(participant)},
                    {"last_message",chatMessages.value(participant).value(0)},
                    {"users",QVariantList{QVariantMap{{"id",participant},{"username",chatNames.at(i)}}}}});
            }
        }
        return QJsonDocument::fromVariant(QVariantMap{{"collection",rows}}).toJson(QJsonDocument::Compact);
    }
};
