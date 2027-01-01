#include "media.h"
#include "hls.h"
#include <QCryptographicHash>
#include <QDateTime>
#include <QDir>
#include <QFileInfo>
#include <QSaveFile>
#include <QSet>
#include <QJsonDocument>
#include <cmath>
#include <deque>
#include <cstring>

extern "C" {
#include <libavcodec/avcodec.h>
#include <libavformat/avformat.h>
#include <libswresample/swresample.h>
}

namespace {
std::atomic<quint16> cloudProxyPort{0};
struct Container {
    AVFormatContext *fmt = avformat_alloc_context();
    AVIOContext *io=nullptr;
    QByteArray bytes;
    int offset=0;
    const std::atomic_bool *cancel=nullptr, *seeking=nullptr;
    bool interruptedRead=false;
    ~Container() { close(); }
    void close() {
        avformat_close_input(&fmt);
        if (io) {
            av_freep(&io->buffer);
            avio_context_free(&io);
        }
    }

    int loadSegment(QByteArray data) {
        if (data.isEmpty()) return AVERROR(EIO);
        close();
        fmt=avformat_alloc_context();
        if (!fmt) return AVERROR(ENOMEM);
        bytes=std::move(data);
        offset=0;
        constexpr int chunk=32768;
        auto *buffer=static_cast<uint8_t *>(av_malloc(chunk));
        if (!buffer) return AVERROR(ENOMEM);
        io=avio_alloc_context(buffer,chunk,0,this,[](void *ctx,uint8_t *dst,int size) {
            auto &self=*static_cast<Container *>(ctx);
            const int n=std::min(size,int(self.bytes.size())-self.offset);
            if (n<=0) return AVERROR_EOF;
            std::memcpy(dst,self.bytes.constData()+self.offset,n);
            self.offset+=n;
            return n;
        },nullptr,nullptr);
        if (!io) { av_free(buffer); return AVERROR(ENOMEM); }
        fmt->pb=io;
        fmt->flags|=AVFMT_FLAG_CUSTOM_IO;
        AVDictionary *opts=nullptr;
        av_dict_set(&opts,"format_whitelist","mov,mp4,m4a,3gp,3g2,mj2,aac,mpegts,mp3",0);
        av_dict_set(&opts,"protocol_whitelist","",0);
        av_dict_set(&opts,"analyzeduration","200000",0);
        av_dict_set(&opts,"probesize","65536",0);
        int rc=avformat_open_input(&fmt,nullptr,nullptr,&opts);
        av_dict_free(&opts);
        if (rc<0) return rc;
        rc=avformat_find_stream_info(fmt,nullptr);
        if (rc<0) return rc;
        return av_find_best_stream(fmt,AVMEDIA_TYPE_AUDIO,-1,-1,nullptr,0);
    }
    int load(const QUrl &url, const std::atomic_bool *stop=nullptr, const std::atomic_bool *seek=nullptr) {
        if (!fmt) return AVERROR(ENOMEM);
        cancel=stop;
        seeking=seek;
        if (cancel) fmt->interrupt_callback = {[](void *opaque) {
            auto &input=*static_cast<Container *>(opaque);
            if (input.cancel->load()) return 1;
            if (!input.seeking || !input.seeking->load()) return 0;
            input.interruptedRead=true;
            return 1;
        }, this};
        AVDictionary *opts = nullptr;
        const bool local = url.isLocalFile();
        const char *remoteProtocols = "https,tls,tcp,crypto";
#ifdef SEWER_LOOPBACK_BENCH
        if (url.scheme()=="http" && url.host()=="127.0.0.1")
            remoteProtocols = "http,tcp";
        else
#endif
        if (!local && !Media::validPlaybackUrl(url)) return AVERROR(EACCES);
        const QByteArray src = local ? url.toLocalFile().toUtf8() : url.toEncoded();
        const auto port=local ? 0 : cloudProxyPort.load();
        // FFmpeg opens an HTTPS CONNECT tunnel through its separate httpproxy protocol.
        av_dict_set(&opts, "protocol_whitelist", local ? "file" :
                    port ? "https,tls,tcp,crypto,httpproxy" : remoteProtocols, 0);
        av_dict_set(&opts, "format_whitelist", local ? "mp3,flac,ogg,wav,mov,mp4,m4a,3gp,3g2,mj2,aac,asf" :
                                                    "hls,mp3,flac,ogg,wav,mov,mp4,m4a,3gp,3g2,mj2,aac,mpegts", 0);
        if (port) {
            const auto proxy=QByteArray("http://127.0.0.1:")+QByteArray::number(port);
            av_dict_set(&opts,"http_proxy",proxy.constData(),0);
        }
        if (!local) {
            // Audio only. Avoid probing several seconds of remote HLS segments.
            av_dict_set(&opts, "analyzeduration", "350000", 0);
            av_dict_set(&opts, "probesize", "65536", 0);
            av_dict_set(&opts, "http_persistent", "1", 0);
        }
        av_dict_set(&opts, "rw_timeout", "12000000", 0);
        av_dict_set(&opts, "tls_verify", "1", 0);
        av_dict_set(&opts, "threads", "1", 0);
        int rc = avformat_open_input(&fmt, src.constData(), nullptr, &opts);
        av_dict_free(&opts);
        if (rc < 0) return rc;
        if (!local && length()>0) {
            const auto audio=av_find_best_stream(fmt, AVMEDIA_TYPE_AUDIO, -1, -1, nullptr, 0);
            if (audio>=0) {
                const auto *stream=fmt->streams[audio];
                const auto *codec=stream->codecpar;
                if (codec->codec_id==AV_CODEC_ID_AAC && codec->extradata_size>0 &&
                    codec->sample_rate>0 && codec->ch_layout.nb_channels>0 &&
                    stream->time_base.num>0 && stream->time_base.den>0)
                    return audio;
            }
        }
        rc = avformat_find_stream_info(fmt, nullptr);
        if (rc < 0) return rc;
        return av_find_best_stream(fmt, AVMEDIA_TYPE_AUDIO, -1, -1, nullptr, 0);
    }
    qint64 length() const { return fmt && fmt->duration > 0 ? fmt->duration / 1000 : 0; }
};

QString cacheKey(const QFileInfo &info) {
    auto signature = info.absoluteFilePath().toUtf8() + '\0' + QByteArray::number(info.size())
        + ':' + QByteArray::number(info.lastModified().toMSecsSinceEpoch());
    return QString::fromLatin1(QCryptographicHash::hash(signature, QCryptographicHash::Sha256).toHex());
}

QString cover(AVFormatContext *format, const QFileInfo &info, const QString &cache) {
    for (unsigned i = 0; !cache.isEmpty() && i < format->nb_streams; ++i) {
        const auto *s = format->streams[i];
        if (!(s->disposition & AV_DISPOSITION_ATTACHED_PIC)) continue;
        const auto &pic = s->attached_pic;
        if (pic.size <= 0 || pic.size > 12 * 1024 * 1024) continue;
        const auto dest = cache + "/" + cacheKey(info) + ".jpg";
        if (!QFile::exists(dest)) {
            auto image = QImage::fromData(pic.data, pic.size);
            if (image.isNull()) continue;
            if (image.width() > 900 || image.height() > 900)
                image = image.scaled(900, 900, Qt::KeepAspectRatio, Qt::SmoothTransformation);
            QSaveFile out(dest);
            if (!out.open(QIODevice::WriteOnly) || !image.save(&out, "JPEG", 90) || !out.commit()) continue;
        }
        return QUrl::fromLocalFile(dest).toString();
    }
    for (const QString &name : {info.completeBaseName() + ".jpg", info.completeBaseName() + ".png",
                                QString("cover.jpg"), QString("folder.jpg"), QString("cover.png")}) {
        auto file = info.dir().filePath(name);
        if (QFileInfo(file).isFile()) return QUrl::fromLocalFile(file).toString();
    }
    return {};
}
}

void Media::setCloudProxyPort(quint16 port) { cloudProxyPort.store(port); }
quint16 Media::currentCloudProxyPort() { return cloudProxyPort.load(); }

bool Media::validPlaybackUrl(const QUrl &url) {
    const auto host=url.host();
    return url.isValid() && url.scheme()=="https" && url.userInfo().isEmpty() && url.port()==-1 &&
           (host.endsWith(".sndcdn.com") || host=="playback.media-streaming.soundcloud.cloud");
}

bool Media::supported(const QString &path) {
    static const QSet<QString> formats{"mp3","flac","ogg","wav","m4a","aac","opus","wma"};
    return formats.contains(QFileInfo(path).suffix().toLower());
}

Track Media::probe(const QString &path, const QString &cache) {
    QFileInfo info(path);
    Container input;
    const auto index = input.load(QUrl::fromLocalFile(info.absoluteFilePath()));
    if (index < 0) return {};
    auto tag = [&](const char *name) {
        auto *e = av_dict_get(input.fmt->metadata, name, nullptr, 0);
        if (!e) e = av_dict_get(input.fmt->streams[index]->metadata, name, nullptr, 0);
        return e ? QString::fromUtf8(e->value).trimmed() : QString();
    };
    Track t;
    t.path = info.absoluteFilePath();
    t.id = cacheKey(info).left(16);
    t.title = tag("title");
    t.artist = tag("artist");
    t.genre = tag("genre");
    auto stem = info.completeBaseName();
    auto split = stem.indexOf(" - ");
    if (t.title.isEmpty()) t.title = split > 0 ? stem.mid(split + 3).trimmed() : stem;
    if (t.artist.isEmpty() && split > 0) t.artist = stem.left(split).trimmed();
    t.duration = input.length();
    t.art = cover(input.fmt, info, cache);
    return t;
}

ScanResult Media::scan(const QString &folder, const QString &cache, int minimum,
                       const Cancel &cancel, const QStringList &extra, std::function<void(Tracks)> preview) {
    ScanResult result;
    result.readable = folder.isEmpty() || (QFileInfo(folder).isDir() && QFileInfo(folder).isReadable());
    if (!result.readable && extra.isEmpty()) return result;
    QDir().mkpath(cache);
    QFile file(cache + "/index.json");
    QVariantMap saved, next;
    if (file.open(QFile::ReadOnly)) saved = QJsonDocument::fromJson(file.readAll()).toVariant().toMap();
    file.close();
    // The metadata index is unordered. Store only its visible keys in scan
    // order so the first frame can use it without walking the directory tree.
    const auto source=QString::fromLatin1(QCryptographicHash::hash(
        QJsonDocument::fromVariant(QVariantList{folder,minimum,extra}).toJson(QJsonDocument::Compact),
        QCryptographicHash::Sha256).toHex());
    if (result.readable && preview && saved.value("_source").toString()==source) {
        Tracks cached;
        const auto order=saved.value("_order").toStringList();
        for (const auto &key : order) {
            if (cancel->load()) return {};
            auto track=Track::fromMap(saved.value(key).toMap());
            if (track.local() && track.valid()) cached.append(std::move(track));
        }
        if (!cached.isEmpty()) preview(std::move(cached));
    }
    QStringList order;
    QSet<QString> seen;
    auto visit = [&](const QFileInfo &info, bool explicitFile) {
        if (!supported(info.fileName()) || !info.isFile() || info.isSymLink()) return;
        const auto path = info.absoluteFilePath().toCaseFolded();
        if (seen.contains(path)) return;
        seen.insert(path);
        auto key = cacheKey(info);
        auto track = Track::fromMap(saved.value(key).toMap());
        if (!track.valid() || track.path != info.absoluteFilePath() ||
            (!track.art.isEmpty() && !QFile::exists(QUrl(track.art).toLocalFile())))
            track = probe(info.absoluteFilePath(), cache);
        if (track.valid()) next.insert(key, track.snapshot());
        if (track.valid() && (explicitFile || track.duration >= minimum * 1000LL)) {
            order.append(key);
            result.tracks << track;
        }
        else ++result.skipped;
    };
    for (const auto &path : extra) {
        if (cancel->load()) return {};
        visit(QFileInfo(path), true);
    }
    // Explicit files can live on another drive. Keep the last complete
    // directory index intact until the configured folder is available again.
    if (!result.readable) return result;
    QStringList folders;
    if (!folder.isEmpty()) folders << folder;
    while (!folders.isEmpty()) {
        QDir dir(folders.takeLast());
        const auto entries = dir.entryInfoList(QDir::Dirs | QDir::Files | QDir::NoDotAndDotDot |
                                              QDir::NoSymLinks, QDir::Name | QDir::IgnoreCase);
        for (const auto &info : entries) {
            if (cancel->load()) return {};
            if (info.isJunction() || info.isSymLink()) continue;
            if (info.isDir()) folders << info.absoluteFilePath();
            else visit(info, false);
        }
    }
    if (!cancel->load()) {
        next.insert("_source",source);
        next.insert("_order",order);
        QSaveFile index(file.fileName());
        if (index.open(QFile::WriteOnly)) {
            index.write(QJsonDocument::fromVariant(next).toJson(QJsonDocument::Compact));
            index.commit();
        }
    }
    return result;
}

Media::CoverPalette Media::coverPalette(const QImage &image) {
    if (image.isNull()) return {};
    auto small = image.scaled(32, 32, Qt::IgnoreAspectRatio, Qt::SmoothTransformation);
    struct Bucket {
        int count=0, red=0, green=0, blue=0, score=0;
        QColor color() const {
            double scale=std::max(1.0/count,270.0/(red+green+blue));
            return QColor(qMin(255,qRound(red*scale)),qMin(255,qRound(green*scale)),qMin(255,qRound(blue*scale)));
        }
    };
    struct Pass { int sat, lo, hi, count; };
    for (const auto &p : {Pass{28,38,222,3},Pass{14,22,235,2},Pass{6,12,244,1},Pass{0,18,245,1}}) {
        Bucket buckets[512] = {};
        for (int y=0; y<32; ++y) for (int x=0; x<32; ++x) {
            auto pixel = small.pixel(x,y);
            int r=qRed(pixel), g=qGreen(pixel), b=qBlue(pixel);
            int sat=std::max({r,g,b})-std::min({r,g,b}), lum=(r+g+b)/3;
            if (lum<p.lo || lum>p.hi || sat<p.sat || qAlpha(pixel)<128) continue;
            auto &a=buckets[p.sat ? ((r>>5)<<6) | ((g>>5)<<3) | (b>>5) : 0];
            a.red+=r; a.green+=g; a.blue+=b; ++a.count; a.score+=sat;
        }
        const auto &b=*std::max_element(std::begin(buckets), std::end(buckets),
                                         [](auto &a, auto &b){return a.score<b.score;});
        if (b.count<p.count) continue;
        CoverPalette palette{b.color(),{},{}};
        const auto zones=small.scaled(3,3,Qt::IgnoreAspectRatio,Qt::SmoothTransformation);
        for (int y=0;y<3;++y)
            for (int x=0;x<3;++x) palette.lights.append(zones.pixelColor(x,y));
        // Prefer a distinct hue from the same sample. Ignore isolated pixels
        // and near-duplicates created by compression or shading.
        if (p.sat && palette.accent.hsvSaturationF() > .1) {
            double best=0;
            for (const auto &other : buckets) {
                if (other.count<4 || other.score<b.score*.035) continue;
                const QColor color=other.color();
                if (color.hsvSaturationF()<.14) continue;
                const int delta=std::abs(color.hsvHue()-palette.accent.hsvHue());
                const int distance=std::min(delta,360-delta);
                if (distance<28) continue;
                const double score=other.score*std::min(distance,90);
                if (score>best) {
                    best=score;
                    palette.secondary=color;
                }
            }
        }
        return palette;
    }
    return {};
}

struct Media::Private {
    Cancel cancel;
    Container file;
    HlsNetwork *network=nullptr;
    std::unique_ptr<HlsNetwork> standalone;
    std::unique_ptr<HlsStream> hls;
    bool readAhead=true;
    const std::atomic_bool *seeking=nullptr;
    int part=-1;
    bool partHasAudio=false, partRetried=false;
    qint64 dropFrames=0;
    AVCodecContext *codec = nullptr;
    AVPacket *packet = av_packet_alloc();
    AVFrame *frame = av_frame_alloc();
    SwrContext *swr = nullptr;
    int index = -1;
    qint64 skipUntil = 0;
    bool draining = false;
    // Keep references to encoded audio only. The demuxer stays at the end of
    // this contiguous window while the decoder replays earlier packets.
    struct FreePacket { void operator()(AVPacket *p) const { av_packet_free(&p); } };
    struct Entry { qint64 ms; std::unique_ptr<AVPacket,FreePacket> data; };
    std::deque<Entry> history;
    size_t cursor=0;
    qint64 bytes=0;
    void clearHistory() { history.clear(); bytes=0; cursor=0; }
    int loadPart(int number,bool retry=false) {
        if (retry) hls->invalidateSegment(number);
        const auto data=hls->segment(number,readAhead);
        if (data.isEmpty()) return AVERROR(EIO);
        const int stream=file.loadSegment(data);
        // A CDN can return HTTP 200 with a malformed media fragment. Retry
        // just that fragment once, never an HTTP refusal or a played prefix.
        if (!retry && (stream==AVERROR_INVALIDDATA || stream==AVERROR_EOF))
            return loadPart(number,true);
        if (stream<0) return stream;
        const auto *s=file.fmt->streams[stream];
        if (codec && (codec->codec_id!=s->codecpar->codec_id ||
                      codec->sample_rate!=s->codecpar->sample_rate ||
                      codec->ch_layout.nb_channels!=s->codecpar->ch_layout.nb_channels))
            return AVERROR_INVALIDDATA;
        part=number;
        partHasAudio=false;
        partRetried=retry;
        index=stream;
        return 0;
    }
    int positionHls(qint64 at) {
        const int number=hls->locate(at);
        const int ret=loadPart(number);
        if (ret<0) return ret;
        // Segment timestamps may restart, or include a nonzero transport offset.
        // Discard only the samples preceding the requested time in this part.
        dropFrames=av_rescale(std::max<qint64>(0,at*1000-hls->startUs(number)),rate,1000000);
        return 0;
    }
    int readPacket() {
        if (hls) {
            for (;;) {
                if (hls->interrupted()) return AVERROR_EXIT;
                const int code=av_read_frame(file.fmt,packet);
                if (code>=0 && packet->stream_index==index) partHasAudio=true;
                // fMP4 init data alone can look like a valid stream to the
                // demuxer. Do not silently skip a whole segment on empty EOF.
                if (!partHasAudio && (code==AVERROR_EOF || code==AVERROR_INVALIDDATA)) {
                    if (partRetried) return AVERROR_INVALIDDATA;
                    const int ret=loadPart(part,true);
                    if (ret<0) return ret;
                    continue;
                }
                if (code!=AVERROR_EOF || part+1>=hls->count()) return code;
                // Preserve decoder overlap and resampler state at contiguous boundaries.
                const int ret=loadPart(part+1);
                if (ret<0) return ret;
            }
        }
        if (cursor<history.size()) return av_packet_ref(packet,history[cursor++].data.get());
        const int ret=av_read_frame(file.fmt,packet);
        // A truncated progressive response can surface as EOF from the
        // demuxer. Preserve the I/O error so the player can resume the track.
        if (ret==AVERROR_EOF && file.fmt->pb && file.fmt->pb->error<0 &&
            file.fmt->pb->error!=AVERROR_EOF) return file.fmt->pb->error;
        if (ret<0 || packet->stream_index!=index) return ret;
        auto *stream=file.fmt->streams[index];
        const auto base=stream->start_time==AV_NOPTS_VALUE ? 0 : stream->start_time;
        if (packet->pts==AV_NOPTS_VALUE) { clearHistory(); return ret; }
        const auto ms=av_rescale_q(packet->pts-base,stream->time_base,{1,1000});
        if (!history.empty() && (ms<history.back().ms || ms-history.back().ms>1000)) clearHistory();
        auto *copy=av_packet_clone(packet);
        if (!copy) { clearHistory(); return ret; }
        history.push_back({ms,std::unique_ptr<AVPacket,FreePacket>(copy)});
        bytes+=copy->size;
        while (!history.empty() && (ms-history.front().ms>90000 || bytes>8*1024*1024 || history.size()>8192)) {
            bytes-=history.front().data->size;
            history.pop_front();
        }
        cursor=history.size();
        return ret;
    }
    QString error;
    ~Private() {
        av_frame_free(&frame);
        av_packet_free(&packet);
        swr_free(&swr);
        avcodec_free_context(&codec);
    }
    bool fail(int ret) {
        char buf[AV_ERROR_MAX_STRING_SIZE] = {};
        av_strerror(ret, buf, sizeof(buf));
        if (!cancel->load()) error = QString::fromUtf8(buf);
        return false;
    }
};

Media::Media(Cancel cancel,HlsNetwork *network,const std::atomic_bool *seeking)
    : d(std::make_unique<Private>()) {
    d->cancel=std::move(cancel);
    d->network=network;
    d->seeking=seeking;
}
Media::~Media() = default;
void Media::setReadAhead(bool enabled) {
    d->readAhead=enabled;
    if (enabled && d->hls) d->hls->prefetchAfter(d->part);
}
qint64 Media::duration() const { return d->hls ? d->hls->duration() : d->file.length(); }
QString Media::error() const { return d->error; }

bool Media::open(const QUrl &source, qint64 startMs) {
    if (!source.isLocalFile() && source.path().endsWith(".m3u8",Qt::CaseInsensitive) &&
        !qEnvironmentVariableIsSet("SEWER_LEGACY_HLS")) {
        if (!d->network) {
            d->standalone=std::make_unique<HlsNetwork>();
            d->network=d->standalone.get();
        }
        d->hls=std::make_unique<HlsStream>(*d->network,*d->cancel,d->seeking);
        const auto result=d->hls->open(source);
        if (result==HlsStream::Result::Failed) return d->fail(AVERROR(EIO));
        if (result==HlsStream::Result::Unsupported) d->hls.reset();
        else {
            const int ret=d->positionHls(startMs);
            if (ret<0) return d->fail(ret);
        }
    }
    if (!d->hls) d->index = d->file.load(source,d->cancel.get(),source.isLocalFile() ? nullptr : d->seeking);
    if (d->index < 0) return d->fail(d->index);
    const auto *stream = d->file.fmt->streams[d->index];
    const auto *decoder = avcodec_find_decoder(stream->codecpar->codec_id);
    if (!decoder) return d->fail(AVERROR_DECODER_NOT_FOUND);
    d->codec = avcodec_alloc_context3(decoder);
    if (!d->codec || !d->packet || !d->frame) return d->fail(AVERROR(ENOMEM));
    int ret = avcodec_parameters_to_context(d->codec, stream->codecpar);
    if (ret < 0) return d->fail(ret);
    d->codec->thread_count = 1;
    d->codec->pkt_timebase = stream->time_base;
    if ((ret = avcodec_open2(d->codec, decoder, nullptr)) < 0) return d->fail(ret);
    AVChannelLayout stereo = AV_CHANNEL_LAYOUT_STEREO;
    ret = swr_alloc_set_opts2(&d->swr, &stereo, AV_SAMPLE_FMT_FLT, rate, &d->codec->ch_layout,
                              d->codec->sample_fmt, d->codec->sample_rate, 0, nullptr);
    if (ret < 0 || (ret = swr_init(d->swr)) < 0) return d->fail(ret);
    return d->hls || startMs<=0 || seek(startMs);
}

bool Media::cached(qint64 startMs) const {
    if (d->hls) return d->hls->cached(startMs);
    const auto &h=d->history;
    return !d->file.interruptedRead && !h.empty() && startMs>=h.front().ms && startMs<=h.back().ms;
}

bool Media::seek(qint64 startMs) {
    // FFmpeg can retain an aborted AVIO error. Let the worker reopen at
    // the latest target instead of replaying an unusable input.
    if (!d->codec || d->cancel->load() || d->file.interruptedRead) return false;
    const auto &h=d->history;
    const bool replay=!d->hls && cached(startMs);
    if (d->hls) {
        int rc=d->positionHls(startMs);
        if (rc<0) return d->fail(rc);
    } else if (replay) {
        // Preroll restores codec overlap and the resampling filter.
        d->cursor=0;
        while (d->cursor+1<h.size() && h[d->cursor+1].ms<=startMs-150) ++d->cursor;
    } else {
        const auto *stream=d->file.fmt->streams[d->index];
        const auto base=stream->start_time==AV_NOPTS_VALUE ? 0 : stream->start_time;
        const auto pts=base+av_rescale_q(startMs,{1,1000},stream->time_base);
        const int ret=av_seek_frame(d->file.fmt,d->index,pts,AVSEEK_FLAG_BACKWARD);
        if (ret<0) return d->fail(ret);
        d->clearHistory();
    }
    if (!d->hls && qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING")) qInfo()<<"seek packet cache"<<replay;
    avcodec_flush_buffers(d->codec);
    swr_close(d->swr);
    const int ret=swr_init(d->swr);
    if (ret<0) return d->fail(ret);
    d->draining=false;
    d->skipUntil=d->hls ? 0 : startMs;
    d->error.clear();
    return true;
}

bool Media::next(std::vector<float> &samples) {
    samples.clear();
    while (!d->cancel->load() && !(d->seeking && d->seeking->load())) {
        int ret = avcodec_receive_frame(d->codec, d->frame);
        if (ret == AVERROR(EAGAIN)) {
            if (d->draining) return false;
            while (!d->cancel->load()) {
                if (d->seeking && d->seeking->load()) return false;
                ret = d->readPacket();
                if (ret == AVERROR_EOF) {
                    d->draining = true;
                    ret = avcodec_send_packet(d->codec, nullptr);
                    break;
                }
                if (ret < 0) return d->fail(ret);
                const bool audio = d->packet->stream_index == d->index;
                if (audio) ret = avcodec_send_packet(d->codec, d->packet);
                av_packet_unref(d->packet);
                if (audio) break;
            }
            if (ret < 0 && ret != AVERROR_EOF) return d->fail(ret);
            continue;
        }
        const bool end = ret == AVERROR_EOF;
        if (ret < 0 && !end) return d->fail(ret);
        auto *f = d->frame;
        const int in = end ? 0 : f->nb_samples;
        int capacity = swr_get_out_samples(d->swr, in);
        if (capacity < 0) return d->fail(capacity);
        samples.resize(size_t(capacity) * channels);
        auto *out = reinterpret_cast<uint8_t *>(samples.data());
        int count = swr_convert(d->swr, &out, capacity, end ? nullptr : f->extended_data, in);
        if (count < 0) return d->fail(count);
        samples.resize(size_t(count)*channels);
        if (end) return count > 0;
        if (d->dropFrames>0) {
            const auto drop=std::min<qint64>(d->dropFrames,count);
            d->dropFrames-=drop;
            samples.erase(samples.begin(),samples.begin()+drop*channels);
        } else if (d->skipUntil && f->best_effort_timestamp != AV_NOPTS_VALUE) {
            auto *s = d->file.fmt->streams[d->index];
            auto base = s->start_time == AV_NOPTS_VALUE ? 0 : s->start_time;
            qint64 at = av_rescale_q(f->best_effort_timestamp - base, s->time_base, {1,rate});
            auto drop = std::clamp<qint64>(d->skipUntil * rate / 1000 - at, 0, count);
            samples.erase(samples.begin(),samples.begin()+drop*channels);
        }
        av_frame_unref(f);
        if (!samples.empty()) { d->skipUntil = 0; return true; }
    }
    return false;
}
