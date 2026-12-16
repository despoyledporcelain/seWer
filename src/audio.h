#pragma once
#include "effects.h"
#include <QThreadPool>
#include <QTimer>
#include <QUrl>
#include <memory>
#include <functional>

class QAudioSink;
class QMediaDevices;
class Stream;
class HlsNetwork;

// Both decks own a bounded buffer. Network reads and decoding never run on
// the audio pump. A late incoming stream cannot fade the playing deck out.
class Mixer {
public:
    Mixer();
    ~Mixer();
    bool seek(qint64 at);
    void start(const QUrl &url, qint64 at, qint64 duration);
    void stage(const QUrl &url, qint64 at, qint64 duration);
    void cancelStage();
    bool stageReady() const;
    bool stageFailed() const;
    void activate();
    void prepare(const QUrl &url, qint64 duration);
    bool takePrepared(qint64 at);
    void cancelNext();
    void stop();
    void configure(Effects settings);
    int render(std::span<float> out);
    qint64 position() const;
    qint64 duration() const;
    bool ended() const;
    bool ready() const;
    bool prepared() const;
    QString error() const;
    bool takeTransition();
    auto levels() const { return processor.levels(); }
private:
    QThreadPool pool;
    std::unique_ptr<HlsNetwork> network;
    HlsNetwork *networkFor(const QUrl &url);
    Processor processor;
    Effects config;
    std::unique_ptr<Stream> active, standby, tail, candidate;
    int fadeSamples=0, fadeStep=0;
    bool switched=false;
    std::vector<float> scratch;
};

class Audio : public QObject {
    Q_OBJECT
public:
    explicit Audio(QObject *parent = nullptr,QIODevice *pcmOut=nullptr);
    ~Audio() override;
    void play(const QUrl &src, qint64 at, qint64 duration, bool paused=false);
    void stage(const QUrl &src,qint64 at,qint64 duration,bool paused,std::function<void(bool)> ready,int timeout=0);
    void cancelStage();
    void prime(const QUrl &src, qint64 duration);
    bool stagePrepared(qint64 at,bool paused,std::function<void(bool)> ready);
    void discard();
    void pause(bool paused);
    void seek(qint64 at);
    void stop();
    void setEffects(const Effects &next);
    bool playing() const { return running; }
    bool loaded() const { return !current.isEmpty(); }
    qint64 position() const { return mixer.position(); }
    qint64 duration() const { return mixer.duration(); }
    QVariantList levels() const;
    void monitorBass(bool enabled);
signals:
    void bassHit(double strength);
    void tick();
    void stateChanged();
    void transitioned();
    void finished();
    void failed(QString error);
private:
    void pump();
    void analyzeBass(std::span<const float> pcm);
    void resetBass();
    struct BassMeter {
        double low=0, filtered=0, energy=0, fast=0, floor=0, peak=0;
        int frames=0, hold=0;
    } bass;
    bool bassEnabled=false;
    double outputGain=1;
    quint64 bassGeneration=0;
    void initDevice();
    void beginOutput(const QUrl &src,bool paused);
    void pollStage();
    Mixer mixer;
    QUrl current, nextSource;
    QMediaDevices *devices=nullptr;
    std::unique_ptr<QAudioSink> sink;
    QIODevice *io=nullptr,*pcmOut=nullptr;
    QTimer timer,preparing,stageTimeout;
    QUrl staged;
    bool stagedPaused=false;
    std::function<void(bool)> onReady;
    QByteArray pending;
    int tickStep=0;
    bool running=false, floating=false;
};
