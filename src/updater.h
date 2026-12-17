#pragma once
#include <QNetworkAccessManager>
#include <QSaveFile>
#include <QJsonObject>
#include <QPointer>

class Updater : public QObject {
    Q_OBJECT
    Q_PROPERTY(QString phase READ phase NOTIFY changed)
    Q_PROPERTY(QString version READ version NOTIFY changed)
    Q_PROPERTY(QString notes READ notes NOTIFY changed)
    Q_PROPERTY(int progress READ progress NOTIFY changed)
    Q_PROPERTY(bool installed READ installed CONSTANT)
public:
    explicit Updater(QObject *parent=nullptr);
    QString phase() const { return state; }
    QString version() const { return release["version"].toString(); }
    QString notes() const { return release["notes"].toString(); }
    int progress() const { return percent; }
    bool installed() const;
    static QJsonObject verify(const QByteArray &envelope);
    static bool newer(const QString &candidate,const QString &current);
    static bool matches(const QString &file,const QString &expected);
    Q_INVOKABLE void check(bool automatic=false);
    Q_INVOKABLE void download();
    Q_INVOKABLE void cancel();
    Q_INVOKABLE void install();
signals:
    void changed();
private:
    void setPhase(const QString &next);
    QString path() const;
    QNetworkAccessManager net;
    QPointer<QNetworkReply> active;
    QJsonObject release;
    std::unique_ptr<QSaveFile> output;
    QString state="idle";
    int percent=0;
};
