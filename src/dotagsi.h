#pragma once
#include "dotasteam.h"
#include <QTcpServer>
#include <QTimer>
#include <QJsonObject>

// One loopback listener for Valve's Game State Integration.
class DotaGsi : public QObject {
    Q_OBJECT
public:
    DotaGsi();
    void configure(bool enabled,const QString &cfgDir={});
    bool requestSteamExit() const { return state=="steamExit" && steam.requestExit(); }
    QString status() const { return state; }
    bool inGame() const { return liveMap; }
signals:
    void inGameChanged();
    void changed();
    void matchStarted();
    void matchEnded();
    void won(QString side,int radiantKills,int direKills,QString kda);
private:
    friend class CoreTests;
    void receive(QTcpSocket *socket);
    bool acceptState(const QJsonObject &data);
    void setStatus(QString value);
    void clearMatch();
    void setInGame(bool value);
    bool liveMap=false;
    QTcpServer server;
    void updateSteam();
    DotaSteam steam;
    QTimer heartbeat,steamRetry;
    QString state="off",token,configPath,match,team,score;
    int radiantKills=-1,direKills=-1;
    QStringList completed;
};
