#include "dotagsi.h"
#include <QDir>
#include <QJsonDocument>
#include <QNetworkProxy>
#include <QRegularExpression>
#include <QSaveFile>
#include <QSettings>
#include <QTcpSocket>
#include <QUuid>

namespace {
constexpr quint16 port=38657;
QString findCfg(QString &steamRoot) {
    const auto steam=QSettings("HKEY_CURRENT_USER\\Software\\Valve\\Steam",QSettings::NativeFormat)
        .value("SteamPath").toString();
    QStringList roots{steam,qEnvironmentVariable("ProgramFiles(x86)")+"/Steam","C:/Program Files (x86)/Steam"};
    for (const auto &root : std::as_const(roots)) {
        QFile vdf(root+"/steamapps/libraryfolders.vdf");
        if (root.isEmpty() || !vdf.open(QIODevice::ReadOnly)) continue;
        const QRegularExpression path(R"vdf("path"\s+"([^"]+)")vdf");
        const auto text=QString::fromUtf8(vdf.read(1024*1024));
        QStringList libraries{root};
        auto lines=path.globalMatch(text);
        while (lines.hasNext()) libraries<<lines.next().captured(1).replace("\\\\","/");
        for (const auto &library : libraries) {
            const auto dir=library+"/steamapps/common/dota 2 beta/game/dota/cfg";
            if (QFileInfo(dir).isDir()) {
                steamRoot=QDir::cleanPath(root);
                return QDir::cleanPath(dir);
            }
        }
    }
    return {};
}

QByteArray configuration(const QString &token,quint16 listenPort) {
    return QStringLiteral(R"cfg("seWer Dota 2"
{
    "uri" "http://127.0.0.1:%1/victory"
    "timeout" "3.0"
    "buffer" "0.1"
    "throttle" "0.25"
    "heartbeat" "10.0"
    "auth" { "token" "%2" }
    "data"
    {
        "provider" "1"
        "map" "1"
        "player" "1"
    }
}
)cfg").arg(listenPort).arg(token).toUtf8();
}
}

DotaGsi::DotaGsi() {
    server.setProxy(QNetworkProxy::NoProxy);
    connect(&server,&QTcpServer::newConnection,this,[this] {
        while (auto *s=server.nextPendingConnection()) {
            s->setReadBufferSize(65536);
            connect(s,&QTcpSocket::disconnected,s,&QObject::deleteLater);
            QTimer::singleShot(4000,s,&QTcpSocket::abort);
            connect(s,&QTcpSocket::readyRead,this,[this,s] { receive(s); });
            if (s->bytesAvailable()) receive(s);
        }
    });
    steamRetry.setInterval(750);
    connect(&steamRetry,&QTimer::timeout,this,&DotaGsi::updateSteam);
    heartbeat.setSingleShot(true);
    connect(&heartbeat,&QTimer::timeout,this,[this] { setInGame(false); clearMatch(); setStatus("waiting"); });
}

void DotaGsi::updateSteam() {
    const auto result=steam.update();
    if (result=="steamExit" || result=="closeDota" || result=="steamAccount") {
        const int interval=result=="steamExit" ? 750 : 2000;
        if (steamRetry.interval()!=interval) steamRetry.setInterval(interval);
        if (!steamRetry.isActive()) steamRetry.start();
    } else steamRetry.stop();
    setStatus(result);
}

void DotaGsi::configure(bool enabled,const QString &cfgDir) {
    steamRetry.stop();
    const auto previousPort=server.serverPort();
    server.close();
    heartbeat.stop();
    setInGame(false);
    clearMatch();
    if (!enabled) {
        // Dota keeps the original key in memory until the game exits. Park our
        // file outside the *.cfg glob so re-enabling restores that same key.
        QFile old(configPath);
        if (!configPath.isEmpty() && old.open(QIODevice::ReadOnly) && old.read(4096)==configuration(token,previousPort)) {
            old.close();
            if (!old.rename(configPath+".disabled")) {
                token.clear();
                setStatus("write");
                return;
            }
        }
        token.clear();
        configPath.clear();
        setStatus("off");
        return;
    }
    QString steamRoot;
    const auto dir=cfgDir.isEmpty() ? findCfg(steamRoot) : cfgDir;
    if (dir.isEmpty()) { setStatus("missing"); return; }
    // Isolated fixture directories must not claim the running player's port.
    if (!server.listen(QHostAddress::LocalHost,cfgDir.isEmpty() ? port : 0)) { setStatus("port"); return; }
    const auto path=dir+"/gamestate_integration/gamestate_integration_sewer.cfg";
    QFile existing(path);
    QFile parked(path+".disabled");
    if (!existing.exists() && parked.exists()) {
        const auto bytes=parked.open(QIODevice::ReadOnly) ? parked.read(4096) : QByteArray{};
        parked.close();
        const auto text=QString::fromUtf8(bytes);
        const auto key=QRegularExpression("[0-9a-f]{32}").match(text).captured();
        const auto oldPort=QRegularExpression(":(\\d+)/victory").match(text).captured(1).toUShort();
        if (key.isEmpty() || !oldPort || bytes!=configuration(key,oldPort) ||
            (cfgDir.isEmpty() && oldPort!=port)) {
            server.close();
            setStatus("write");
            return;
        }
        if (oldPort==server.serverPort()) {
            if (!parked.rename(path)) { server.close(); setStatus("write"); return; }
        } else {
            // Fixture servers use ephemeral ports.
            QSaveFile restored(path);
            const auto updated=configuration(key,server.serverPort());
            if (!restored.open(QIODevice::WriteOnly) || restored.write(updated)!=updated.size() ||
                !restored.commit() || !parked.remove()) {
                server.close();
                setStatus("write");
                return;
            }
        }
    }
    if (existing.exists()) {
        const auto bytes=existing.open(QIODevice::ReadOnly) ? existing.read(4096) : QByteArray{};
        const auto key=QRegularExpression("[0-9a-f]{32}").match(QString::fromUtf8(bytes)).captured();
        if (key.isEmpty() || bytes!=configuration(key,server.serverPort())) { server.close(); setStatus("write"); return; }
        token=key;
    } else {
        token=QUuid::createUuid().toString(QUuid::Id128);
        const auto bytes=configuration(token,server.serverPort());
        QSaveFile file(path);
        if (!QDir(dir).mkpath("gamestate_integration") || !file.open(QIODevice::WriteOnly) ||
            file.write(bytes)!=bytes.size() || !file.commit()) {
            server.close(); setStatus("write"); return;
        }
    }
    configPath=path;
    if (cfgDir.isEmpty()) {
        steam.setup(steamRoot,token);
        updateSteam();
    } else setStatus("waiting");
}

void DotaGsi::receive(QTcpSocket *s) {
    if (s->state()!=QTcpSocket::ConnectedState) return;
    const auto answer=[s](bool ok) {
        s->write(ok ? "HTTP/1.1 200 OK\r\n" : "HTTP/1.1 400 Bad Request\r\n");
        s->write("Content-Length: 0\r\nConnection: close\r\n\r\n");
        s->disconnectFromHost();
    };
    const auto data=s->peek(65536);
    const auto end=data.indexOf("\r\n\r\n");
    if (end<0 && data.size()<8192) return;
    if (end<0 || end>8192 || !data.startsWith("POST /victory HTTP/1.")) { answer(false); return; }
    int length=-1;
    for (const auto &line : data.left(end).split('\n')) {
        if (!line.toLower().startsWith("content-length:")) continue;
        if (length!=-1) { answer(false); return; }
        length=line.mid(15).trimmed().toInt();
    }
    if (length<=0 || length>49152 || !server.isListening()) { answer(false); return; }
    if (data.size()<end+4+length) return;
    const auto body=QJsonDocument::fromJson(data.mid(end+4,length)).object();
    answer(acceptState(body));
}

void DotaGsi::setStatus(QString value) {
    if (state==value) return;
    state=value;
    emit changed();
}

void DotaGsi::setInGame(bool value) {
    if (liveMap==value) return;
    liveMap=value;
    emit inGameChanged();
}

void DotaGsi::clearMatch() {
    if (match.isEmpty()) return;
    match.clear();
    team.clear();
    score.clear();
    radiantKills=direKills=-1;
    emit matchEnded();
}

bool DotaGsi::acceptState(const QJsonObject &data) {
    const auto provider=data["provider"].toObject();
    if (!server.isListening() || token.isEmpty() || data["auth"].toObject()["token"].toString()!=token ||
        provider["appid"].toInt()!=570) return false;
    if (state!="connected") steam.confirmConnection();
    steamRetry.stop();
    heartbeat.start(35000);
    const auto map=data["map"].toObject(),player=data["player"].toObject();
    const auto id=map["matchid"].toVariant().toString();
    const auto phase=map["game_state"].toString();
    const auto winner=map["win_team"].toString().toLower();
    const auto side=player["team_name"].toString().toLower();
    if (match!=id) clearMatch();
    setStatus("connected");
    const bool live=phase=="DOTA_GAMERULES_STATE_GAME_IN_PROGRESS" ||
                    phase=="DOTA_GAMERULES_STATE_PRE_GAME";
    // Hero demos and local practice can have a zero match ID.
    setInGame((live || phase=="DOTA_GAMERULES_STATE_STRATEGY_TIME" ||
               phase=="DOTA_GAMERULES_STATE_TEAM_SHOWCASE") &&
              player["activity"]!="menu" && winner!="radiant" && winner!="dire");
    if (!id.toULongLong() || completed.contains(id) || player.contains("team2") ||
        player.contains("team3") || player["activity"]=="spectating") {
        clearMatch();
        return true;
    }
    const bool playing=player["activity"]=="playing" && (side=="dire" || side=="radiant");
    if (playing && live && match.isEmpty()) {
        match=id;
        team=side;
        emit matchStarted();
    }
    // A final packet can omit player data. Never infer a team from a spectator
    // snapshot or fire on a stale post-game screen when seWer starts.
    if (match.isEmpty()) return true;
    if (playing && side!=team) { clearMatch(); return true; }
    // Keep the latest complete scoreboard if the end packet only has the winner.
    const int radiant=map["radiant_score"].toInt(-1),dire=map["dire_score"].toInt(-1);
    if (radiant>=0 && dire>=0) {
        radiantKills=radiant;
        direKills=dire;
    }
    if (player["kills"].isDouble() && player["deaths"].isDouble() && player["assists"].isDouble())
        score=QString("%1 / %2 / %3").arg(player["kills"].toInt()).arg(player["deaths"].toInt()).arg(player["assists"].toInt());
    if (winner=="radiant" || winner=="dire") {
        completed.prepend(id);
        if (completed.size()>32) completed.removeLast();
        if (winner==team) emit won(team,radiantKills,direKills,score);
        clearMatch();
    }
    return true;
}
