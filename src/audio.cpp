#include "audio.h"
#include "media.h"
#include "hls.h"
#include "visualmeter.h"
#include "dropdetector.h"
#include <QAudioSink>
#include <QElapsedTimer>
#include <QAudioDevice>
#include <QMediaDevices>
#include <SoundTouch.h>
#include <algorithm>
#include <condition_variable>
#include <deque>
#include <mutex>
#include <cmath>

namespace {
constexpr int frameRate = Media::rate;
constexpr int blockFrames = 960;
constexpr int bufferFrames = frameRate / 2;
constexpr int startupFrames = blockFrames * 3;

struct Pipe {
    Media::Cancel cancelled = std::make_shared<std::atomic_bool>(false);
    std::mutex mutex;
    std::condition_variable space;
    // Armed under mutex by the output thread. Only posts a queued UI event.
    std::function<void()> notify;
    void wakeStage() {
        if (auto callback=std::exchange(notify,{})) callback();
    }
    struct Block {
        std::vector<float> samples;
        double rate;
    };
    std::deque<Block> blocks;
    // Return a few consumed buffers to the decoder. Never recycle blocks
    // inside either the seek history or the device presentation window.
    std::array<std::vector<float>,4> recycled;
    size_t spare=0;
    int frames = 0;
    int offset = 0;
    int behind=0, limit=bufferFrames;
    size_t cursor=0;
    qint64 requested=-1;
    std::atomic_bool seeking{false};
    QElapsedTimer latency;
    bool remote=false, decoding=false, background=false;

    // cursor/offset point into blocks. behind and frames are stereo frame
    // counts on either side, including the partially consumed block.
    void trimHistory() {
        // Only prune already-played PCM. Keep the network runway and a
        // short reverse-seek window even while the player is minimized.
        const int retain=remote ? frameRate*(background ? 4 : 30) : bufferFrames;
        while (cursor && behind-int(blocks.front().samples.size()/2)>=retain) {
            behind-=int(blocks.front().samples.size()/2);
            auto &samples=blocks.front().samples;
            if (spare<recycled.size() && samples.capacity()<=16384)
                recycled[spare++]=std::move(samples);
            blocks.pop_front();
            --cursor;
        }
    }

    void request(qint64 at) {
        blocks.clear();
        frames=offset=behind=0;
        cursor=0;
        requested=at;
        seeking=true;
        done=false;
        if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING")) latency.start();
        space.notify_one();
    }
    std::atomic<qint64> duration{0};
    std::atomic<bool> done{false};
    QString error;
    double rate=1, pitch=0;
    bool shift=true;

    bool push(std::vector<float> &data,double decodedRate) {
        if (data.empty()) return true;
        std::unique_lock lock(mutex);
        space.wait(lock,[this]{ return cancelled->load() || requested>=0 || frames < limit; });
        if (cancelled->load()) return false;
        if (requested>=0) return true;
        if (latency.isValid()) {
            qInfo()<<"audio first PCM ms"<<latency.elapsed();
            latency.invalidate();
        }
        frames+=int(data.size()/2);
        blocks.push_back({std::move(data),decodedRate});
        if (notify && (!remote || frames>=startupFrames)) wakeStage();
        if (spare) data=std::move(recycled[--spare]);
        return true;
    }

    void decode(const QUrl &url, qint64 at,HlsNetwork *network,bool speculative) {
        auto input=std::make_unique<Media>(cancelled,network,&seeking);
        if (speculative) input->setReadAhead(false);
        bool opened=input->open(url,at);
        QElapsedTimer lastSeek;
        while (!cancelled->load()) {
            if (opened) {
                if (input->duration()>0) duration=input->duration();
                std::unique_ptr<soundtouch::SoundTouch> stretch;
                std::vector<float> buffer,out;
                double prevRate=1,prevPitch=0;
                bool prevShift=true;
                auto receive=[&] {
                    out.resize(blockFrames*2);
                    while (auto n=stretch->receiveSamples(out.data(),blockFrames)) {
                        out.resize(n*2);
                        if (!push(out,prevRate)) return false;
                        out.resize(blockFrames*2);
                    }
                    return true;
                };
                while (!cancelled->load()) {
                    bool resumePrefetch=false;
                    {
                        std::lock_guard lock(mutex);
                        if (requested>=0) break;
                        // The first actual read raises the half-second buffer limit.
                        // Keep the following HLS segment off the wire until then.
                        if (speculative && limit>bufferFrames) {
                            speculative=false;
                            resumePrefetch=true;
                        }
                    }
                    if (resumePrefetch) input->setReadAhead(true);
                    if (!input->next(buffer)) break;
                    double speed, semitones;
                    bool changePitch;
                    {
                        std::lock_guard lock(mutex);
                        decoding=true;
                        speed=rate; semitones=pitch; changePitch=shift;
                    }
                    if (!stretch && speed==1 && semitones==0) {
                        if (!push(buffer,speed)) return;
                        continue;
                    }
                    if (!stretch || speed!=prevRate || prevPitch!=semitones || prevShift!=changePitch) {
                        if (!stretch) {
                            stretch=std::make_unique<soundtouch::SoundTouch>();
                            stretch->setSampleRate(frameRate);
                            stretch->setChannels(2);
                        }
                        stretch->setRate(changePitch ? speed : 1);
                        stretch->setTempo(changePitch ? 1 : speed);
                        stretch->setPitchSemiTones(semitones);
                        prevRate=speed; prevShift=changePitch; prevPitch=semitones;
                    }
                    stretch->putSamples(buffer.data(),unsigned(buffer.size()/2));
                    if (!receive()) return;
                }
                if (stretch && !seeking && !cancelled->load()) { stretch->flush(); receive(); }
            }
            std::unique_lock lock(mutex);
            if (requested<0) {
                error=input->error();
                done=true;
                wakeStage();
                space.wait(lock,[this]{return requested>=0 || cancelled->load();});
            }
            if (cancelled->load()) return;
            // Start an isolated seek immediately. Only debounce a burst of
            // commands, and never wait for data already cached by the demuxer.
            if (remote && lastSeek.isValid() && lastSeek.elapsed()<100 &&
                (!opened || !input->cached(requested))) {
                space.wait_for(lock,std::chrono::milliseconds(25),[this]{return cancelled->load();});
                if (cancelled->load()) return;
            }
            if (remote) lastSeek.start();
            at=std::exchange(requested,-1);
            seeking=false;
            lock.unlock();
            if (!opened || !input->seek(at)) {
                if (seeking || cancelled->load()) continue;
                input=std::make_unique<Media>(cancelled,network,&seeking);
                if (speculative) input->setReadAhead(false);
                opened=input->open(url,at);
            }
        }
    }
};
}

class Stream {
public:
    Stream(QThreadPool &pool, QUrl url, qint64 start, qint64 duration, const Effects &settings,HlsNetwork *network,
           bool speculative=false)
        : pipe(std::make_shared<Pipe>()), ms(start) {
        pipe->duration=duration;
        pipe->remote=!url.isLocalFile();
        if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING")) pipe->latency.start();
        set(settings);
        pool.start([p=pipe,url=std::move(url),start,network,speculative] {
            if (p->cancelled->load()) return;
            try { p->decode(url,start,network,speculative); }
            catch (const std::exception &ex) {
                std::lock_guard lock(p->mutex);
                p->cancelled->store(true);
                p->error=QString::fromUtf8(ex.what());
                p->done=true;
                p->wakeStage();
            }
        },speculative ? 0 : 1);
    }
    ~Stream() {
        {
            std::lock_guard lock(pipe->mutex);
            pipe->cancelled->store(true);
        }
        pipe->space.notify_one();
    }
    void setBackground(bool hidden) {
        std::lock_guard lock(pipe->mutex);
        pipe->background=hidden;
        pipe->trimHistory();
    }
    void set(const Effects &settings) {
        std::lock_guard lock(pipe->mutex);
        const bool changed=pipe->rate!=settings.speed || pipe->pitch!=settings.pitch ||
                           (settings.speed!=1 && pipe->shift!=settings.shiftPitch);
        // Keep one tempo and pitch per PCM window, including paused and
        // staged decks. A pending request also discards in-flight old blocks.
        if (changed && pipe->decoding && !pipe->cancelled->load()) pipe->request(qRound64(ms));
        pipe->rate=settings.speed;
        pipe->pitch=settings.pitch;
        pipe->shift=settings.shiftPitch;
    }
    bool seek(qint64 at) {
        std::lock_guard lock(pipe->mutex);
        auto &p=*pipe;
        if (p.cancelled->load()) return false;
        // The cursor is in output frames, the seek target in source time.
        // set() invalidates the whole window when its transformation changes.
        const auto delta=qRound64((at-ms)*frameRate/(1000.*p.rate));
        if (p.requested<0 && delta>=-p.behind && delta<p.frames) {
            p.frames-=int(delta);
            p.behind+=int(delta);
            p.offset+=int(delta)*2;
            while (p.offset<0) p.offset+=int(p.blocks[--p.cursor].samples.size());
            while (p.offset>=int(p.blocks[p.cursor].samples.size())) p.offset-=int(p.blocks[p.cursor++].samples.size());
            p.trimHistory();
            p.space.notify_one();
            if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING")) qInfo()<<"seek PCM cache hit";
        } else p.request(at);
        ms=at;
        return true;
    }
    // Called with the regular read lock held. Peek before waking the decoder,
    // without another lock acquisition or any change to the playback cursor.
    bool peek(std::span<float> stereo) const {
        const auto &p=*pipe;
        if (p.seeking || p.frames<DropDetector::ahead+int(stereo.size()/2)) return false;
        size_t skip=DropDetector::ahead*2+p.offset;
        for (auto k=p.cursor;k<p.blocks.size();++k) {
            const auto &samples=p.blocks[k].samples;
            if (skip>=samples.size()) { skip-=samples.size(); continue; }
            const auto n=std::min(stereo.size(),samples.size()-skip);
            std::copy_n(samples.data()+skip,n,stereo.data());
            stereo=stereo.subspan(n);
            if (stereo.empty()) return true;
            skip=0;
        }
        return false;
    }
    int read(std::span<float> dst,std::span<float> *preview=nullptr) {
        std::unique_lock lock(pipe->mutex);
        if (pipe->remote) pipe->limit=frameRate*30;
        const int frames=std::min(pipe->frames,int(dst.size()/2));
        if (preview) {
            if (!frames || preview->size()<size_t(frames*2) || !peek(preview->first(frames*2))) *preview={};
            else *preview=preview->first(frames*2);
        }
        int left=frames*2;
        auto out=dst.data();
        while (left>0) {
            const auto &block=pipe->blocks[pipe->cursor];
            const auto &v=block.samples;
            const int n=std::min(left,int(v.size())-pipe->offset);
            // n counts interleaved stereo samples, not frames.
            ms+=(n/2)*1000.*block.rate/frameRate;
            std::copy_n(v.data()+pipe->offset,n,out);
            pipe->offset+=n;
            out+=n; left-=n;
            if (pipe->offset==int(v.size())) {
                ++pipe->cursor;
                pipe->offset=0;
            }
        }
        pipe->frames-=frames;
        pipe->behind+=frames;
        pipe->trimHistory();
        lock.unlock();
        if (frames>0) pipe->space.notify_one();
        return frames;
    }
    int available() const {
        std::lock_guard lock(pipe->mutex);
        return pipe->frames;
    }
    bool primed(int minimum) const {
        std::lock_guard lock(pipe->mutex);
        // A single AAC packet is only ~21 ms. Avoid committing a switch on
        // a trickle of PCM, but let a short, clean final buffer play through.
        return pipe->frames>0 && (!pipe->remote || pipe->frames>=minimum ||
                                  (pipe->done && pipe->error.isEmpty()));
    }
    bool ended() const { return pipe->done && !available(); }
    QString error() const {
        if (!pipe->done) return {};
        std::lock_guard lock(pipe->mutex);
        return pipe->done ? pipe->error : QString();
    }
    std::shared_ptr<Pipe> pipe;
    double ms;
};

Mixer::Mixer() {
    // Each live deck holds its worker while its buffer is full, even at EOF.
    // A user selection must still run during a fade with next + hover primed.
    pool.setMaxThreadCount(5);
    pool.setThreadPriority(QThread::NormalPriority);
    processor.configure(config);
}
Mixer::~Mixer() { cancelStage(); stop(); pool.waitForDone(); }
HlsNetwork *Mixer::networkFor(const QUrl &url) {
    if (url.isLocalFile() || !url.path().endsWith(".m3u8",Qt::CaseInsensitive)) return nullptr;
    if (!network) network=std::make_unique<HlsNetwork>();
    return network.get();
}

void Mixer::setBackground(bool hidden) {
    background=hidden;
    for (Stream *s : {active.get(),standby.get(),tail.get(),candidate.get(),hovered.get()})
        if (s) s->setBackground(hidden);
}

void Mixer::configure(Effects next) {
    const bool decoderChanged=next.speed!=config.speed || next.pitch!=config.pitch || next.shiftPitch!=config.shiftPitch;
    config=std::move(next);
    if (decoderChanged)
        for (Stream *s : {active.get(),standby.get(),tail.get(),candidate.get(),hovered.get()}) if (s) s->set(config);
    processor.configure(config);
}

void Mixer::stop() {
    active.reset(); standby.reset(); tail.reset(); hovered.reset();
    if (!candidate) pool.clear();
    switched=false;
    fadeSamples=fadeStep=0;
    processor.reset();
}

bool Mixer::seek(qint64 at) {
    if (!active || !active->seek(at)) return false;
    // Audio::seek cancels a user selection. Device recovery can also rewind
    // the active deck and must leave an in-flight selection untouched.
    tail.reset();
    switched=false;
    fadeSamples=fadeStep=0;
    processor.reset();
    return true;
}

void Mixer::start(const QUrl &url,qint64 at,qint64 length) {
    cancelStage();
    stop();
    active=std::make_unique<Stream>(pool,url,at,length,config,networkFor(url));
    if (background) active->setBackground(true);
}

// Keep the old stream usable while the first decoded frames are pending.
void Mixer::stage(const QUrl &url,qint64 at,qint64 length) {
    candidate=std::make_unique<Stream>(pool,url,at,length,config,networkFor(url));
    if (background) candidate->setBackground(true);
}
void Mixer::cancelStage() { candidate.reset(); }
bool Mixer::stageReady() const { return candidate && candidate->primed(startupFrames); }
bool Mixer::stageFailed() const { return candidate && candidate->pipe->done && !stageReady(); }
void Mixer::notifyStage(std::function<void()> notify) {
    if (!candidate) return;
    auto &pipe=*candidate->pipe;
    std::lock_guard lock(pipe.mutex);
    if (pipe.frames>=(pipe.remote ? startupFrames : 1) || pipe.done) notify();
    else pipe.notify=std::move(notify);
}
void Mixer::activate() {
    if (!stageReady()) return;
    stop();
    active=std::move(candidate);
}

void Mixer::prepare(const QUrl &url,qint64 length,Preparation kind) {
    auto &slot=kind==Preparation::Next ? standby : hovered;
    slot.reset();
    auto at=kind==Preparation::Next && config.fade>0 ? qRound64(config.introSeconds(length/1000.)*1000) : 0;
    slot=std::make_unique<Stream>(pool,url,at,length,config,networkFor(url),true);
    if (background) slot->setBackground(true);
}
bool Mixer::takePrepared(qint64 at,Preparation kind) {
    auto &slot=kind==Preparation::Next ? standby : hovered;
    if (candidate || !slot || qRound64(slot->ms)!=at || slot->ended()) return false;
    candidate=std::move(slot);
    return true;
}
void Mixer::cancelNext(Preparation kind) {
    (kind==Preparation::Next ? standby : hovered).reset();
}
void Mixer::reconnectNetwork() { if (network) network->reconnect(); }
bool Mixer::takeTransition() { return std::exchange(switched,false); }
bool Mixer::ended() const { return active && active->ended() && (!prepared() || !active->error().isEmpty()); }
bool Mixer::ready() const { return active && active->available()>0; }
bool Mixer::prepared() const { return standby && standby->primed(frameRate/4); }
qint64 Mixer::position(qsizetype queuedFrames) const {
    if (!active) return 0;
    double ms=active->ms;
    if (queuedFrames>0) {
        // Walk only the short tail waiting in the output device. A tempo
        // change can split this queue across two different source rates.
        auto &p=*active->pipe;
        std::lock_guard lock(p.mutex);
        auto i=p.cursor;
        qsizetype available=p.offset/2;
        while (queuedFrames>0 && (available || i)) {
            if (!available) available=qsizetype(p.blocks[--i].samples.size()/2);
            const auto used=std::min(available,queuedFrames);
            ms-=used*1000.*p.blocks[i].rate/frameRate;
            queuedFrames-=used;
            available=0;
        }
        // A remote reconfiguration may already have discarded the history.
        ms-=queuedFrames*1000.*p.rate/frameRate;
    }
    return std::max(0LL,qRound64(ms));
}
qint64 Mixer::duration() const { return active ? active->pipe->duration.load() : 0; }
QString Mixer::error() const { return active ? active->error() : QString(); }

int Mixer::render(std::span<float> out,std::span<float> *preview) {
    if (!active || out.empty()) return 0;
    if (prepared() && !switched) {
        const double seconds=config.fadeSeconds(duration()/1000.,standby->pipe->duration.load()/1000.);
        const double remaining=std::max(0.,(duration()-active->ms)/(1000*config.speed));
        if ((active->ended() && active->error().isEmpty()) || (duration()>0 && seconds>0 && remaining<=seconds && ready())) {
            fadeStep=0;
            fadeSamples=active->ended() ? 0 : qRound(std::min(seconds,remaining)*frameRate);
            tail=std::move(active);
            active=std::move(standby);
            switched=true;
            if (!fadeSamples) tail.reset();
        }
    }
    if (tail && preview) *preview={};
    auto frames=active->read(out,tail ? nullptr : preview);
    if (!frames) return 0;
    if (tail) {
        scratch.resize(frames*2);
        int old=tail->read(scratch);
        for (int i=0;i<frames && fadeStep<fadeSamples;++i,++fadeStep) {
            auto [a,b]=config.envelope(double(fadeStep)/fadeSamples);
            for (int c=0;c<2;++c) {
                int k=i*2+c;
                out[k]=i<old ? scratch[k]*a+out[k]*b : out[k];
            }
        }
        if (fadeStep>=fadeSamples || tail->ended()) tail.reset();
    }
    processor.process(out.first(frames*2),levelsEnabled,overlayMeter);
    return frames;
}

// The device, its timer, and every access to the mixer belong to one
// event loop. The UI only reads a small snapshot. Output never waits for UI
// events, including when a crossfade occurs during a long layout pass.
struct Audio::Output : QObject {
    Audio &owner;
    Mixer mixer;
    QUrl current,nextSource,hoverSource;
    QMediaDevices *devices=nullptr;
    std::unique_ptr<QAudioSink> sink;
    QByteArray deviceId;
    QElapsedTimer stalled;
    qint64 reopenedAt=-1;
    QIODevice *io=nullptr,*pcmOut=nullptr;
    QTimer timer;
    VisualMeter meter;
    DropDetector drops;
    std::array<float,blockFrames*2> lookahead;
    bool bassEnabled=false, visualEnabled=false, background=false;
    double outputGain=1;
    quint64 bassGeneration=0;
    struct OutputBlock {
        static constexpr int capacity=960;
        std::array<float,capacity*2> samples;
        std::array<qint16,capacity*2> converted;
        qsizetype offset=0, remaining=0;
        void clear() { offset=remaining=0; }
    } pending;
    qint64 presented=0;
    int tickStep=0;
    bool running=false, floating=false;

    Output(Audio &audio,QIODevice *device) : owner(audio),pcmOut(device) {
        timer.setInterval(pcmOut ? 20 : 12);
        timer.setTimerType(Qt::PreciseTimer);
        connect(&timer,&QTimer::timeout,this,[this] { pump(); });
    }
    void publish() {
        const auto &m=meter.music;
        State next{running,!current.isEmpty(),mixer.position(),presented,
                   mixer.duration(),mixer.orbitPhase(),mixer.levels(),mixer.islandLevels(),
                   QVector4D(float(m.depth),float(m.density),float(m.irregularity),float(m.drive))};
        std::lock_guard lock(owner.stateMutex);
        owner.state=next;
        owner.playingSource=current;
    }
    void post(std::function<void(Audio &)> event) {
        QMetaObject::invokeMethod(&owner,[target=&owner,id=owner.generation.load(),event=std::move(event)] {
            if (id==target->generation.load()) event(*target);
        },Qt::QueuedConnection);
    }
    void pulse(bool slow) {
        // At most one pending event per clock, even if the UI is blocked.
        auto &flag=slow ? owner.tickPending : owner.presentationPending;
        if (flag.exchange(true)) return;
        QMetaObject::invokeMethod(&owner,[target=&owner,id=owner.generation.load(),slow] {
            (slow ? target->tickPending : target->presentationPending).store(false);
            if (id!=target->generation.load()) return;
            if (slow) emit target->tick();
            else emit target->presentationAdvanced();
        },Qt::QueuedConnection);
    }
    void end(const QString &error,qint64 at) {
        stop();
        publish();
        post([error,at](Audio &audio) {
            emit audio.stateChanged();
            if (error.isEmpty()) emit audio.finished();
            else emit audio.failed(error,at);
        });
    }
    void watchStage(quint64 token) {
        if (owner.stageSerial.load()!=token) return;
        // The mixer joins its workers before the owner can be destroyed.
        // Queue even an already prepared result so the queue row is bound first.
        mixer.notifyStage([target=&owner,token] {
            QMetaObject::invokeMethod(target,[target,token] {
                if (target->stageSerial.load()==token) target->pollStage();
            },Qt::QueuedConnection);
        });
    }
    void initDevice();
    void resetDevice();
    void outputFailed();
    void beginOutput(const QUrl &src,bool paused);
    void pause(bool paused);
    void seek(qint64 at);
    void stop();
    void resetBass();
    void analyzeBass(std::span<const float> pcm,std::span<const float> future);
    void pump();
};

Audio::Audio(QObject *parent,QIODevice *device) : QObject(parent) {
    // Caller-owned PCM devices keep their original thread affinity.
    if (device) {
        dispatcher=this;
        output=std::make_unique<Output>(*this,device);
    } else {
        dispatcher=new QObject;
        dispatcher->moveToThread(&outputThread);
        connect(&outputThread,&QThread::finished,dispatcher,&QObject::deleteLater);
        outputThread.setObjectName(QStringLiteral("seWer audio output"));
        outputThread.start();
        QMetaObject::invokeMethod(dispatcher,[this] {
            output=std::make_unique<Output>(*this,nullptr);
        },Qt::BlockingQueuedConnection);
    }
    stageTimeout.setSingleShot(true);
    connect(&stageTimeout,&QTimer::timeout,this,[this] { pollStage(true); });
}

Audio::~Audio() {
    stageTimeout.stop();
    ++stageSerial;
    auto shutdown=[this] {
        output->stop();
        output.reset();
    };
    if (dispatcher==this) shutdown();
    else {
        QMetaObject::invokeMethod(dispatcher,shutdown,Qt::BlockingQueuedConnection);
        outputThread.quit();
        outputThread.wait();
    }
}

void Audio::command(const std::function<void(Output &)> &action) {
    auto run=[this,&action] {
        action(*output);
        output->publish();
    };
    if (dispatcher==this) run();
    else QMetaObject::invokeMethod(dispatcher,run,Qt::BlockingQueuedConnection);
}

void Audio::enqueue(std::function<void(Output &)> action) {
    QMetaObject::invokeMethod(dispatcher,[this,action=std::move(action)] {
        action(*output);
        output->publish();
    },Qt::AutoConnection);
}

void Audio::play(const QUrl &src,qint64 at,qint64 length,bool paused) {
    cancelStage();
    command([&](Output &out) {
        ++generation;
        out.mixer.start(src,at,length);
        out.beginOutput(src,paused);
    });
    emit stateChanged();
    emit tick();
}

void Audio::stage(const QUrl &src,qint64 at,qint64 length,bool paused,std::function<void(bool)> ready,int timeout) {
    cancelStage();
    staged=src;
    stagedPaused=paused;
    onReady=std::move(ready);
    enqueue([src,at,length,token=stageSerial.load()](Output &out) {
        if (out.owner.stageSerial.load()!=token) return;
        out.mixer.stage(src,at,length);
        out.watchStage(token);
    });
    if (timeout>0) stageTimeout.start(timeout);
}

bool Audio::stagePrepared(qint64 at,bool paused,std::function<void(bool)> ready,Preparation kind) {
    QUrl source;
    command([&](Output &out) {
        auto &url=kind==Preparation::Next ? out.nextSource : out.hoverSource;
        if (!url.isEmpty() && out.mixer.takePrepared(at,kind))
            source=std::exchange(url,{});
    });
    if (source.isEmpty()) return false;
    staged=source;
    stagedPaused=paused;
    onReady=std::move(ready);
    enqueue([token=stageSerial.load()](Output &out) { out.watchStage(token); });
    if (!source.isLocalFile()) stageTimeout.start(3600);
    return true;
}

void Audio::cancelStage() {
    stageTimeout.stop();
    ++stageSerial;
    if (!staged.isEmpty() || onReady)
        command([](Output &out) { out.mixer.cancelStage(); });
    staged.clear();
    onReady={};
}

void Audio::pollStage(bool expired) {
    if (!onReady) return;
    bool ready=false,failed=false;
    command([&](Output &out) {
        ready=out.mixer.stageReady();
        if (ready) {
            ++generation;
            out.mixer.activate();
            out.beginOutput(staged,stagedPaused);
            if (out.running && out.io) out.pump();
        } else if (expired || out.mixer.stageFailed()) {
            failed=true;
            out.mixer.cancelStage();
        }
    });
    if (!ready && !failed) {
        // A tempo change can invalidate the ready block between the output
        // thread's notification and this commit. Resume watching that deck.
        enqueue([token=stageSerial.load()](Output &out) { out.watchStage(token); });
        return;
    }
    stageTimeout.stop();
    ++stageSerial;
    staged.clear();
    auto done=std::exchange(onReady,{});
    done(ready);
    if (ready) {
        emit stateChanged();
        emit tick();
    }
}

void Audio::prime(const QUrl &src,qint64 length,Preparation kind) {
    enqueue([src,length,kind](Output &out) {
        (kind==Preparation::Next ? out.nextSource : out.hoverSource)=src;
        out.mixer.prepare(src,length,kind);
    });
}
void Audio::discard(Preparation kind) {
    enqueue([kind](Output &out) {
        (kind==Preparation::Next ? out.nextSource : out.hoverSource).clear();
        out.mixer.cancelNext(kind);
    });
}
void Audio::reconnectNetwork() {
    enqueue([](Output &out) { out.mixer.reconnectNetwork(); });
}
void Audio::setEffects(const Effects &next) {
    // Slider changes are serialized with transport commands, without a
    // round trip through the output thread on every pointer movement.
    enqueue([next](Output &out) {
        out.outputGain=next.volume;
        out.mixer.configure(next);
    });
}
void Audio::setBackground(bool hidden) {
    enqueue([hidden](Output &out) {
        out.background=hidden;
        out.mixer.setBackground(hidden);
        if (!out.pcmOut) out.timer.setInterval(hidden ? 24 : 12);
        out.resetBass();
    });
}
void Audio::setOverlayMeter(bool enabled) {
    enqueue([enabled](Output &out) { out.mixer.setOverlayMeter(enabled); });
}
void Audio::setLevelsEnabled(bool enabled) {
    enqueue([enabled](Output &out) { out.mixer.setLevelsEnabled(enabled); });
}
void Audio::monitorBass(bool enabled,bool visual) {
    enqueue([enabled,visual](Output &out) {
        if (out.bassEnabled==enabled && out.visualEnabled==visual) return;
        out.bassEnabled=enabled;
        out.visualEnabled=visual;
        out.resetBass();
    });
}
void Audio::pause(bool paused) {
    const auto old=snapshot();
    if (!old.loaded || paused==!old.running) return;
    command([paused](Output &out) { out.pause(paused); });
    emit stateChanged();
}
void Audio::seek(qint64 at) {
    if (!loaded()) return;
    cancelStage();
    command([&](Output &out) {
        // A seek can race a queued crossfade notification. It does not
        // change the track, so preserve the notification for this generation.
        if (!out.current.isEmpty()) out.seek(at);
    });
    emit tick();
}
void Audio::stop() {
    cancelStage();
    command([this](Output &out) { ++generation; out.stop(); });
}
QVariantList Audio::levels() const {
    const auto v=snapshot().levels;
    return {v[0],v[1],v[2],v[3],v[4]};
}

QVariantList Audio::islandLevels() const {
    const auto v=snapshot().islandLevels;
    return {v[0],v[1],v[2],v[3],v[4],v[5]};
}

void Audio::Output::resetDevice() {
    // The device may still hold ~120 ms. Resume at the last audible frame,
    // not the end of the rendered queue. A paused track must stay paused.
    resetBass();
    stalled.invalidate();
    if (mixer.position()!=presented) mixer.seek(presented);
    pending.clear();
    io=nullptr;
    sink.reset();
}

void Audio::Output::outputFailed() {
    if (!pcmOut && reopenedAt<0) {
        reopenedAt=presented;
        resetDevice();
        publish();
        return;
    }
    end(QStringLiteral("audio_device"),presented);
}

void Audio::Output::initDevice() {
    if (pcmOut) { io=pcmOut; floating=true; return; }
    if (!devices) {
        devices=new QMediaDevices(this);
        connect(devices,&QMediaDevices::audioOutputsChanged,this,[this] {
            if (!sink || current.isEmpty()) return;
            if (deviceId==QMediaDevices::defaultAudioOutput().id() && sink->state()!=QAudio::StoppedState) return;
            resetDevice();
            reopenedAt=-1;
            publish();
        });
    }
    if (sink) sink->reset();
    io=nullptr;
    pending.clear();
    auto output=QMediaDevices::defaultAudioOutput();
    deviceId=output.id();
    QAudioFormat f;
    f.setSampleRate(frameRate);
    f.setChannelCount(2);
    f.setSampleFormat(QAudioFormat::Float);
    floating=output.isFormatSupported(f);
    if (!floating) f.setSampleFormat(QAudioFormat::Int16);
    if (!output.isFormatSupported(f)) {
        running=false;
        timer.stop();
        publish();
        post([at=mixer.position()](Audio &audio) {
            emit audio.stateChanged();
            emit audio.failed(QStringLiteral("audio_device"),at);
        });
        return;
    }
    sink=std::make_unique<QAudioSink>(output,f);
    sink->setBufferSize(f.bytesForDuration(120000));
    io=sink->start();
    if (!io) {
        running=false;
        timer.stop();
        publish();
        post([at=mixer.position()](Audio &audio) {
            emit audio.stateChanged();
            emit audio.failed(QStringLiteral("audio_device"),at);
        });
    }
}

void Audio::Output::beginOutput(const QUrl &src,bool paused) {
    stalled.invalidate();
    reopenedAt=-1;
    presented=mixer.position();
    tickStep=0;
    resetBass();
    if (sink) sink->reset();
    pending.clear();
    nextSource.clear();
    hoverSource.clear();
    current=src;
    running=!paused;
    io=nullptr;
    if (running) {
        initDevice();
        if (io) timer.start();
    } else timer.stop();
}
void Audio::Output::pause(bool paused) {
    if (current.isEmpty() || paused==!running) return;
    stalled.invalidate();
    reopenedAt=-1;
    resetBass();
    running=!paused;
    if (paused) {
        timer.stop();
        if (sink) sink->suspend();
    } else {
        if (!io || !sink || sink->state()==QAudio::StoppedState) initDevice();
        else sink->resume();
        if (io) timer.start();
    }
}
void Audio::Output::seek(qint64 at) {
    if (current.isEmpty()) return;
    stalled.invalidate();
    reopenedAt=-1;
    resetBass();
    auto length=mixer.duration();
    at=std::clamp<qint64>(at,0,length>0 ? length-1 : std::max<qint64>(0,at));
    if (!mixer.seek(at)) {
        mixer.start(current,at,length);
        beginOutput(current,!running);
        return;
    }
    presented=at;
    pending.clear();
    if (sink) {
        // Qt 6.8 on Windows reuses the stopped WASAPI client after reset/start.
        // Its old queue can still be full, leaving no room for the first write
        // that would restart playback. Drop it and reopen on the next pump so
        // rapid seeks share one device open. A paused seek waits for resume.
        io=nullptr;
        sink.reset();
    }
}
void Audio::Output::stop() {
    resetBass();
    timer.stop();
    if (sink) sink->reset();
    io=nullptr;
    pending.clear();
    running=false;
    mixer.stop();
    presented=0;
    current.clear();
    nextSource.clear();
    hoverSource.clear();
}
void Audio::Output::resetBass() {
    ++bassGeneration;
    meter={};
    drops={};
}

void Audio::Output::analyzeBass(std::span<const float> pcm,std::span<const float> future) {
    // Sample only data the decoder already has. Never wait for more audio,
    // request network data or move the playback cursor for a visual cue.
    const auto frames=int(pcm.size()/2);
    if (future.empty()) {
        if (visualEnabled) drops.gap(frames);
    } else if (const int cue=drops.inspect(future)) {
        const auto queued=sink ? std::max<qsizetype>(0,sink->bufferSize()-sink->bytesFree()) : 0;
        const int lead=sink ? int(sink->format().durationForBytes(queued)/1000) : 0;
        const int delay=std::max(0,lead+cue*1000/frameRate-24);
        post([delay](Audio &audio) { emit audio.dropApproaching(delay); });
        QTimer::singleShot(delay,Qt::PreciseTimer,this,[this,generation=bassGeneration] {
            if (generation==bassGeneration && running && bassEnabled && !background)
                post([](Audio &audio) { emit audio.dropHit(); });
        });
    }
    // Analyze the final mix once, before conversion or partial device writes.
    const double gain=std::max(.001,outputGain);
    for (size_t i=0;i+1<pcm.size();i+=2) {
        const auto hit=meter.sample((pcm[i]+pcm[i+1])*.5,gain,visualEnabled);
        if (!hit.bass && !hit.snap) continue;
        const auto queued=sink ? std::max<qsizetype>(0,sink->bufferSize()-sink->bytesFree()) : 0;
        const int lead=sink ? int(sink->format().durationForBytes(queued)/1000) : 0;
        const auto generation=bassGeneration;
        auto schedule=[this,lead,generation](int advance,auto event) {
            QTimer::singleShot(std::clamp(lead-advance,0,250),this,[this,generation,event] {
                if (generation==bassGeneration && running && bassEnabled && !background)
                    post(event);
            });
        };
        // A roll and a bass peak can share a hop but need different lead times.
        if (hit.snap) {
            const int offset=int((i/2+1)*1000/frameRate);
            schedule(VisualMeter::attackMs-offset+30,[hit](Audio &audio) { emit audio.drumHit(hit.impact,hit.snap); });
        }
        if (hit.bass) schedule(54,[strength=hit.bass](Audio &audio) { emit audio.bassHit(strength); });
    }
}

void Audio::Output::pump() {
    if (!running) return;
    if (!io) {
        initDevice();
        if (!io) return;
    }
    if (!pcmOut && sink->state()==QAudio::StoppedState) {
        outputFailed();
        return;
    }
    const auto stride=pcmOut ? 8 : sink->format().bytesPerFrame();
    bool wrote=false;
    for (int pass=0; pass<(pcmOut ? 1 : 6); ++pass) {
        if (!pending.remaining) {
            auto frames=pcmOut ? OutputBlock::capacity : std::min<qsizetype>(OutputBlock::capacity,sink->bytesFree()/stride);
            if (frames<1) break;
            const bool monitor=!background && bassEnabled && outputGain>0;
            std::span<float> future;
            if (monitor && visualEnabled) future=lookahead;
            int n=mixer.render({pending.samples.data(),size_t(frames*2)},future.empty() ? nullptr : &future);
            if (mixer.takeTransition()) {
                presented=0;
                reopenedAt=-1;
                resetBass();
                current=std::exchange(nextSource,{});
                ++owner.generation;
                publish();
                post([](Audio &audio) { emit audio.transitioned(); });
            }
            if (!n) {
                if (mixer.ended() && (pcmOut || sink->state()==QAudio::IdleState)) {
                    end(mixer.error(),mixer.position());
                    return;
                }
                break;
            }
            if (monitor) analyzeBass({pending.samples.data(),size_t(n)*2},future);
            if (!floating)
                for (int j=0;j<n*2;++j) pending.converted[j]=qint16(pending.samples[j]*32767);
            pending.offset=0;
            pending.remaining=n*stride;
        }
        const auto *bytes=floating ? reinterpret_cast<const char *>(pending.samples.data())
                                   : reinterpret_cast<const char *>(pending.converted.data());
        const auto written=io->write(bytes+pending.offset,pending.remaining);
        if (written<0) {
            outputFailed();
            return;
        }
        if (!written) break;
        wrote=true;
        pending.offset+=written;
        pending.remaining-=written;
    }
    // A slow CDN has no PCM to write. Only time out the device when ready
    // samples cannot advance, or a finished stream never drains.
    if (wrote) {
        stalled.invalidate();
    } else if (!pending.remaining && !mixer.ready() && !mixer.ended()) {
        stalled.invalidate();
    } else if (!stalled.isValid()) {
        stalled.start();
    } else if (stalled.hasExpired(1500)) {
        outputFailed();
        return;
    }
    const auto queued=sink ? std::max<qsizetype>(0,sink->bufferSize()-sink->bytesFree()) : 0;
    presented=std::max(presented,mixer.position((queued+pending.remaining+stride-1)/stride));
    // Filling the new device's queue is not proof that it is consuming PCM.
    if (reopenedAt>=0 && presented-reopenedAt>=250) reopenedAt=-1;
    publish();
    if (++tickStep>=(background ? 8 : 5)) { tickStep=0; pulse(true); }
    else if (!background && owner.lyricsActive.load()) pulse(false);
}
