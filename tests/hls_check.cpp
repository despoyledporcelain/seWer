#include "media.h"
#include "audio.h"
#include <QBuffer>
#include <QCoreApplication>
#include <QElapsedTimer>
#include <QThread>
#include <cstdio>

// Synthetic 45 s AAC fixture from scripts/audio-bench.py. Each second has
// its own frequency, so a successful seek cannot be faked by moving a clock.
int main(int argc,char **argv) {
    QCoreApplication app(argc,argv);
    if (argc<2 || argc>3) return 1;
    const QUrl url(QString::fromLocal8Bit(argv[1]));
    if (url.scheme()!="http" || url.host()!="127.0.0.1") return 2;
    Media media(std::make_shared<std::atomic_bool>(false));
    std::vector<float> pcm;
    QElapsedTimer clock;
    clock.start();
    if (argc==3) {
        const QByteArray mode(argv[2]);
        if (mode=="interrupt") {
            // The test server stalls the first progressive GET for four seconds.
            Mixer mixer;
            mixer.start(url,0,3000);
            QThread::msleep(350);
            if (mixer.ready() || !mixer.seek(0)) return 29;
            clock.restart();
            while (!mixer.ready() && clock.elapsed()<2000) QThread::msleep(2);
            if (!mixer.ready()) return 30;
            std::printf("interrupted progressive open in %lld ms\n",static_cast<long long>(clock.elapsed()));
            return 0;
        }
        if (mode=="startup") {
            QBuffer output;
            if (!output.open(QIODevice::WriteOnly)) return 20;
            Audio audio(nullptr,&output);
            for (int lead : {0,90,350}) {
                if (lead) {
                    audio.prime(url,45000);
                    QThread::msleep(lead);
                }
                bool ok=false,finished=false;
                auto done=[&](bool success) { ok=success; finished=true; };
                const auto before=output.size();
                clock.restart();
                const bool reused=lead && audio.stagePrepared(0,false,done);
                if (!reused) {
                    audio.discard();
                    audio.stage(url,0,45000,false,done);
                }
                while ((!finished || output.size()==before) && clock.elapsed()<3000) {
                    app.processEvents();
                    if (output.size()==before) QThread::msleep(1);
                }
                if (!ok || output.size()==before) return 21;
                std::printf("%d %lld %d\n",lead,static_cast<long long>(clock.elapsed()),int(reused));
                audio.stop();
            }
            return 0;
        }
        if (mode=="decks") {
            Mixer mixer;
            mixer.start(url,0,45000);
            mixer.prepare(url,45000);
            mixer.prepare(url,45000,Preparation::Hover);
            while ((!mixer.ready() || !mixer.prepared()) && clock.elapsed()<3000) QThread::msleep(2);
            if (!mixer.ready() || !mixer.prepared()) return 25;
            mixer.stage(url,22250,45000);
            while (!mixer.stageReady() && clock.elapsed()<5000) QThread::msleep(2);
            if (!mixer.stageReady()) return 26;
            mixer.activate();
            std::array<float,5760> block{};
            if (mixer.render(block)!=2880 || mixer.position()!=22310) return 27;
            int crossings=0;
            for (size_t i=2;i<block.size();i+=2)
                if (block[i-2]<=0 && block[i]>0) ++crossings;
            return std::abs(crossings-71)>2 ? 28 : 0;
        }
        if (mode=="hover" || mode=="pick" || mode=="prime" || mode=="next") {
            Mixer mixer;
            const auto kind=mode=="prime" || mode=="next" ? Preparation::Next : Preparation::Hover;
            mixer.prepare(url,45000,kind);
            if (!mixer.takePrepared(0,kind)) return 22;
            while (!mixer.stageReady() && clock.elapsed()<3000) QThread::msleep(2);
            if (!mixer.stageReady() || mixer.ready() || mixer.prepared()) return 23;
            QThread::msleep(150);
            if (mode=="hover" || mode=="prime") return 0;
            mixer.activate();
            std::array<float,1920> data{};
            if (mixer.render(data)<=0) return 24;
            QThread::msleep(250);
            return 0;
        }
        if (mode=="denied" || mode=="broken") {
            if (!media.open(url)) return 11;
            while (media.next(pcm)) {}
            return media.error().isEmpty() ? 12 : 0;
        }
        if (mode=="retry" || mode=="damaged") {
            if (!media.open(url) || !media.next(pcm)) return 13;
            // Let the prefetch reach the server, then seek within the first part.
            QThread::msleep(40);
            if (!media.seek(500)) return 14;
            qint64 frames=0;
            while (media.next(pcm)) frames+=pcm.size()/2;
            if (!media.error().isEmpty() || std::abs(frames-44500*48)>2048) return 15;
            return 0;
        }
        return 16;
    }
    if (!media.open(url) || !media.next(pcm)) return 3;
    std::printf("start %lld ms\n",static_cast<long long>(clock.elapsed()));
    qint64 frames=pcm.size()/2;
    while (media.next(pcm)) frames+=pcm.size()/2;
    if (!media.error().isEmpty() || std::abs(frames-45*48000)>2048) {
        std::fprintf(stderr,"decoded %lld frames, error %s\n",static_cast<long long>(frames),qPrintable(media.error()));
        return 4;
    }
    for (int target : {36250,5250,22250,4250,44250}) {
        clock.restart();
        if (!media.seek(target)) return 5;
        int n=0,crossings=0;
        float last=0;
        while (n<4800) {
            if (!media.next(pcm)) return 6;
            for (size_t i=0;i<pcm.size() && n<4800;i+=2,++n) {
                if (last<=0 && pcm[i]>0) ++crossings;
                last=pcm[i];
            }
        }
        if (std::abs(crossings*10-(300+40*(target/1000)))>20) return 7;
        std::printf("cached %d ms in %lld ms\n",target,static_cast<long long>(clock.elapsed()));
    }
    Mixer mixer;
    mixer.start(url,0,45000);
    clock.restart();
    while (!mixer.ready() && clock.elapsed()<4000) QThread::msleep(2);
    if (!mixer.ready() || !mixer.seek(36250)) return 8;
    QThread::msleep(45);
    if (!mixer.seek(5250) || !mixer.seek(22250)) return 9;
    int total=0,crossings=0;
    float last=0;
    clock.restart();
    while (total<4800 && clock.elapsed()<3000) {
        std::array<float,1920> data{};
        int n=mixer.render(data);
        if (!n) QThread::msleep(2);
        for (int i=0;i<n && total<4800;++i,++total) {
            if (last<=0 && data[2*i]>0) ++crossings;
            last=data[2*i];
        }
    }
    if (total!=4800 || std::abs(crossings-118)>2) return 10;
    mixer.stop();
    mixer.stage(url,0,45000);
    clock.restart();
    while (!mixer.stageReady() && clock.elapsed()<4000) QThread::msleep(2);
    if (!mixer.stageReady()) return 17;
    Effects settings;
    settings.speed=1.25;
    mixer.configure(settings);
    clock.restart();
    while (!mixer.stageReady() && clock.elapsed()<4000) QThread::msleep(2);
    if (!mixer.stageReady()) return 18;
    mixer.activate();
    std::array<float,1920> data{};
    const int rendered=mixer.render(data);
    if (rendered<=0 || std::abs(mixer.position()-rendered*1.25/48)>1) return 19;
    for (double rate : {.75,1.25}) {
        settings.speed=rate;
        settings.shiftPitch=false;
        settings.pitch=3;
        mixer.configure(settings);
        if (!mixer.seek(5000)) return 31;
        clock.restart();
        while (!mixer.ready() && clock.elapsed()<3000) QThread::msleep(2);
        std::array<float,5760> reference{};
        int frames=0;
        while (frames<2880 && clock.elapsed()<3000) {
            const auto n=mixer.render(std::span(reference).subspan(frames*2));
            if (!n) QThread::msleep(1);
            frames+=n;
        }
        if (frames!=2880 || !mixer.seek(5020) || !mixer.ready()) return 32;
        if (mixer.render(data)!=960 || !std::equal(data.begin(),data.end(),reference.begin()+2*qRound(960/rate)))
            return 33;
    }
    std::puts("immediate cached tempo and pitch seeks match PCM");
    std::puts("continuous decode, cached seeks, interrupted seek and staged tempo OK");
}
