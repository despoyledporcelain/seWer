#pragma once
#include "track.h"
#include <QNetworkAccessManager>
#include <QWebSocket>
#include <QTimer>
#include <QPointer>

class Party : public QObject {
    Q_OBJECT
    Q_PROPERTY(QVariantMap state READ state NOTIFY changed)
    Q_PROPERTY(bool active READ active NOTIFY changed)
    Q_PROPERTY(bool guest READ guest NOTIFY changed)
public:
    explicit Party(QObject *parent=nullptr);
    bool active() const { return !token.isEmpty(); }
    bool guest() const { return active() && role=="guest"; }
    QVariantMap state() const;
    static QVariantMap shared(const Track &track);
    static Track fromShared(const QVariantMap &data);
    static qint64 position(const QVariantMap &snapshot, qint64 serverTime);
    void enter(QString name, QString code, const Track &current);
    void update(const Track &current, qint64 ms, bool playing);
    void suggest(const Track &track, bool next=false);
    bool pick(QString id={});
    Q_INVOKABLE void leave();
    Q_INVOKABLE void action(const QString &command, int index);
signals:
    void changed();
    void problem(QString code);
    void sync(Track track,qint64 at,bool play);
    void picked(Track track);
    void pulse();
private:
    void open();
    void receive(const QString &text);
    void reset();
    bool send(const QVariantMap &message);
    QNetworkAccessManager net;
    QPointer<QNetworkReply> pending;
    QWebSocket socket;
    QTimer tick,watch,retry;
    QVariantMap snapshot;
    QString code,role,member,token,status,lastId,nonce;
    qint64 offset=0,lastSent=0,best=99999,lastPosition=0,selectionTime=0;
    int attempts=0;
    bool lastPlaying=false;
};
