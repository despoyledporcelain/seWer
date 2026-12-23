#pragma once
#include "dotagsi.h"
#include "audio.h"
#include "cloud.h"

class DotaVictory : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString status READ status NOTIFY statusChanged)
    Q_PROPERTY(bool inGame READ inGame NOTIFY inGameChanged)
    Q_PROPERTY(QString phase READ phase NOTIFY changed)
    Q_PROPERTY(bool active READ active NOTIFY changed)
    Q_PROPERTY(QString team READ team NOTIFY changed)
    Q_PROPERTY(QString kda READ kda NOTIFY changed)
    Q_PROPERTY(int radiantScore READ radiantScore NOTIFY changed)
    Q_PROPERTY(int direScore READ direScore NOTIFY changed)
    Q_PROPERTY(QString link READ link CONSTANT)
    Q_PROPERTY(qint64 position READ position NOTIFY progress)
    Q_PROPERTY(qint64 duration READ duration NOTIFY progress)
public:
    explicit DotaVictory(Cloud &source,QIODevice *pcmOut=nullptr);
    qint64 position() const { return music && ready ? music->presentationPosition() : 15000; }
    qint64 duration() const { return music && ready ? music->duration() : 0; }
    QString status() const { return gsi.status(); }
    bool inGame() const { return gsi.inGame(); }
    QString phase() const { return mode; }
    bool active() const { return !mode.isEmpty(); }
    QString team() const { return side; }
    QString kda() const { return score; }
    int radiantScore() const { return radiantKills; }
    int direScore() const { return direKills; }
    QString link() const { return QStringLiteral("https://soundcloud.com/dishnored/vse-5-v-potoke-x-go-mando"); }
    void configure(bool enabled,const QString &file);
    void setCelebrationEnabled(bool enabled);
    Q_INVOKABLE bool requestSteamExit() const { return gsi.requestSteamExit(); }
    void setVolume(double volume);
    Q_INVOKABLE bool simulate(const QString &password);
    Q_INVOKABLE void stop();
signals:
    void inGameChanged();
    void changed();
    void statusChanged();
    void interruptPlayback();
    void beat(double strength);
    void progress();
private:
    friend class CoreTests;
    void celebrate(QString team,int radiant,int dire,QString kda);
    void prepare();
    void begin();
    void failed(const QString &reason);
    void reset();
    void releaseIdle();
    Audio &output();
    Cloud &cloud;
    DotaGsi gsi;
    QTimer deadline,idle;
    std::unique_ptr<Audio> music;
    QIODevice *pcmOut;
    QString mode,side,score,localFile;
    int radiantKills=-1,direKills=-1;
    double gain=.7;
    quint64 generation=0;
    bool preparing=false,ready=false,celebrationEnabled=true;
};
