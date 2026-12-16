#pragma once
#include "track.h"
#include <QLocalSocket>
#include <QTimer>
#include <QJsonObject>

class Discord : public QObject {
    Q_OBJECT
public:
    explicit Discord(QObject *parent=nullptr);
    void update(const Track &track,qint64 ms,bool playing,const QVariantMap &prefs);
    void clear();
    static QJsonObject activity(const Track &track,qint64 ms,bool playing,const QVariantMap &prefs,qint64 now);
    static QByteArray frame(quint32 opcode,const QJsonObject &body);
    bool connected() const { return ready; }
signals:
    void changed();
private:
    void receive();
    void transmit();
    void dial();
    QLocalSocket pipe;
    QTimer retry, throttle;
    QByteArray buffer;
    QJsonObject wanted;
    int index=0;
    bool ready=false;
};
