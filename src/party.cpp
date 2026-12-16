#include "party.h"
#include <QDateTime>
#include <QNetworkReply>
#include <QJsonDocument>
#include <QRegularExpression>
#include <QWebSocketHandshakeOptions>
#include <QUuid>

namespace {
const auto service=QStringLiteral("https://sewer-party.dysphorialkxd.workers.dev/v1/rooms");
const auto protocol=QStringLiteral("sewer-party.v1");
qint64 now() { return QDateTime::currentMSecsSinceEpoch(); }
bool validCode(const QString &s) {
    static const QRegularExpression code("^[A-Z2-9]{6}$");
    return code.match(s).hasMatch();
}
}

QVariantMap Party::shared(const Track &t) {
    if (!t.valid() || t.local() || t.duration<=0 || t.duration>86400000) return {};
    return {{"source","soundcloud"},{"id",t.id},{"title",t.title.left(160)},{"artist",t.artist.left(160)},
            {"coverUrl",cloudAsset(t.art).left(512)},{"duration",t.duration/1000.}};
}
Track Party::fromShared(const QVariantMap &d) {
    if (d.value("source")!="soundcloud" || d.contains("path") || d.value("duration").toDouble()>86400) return {};
    auto t=Track::fromMap(d);
    return shared(t).isEmpty() ? Track() : t;
}
qint64 Party::position(const QVariantMap &data, qint64 serverTime) {
    const auto p=data.value("playback").toMap();
    auto at=qRound64(p.value("position").toDouble()*1000);
    if (p.value("playing").toBool()) at+=std::max<qint64>(0,serverTime-p.value("updatedAt").toLongLong());
    return std::clamp<qint64>(at,0,fromShared(data.value("track").toMap()).duration);
}

Party::Party(QObject *parent) : QObject(parent) {
    tick.setInterval(1000);
    watch.setSingleShot(true);
    retry.setSingleShot(true);
    socket.setMaxAllowedIncomingMessageSize(32768);
    connect(&socket,&QWebSocket::textMessageReceived,this,&Party::receive);
    connect(&socket,&QWebSocket::connected,this,[this] {
        tick.start();
        send({{"type","ping"},{"nonce",QString::number(now())}});
    });
    connect(&socket,&QWebSocket::disconnected,this,[this] {
        tick.stop(); watch.stop();
        if (!active()) return;
        status="reconnecting";
        emit changed();
        retry.start(std::min(12000,1000<<std::min(4,attempts++)));
    });
    connect(&retry,&QTimer::timeout,this,&Party::open);
    connect(&watch,&QTimer::timeout,this,[this] {
        if (!active()) return;
        socket.abort();
        if (!retry.isActive()) retry.start(2000);
    });
    connect(&tick,&QTimer::timeout,this,[this] {
        if (now()-selectionTime>12000 && !nonce.isEmpty()) { nonce.clear(); emit problem("network"); }
        if (status!="connected") return;
        if (now()/1000%10==0) send({{"type","ping"},{"nonce",QString::number(now())}});
        emit pulse();
    });
}

void Party::enter(QString name,QString room,const Track &current) {
    if (active() || pending) return;
    room=room.trimmed().toUpper().remove(' ').remove('-');
    const bool host=room.isEmpty();
    if (!host && !validCode(room)) { emit problem("invalid_code"); return; }
    QVariantMap body{{"profile",QVariantMap{{"name",name.left(64)}}}};
    if (host && !shared(current).isEmpty()) body.insert("track",shared(current));
    QNetworkRequest req(QUrl(service+(host ? QString() : "/"+room+"/join")));
    req.setHeader(QNetworkRequest::ContentTypeHeader,"application/json");
    req.setTransferTimeout(12000);
    auto *r=net.post(req,QJsonDocument::fromVariant(body).toJson(QJsonDocument::Compact));
    pending=r;
    status="connecting"; emit changed();
    connect(r,&QNetworkReply::finished,this,[this,r,room,host] {
        r->deleteLater();
        if (pending!=r) return;
        pending.clear();
        auto d=QJsonDocument::fromJson(r->readAll()).toVariant().toMap();
        static const QRegularExpression session("^[a-f0-9]{64}$"),person("^[a-f0-9]{24}$");
        auto key=d.value("code").toString();
        if (r->error()!=QNetworkReply::NoError || d.value("protocol").toInt()!=1 || !validCode(key) ||
            (!host && key!=room) || d.value("role")!=(host ? "host" : "guest") ||
            !session.match(d.value("token").toString()).hasMatch() ||
            !person.match(d.value("memberId").toString()).hasMatch()) {
            reset(); emit problem("join_failed"); return;
        }
        code=key; role=d.value("role").toString(); token=d.value("token").toString();
        member=d.value("memberId").toString();
        emit changed();
        open();
    });
}

void Party::open() {
    if (!active()) return;
    if (attempts>5) { reset(); emit problem("network"); return; }
    QUrl url(service+"/"+code+"/socket");
    url.setScheme("wss");
    QWebSocketHandshakeOptions options;
    options.setSubprotocols({protocol,"token."+token});
    lastId.clear(); lastSent=0; best=99999;
    watch.start(12000);
    socket.open(url,options);
}

void Party::receive(const QString &text) {
    if (!active()) return;
    auto d=QJsonDocument::fromJson(text.toUtf8()).toVariant().toMap();
    auto type=d.value("type").toString();
    watch.start(25000);
    if (type=="closed") { reset(); emit problem("closed"); return; }
    if (type=="error") { nonce.clear(); emit problem("room_error"); return; }
    if (type=="pong") {
        auto latency=now()-d.value("nonce").toLongLong();
        if (latency>=0 && latency<best) {
            best=latency;
            offset=d.value("serverTime").toLongLong()+latency/2-now();
        }
        return;
    }
    if (type=="queue-picked" && role=="host" && !nonce.isEmpty() && d.value("nonce")==nonce) {
        nonce.clear();
        emit picked(fromShared(d.value("track").toMap()));
        return;
    }
    if (type!="room") return;
    auto you=d.value("you").toMap();
    auto playback=d.value("playback").toMap();
    auto track=fromShared(d.value("track").toMap());
    auto newRole=you.value("role").toString();
    if (d.value("protocol").toInt()!=1 || d.value("code")!=code || you.value("id")!=member ||
        (newRole!="host" && newRole!="guest") || d.value("members").toList().size()>8 ||
        d.value("suggestions").toList().size()>20 || playback.value("revision").toLongLong()<
        snapshot.value("playback").toMap().value("revision").toLongLong() ||
        (!d.value("track").isNull() && !track.valid())) return;
    if (best==99999) offset=d.value("serverTime").toLongLong()-now();
    if (role!=newRole) { role=newRole; lastId.clear(); nonce.clear(); }
    snapshot=d; attempts=0; status="connected";
    emit changed();
    emit pulse();
}

void Party::update(const Track &t,qint64 ms,bool playing) {
    if (status!="connected" || !nonce.isEmpty()) return;
    if (guest()) {
        auto remote=fromShared(snapshot.value("track").toMap());
        auto play=snapshot.value("playback").toMap().value("playing").toBool();
        emit sync(remote,position(snapshot,now()+offset),play);
        return;
    }
    if (shared(t).isEmpty()) return;
    auto elapsed=now()-lastSent;
    bool changed=lastId!=t.id;
    if (!changed && (elapsed<150 || (playing==lastPlaying &&
        std::abs(ms-lastPosition-(playing ? elapsed : 0))<350 && (!playing || elapsed<2000)))) return;
    if (changed) send({{"type","track"},{"track",shared(t)}});
    lastId=t.id; lastSent=now(); lastPlaying=playing; lastPosition=ms;
    send({{"type","playback"},{"playing",playing},{"position",std::clamp<qint64>(ms,0,t.duration)/1000.}});
}

bool Party::send(const QVariantMap &message) {
    if (socket.state()!=QAbstractSocket::ConnectedState) return false;
    return socket.sendTextMessage(QString::fromUtf8(QJsonDocument::fromVariant(message).toJson(QJsonDocument::Compact)))>0;
}

void Party::suggest(const Track &track,bool next) {
    auto t=shared(track);
    if (t.isEmpty()) { emit problem("cloud_only"); return; }
    if (!send({{"type","suggest"},{"track",t},{"next",next}})) emit problem("network");
}
bool Party::pick(QString id) {
    if (role!="host" || snapshot.value("suggestions").toList().isEmpty()) return false;
    if (!nonce.isEmpty()) return true;
    nonce=QUuid::createUuid().toString(QUuid::WithoutBraces);
    selectionTime=now();
    if (send({{"type","queue-play"},{"nonce",nonce},{"id",id},{"next",id.isEmpty()}})) return true;
    nonce.clear();
    return false;
}
void Party::action(const QString &command,int index) {
    auto list=snapshot.value("suggestions").toList();
    auto id=list.value(index).toMap().value("id").toString();
    if (command=="transfer" && role=="host") {
        auto m=snapshot.value("members").toList().value(index).toMap();
        send({{"type","transfer-host"},{"memberId",m.value("id")}});
    } else if (command=="clear" && role=="host") send({{"type","queue-clear"}});
    else if (!id.isEmpty()) {
        if (command=="play") pick(id);
        else if (command=="remove") send({{"type","suggestion-remove"},{"id",id}});
        else if (command=="up" || command=="down") {
            auto other=list.value(index+(command=="up" ? -1 : 1)).toMap();
            if (!other.isEmpty()) send({{"type","queue-move"},{"id",id},{"targetId",other.value("id")},
                                        {"before",command=="up"}});
        }
    }
}
QVariantMap Party::state() const {
    return {{"code",code},{"role",role},{"status",status},{"memberId",member},
            {"members",snapshot.value("members",QVariantList{})},
            {"queue",snapshot.value("suggestions",QVariantList{})}};
}
void Party::leave() {
    if (active()) send({{"type","leave"}});
    reset();
}
void Party::reset() {
    if (pending) { auto *r=pending.data(); pending.clear(); r->abort(); }
    token.clear(); code.clear(); member.clear(); role.clear(); nonce.clear();
    status.clear(); snapshot.clear(); attempts=0;
    watch.stop(); tick.stop(); retry.stop();
    socket.close();
    emit changed();
}
