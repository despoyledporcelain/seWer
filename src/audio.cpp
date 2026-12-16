#include "audio.h"
#include "media.h"
#include "hls.h"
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

struct Pipe {
    Media::Cancel cancelled = std::make_shared<std::atomic_bool>(false);
    std::mutex mutex;
    std::condition_variable space;
    std::deque<std::vector<float>> blocks;
    int frames = 0;
    int offset = 0;
    int behind=0, limit=bufferFrames;
    size_t cursor=0;
    qint64 requested=-1;
    std::atomic_bool seeking{false};
    QElapsedTimer latency;
    bool remote=false, active=false;

    // cursor/offset point into blocks. behind and frames are stereo frame
    // counts on either side, including the partially consumed block.
    void trimHistory() {
        const int retain=remote ? frameRate*30 : bufferFrames;
        while (cursor && behind-int(blocks.front().size()/2)>=retain) {
            behind-=int(blocks.front().size()/2);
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

    bool push(std::vector<float> data) {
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
        blocks.push_back(std::move(data));
        return true;
    }

    void decode(const QUrl &url, qint64 at,HlsNetwork *network) {
        auto input=std::make_unique<Media>(cancelled,network,&seeking);
        bool opened=input->open(url,at);
        while (!cancelled->load()) {
            if (opened) {
                if (input->duration()>0) duration=input->duration();
                soundtouch::SoundTouch stretch;
                stretch.setSampleRate(frameRate);
                stretch.setChannels(2);
                std::vector<float> buffer;
                double prevRate=1,prevPitch=0;
                bool prevShift=true, processed=false;
                auto receive=[&] {
                    std::vector<float> out(blockFrames*2);
                    while (auto n=stretch.receiveSamples(out.data(),blockFrames)) {
                        out.resize(n*2);
                        if (!push(std::move(out))) return false;
                        out.resize(blockFrames*2);
                    }
                    return true;
                };
                while (!cancelled->load()) {
                    {
                        std::lock_guard lock(mutex);
                        if (requested>=0) break;
                    }
                    if (!input->next(buffer)) break;
                    double speed, semitones;
                    bool changePitch;
                    {
                        std::lock_guard lock(mutex);
                        speed=rate; semitones=pitch; changePitch=shift;
                    }
                    if (!processed && speed==1 && semitones==0) {
                        if (!push(std::move(buffer))) return;
                        continue;
                    }
                    if (!processed || speed!=prevRate || prevPitch!=semitones || prevShift!=changePitch) {
                        stretch.setRate(changePitch ? speed : 1);
                        stretch.setTempo(changePitch ? 1 : speed);
                        stretch.setPitchSemiTones(semitones);
                        prevRate=speed; prevShift=changePitch; prevPitch=semitones;
                        processed=true;
                    }
                    stretch.putSamples(buffer.data(),unsigned(buffer.size()/2));
                    if (!receive()) return;
                }
                if (processed && !cancelled->load()) { stretch.flush(); receive(); }
            }
            std::unique_lock lock(mutex);
            if (requested<0) {
                error=input->error();
                done=true;
                space.wait(lock,[this]{return requested>=0 || cancelled->load();});
            }
            if (cancelled->load()) return;
            // Coalesce bursts before an expensive remote seek. PCM hits
            // bypass this worker entirely.
            if (remote) {
                space.wait_for(lock,std::chrono::milliseconds(25),[this]{return cancelled->load();});
                if (cancelled->load()) return;
            }
            at=std::exchange(requested,-1);
            seeking=false;
            lock.unlock();
            if (!opened || !input->seek(at)) {
                if (seeking || cancelled->load()) continue;
                input=std::make_unique<Media>(cancelled,network,&seeking);
                opened=input->open(url,at);
            }
        }
    }
};
}

class Stream {
public:
    Stream(QThreadPool &pool, QUrl url, qint64 start, qint64 duration, const Effects &settings,HlsNetwork *network)
        : pipe(std::make_shared<Pipe>()), ms(start) {
        pipe->duration=duration;
        pipe->remote=!url.isLocalFile();
        if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING")) pipe->latency.start();
        set(settings);
        pool.start([p=pipe,url=std::move(url),start,network] {
            if (p->cancelled->load()) return;
            try { p->decode(url,start,network); }
            catch (const std::exception &ex) { std::lock_guard lock(p->mutex); p->cancelled->store(true); p->error=QString::fromUtf8(ex.what()); p->done=true; }
        });
    }
    ~Stream() {
        {
            std::lock_guard lock(pipe->mutex);
            pipe->cancelled->store(true);
        }
        pipe->space.notify_one();
    }
    void set(const Effects &settings) {
        std::lock_guard lock(pipe->mutex);
        const bool changed=pipe->rate!=settings.speed || pipe->pitch!=settings.pitch || pipe->shift!=settings.shiftPitch;
        if (changed && pipe->active && pipe->remote && !pipe->cancelled->load()) pipe->request(qRound64(ms));
        pipe->rate=settings.speed;
        pipe->pitch=settings.pitch;
        pipe->shift=settings.shiftPitch;
    }
    bool seek(qint64 at) {
        std::lock_guard lock(pipe->mutex);
        auto &p=*pipe;
        if (p.cancelled->load()) return false;
        const auto delta=qRound64((at-ms)*frameRate/1000.);
        if (p.requested<0 && delta>=-p.behind && delta<p.frames && p.rate==1 && p.pitch==0) {
            p.frames-=int(delta);
            p.behind+=int(delta);
            p.offset+=int(delta)*2;
            while (p.offset<0) p.offset+=int(p.blocks[--p.cursor].size());
            while (p.offset>=int(p.blocks[p.cursor].size())) p.offset-=int(p.blocks[p.cursor++].size());
            p.trimHistory();
            p.space.notify_one();
            if (qEnvironmentVariableIsSet("SEWER_AUDIO_TIMING")) qInfo()<<"seek PCM cache hit";
        } else p.request(at);
        ms=at;
        return true;
    }
    int read(std::span<float> dst) {
        std::unique_lock lock(pipe->mutex);
        pipe->active=true;
        if (pipe->remote) pipe->limit=frameRate*30;
        const int frames=std::min(pipe->frames,int(dst.size()/2));
        int left=frames*2;
        auto out=dst.data();
        while (left>0) {
            const auto &v=pipe->blocks[pipe->cursor];
            const int n=std::min(left,int(v.size())-pipe->offset);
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
        ms+=frames*1000.*pipe->rate/frameRate;
        lock.unlock();
        if (frames>0) pipe->space.notify_one();
        return frames;
    }
    int available() const {
        std::lock_guard lock(pipe->mutex);
        return pipe->frames;
    }
    bool ended() const { return pipe->done && !available(); }
    QString error() const { return pipe->done ? pipe->error : QString(); }
    std::shared_ptr<Pipe> pipe;
    double ms;
};

Mixer::Mixer() {
    pool.setMaxThreadCount(3);
    pool.setThreadPriority(QThread::NormalPriority);
    processor.configure(config);
}
Mixer::~Mixer() { cancelStage(); stop(); pool.waitForDone(); }
HlsNetwork *Mixer::networkFor(const QUrl &url) {
    if (url.isLocalFile() || !url.path().endsWith(".m3u8",Qt::CaseInsensitive)) return nullptr;
    if (!network) network=std::make_unique<HlsNetwork>();
    return network.get();
}

void Mixer::configure(Effects next) {
    config=std::move(next);
    for (Stream *s : {active.get(),standby.get(),tail.get(),candidate.get()}) if (s) s->set(config);
    processor.configure(config);
}

void Mixer::stop() {
    active.reset(); standby.reset(); tail.reset();
    if (!candidate) pool.clear();
    switched=false;
    fadeSamples=fadeStep=0;
    processor.reset();
}

bool Mixer::seek(qint64 at) {
    if (!active || !active->seek(at)) return false;
    cancelStage();
    // The next deck has its own decoder and is unaffected by this seek.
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
}

// Keep the old stream usable while the first decoded frames are pending.
void Mixer::stage(const QUrl &url,qint64 at,qint64 length) {
    candidate=std::make_unique<Stream>(pool,url,at,length,config,networkFor(url));
}
void Mixer::cancelStage() { candidate.reset(); }
bool Mixer::stageReady() const { return candidate && candidate->available()>0; }
bool Mixer::stageFailed() const { return candidate && candidate->ended(); }
void Mixer::activate() {
    if (!stageReady()) return;
    stop();
    active=std::move(candidate);
}

void Mixer::prepare(const QUrl &url,qint64 length) {
    standby.reset();
    auto at=config.fade>0 ? qRound64(config.introSeconds(length/1000.)*1000) : 0;
    standby=std::make_unique<Stream>(pool,url,at,length,config,networkFor(url));
}
bool Mixer::takePrepared(qint64 at) {
    if (candidate || !prepared() || qRound64(standby->ms)!=at) return false;
    candidate=std::move(standby);
    return true;
}
void Mixer::cancelNext() { standby.reset(); }
bool Mixer::takeTransition() { return std::exchange(switched,false); }
bool Mixer::ended() const { return active && active->ended() && !prepared(); }
bool Mixer::ready() const { return active && active->available()>0; }
bool Mixer::prepared() const { return standby && standby->available()>0; }
qint64 Mixer::position() const { return active ? qRound64(active->ms) : 0; }
qint64 Mixer::duration() const { return active ? active->pipe->duration.load() : 0; }
QString Mixer::error() const { return active ? active->error() : QString(); }

int Mixer::render(std::span<float> out) {
    if (!active || out.empty()) return 0;
    if (prepared() && !switched) {
        const double seconds=config.fadeSeconds(duration()/1000.,standby->pipe->duration.load()/1000.);
        const double remaining=std::max(0.,(duration()-active->ms)/(1000*config.speed));
        if (active->ended() || (duration()>0 && seconds>0 && remaining<=seconds && ready())) {
            fadeStep=0;
            fadeSamples=active->ended() ? 0 : qRound(std::min(seconds,remaining)*frameRate);
            tail=std::move(active);
            active=std::move(standby);
            switched=true;
            if (!fadeSamples) tail.reset();
        }
    }
    auto frames=active->read(out);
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
    processor.process(out.first(frames*2));
    return frames;
}

Audio::Audio(QObject *parent,QIODevice *output) : QObject(parent),pcmOut(output) {
    timer.setInterval(pcmOut ? 20 : 12);
    timer.setTimerType(Qt::PreciseTimer);
    connect(&timer,&QTimer::timeout,this,&Audio::pump);
    preparing.setInterval(12);
    stageTimeout.setSingleShot(true);
    connect(&stageTimeout,&QTimer::timeout,this,[this] {
        if (mixer.stageReady()) { pollStage(); return; }
        auto done=std::exchange(onReady,{});
        cancelStage();
        if (done) done(false);
    });
    connect(&preparing,&QTimer::timeout,this,&Audio::pollStage);
}
Audio::~Audio() { cancelStage(); stop(); }

void Audio::initDevice() {
    if (pcmOut) { io=pcmOut; floating=true; return; }
    if (!devices) {
        devices=new QMediaDevices(this);
        connect(devices,&QMediaDevices::audioOutputsChanged,this,[this] {
            if (sink && sink->state()!=QAudio::StoppedState && !running) return;
            if (running) initDevice();
        });
    }
    if (sink) sink->reset();
    io=nullptr;
    pending.clear();
    auto output=QMediaDevices::defaultAudioOutput();
    QAudioFormat f;
    f.setSampleRate(frameRate);
    f.setChannelCount(2);
    f.setSampleFormat(QAudioFormat::Float);
    floating=output.isFormatSupported(f);
    if (!floating) f.setSampleFormat(QAudioFormat::Int16);
    if (!output.isFormatSupported(f)) {
        running=false;
        timer.stop();
        emit stateChanged();
        emit failed(QStringLiteral("audio_device"));
        return;
    }
    sink=std::make_unique<QAudioSink>(output,f);
    sink->setBufferSize(f.bytesForDuration(120000));
    io=sink->start();
    if (!io) {
        running=false;
        timer.stop();
        emit stateChanged();
        emit failed(QStringLiteral("audio_device"));
    }
}

void Audio::play(const QUrl &src,qint64 at,qint64 length,bool paused) {
    cancelStage();
    mixer.start(src,at,length);
    beginOutput(src,paused);
    emit stateChanged();
    emit tick();
}

void Audio::stage(const QUrl &src,qint64 at,qint64 length,bool paused,std::function<void(bool)> ready,int timeout) {
    cancelStage();
    staged=src;
    stagedPaused=paused;
    onReady=std::move(ready);
    mixer.stage(src,at,length);
    preparing.start();
    if (timeout>0) stageTimeout.start(timeout);
}

bool Audio::stagePrepared(qint64 at,bool paused,std::function<void(bool)> ready) {
    if (nextSource.isEmpty() || !mixer.takePrepared(at)) return false;
    staged=std::exchange(nextSource,{});
    stagedPaused=paused;
    onReady=std::move(ready);
    // Let Player finish binding the queue row before invoking the commit.
    QTimer::singleShot(0,this,&Audio::pollStage);
    return true;
}

void Audio::cancelStage() {
    stageTimeout.stop();
    preparing.stop();
    mixer.cancelStage();
    staged.clear();
    onReady={};
}

void Audio::pollStage() {
    if (!mixer.stageReady() && !mixer.stageFailed()) return;
    stageTimeout.stop();
    preparing.stop();
    auto done=std::exchange(onReady,{});
    if (!mixer.stageReady()) {
        cancelStage();
        done(false);
        return;
    }
    mixer.activate();
    beginOutput(std::exchange(staged,{}),stagedPaused);
    done(true);
    emit stateChanged();
    emit tick();
}

void Audio::beginOutput(const QUrl &src,bool paused) {
    resetBass();
    if (sink) sink->reset();
    pending.clear();
    nextSource.clear();
    current=src;
    running=!paused;
    io=nullptr;
    if (running) {
        initDevice();
        if (io) timer.start();
    } else timer.stop();
}
void Audio::prime(const QUrl &src,qint64 length) { nextSource=src; mixer.prepare(src,length); }
void Audio::discard() { nextSource.clear(); mixer.cancelNext(); }
void Audio::setEffects(const Effects &next) {
    outputGain=next.volume;
    mixer.configure(next);
}
void Audio::pause(bool paused) {
    if (current.isEmpty() || paused==!running) return;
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
    emit stateChanged();
}
void Audio::seek(qint64 at) {
    if (current.isEmpty()) return;
    resetBass();
    auto length=duration();
    at=std::clamp<qint64>(at,0,length>0 ? length-1 : std::max<qint64>(0,at));
    cancelStage();
    if (!mixer.seek(at)) { play(current,at,length,!running); return; }
    pending.clear();
    if (sink) {
        sink->reset();
        io=running ? sink->start() : nullptr;
        if (running && !io) initDevice();
    }
    emit tick();
}
void Audio::stop() {
    resetBass();
    timer.stop();
    if (sink) sink->reset();
    io=nullptr;
    pending.clear();
    running=false;
    mixer.stop();
    current.clear();
    nextSource.clear();
}
QVariantList Audio::levels() const {
    auto v=mixer.levels();
    return {v[0],v[1],v[2],v[3],v[4]};
}
void Audio::monitorBass(bool enabled) {
    if (enabled==bassEnabled) return;
    bassEnabled=enabled;
    resetBass();
}

void Audio::resetBass() {
    ++bassGeneration;
    bass={};
}

void Audio::analyzeBass(std::span<const float> pcm) {
    // Analyze the final mix once, before conversion or partial device writes.
    // 20 ms RMS windows avoid triggering on each cycle of a sustained bass note.
    constexpr int window=frameRate/50;
    const double gain=std::max(.001,outputGain);
    for (size_t i=0;i+1<pcm.size();i+=2) {
        const double mono=(pcm[i]+pcm[i+1])*.5;
        // Two cascaded 145 Hz low passes at 48 kHz.
        bass.low+=.0188*(mono-bass.low);
        bass.filtered+=.0188*(bass.low-bass.filtered);
        bass.energy+=bass.filtered*bass.filtered;
        if (++bass.frames<window) continue;
        const double rms=std::sqrt(bass.energy/window)/gain;
        bass.energy=0;
        bass.frames=0;
        const double rise=rms-bass.fast;
        const double gate=std::max({.046,bass.floor*1.28,bass.peak*.42});
        bass.fast+=.48*rise;
        bass.floor+=.055*(rms-bass.floor);
        bass.peak=std::max(rms,bass.peak*.974);
        if (bass.hold>0) { --bass.hold; continue; }
        if (rms<gate || rise<std::max(.019,bass.floor*.32)) continue;
        bass.hold=10;
        const auto strength=std::clamp(.32+rise*2.7+rms*.95,.35,1.);
        // Allow one frame for presentation and the first part of the spring.
        const auto queued=sink ? std::max<qsizetype>(0,sink->bufferSize()-sink->bytesFree()) : 0;
        const int lead=sink ? int(sink->format().durationForBytes(queued)/1000) : 0;
        const auto generation=bassGeneration;
        QTimer::singleShot(std::clamp(lead-54,0,250),this,[this,generation,strength] {
            if (generation==bassGeneration && running && bassEnabled) emit bassHit(strength);
        });
    }
}

void Audio::pump() {
    if (!running || !io) return;
    if (!pcmOut && sink->state()==QAudio::StoppedState && sink->error()!=QAudio::NoError) {
        stop();
        emit stateChanged();
        emit failed(QStringLiteral("audio_device"));
        return;
    }
    const auto stride=pcmOut ? 8 : sink->format().bytesPerFrame();
    for (int pass=0; pass<(pcmOut ? 1 : 6); ++pass) {
        if (pending.isEmpty()) {
            auto frames=pcmOut ? blockFrames : std::min<qsizetype>(blockFrames,sink->bytesFree()/stride);
            if (frames<1) break;
            std::array<float,blockFrames*2> tmp;
            int n=mixer.render({tmp.data(),size_t(frames*2)});
            if (mixer.takeTransition()) {
                resetBass();
                current=std::exchange(nextSource,{});
                emit transitioned();
            }
            if (!n) {
                if (mixer.ended() && (pcmOut || sink->state()==QAudio::IdleState)) {
                    auto error=mixer.error();
                    stop();
                    emit stateChanged();
                    if (error.isEmpty()) emit finished();
                    else emit failed(error);
                    return;
                }
                break;
            }
            if (bassEnabled && outputGain>0) analyzeBass({tmp.data(),size_t(n)*2});
            if (floating) pending=QByteArray(reinterpret_cast<char *>(tmp.data()),n*stride);
            else {
                pending.resize(n*stride);
                auto *pcm=reinterpret_cast<qint16 *>(pending.data());
                for (int j=0;j<n*2;++j) pcm[j]=qint16(tmp[j]*32767);
            }
        }
        auto written=io->write(pending);
        if (written<=0) break;
        pending.remove(0,written);
    }
    if (++tickStep>=5) { tickStep=0; emit tick(); }
}
