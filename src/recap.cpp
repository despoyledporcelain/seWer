#include "player.h"
#include <QDir>
#include <QJsonObject>
#include <QSqlDatabase>
#include <QSqlQuery>
#include <QUuid>
#include <QtConcurrentRun>

namespace {
// Connections are local to one serialized disk job, including their destruction.
struct Store {
    QString name=QUuid::createUuid().toString();
    QSqlDatabase db=QSqlDatabase::addDatabase("QSQLITE",name);
    ~Store() { db=QSqlDatabase(); QSqlDatabase::removeDatabase(name); }
    bool open(const QString &dir) {
        if (!QDir().mkpath(dir)) return false;
        db.setDatabaseName(dir+"/listening.sqlite");
        db.setConnectOptions("QSQLITE_BUSY_TIMEOUT=3000");
        if (!db.open()) return false;
        QSqlQuery q(db);
        return q.exec("CREATE TABLE IF NOT EXISTS songs(id TEXT PRIMARY KEY,info BLOB)") &&
            q.exec("CREATE TABLE IF NOT EXISTS plays(day INTEGER,id TEXT,artist TEXT,n INTEGER,last INTEGER,"
                   "PRIMARY KEY(day,id)) WITHOUT ROWID") &&
            q.exec("CREATE INDEX IF NOT EXISTS ranking ON plays(day,n DESC,last DESC)") &&
            q.exec("CREATE TABLE IF NOT EXISTS artists(artist TEXT PRIMARY KEY,label TEXT,n INTEGER,last INTEGER)") &&
            q.exec("CREATE INDEX IF NOT EXISTS popular ON artists(n DESC,last DESC)");
    }
    bool update(const Tracks &tracks,const QList<qint64> &times,bool seed,bool clear) {
        if (!db.transaction()) return false;
        QSqlQuery q(db);
        if (clear) return q.exec("DELETE FROM plays") && q.exec("DELETE FROM artists") &&
            q.exec("DELETE FROM songs") && db.commit();
        if (seed) {
            if (!q.exec("SELECT 1 FROM songs LIMIT 1")) return false;
            if (q.next()) { q.finish(); return db.commit(); }
        }
        // Day zero stores lifetime totals. Only the rolling month needs daily detail.
        const auto first=QDate::currentDate().addDays(-29).toJulianDay();
        q.prepare("DELETE FROM plays WHERE day>0 AND day<?");
        q.addBindValue(first);
        if (!q.exec()) return false;
        for (int i=tracks.size()-1;i>=0;--i) {
            const auto &song=tracks[i];
            const auto stamp=times.at(i);
            const auto day=QDateTime::fromMSecsSinceEpoch(stamp).date().toJulianDay();
            if (stamp>QDateTime::currentMSecsSinceEpoch()) continue;
            const auto artist=song.artist.simplified();
            q.prepare("INSERT OR REPLACE INTO songs VALUES(?,?)");
            q.addBindValue(song.key());
            q.addBindValue(QJsonDocument::fromVariant(song.snapshot()).toJson(QJsonDocument::Compact));
            if (!q.exec()) return false;
            for (qint64 d : {qint64(0),day}) {
                if (d && d<first) continue;
                q.prepare("INSERT INTO plays VALUES(?,?,?,1,?) ON CONFLICT(day,id) DO UPDATE SET "
                          "n=n+1,last=excluded.last,artist=excluded.artist");
                q.addBindValue(d);
                q.addBindValue(song.key());
                q.addBindValue(artist.toCaseFolded());
                q.addBindValue(stamp);
                if (!q.exec()) return false;
            }
            if (!artist.isEmpty()) {
                q.prepare("INSERT INTO artists VALUES(?,?,1,?) ON CONFLICT(artist) DO UPDATE SET "
                          "n=n+1,last=excluded.last,label=excluded.label");
                q.addBindValue(artist.toCaseFolded());
                q.addBindValue(artist);
                q.addBindValue(stamp);
                if (!q.exec()) return false;
            }
        }
        return db.commit();
    }

    QVariantMap read(int days,QDate today,int selected) {
        QSqlQuery q(db);
        const auto start=today.addDays(1-days).toJulianDay();
        const auto end=today.toJulianDay();
        const QString range=!days ? "day=0" : selected>=0 ? QString("day=%1").arg(start+selected) :
            QString("day BETWEEN %1 AND %2").arg(start).arg(end);
        QVariantList daily,tracks,artists;
        qint64 peak=0;
        if (days) {
            for (int i=0;i<days;++i) daily.append(0);
            if (!q.exec(QString("SELECT day,SUM(n) FROM plays WHERE day BETWEEN %1 AND %2 GROUP BY day")
                        .arg(start).arg(end))) return {};
            while (q.next()) {
                daily[q.value(0).toLongLong()-start]=q.value(1);
                peak=qMax(peak,q.value(1).toLongLong());
            }
        }
        if (!q.exec(days ? "SELECT SUM(n),COUNT(DISTINCT id),COUNT(DISTINCT NULLIF(artist,'')) FROM plays WHERE "+range :
            QString("SELECT SUM(n),COUNT(*),(SELECT COUNT(*) FROM artists) FROM plays WHERE day=0")) || !q.next()) return {};
        QVariantMap result{{"plays",q.value(0).toLongLong()},{"trackCount",q.value(1)},{"artistCount",q.value(2)},
                           {"daily",daily},{"peak",peak}};
        const QString top=days ? "SELECT id,SUM(n) n,MAX(last) last FROM plays WHERE "+range+" GROUP BY id" :
            QString("SELECT id,n,last FROM plays WHERE day=0");
        if (!q.exec("SELECT info,n FROM ("+top+" ORDER BY n DESC,last DESC,id LIMIT 5) JOIN songs USING(id) "
                    "ORDER BY n DESC,last DESC,id")) return {};
        while (q.next()) {
            auto row=QJsonDocument::fromJson(q.value(0).toByteArray()).toVariant().toMap();
            row["plays"]=q.value(1);
            tracks.append(row);
        }
        if (!q.exec(days ? "SELECT artist,SUM(n) n,MAX(last) last FROM plays WHERE "+range+
                    " AND artist<>'' GROUP BY artist ORDER BY n DESC,last DESC LIMIT 5" :
                    QString("SELECT label,n FROM artists ORDER BY n DESC,last DESC LIMIT 5"))) return {};
        while (q.next()) {
            QString label=q.value(0).toString();
            if (days) {
                QSqlQuery artist(db);
                artist.prepare("SELECT label FROM artists WHERE artist=?");
                artist.addBindValue(label);
                if (artist.exec() && artist.next()) label=artist.value(0).toString();
            }
            artists.append(QVariantMap{{"artist",label},{"plays",q.value(1)}});
        }
        result["tracks"]=tracks;
        result["artists"]=artists;
        return result;
    }
};
}

void Player::recordRecap(bool seed,bool clear) {
    if (!state.writable) return;
    auto *job=new QFutureWatcher<bool>(this);
    connect(job,&QFutureWatcher<bool>::finished,this,[this,job] {
        job->deleteLater();
        if (!job->result()) emit notice("profile");
    });
    job->setFuture(QtConcurrent::run(&diskWrites,[dir=state.base,seed,clear,
        tracks=seed ? state.history : state.history.mid(0,1),times=seed ? state.times : state.times.mid(0,1)] {
        Store store;
        return store.open(dir) && store.update(tracks,times,seed,clear);
    }));
}

int Player::requestRecap(int days,QDateTime now,int selected) {
    if ((days!=0 && days!=7 && days!=30) || selected < -1 || selected>=days || !now.isValid()) return -1;
    auto *job=new QFutureWatcher<QVariantMap>(this);
    int revision=++recapRevision;
    connect(job,&QFutureWatcher<QVariantMap>::finished,this,[this,job,revision] {
        job->deleteLater();
        if (revision!=recapRevision) return;
        auto stats=job->result();
        recapSongs.clear();
        QVariantList rows;
        for (const auto &entry : stats.value("tracks").toList()) {
            const auto data=entry.toMap();
            auto t=Track::fromMap(data);
            if (!t.valid()) continue;
            state.applyTitle(t);
            recapSongs.append(t);
            rows.append(QVariantMap{{"key",t.key()},{"title",t.title},{"artist",t.artist},{"local",t.local()},
                                    {"plays",data.value("plays")},{"coverUrl",t.art}});
        }
        if (!stats.isEmpty()) stats["tracks"]=rows;
        emit recapReady(revision,stats);
    });
    job->setFuture(QtConcurrent::run(&diskWrites,[dir=state.base,days,today=now.toLocalTime().date(),selected] {
        Store store;
        return store.open(dir) ? store.read(days,today,selected) : QVariantMap{};
    }));
    return revision;
}

void Player::playRecap(const QString &key) {
    if (party.guest() || loading) return;
    const int row=visible.indexOfKey(key);
    if (view=="history" && row>=0) { playRow(row); return; }
    for (const auto &t : std::as_const(recapSongs)) {
        if (t.key()!=key) continue;
        if (key==currentKey() && playbackLoaded()) toggle();
        else playFrom(Tracks{t},0,{"history",{},{},0,false});
        return;
    }
}

