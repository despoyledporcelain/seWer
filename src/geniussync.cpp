#include "lyrics.h"
#include "media.h"
#include "profile.h"
#include <QStandardPaths>
#include <QCryptographicHash>
#include <QFile>
#include <QFutureWatcher>
#include <QJsonArray>
#include <QJsonObject>
#include <QProcess>
#include <QDir>
#include <QtConcurrentRun>
#include <algorithm>

namespace {
constexpr int maxMs=20*60*1000;
constexpr int sampleRate=16000;
constexpr int bytesPerMs=sampleRate*sizeof(qint16)/1000;

// Decode off the playback thread, before speed, pitch, crossfade and effects.
// Only the mono waveform crosses the process boundary, never the signed URL.
QByteArray waveform(const QUrl &source,qint64 duration,const Media::Cancel &cancel) {
    if (!source.isLocalFile() && !Media::validPlaybackUrl(source)) return {};
    Media media(cancel);
    if (!media.open(source)) return {};
    static_assert(Media::rate==sampleRate*3 && Media::channels==2);
    QByteArray data;
    if (duration>0) data.reserve(duration*bytesPerMs);
    std::vector<float> samples;
    std::vector<qint16> mono;
    float sum=0;
    int count=0;
    while (!*cancel && media.next(samples)) {
        mono.clear();
        for (const float v : samples) {
            sum+=v;
            if (++count!=6) continue;
            mono.push_back(qint16(std::clamp(sum/6.f,-1.f,1.f)*32767.f));
            sum=0;
            count=0;
        }
        data.append(reinterpret_cast<const char *>(mono.data()),mono.size()*sizeof(qint16));
        if (data.size()>maxMs*bytesPerMs) return {};
    }
    const auto ms=data.size()/bytesPerMs;
    if (*cancel || !media.error().isEmpty() || ms<1000 ||
        (duration>0 && qAbs(ms-duration)>qMax<qint64>(3000,duration/20))) return {};
    return data;
}

struct SyncResult {
    QString lrc;
    QString error;
};

SyncResult align(const QString &home,const QUrl &source,qint64 duration,
              const QStringList &lines,const Media::Cancel &cancel) {
    const auto pcm=waveform(source,duration,cancel);
    if (pcm.isEmpty() || *cancel) return {{},"sync_audio"};
    QProcess worker;
    worker.setWorkingDirectory(home);
    worker.setStandardErrorFile(QProcess::nullDevice());
    worker.start(home+"/Scripts/python.exe",{"-I","-X","utf8",home+"/genius_sync.py"});
    if (!worker.waitForStarted(5000)) return {{},"sync_start"};
    worker.write(QJsonDocument(QJsonArray::fromStringList(lines)).toJson(QJsonDocument::Compact)+'\n');
    worker.write(pcm);
    worker.closeWriteChannel();
    QDeadlineTimer deadline(10*60*1000);
    while (worker.state()!=QProcess::NotRunning && !worker.waitForFinished(150)) {
        if (*cancel || deadline.hasExpired()) {
            worker.kill();
            worker.waitForFinished();
            return {{},"sync_timeout"};
        }
    }
    if (*cancel) return {};
    if (worker.exitStatus()!=QProcess::NormalExit || worker.exitCode()!=0) {
        qWarning() << "Genius Stable-ts exit code" << worker.exitCode();
        return {{},worker.exitCode()==2 ? "sync_match" : "sync_engine"};
    }
    return {QString::fromUtf8(worker.readAllStandardOutput()),{}};
}

QVariantList matchingLines(const QString &lrc,const QStringList &expected,qint64 duration) {
    if (lrc.isEmpty()) return {};
    auto rows=Lyrics::parse(lrc);
    if (rows.size()!=expected.size()) {
        qWarning() << "Genius row count mismatch" << rows.size() << expected.size();
        return {};
    }
    qint64 previous=-1;
    qsizetype skipped=0;
    for (qsizetype i=0;i<rows.size();++i) {
        const auto row=rows.at(i).toMap();
        const auto ms=row.value("time").toLongLong();
        if (row.value("text").toString()!=expected.at(i)) {
            qWarning() << "Genius text mismatch at row" << i;
            return {};
        }
        if (ms<0) {
            ++skipped;
            continue;
        }
        if (ms<=previous || ms>=maxMs || (duration>0 && ms>=duration)) {
            qWarning() << "Genius invalid timestamp at row" << i << ms << previous << duration;
            return {};
        }
        previous=ms;
    }
    qInfo() << "Genius timed lines" << rows.size()-skipped << "of" << rows.size();
    if (skipped==rows.size()) return {};
    return rows;
}
}

Lyrics::~Lyrics() { stopSync(); }

void Lyrics::stopSync() {
    if (!syncCancel) return;
    syncCancel->store(true);
    syncCancel.reset();
    states["genius"]="found";
}

void Lyrics::resumeGenius(const QUrl &stream) {
    syncSource=stream;
    if (active=="genius" && !syncCancel && states.value("genius")=="waiting") syncGenius();
}

void Lyrics::syncGenius() {
    // This opt-in belongs to the Windows user, never to the portable profile.
    QFile config(QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation)
                 +"/seWer/genius-home.txt");
    if (!config.open(QIODevice::ReadOnly)) return;
    const auto home=QDir::fromNativeSeparators(QString::fromUtf8(config.readLine(4096)).trimmed());
    if (!QDir::isAbsolutePath(home) || !QFile::exists(home+"/Scripts/python.exe") ||
        !QFile::exists(home+"/base.pt") || !QFile::exists(home+"/genius_sync.py")) return;
    const auto plain=variants.value("genius");
    if (plain.isEmpty() || syncCancel || duration>maxMs) return;
    QStringList lines;
    for (const auto &item : plain) {
        const auto row=item.toMap();
        if (row.value("time",-1).toLongLong()>=0) return;
        lines.append(row.value("text").toString());
    }
    const auto content=lines.join('\n');
    if (content.size()>64000) return;
    const auto hash=QCryptographicHash::hash((recordingKey+QChar(0)+content).toUtf8(),
                                            QCryptographicHash::Sha256).toHex();
    const auto path=cachePath+".genius-"+hash+".json";
    if (!refreshSync) {
        const auto lrc=Profile::read(path).object().value("lrc").toString();
        const auto cached=matchingLines(lrc,lines,duration);
        if (!cached.isEmpty()) {
            variants["genius"]=cached;
            states["genius"]="cached";
            emit result(cached,{});
            return;
        }
    }
    if (syncSource.isEmpty()) {
        states["genius"]="waiting";
        emit sourcesChanged();
        return;
    }
    auto token=syncCancel=std::make_shared<std::atomic_bool>(false);
    states["genius"]="aligning";
    auto *watcher=new QFutureWatcher<SyncResult>(this);
    connect(watcher,&QFutureWatcher<SyncResult>::finished,this,[this,watcher,token,path,lines] {
        watcher->deleteLater();
        if (syncCancel!=token || active!="genius") return;
        syncCancel.reset();
        const auto [lrc,error]=watcher->result();
        const auto aligned=matchingLines(lrc,lines,duration);
        if (aligned.isEmpty()) {
            states["genius"]=error.isEmpty() ? QStringLiteral("sync_json") : error;
            qWarning() << "Genius sync failed" << states.value("genius");
        } else {
            Profile::write(path,QJsonDocument(QJsonObject{{"lrc",lrc}}));
            variants["genius"]=aligned;
            states["genius"]="found";
            emit result(aligned,{});
        }
        emit sourcesChanged();
    });
    watcher->setFuture(QtConcurrent::run([home,source=syncSource,length=duration,lines,token] {
        return align(home,source,length,lines,token);
    }));
    emit sourcesChanged();
}
