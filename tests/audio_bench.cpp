#include "media.h"
#include <QCoreApplication>
#include <QElapsedTimer>
#include <QThread>
#include <bass.h>
#include <cstdio>
#include <cmath>

int main(int argc,char **argv) {
    QCoreApplication app(argc,argv);
    if (argc!=3) return 2;
    const bool bass=QString::fromLatin1(argv[1])=="bass";
    const auto url=QUrl::fromUserInput(QString::fromLocal8Bit(argv[2]));
    if (!url.isLocalFile() && (url.scheme()!="http" || url.host()!="127.0.0.1")) return 2;
    if (bass && (!BASS_Init(0,48000,0,nullptr,nullptr) ||
                 !BASS_PluginLoad("bass_aac.dll",0) || !BASS_PluginLoad("basshls.dll",0))) return 3;

    Media media(std::make_shared<std::atomic_bool>(false));
    HSTREAM stream=0;
    int rate=48000, channels=2;
    std::vector<float> pcm;
    QElapsedTimer clock;
    for (int target : {-1, 36250, 5250, 22250}) {
        clock.start();
        bool ok;
        if (target<0 && bass) {
            const DWORD flags=BASS_STREAM_DECODE | BASS_SAMPLE_FLOAT;
            stream=url.isLocalFile()
                ? BASS_StreamCreateFile(FALSE,url.toLocalFile().toStdWString().c_str(),0,0,flags)
                : BASS_StreamCreateURL(url.toEncoded().constData(),0,flags,nullptr,nullptr);
            BASS_CHANNELINFO info{};
            ok=stream && BASS_ChannelGetInfo(stream,&info);
            if (ok) { rate=info.freq; channels=info.chans; }
        } else if (target<0) ok=media.open(url);
        else if (bass) ok=BASS_ChannelSetPosition(stream,BASS_ChannelSeconds2Bytes(stream,target/1000.),BASS_POS_BYTE);
        else ok=media.seek(target);
        int frames=0, crossings=0;
        float last=0;
        double first=-1;
        while (ok && frames<rate/10 && clock.elapsed()<5000) {
            if (bass) {
                pcm.resize(1024*channels);
                DWORD n=BASS_ChannelGetData(stream,pcm.data(),DWORD(pcm.size()*sizeof(float)));
                if (n==DWORD(-1)) { ok=false; break; }
                if (!n) { QThread::msleep(1); continue; }
                pcm.resize(n/sizeof(float));
            } else if (!media.next(pcm)) { ok=false; break; }
            if (first<0 && !pcm.empty()) first=clock.nsecsElapsed()/1e6;
            for (size_t i=0;i<pcm.size() && frames<rate/10;i+=channels,++frames) {
                if (last<=0 && pcm[i]>0) ++crossings;
                last=pcm[i];
            }
        }
        if (!ok && !bass) qWarning()<<media.error();
        const int error=ok ? 0 : (bass ? BASS_ErrorGetCode() : -1);
        // Ignore the initial encoder delay. Seek markers change every second.
        bool valid=ok && frames==rate/10 && (target<0 ? crossings>5 :
            std::abs(crossings*10-(300+40*(target/1000)))<=20);
        std::printf("%d,%.3f,%d,%d,%d\n",target,first,crossings*10,int(valid),error);
        std::fflush(stdout);
        if (!valid && target<0) break;
    }
    if (bass) { BASS_StreamFree(stream); BASS_Free(); }
}
