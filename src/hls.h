#pragma once
#include <QCache>
#include <QThread>
#include <QUrl>
#include <atomic>
#include <memory>

class QNetworkAccessManager;

// One connection pool per mixer. Only the network thread touches replies.
class HlsNetwork {
public:
    struct Transfer;
    using Request = std::shared_ptr<Transfer>;
    HlsNetwork();
    ~HlsNetwork();
    void reconnect();
    Request get(const QUrl &url,int limit,bool background=false);
private:
    QThread thread;
    QNetworkAccessManager *manager;
};

class HlsStream {
public:
    enum class Result { Ready, Unsupported, Failed };
    HlsStream(HlsNetwork &network,const std::atomic_bool &cancel,
              const std::atomic_bool *seeking);
    ~HlsStream();
    Result open(QUrl url);
    int locate(qint64 ms) const;
    bool cached(qint64 ms) const { return !parts.isEmpty() && cache.contains(locate(ms)); }
    QByteArray segment(int index,bool readAhead=true);
    void invalidateSegment(int index) { cache.remove(index); }
    QByteArray initialization();
    QByteArray rawSegment(int index);
    void prefetchAfter(int index);
    qint64 startUs(int index) const { return parts.at(index).start; }
    qint64 duration() const { return (lengthUs+500)/1000; }
    int count() const { return int(parts.size()); }
    bool interrupted() const { return cancel.load() || (seeking && seeking->load()); }
private:
    struct Part { QUrl url; qint64 start; };
    QByteArray fetch(const QUrl &url,int limit,HlsNetwork::Request request={},QUrl *finalUrl=nullptr);
    void discard();
    HlsNetwork &network;
    const std::atomic_bool &cancel;
    const std::atomic_bool *seeking;
    QList<Part> parts;
    qint64 lengthUs=0;
    QUrl map;
    QByteArray init;
    QCache<int,QByteArray> cache{8*1024*1024};
    int pendingIndex=-1;
    HlsNetwork::Request pending;
};
