#pragma once
#include "lyricsquery.h"
#include <QNetworkAccessManager>
#include <QPointer>
#include <QDeadlineTimer>
#include <functional>

class Lyrics : public QObject {
    Q_OBJECT
public:
    using QObject::QObject;
    static QVariantList parse(const QString &text);
    static QList<QPair<qint64,int>> words(const QVariantMap &line,qint64 end,qint64 *finishAt=nullptr);
    static int lineAt(const QVariantList &lines, qint64 ms);
    static QString queryKey(const Track &track);
    static QVariantList fromLegacy(const QVariantMap &cache,const Track &track,const QString &source={});
    static QString geniusText(const QString &html);
    static QStringList cleanSources(const QStringList &sources);
    void fetch(const Track &track, const QString &cacheDir, bool online, bool refresh=false,
               const QString &legacyDir={},bool manual=false,QStringList sources={"lrclib"});
    void cancel();
    void select(const QString &source);
    QVariantList sources() const;
signals:
    void sourcesChanged();
    void result(QVariantList lines, QString status);
private:
    void publish();
    void lookupLrc(int index);
    void lookupGenius(int index);
    void complete(const QString &name,const QVariantList &lines,bool failed);
    void readSong(const QString &id);
    void get(const QUrl &url,std::function<void(QByteArray,bool)> done);
    friend class FixtureNetwork;
    std::unique_ptr<QNetworkAccessManager> net=std::make_unique<QNetworkAccessManager>();
    QDeadlineTimer deadline;
    QStringList order;
    QString cachePath,active;
    QMap<QString,QString> states;
    QMap<QString,QVariantList> variants;
    QList<QPointer<QNetworkReply>> requests;
    LyricsQuery query;
    QList<QUrl> lrcUrls;
    QStringList geniusQueries;
    qint64 duration=0;
    int bestScore=0;
    QVariantList bestLrc;
    bool lrcError=false;
    QString geniusId;
    int geniusScore=0;
    QVariantMap legacyCache;
    bool cacheRead=false;
    int serial=0;
};
