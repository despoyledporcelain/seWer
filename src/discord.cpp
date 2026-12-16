#include "discord.h"
#include <QCoreApplication>
#include <QDateTime>
#include <QJsonDocument>
#include <QUuid>
#include <QtEndian>

Discord::Discord(QObject *parent) : QObject(parent) {
    retry.setSingleShot(true);
    throttle.setSingleShot(true);
    connect(&retry,&QTimer::timeout,this,&Discord::dial);
    connect(&throttle,&QTimer::timeout,this,&Discord::transmit);
    connect(&pipe,&QLocalSocket::readyRead,this,&Discord::receive);
    connect(&pipe,&QLocalSocket::connected,this,[this] {
        buffer.clear();
        pipe.write(frame(0,{{"v",1},{"client_id","1501214545136586792"}}));
    });
    connect(&pipe,&QLocalSocket::disconnected,this,[this] {
        ready=false;
        emit changed();
        if (!wanted.isEmpty()) retry.start(5000);
    });
    connect(&pipe,&QLocalSocket::errorOccurred,this,[this] {
        if (!wanted.isEmpty()) retry.start(index==0 ? 15000 : 400);
    });
}

void Discord::dial() {
    if (pipe.state()!=QLocalSocket::UnconnectedState || wanted.isEmpty()) return;
    auto name=QString("discord-ipc-%1").arg(index);
    index=(index+1)%10;
    pipe.connectToServer(name);
}

QByteArray Discord::frame(quint32 opcode,const QJsonObject &body) {
    auto json=QJsonDocument(body).toJson(QJsonDocument::Compact);
    QByteArray bytes(8,0);
    qToLittleEndian(opcode,bytes.data());
    qToLittleEndian(quint32(json.size()),bytes.data()+4);
    return bytes+json;
}
void Discord::receive() {
    buffer+=pipe.readAll();
    while (buffer.size()>=8) {
        auto op=qFromLittleEndian<quint32>(buffer.constData());
        auto size=qFromLittleEndian<quint32>(buffer.constData()+4);
        if (op==2 || size>8*1024*1024) { pipe.abort(); return; }
        if (buffer.size()<8+size) break;
        auto obj=QJsonDocument::fromJson(buffer.mid(8,size)).object();
        buffer.remove(0,8+size);
        if (op==3) pipe.write(frame(4,obj));
        if (op==1 && obj.value("evt")=="READY") {
            ready=true; index=0; emit changed();
            transmit();
        }
    }
}

QJsonObject Discord::activity(const Track &t,qint64 ms,bool playing,const QVariantMap &prefs,qint64 now) {
    if (!t.valid() || !prefs.value("discordRpc").toBool() ||
        (!playing && prefs.value("discordPause")=="hide")) return {};
    QJsonObject obj{{"type",2},{"status_display_type",0},{"details",t.title.left(128)},
                    {"name",t.artist.isEmpty() ? QString("seWer") : t.artist.left(128)}};
    if (!playing) obj["state"]="Paused · "+timeLabel(ms)+" / "+timeLabel(t.duration);
    const auto art=cloudAsset(t.art);
    if (!t.local() && !art.isEmpty() && prefs.value("discordCover",true).toBool())
        obj["assets"]=QJsonObject{{"large_image",art}};
    const auto stamp=prefs.value("discordTimestamp","progress");
    if (playing && t.duration>0 && stamp!="none") {
        auto rate=qBound(.75,prefs.value("speed",1.).toDouble(),1.25);
        auto start=now-qRound64(ms/rate);
        QJsonObject ts{{"start",start/1000}};
        if (stamp=="progress") ts["end"]=std::max(start/1000+1,(start+qRound64(t.duration/rate))/1000);
        obj["timestamps"]=ts;
    }
    return obj;
}

void Discord::update(const Track &track,qint64 ms,bool playing,const QVariantMap &prefs) {
    auto next=activity(track,ms,playing,prefs,QDateTime::currentMSecsSinceEpoch());
    if (next.isEmpty()) { clear(); return; }
    if (wanted==next) return;
    wanted=next;
    if (ready) {
        if (!throttle.isActive()) throttle.start(250);
    } else if (!retry.isActive()) dial();
}
void Discord::transmit() {
    if (!ready) return;
    QJsonObject args{{"pid",QCoreApplication::applicationPid()},
                    {"activity",wanted.isEmpty() ? QJsonValue(QJsonValue::Null) : QJsonValue(wanted)}};
    pipe.write(frame(1,{{"cmd","SET_ACTIVITY"},{"args",args},{"nonce",QUuid::createUuid().toString()}}));
    pipe.flush();
}
void Discord::clear() {
    retry.stop();
    throttle.stop();
    if (!wanted.isEmpty()) {
        wanted={};
        transmit();
    }
    if (pipe.isOpen()) pipe.disconnectFromServer();
}
