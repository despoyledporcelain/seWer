#pragma once
#include "effects.h"
#include <QThreadPool>
#include <QThread>
#include <atomic>
#include <mutex>
#include <QTimer>
#include <QUrl>
#include <QVector4D>
#include <array>
#include <memory>
#include <functional>

class QAudioSink;
class QMediaDevices;
class Stream;
class HlsNetwork;
enum class Preparation { Next, Hover };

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
    void notifyStage(std::function<void()> notify);
    void activate();
    void prepare(const QUrl &url, qint64 duration,Preparation kind=Preparation::Next);
    bool takePrepared(qint64 at,Preparation kind=Preparation::Next);
    void cancelNext(Preparation kind=Preparation::Next);
    void reconnectNetwork();
    void stop();
    void configure(Effects settings);
    void setBackground(bool hidden);
    void setLevelsEnabled(bool enabled) { levelsEnabled=enabled; }
    void setOverlayMeter(bool enabled) { overlayMeter=enabled; }
    int render(std::span<float> out,std::span<float> *preview=nullptr);
    qint64 position(qsizetype queuedFrames=0) const;
    qint64 duration() const;
    bool ended() const;
    bool ready() const;
    bool prepared() const;
    QString error() const;
    bool takeTransition();
    auto levels() const { return processor.levels(); }
    auto islandLevels() const { return processor.islandLevels(); }
    double orbitPhase() const { return processor.orbitPhase(); }
private:
    QThreadPool pool;
    std::unique_ptr<HlsNetwork> network;
    HlsNetwork *networkFor(const QUrl &url);
    Processor processor;
    Effects config;
    std::unique_ptr<Stream> active, standby, tail, candidate, hovered;
    int fadeSamples=0, fadeStep=0;
    bool switched=false, background=false, levelsEnabled=false, overlayMeter=false;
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
    void prime(const QUrl &src, qint64 duration,Preparation kind=Preparation::Next);
    bool stagePrepared(qint64 at,bool paused,std::function<void(bool)> ready,Preparation kind=Preparation::Next);
    void discard(Preparation kind=Preparation::Next);
    void reconnectNetwork();
    void setBackground(bool hidden);
    void setLevelsEnabled(bool enabled);
    void setOverlayMeter(bool enabled);
    void setLyricsActive(bool active) { lyricsActive=active; }
    void pause(bool paused);
    void seek(qint64 at);
    void stop();
    void setEffects(const Effects &next);
    bool playing() const { return snapshot().running; }
    bool loaded() const { return snapshot().loaded; }
    QUrl currentSource() const {
        std::lock_guard lock(stateMutex);
        return playingSource;
    }
    qint64 position() const { return snapshot().position; }
    qint64 presentationPosition() const { return snapshot().presented; }
    qint64 duration() const { return snapshot().duration; }
    QVariantList levels() const;
    QVariantList islandLevels() const;
    QVector4D visualCharacter() const { return snapshot().character; }
    double orbitPhase() const { return snapshot().phase; }
    void monitorBass(bool enabled,bool visual=false);
signals:
    void bassHit(double strength);
    void drumHit(double impact,double snap);
    void dropApproaching(int milliseconds);
    void dropHit();
    void tick();
    void presentationAdvanced();
    void stateChanged();
    void transitioned();
    void finished();
    void failed(QString error,qint64 at);
private:
    struct Output;
    struct State {
        bool running=false, loaded=false;
        qint64 position=0, presented=0, duration=0;
        double phase=0;
        std::array<float,5> levels{};
        std::array<float,6> islandLevels{};
        QVector4D character;
    };
    State snapshot() const {
        std::lock_guard lock(stateMutex);
        return state;
    }
    mutable std::mutex stateMutex;
    State state;
    QUrl playingSource;
    std::atomic<quint64> generation{0},stageSerial{0};
    std::atomic_bool lyricsActive{false}, tickPending{false}, presentationPending{false};
    QThread outputThread;
    QObject *dispatcher=nullptr;
    std::unique_ptr<Output> output;
    void command(const std::function<void(Output &)> &action);
    void enqueue(std::function<void(Output &)> action);
    void pollStage(bool expired=false);
    QTimer stageTimeout;
    QUrl staged;
    bool stagedPaused=false;
    std::function<void(bool)> onReady;
};
