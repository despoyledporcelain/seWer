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

HlsNetwork::Request HlsNetwork::get(const QUrl &url,quint16 port,int limit,bool background) {
    auto task=std::make_shared<Transfer>();
    QMetaObject::invokeMethod(manager,[net=manager,task,url,port,limit,background] {
        if (task->cancelled || !allowed(url)) { task->finished.release(); return; }
        const auto proxy=port ? QNetworkProxy(QNetworkProxy::HttpProxy,"127.0.0.1",port)
                              : QNetworkProxy(QNetworkProxy::NoProxy);
        if (net->proxy()!=proxy) net->setProxy(proxy);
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
            if (task->cancelled && !reply->isFinished()) reply->abort();
        });
        poll->start(15);
        QTimer::singleShot(12000,reply,[reply] { if (!reply->isFinished()) reply->abort(); });
        QObject::connect(reply,&QNetworkReply::finished,reply,[task,reply,limit] {
            const int status=reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
            if (!task->cancelled && reply->error()==QNetworkReply::NoError &&
                status==200 && reply->bytesAvailable()<=limit) {
                task->finalUrl=reply->url();
                task->data=reply->readAll();
            } else if (!task->cancelled && qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING")) {
                qInfo()<<"hls request failed"<<status<<int(reply->error());
            }
            task->finished.release();
            reply->deleteLater();
        });
    },Qt::QueuedConnection);
    return task;
}

HlsStream::HlsStream(HlsNetwork &net,quint16 proxy,const std::atomic_bool &stop,
                     const std::atomic_bool *seek)
    : network(net),port(proxy),cancel(stop),seeking(seek) {}

HlsStream::~HlsStream() { discard(); }
void HlsStream::discard() {
    if (pending) pending->cancelled=true;
    pending.reset();
    pendingIndex=-1;
}

QByteArray HlsStream::wait(const HlsNetwork::Request &task) {
    while (!interrupted()) {
        if (task->finished.tryAcquire(1,10)) return task->data;
    }
    task->cancelled=true;
    return {};
}

HlsStream::Result HlsStream::open(QUrl url) {
    QElapsedTimer clock;
    clock.start();
    // Audio VOD with one initialization section. Leave live, encrypted,
    // discontinuous and byte-range playlists to the standard demuxer.
    for (int depth=0;depth<2;++depth) {
        auto request=network.get(url,port,manifestLimit);
        const auto body=wait(request);
        if (body.isEmpty()) return Result::Failed;
        if (!body.startsWith("#EXTM3U")) return Result::Unsupported;
        const auto base=request->finalUrl;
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

QByteArray HlsStream::segment(int index) {
    if (interrupted() || index<0 || index>=count()) return {};
    QElapsedTimer clock;
    clock.start();
    if (pendingIndex!=index) discard();
    const auto *hit=cache.object(index);
    QByteArray data;
    if (hit) data=*hit;
    else {
        if (!pending) pending=network.get(parts.at(index).url,port,segmentLimit);
        if (init.isEmpty() && !map.isEmpty()) {
            init=wait(network.get(map,port,manifestLimit));
            if (init.isEmpty()) { discard(); return {}; }
        }
        const bool prefetched=pendingIndex==index;
        data=wait(pending);
        discard();
        if (data.isEmpty() && prefetched && !interrupted())
            data=wait(network.get(parts.at(index).url,port,segmentLimit));
        if (data.isEmpty()) return {};
        cache.insert(index,new QByteArray(data),data.size());
    }
    if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING"))
        qInfo()<<"hls segment ms"<<clock.elapsed()<<"index"<<index<<"cached"<<bool(hit);
    if (index+1<count() && !cache.contains(index+1) && !interrupted()) {
        pendingIndex=index+1;
        pending=network.get(parts.at(pendingIndex).url,port,segmentLimit,true);
    }
    return init.isEmpty() ? data : init+data;
}
