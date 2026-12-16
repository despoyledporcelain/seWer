// Real-time audio endurance run. No windows, user files, audio device or network.
#include "audio.h"
#include "media.h"
#include <QDir>
#include <QCoreApplication>
#include <QDataStream>
#include <QElapsedTimer>
#include <QFile>
#include <QTemporaryDir>
#include <QThread>
#include <QTextStream>
#include <cmath>

static int checkFormats(const QString &folder) {
    QTextStream log(stdout);
    auto cancel=std::make_shared<std::atomic_bool>(false);
    int failures=0;
    for (auto ext : {"wav","mp3","flac","m4a","aac","ogg","opus","wma"}) {
        const auto path=QDir(folder).filePath(QString("sample.")+ext);
        auto track=Media::probe(path,{});
        for (auto at : {0,750}) {
            Media decoder(cancel);
            int frames=0;
            bool valid=track.valid() && decoder.open(QUrl::fromLocalFile(path),at);
            if (valid) {
                std::vector<float> samples;
                while (decoder.next(samples)) {
                    if (samples.empty() || !std::isfinite(samples.front())) { valid=false; break; }
                    frames+=int(samples.size()/2);
                }
            }
            bool ok=valid && decoder.error().isEmpty() && std::abs(frames-48*(3000-at))<10000;
            if (!ok) ++failures;
            if (ok && at==0) {
                for (int target : {1700,500,0}) {
                    int replayed=0;
                    bool sought=decoder.seek(target);
                    std::vector<float> pcm;
                    while (sought && decoder.next(pcm)) replayed+=int(pcm.size()/2);
                    if (!sought || !decoder.error().isEmpty() || std::abs(replayed-48*(3000-target))>=10000) {
                        ++failures;
                        log << ext << " replay FAILED at " << target << " frames " << replayed
                            << " " << decoder.error() << Qt::endl;
                    }
                }
            }
            log << ext << " from " << at << " ms, frames " << frames
                << (ok ? " OK " : " FAILED ") << decoder.error() << Qt::endl;
        }
    }
    return failures;
}

int main(int argc, char **argv) {
    QCoreApplication app(argc,argv);
    if (app.arguments().value(1)=="--formats" && argc==3) return checkFormats(app.arguments().at(2));
    auto seconds=qBound(2,app.arguments().value(1,"60").toInt(),24*3600);
    QTemporaryDir tmp;
    QFile file(tmp.filePath("test.wav"));
    if (!file.open(QIODevice::WriteOnly)) return 1;
    QDataStream out(&file);
    out.setByteOrder(QDataStream::LittleEndian);
    constexpr int duration=12;
    constexpr int frames=44100*duration;
    out.writeRawData("RIFF",4);
    out<<quint32(frames*2+36);
    out.writeRawData("WAVEfmt ",8);
    out<<quint32(16)<<quint16(1)<<quint16(1)<<quint32(44100)<<quint32(88200)<<quint16(2)<<quint16(16);
    out.writeRawData("data",4);
    out<<quint32(frames*2);
    for (int i=0;i<frames;++i) out<<qint16(11000*std::sin(6.283185307*220*i/44100));
    file.close();
    auto url=QUrl::fromLocalFile(file.fileName());
    QTextStream log(stdout);
    Mixer mixer;
    Effects settings;
    settings.fade=1.5;
    mixer.configure(settings);
    mixer.start(url,0,duration*1000);
    mixer.prepare(url,duration*1000);
    QElapsedTimer clock;
    clock.start();
    int changes=0,stalls=0,logAt=1;
    qint64 chunks=0,played=0;
    std::array<float,1920> data{};
    log << "started seconds=" << seconds << Qt::endl;
    while (clock.elapsed()<seconds*1000LL) {
        auto n=mixer.render(data);
        if (mixer.takeTransition()) {
            ++changes;
            settings.speed=std::array<double,5>{1.,1.25,1.,.75,1.}[changes%5];
            settings.pitch=changes%7==0 ? -3 : 0;
            settings.shiftPitch=changes%2==0;
            settings.spatial=changes%3==0;
            settings.orbit=changes%6==0;
            settings.gains[0]=changes%2 ? 6 : 0;
            settings.curve=QStringList{"power","smooth","linear"}.at(changes%3);
            mixer.configure(settings);
            mixer.prepare(url,duration*1000);
        }
        if (!mixer.error().isEmpty() || mixer.ended()) {
            log << "unexpected end " << mixer.error() << Qt::endl;
            return 2;
        }
        if (!n) {
            if (++stalls>5000) return 3;
            QThread::msleep(2);
            continue;
        }
        for (int i=0;i<n*2;++i) if (!std::isfinite(data[i]) || std::abs(data[i])>1.00001f) return 4;
        ++chunks;
        played+=n;
        if (clock.elapsed()>=logAt*1000LL) {
            log << "elapsed=" << clock.elapsed()/1000 << " transitions=" << changes
                << " frames=" << played << " emptyReads=" << stalls << Qt::endl;
            logAt+=300;
        }
        const auto sleep=played*1000/48000-clock.elapsed();
        if (sleep>0) QThread::msleep(unsigned(sleep));
    }
    log << "completed chunks=" << chunks << " transitions=" << changes << " frames=" << played
        << " emptyReads=" << stalls << Qt::endl;
    return (seconds>=20 && changes==0) || played < seconds*47000LL ? 5 : 0;
}
