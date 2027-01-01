#include "hls.h"
#include "media.h"
#include <QElapsedTimer>
#include <QNetworkAccessManager>
#include <QNetworkProxy>
#include <QNetworkReply>
#include <QRegularExpression>
#include <QSemaphore>
#include <QTimer>
#include <algorithm>
#include <cmath>

namespace {
constexpr int segmentLimit=4*1024*1024;
constexpr int manifestLimit=2*1024*1024;
bool allowed(const QUrl &url) {
#ifdef SEWER_LOOPBACK_BENCH
    return url.scheme()=="http" && url.host()=="127.0.0.1" && url.userInfo().isEmpty();
#else
    return Media::validPlaybackUrl(url);
#endif
}
}

struct HlsNetwork::Transfer {
    std::atomic_bool cancelled{false};
    QSemaphore finished;
    QByteArray data;
    QUrl finalUrl;
    bool retryable=false;
    quint16 port=0;
};

HlsNetwork::HlsNetwork() : manager(new QNetworkAccessManager) {
    manager->moveToThread(&thread);
    QObject::connect(&thread,&QThread::finished,manager,&QObject::deleteLater);
    thread.start();
}

HlsNetwork::~HlsNetwork() {
    thread.quit();
    thread.wait();
}

void HlsNetwork::reconnect() {
    QMetaObject::invokeMethod(manager,[net=manager] { net->clearConnectionCache(); },Qt::QueuedConnection);
}

HlsNetwork::Request HlsNetwork::get(const QUrl &url,int limit,bool background) {
    auto task=std::make_shared<Transfer>();
    QMetaObject::invokeMethod(manager,[net=manager,task,url,limit,background] {
        if (task->cancelled || !allowed(url)) { task->finished.release(); return; }
        // All decks share this manager. An old deck must never restore a
        // stale Happ port after discovery or a settings change.
        const auto port=Media::currentCloudProxyPort();
        task->port=port;
        const auto proxy=port ? QNetworkProxy(QNetworkProxy::HttpProxy,"127.0.0.1",port)
                              : QNetworkProxy(QNetworkProxy::NoProxy);
        if (net->proxy()!=proxy) {
            net->clearConnectionCache();
            net->setProxy(proxy);
        }
        QNetworkRequest req(url);
        req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::UserVerifiedRedirectPolicy);
        req.setAttribute(QNetworkRequest::CookieLoadControlAttribute,QNetworkRequest::Manual);
        req.setAttribute(QNetworkRequest::CookieSaveControlAttribute,QNetworkRequest::Manual);
        req.setMaximumRedirectsAllowed(3);
        req.setPriority(background ? QNetworkRequest::LowPriority : QNetworkRequest::HighPriority);
        req.setTransferTimeout(8000);
        auto *reply=net->get(req);
        reply->setReadBufferSize(limit+1);
        QObject::connect(reply,&QNetworkReply::redirected,reply,[reply](const QUrl &to) {
            if (allowed(reply->url().resolved(to))) reply->redirectAllowed();
            else reply->abort();
        });
        QObject::connect(reply,&QNetworkReply::readyRead,reply,[reply,limit] {
            if (reply->bytesAvailable()>limit) reply->abort();
        });
        auto *poll=new QTimer(reply);
        QObject::connect(poll,&QTimer::timeout,reply,[task,reply] {
            if ((task->cancelled || task->port!=Media::currentCloudProxyPort()) && !reply->isFinished())
                reply->abort();
        });
        poll->start(15);
        QTimer::singleShot(12000,reply,[reply] { if (!reply->isFinished()) reply->abort(); });
        QObject::connect(reply,&QNetworkReply::finished,reply,[task,reply,limit] {
            const int status=reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            if (!task->cancelled && reply->error()==QNetworkReply::NoError &&
                status==200 && reply->bytesAvailable()<=limit) {
                task->data=reply->readAll();
                task->finalUrl=reply->url();
                task->retryable=task->data.isEmpty();
            } else if (!task->cancelled) {
                const auto error=reply->error();
                const bool transient=error==QNetworkReply::TemporaryNetworkFailureError ||
                    error==QNetworkReply::TimeoutError || error==QNetworkReply::RemoteHostClosedError;
                task->retryable=status==408 || status==500 || status==502 || status==503 || status==504 ||
                    ((status==0 || status==200) && transient);
                if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING"))
                    qInfo()<<"hls request failed"<<status<<int(error);
            }
            task->finished.release();
            reply->deleteLater();
        });
    },Qt::QueuedConnection);
    return task;
}

HlsStream::HlsStream(HlsNetwork &net,const std::atomic_bool &stop,
                     const std::atomic_bool *seek)
    : network(net),cancel(stop),seeking(seek) {}

HlsStream::~HlsStream() { discard(); }
void HlsStream::discard() {
    if (pending) pending->cancelled=true;
    pending.reset();
    pendingIndex=-1;
}

QByteArray HlsStream::fetch(const QUrl &url,int limit,HlsNetwork::Request task,QUrl *finalUrl) {
    for (int attempt=0;attempt<2 && !interrupted();++attempt) {
        if (!task) task=network.get(url,limit);
        while (!task->finished.tryAcquire(1,10)) {
            if (interrupted()) { task->cancelled=true; return {}; }
        }
        if (interrupted()) return {};
        if (!task->data.isEmpty()) {
            if (finalUrl) *finalUrl=task->finalUrl;
            return task->data;
        }
        const bool rerouted=task->port!=Media::currentCloudProxyPort();
        if (attempt || (!rerouted && !task->retryable)) return {};
        // Back off only the decoder worker. Stop and seek remain interruptible.
        if (!rerouted)
            for (int i=0;i<10 && !interrupted();++i) QThread::msleep(10);
        task.reset();
    }
    if (task) task->cancelled=true;
    return {};
}

HlsStream::Result HlsStream::open(QUrl url) {
    QElapsedTimer clock;
    clock.start();
    // Audio VOD with one initialization section. Leave live, encrypted,
    // discontinuous and byte-range playlists to the standard demuxer.
    for (int depth=0;depth<2;++depth) {
        QUrl base;
        const auto body=fetch(url,manifestLimit,{},&base);
        if (body.isEmpty()) return Result::Failed;
        if (!body.startsWith("#EXTM3U")) return Result::Unsupported;
        QUrl variant;
        qint64 best=-1,bandwidth=-1,durationUs=0;
        bool ended=false;
        for (const auto &raw : body.split('\n')) {
            const auto line=raw.trimmed();
            if (line.isEmpty()) continue;
            if (line.startsWith("#EXT-X-STREAM-INF:")) {
                static const QRegularExpression bw(QStringLiteral("(?:[:,])BANDWIDTH=([0-9]+)"));
                bandwidth=bw.match(QString::fromUtf8(line)).captured(1).toLongLong();
            } else if (line.startsWith("#EXT-X-MAP:")) {
                if (!map.isEmpty() || !parts.isEmpty() || line.contains("BYTERANGE=")) return Result::Unsupported;
                const auto uri=line.indexOf("URI=\"");
                const auto end=line.indexOf('"',uri+5);
                if (uri<0 || end<=uri+5) return Result::Unsupported;
                map=base.resolved(QUrl::fromEncoded(line.mid(uri+5,end-uri-5)));
                if (!allowed(map)) return Result::Failed;
            } else if (line.startsWith("#EXTINF:")) {
                const auto seconds=line.mid(8).split(',').first().toDouble();
                if (!std::isfinite(seconds) || seconds<0.000001 || seconds>120) return Result::Unsupported;
                durationUs=qRound64(seconds*1000000);
            } else if (line=="#EXT-X-ENDLIST") {
                ended=true;
            } else if (line.startsWith("#EXT-X-KEY:") || line.startsWith("#EXT-X-BYTERANGE:") ||
                       line=="#EXT-X-DISCONTINUITY" || line=="#EXT-X-GAP") {
                return Result::Unsupported;
            } else if (!line.startsWith('#')) {
                auto entry=base.resolved(QUrl::fromEncoded(line));
                if (!allowed(entry)) return Result::Failed;
                if (bandwidth>=0) {
                    if (bandwidth>best) { best=bandwidth; variant=entry; }
                    bandwidth=-1;
                } else {
                    if (!durationUs || parts.size()>=20000) return Result::Unsupported;
                    parts.append({entry,lengthUs});
                    lengthUs+=durationUs;
                    durationUs=0;
                }
            }
        }
        if (!variant.isEmpty() && parts.isEmpty() && map.isEmpty()) { url=variant; continue; }
        if (!ended || parts.isEmpty() || durationUs) return Result::Unsupported;
        if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING"))
            qInfo()<<"hls playlist ms"<<clock.elapsed()<<"segments"<<count()<<"map"<<!map.isEmpty();
        return Result::Ready;
    }
    return Result::Unsupported;
}

int HlsStream::locate(qint64 ms) const {
    const auto it=std::upper_bound(parts.cbegin(),parts.cend(),ms*1000,
        [](qint64 time,const Part &part) { return time<part.start; });
    return std::max(0,int(it-parts.cbegin())-1);
}

QByteArray HlsStream::segment(int index,bool readAhead) {
    if (interrupted() || index<0 || index>=count()) return {};
    QElapsedTimer clock;
    clock.start();
    const auto *hit=cache.object(index);
    if (pendingIndex!=index+1 && (hit || pendingIndex!=index)) discard();
    QByteArray data;
    if (hit) data=*hit;
    else if (pendingIndex==index+1) {
        // Repair the current segment independently. Its successor can
        // already be downloading or waiting for the decoder to consume it.
        data=rawSegment(index);
        if (data.isEmpty()) return {};
    }
    else {
        const auto &url=parts.at(index).url;
        if (!pending) pending=network.get(url,segmentLimit);
        if (init.isEmpty() && !map.isEmpty()) {
            init=fetch(map,manifestLimit);
            if (init.isEmpty()) { discard(); return {}; }
        }
        pendingIndex=-1;
        data=fetch(url,segmentLimit,std::move(pending));
        if (data.isEmpty()) return {};
        cache.insert(index,new QByteArray(data),data.size());
    }
    if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING"))
        qInfo()<<"hls segment ms"<<clock.elapsed()<<"index"<<index<<"cached"<<bool(hit);
    if (readAhead) prefetchAfter(index);
    return init.isEmpty() ? data : init+data;
}

QByteArray HlsStream::initialization() {
    if (map.isEmpty()) return {};
    if (init.isEmpty() && !interrupted()) init=fetch(map,manifestLimit);
    return interrupted() ? QByteArray{} : init;
}

QByteArray HlsStream::rawSegment(int index) {
    if (interrupted() || index<0 || index>=count()) return {};
    if (const auto *hit=cache.object(index)) return *hit;
    auto data=fetch(parts.at(index).url,segmentLimit);
    if (data.isEmpty()) return {};
    cache.insert(index,new QByteArray(data),data.size());
    return data;
}

void HlsStream::prefetchAfter(int index) {
    if (!pending && index>=0 && index+1<count() && !cache.contains(index+1) && !interrupted()) {
        pendingIndex=index+1;
        pending=network.get(parts.at(pendingIndex).url,segmentLimit,true);
    }
}
