#include "waveform.h"
#include "player.h"
#include <QBuffer>
#include <QImageReader>
#include <QJsonArray>
#include <QJsonObject>
#include <QNetworkReply>
#include <QtConcurrentRun>
#include <cmath>

namespace {
constexpr int maxBytes=1024*1024;
constexpr int maxSamples=8192;

QList<int> pngSamples(const QByteArray &bytes) {
    QBuffer buffer;
    buffer.setData(bytes);
    buffer.open(QIODevice::ReadOnly);
    QImageReader reader(&buffer,"PNG");
    const auto size=reader.size();
    if (size.width()<2 || size.width()>maxSamples || size.height()<2 || size.height()>512) return {};
    auto img=reader.read().convertToFormat(QImage::Format_ARGB32);
    if (img.isNull()) return {};
    QList<int> samples(img.width(),0);
    int edges=0;
    for (int y=0;y<img.height();++y) {
        const auto *pixels=reinterpret_cast<const QRgb *>(img.constScanLine(y));
        for (int x=0;x<img.width();++x) {
            const int a=qAlpha(pixels[x]);
            if (y==0 || y==img.height()-1) edges+=a;
            samples[x]+=a;
        }
    }
    const bool inverse=edges>img.width()*255;
    for (int &s : samples) s=(inverse ? img.height()*255-s : s)/img.height();
    return samples;
}
QList<int> jsonSamples(const QByteArray &bytes) {
    auto root=QJsonDocument::fromJson(bytes).object();
    const auto height=root.value("height").toInt();
    const auto samples=root.value("samples").toArray();
    if (height<=0 || samples.size()<2 || samples.size()>maxSamples) return {};
    QList<int> values;
    for (const auto &sample : samples) {
        const auto n=sample.toInt(-1);
        if (n<0) return {};
        values.append(int(255LL*std::min(n,height)/height));
    }
    return values;
}
}

bool Waveform::validUrl(const QUrl &url) {
    return !cloudAsset(url.toString()).isEmpty() && url.isValid() && !url.hasQuery() &&
        !url.hasFragment() && (url.path().endsWith(".json") || url.path().endsWith(".png"));
}

QVariantList Waveform::decode(const QByteArray &bytes,bool png) {
    if (bytes.size()>maxBytes) return {};
    const auto samples=png ? pngSamples(bytes) : jsonSamples(bytes);
    const int count=std::min<int>(144,samples.size());
    if (!count) return {};
    QList<double> levels;
    for (int i=0;i<count;++i) {
        const int from=i*samples.size()/count,to=(i+1)*samples.size()/count;
        double energy=0;
        for (int j=from;j<to;++j) energy+=samples.at(j)*samples.at(j);
        levels.append(std::sqrt(energy/(to-from)));
    }
    auto sorted=levels;
    std::sort(sorted.begin(),sorted.end());
    if (sorted.last()<=0) return {};
    const auto quiet=sorted.at(qRound(.15*(count-1)));
    const auto peak=std::max(32.,sorted.at(qRound(.98*(count-1))));
    const auto floor=std::max(0.,quiet-std::max(10.,(peak-quiet)*.35));
    const auto span=std::max(28.,peak-floor);
    const auto contrast=.84*quiet/peak;
    QVariantList result;
    for (const auto value : std::as_const(levels))
        result.append(qBound(0.,(1-contrast)*value/peak+contrast*(value-floor)/span,1.));
    return result;
}

void Player::updateWaveform() {
    const auto &track=state.current;
    const auto key=!inBackground && state.prefs.value("progressBarStyle")=="waveform" && online() &&
        track.valid() && !track.local() ? track.key() : QString();
    if (key==peakKey) return;
    const auto generation=++peakSerial;
    if (peakRequest) peakRequest->abort();
    peakKey=key;
    peaks.clear();
    if (auto *cached=waveforms.object(key)) peaks=*cached;
    loadingPeaks=!key.isEmpty() && peaks.isEmpty();
    emit waveformChanged();
    if (!loadingPeaks) return;
    readPeaks(QUrl(track.waveform),generation,true);
}

void Player::finishPeaks(QVariantList result) {
    loadingPeaks=false;
    peaks=std::move(result);
    if (!peaks.isEmpty()) waveforms.insert(peakKey,new QVariantList(peaks));
    emit waveformChanged();
}

void Player::refreshPeakUrl(int generation) {
    if (generation!=peakSerial) return;
    cloud.waveform(state.current,[this,generation](QUrl url,QString error) {
        if (generation!=peakSerial) return;
        if (error.isEmpty() && url.toString()!=state.current.waveform)
            readPeaks(url,generation,false);
        else finishPeaks();
    });
}

void Player::readPeaks(QUrl url,int generation,bool fallback) {
    if (generation!=peakSerial) return;
    if (!Waveform::validUrl(url)) {
        if (fallback) refreshPeakUrl(generation);
        else finishPeaks();
        return;
    }
    QNetworkRequest req(url);
    req.setTransferTimeout(8000);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::ManualRedirectPolicy);
    auto *reply=artwork.get(req);
    peakRequest=reply;
    connect(reply,&QNetworkReply::readyRead,reply,[reply] {
        if (reply->bytesAvailable()>maxBytes) reply->abort();
    });
    connect(reply,&QNetworkReply::finished,this,[this,generation,reply,url,fallback] {
        reply->deleteLater();
        if (generation!=peakSerial) return;
        if (reply->error()!=QNetworkReply::NoError || reply->bytesAvailable()>maxBytes ||
            reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt()!=200) {
            if (fallback) refreshPeakUrl(generation);
            else finishPeaks();
            return;
        }
        auto *job=new QFutureWatcher<QVariantList>(this);
        connect(job,&QFutureWatcher<QVariantList>::finished,this,[this,job,generation,fallback] {
            job->deleteLater();
            if (generation!=peakSerial) return;
            const auto result=job->isCanceled() ? QVariantList{} : job->result();
            if (result.isEmpty() && fallback) refreshPeakUrl(generation);
            else finishPeaks(result);
        });
        job->setFuture(QtConcurrent::run(Waveform::decode,reply->readAll(),url.path().endsWith(".png")));
    });
}
