#pragma once
#include "track.h"
#include <QTimer>

class Player;
class PlaylistEditor final : public QObject {
    Q_OBJECT
    Q_PROPERTY(TrackModel *rows READ rows CONSTANT)
    Q_PROPERTY(TrackModel *choices READ choices CONSTANT)
    Q_PROPERTY(bool active READ active NOTIFY changed)
    Q_PROPERTY(bool remote READ remote NOTIFY changed)
    Q_PROPERTY(bool existing READ existing NOTIFY changed)
    Q_PROPERTY(bool busy READ busy NOTIFY changed)
    Q_PROPERTY(bool ready READ ready NOTIFY changed)
    Q_PROPERTY(bool canUndo READ canUndo NOTIFY changed)
    Q_PROPERTY(bool canRedo READ canRedo NOTIFY changed)
    Q_PROPERTY(bool customCover READ customCover NOTIFY changed)
    Q_PROPERTY(bool dirty READ dirty NOTIFY changed)
    Q_PROPERTY(bool searching READ searching NOTIFY changed)
    Q_PROPERTY(QString title READ title NOTIFY changed)
    Q_PROPERTY(QString error READ error NOTIFY changed)
    Q_PROPERTY(QString duration READ duration NOTIFY changed)
    Q_PROPERTY(QString cover READ cover NOTIFY changed)
    Q_PROPERTY(int tab READ tab NOTIFY changed)
    Q_PROPERTY(QString query READ query NOTIFY changed)
public:
    explicit PlaylistEditor(Player *owner);
    TrackModel *rows() { return &draft; }
    TrackModel *choices() { return &pool; }
    bool active() const { return opened; }
    bool remote() const { return online; }
    bool existing() const { return !key.isEmpty(); }
    bool busy() const { return waiting; }
    bool ready() const { return loadedOk && !waiting; }
    bool canUndo() const { return ready() && !past.isEmpty(); }
    bool canRedo() const { return ready() && !future.isEmpty(); }
    bool customCover() const { return online ? !image.isEmpty() : !preview.isEmpty(); }
    bool dirty() const;
    bool searching() const { return looking; }
    QString title() const { return name; }
    QString error() const { return problem; }
    QString duration() const;
    QString cover() const;
    int tab() const { return mode; }
    QString query() const { return term; }
    Q_INVOKABLE void begin(bool cloud,const QString &id={},int sourceRow=-2);
    Q_INVOKABLE void discard();
    Q_INVOKABLE void rename(const QString &value);
    Q_INVOKABLE void find(const QString &query,int source);
    Q_INVOKABLE void add(int index);
    Q_INVOKABLE void remove(int index);
    Q_INVOKABLE void move(int from,int to);
    Q_INVOKABLE void addMany(const QList<int> &indexes);
    Q_INVOKABLE void removeMany(const QList<int> &indexes);
    Q_INVOKABLE void undo();
    Q_INVOKABLE void redo();
    Q_INVOKABLE void resetArtwork();
    Q_INVOKABLE int matchRow(const QString &query,int start,int step) const;
    Q_INVOKABLE void save();
    Q_INVOKABLE void erase();
    Q_INVOKABLE void artwork(const QUrl &file);
    void detached();
signals:
    void changed();
private:
    void loaded(Tracks tracks,Track extra);
    void refresh();
    void filter();
    void finish(QString failure,bool deleted=false);
    void upload();
    void checkpoint();
    void restore(QList<Tracks> &source,QList<Tracks> &destination);
    Player *player;
    TrackModel draft,pool;
    Tracks candidates,original;
    QList<Tracks> past,future;
    QTimer delay;
    QString name,key,oldName,term,problem,art,preview;
    QByteArray image;
    int serial=0,searchSerial=0,mode=0,filterSerial=0;
    bool filtering=false,filterQueued=false;
    bool opened=false,online=false,waiting=false,looking=false,loadedOk=false;
};
