#pragma once
#include "spotifyarchive.h"
#include "track.h"
#include <QSet>
#include <QTimer>
#include <QPointer>

class Player;
class QNetworkReply;
class QWidget;

class SpotifyImport final : public QAbstractListModel {
    Q_OBJECT
    Q_PROPERTY(QString stage READ stage NOTIFY changed)
    Q_PROPERTY(QString error READ error NOTIFY changed)
    Q_PROPERTY(int total READ total NOTIFY changed)
    Q_PROPERTY(int processed READ processed NOTIFY changed)
    Q_PROPERTY(int selected READ selected NOTIFY changed)
    Q_PROPERTY(int missing READ missing NOTIFY changed)
    Q_PROPERTY(int uncertain READ uncertain NOTIFY changed)
    Q_PROPERTY(int skipped READ skipped NOTIFY changed)
    Q_PROPERTY(int groups READ groups NOTIFY changed)
    Q_PROPERTY(QString current READ current NOTIFY changed)
    Q_PROPERTY(bool searching READ searching NOTIFY changed)
    Q_PROPERTY(bool unresolvedOnly READ unresolvedOnly NOTIFY changed)
    Q_PROPERTY(QStringList saved READ saved NOTIFY changed)
    Q_PROPERTY(bool fromLink READ fromLink NOTIFY changed)
public:
    explicit SpotifyImport(Player *owner);
    ~SpotifyImport() override;
    int rowCount(const QModelIndex &parent={}) const override;
    QVariant data(const QModelIndex &index,int role) const override;
    QHash<int,QByteArray> roleNames() const override;
    QString stage() const { return phase; }
    QString error() const { return problem; }
    int total() const { return jobs.size(); }
    int processed() const { return cursor; }
    int selected() const { return phase=="select" ? checked.size() : chosen; }
    int missing() const { return absent; }
    int uncertain() const { return unsure; }
    int skipped() const { return archive.skipped; }
    int groups() const { return archive.lists.size(); }
    QString current() const;
    bool searching() const { return looking; }
    bool unresolvedOnly() const { return pendingOnly; }
    QStringList saved() const { return names; }
    bool fromLink() const { return !linkedId.isEmpty(); }

    Q_INVOKABLE void loadLink(const QString &input);
    Q_INVOKABLE void openBrowser(const QString &input={});
    Q_INVOKABLE bool versions(const QString &name);
    Q_INVOKABLE void load(const QList<QUrl> &paths);
    Q_INVOKABLE void reset();
    Q_INVOKABLE void toggle(int row);
    Q_INVOKABLE void selectAll(bool on);
    Q_INVOKABLE void start();
    Q_INVOKABLE void pause();
    Q_INVOKABLE void review();
    Q_INVOKABLE void filter(bool unresolved);
    Q_INVOKABLE QVariantList options(int job) const;
    Q_INVOKABLE void choose(int job,int option);
    Q_INVOKABLE void listen(int job,int option);
    Q_INVOKABLE void search(int job,const QString &query);
    Q_INVOKABLE void save();
signals:
    void changed();
    void optionsChanged(int job);
private:
    enum Role { Source=Qt::UserRole+1, Detail, Included, JobId, Choice, Empty, Uncertain };
    struct Match {
        SpotifyArchive::Song song;
        Tracks candidates;
        int choice=-1;
        bool complete=false,check=false;
    };
    struct Group { QString name; QList<int> jobs; };
    void next();
    void finishSearch();
    QString listName(int index) const;
    void updateRows();
    void loaded(SpotifyArchive::Result result);
    QPointer<QNetworkReply> download;
    QPointer<QWidget> browser;
    QString linkedId;
    Player *player;
    SpotifyArchive::Result archive;
    QSet<int> checked;
    QList<Group> plans;
    QList<Match> jobs;
    QHash<QString,Tracks> alternatives;
    Tracks original;
    QString editing;
    QList<int> rows;
    QTimer delay;
    int serial=0,cursor=0,chosen=0,absent=0,unsure=0,dispatch=0,inFlight=0,retries=0;
    bool pendingOnly=false,looking=false;
    QString phase="idle",problem;
    QStringList names;
};
