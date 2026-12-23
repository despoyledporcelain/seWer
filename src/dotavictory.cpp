#include "dotavictory.h"
#include <QFileInfo>

namespace {
constexpr qint64 cue=15000;
}

DotaVictory::DotaVictory(Cloud &source,QIODevice *sink) : cloud(source),pcmOut(sink) {
    deadline.setSingleShot(true);
    idle.setSingleShot(true);
    connect(&deadline,&QTimer::timeout,this,[this] { failed("error"); });
    connect(&idle,&QTimer::timeout,this,&DotaVictory::releaseIdle);
    connect(&gsi,&DotaGsi::changed,this,&DotaVictory::statusChanged);
    connect(&gsi,&DotaGsi::inGameChanged,this,&DotaVictory::inGameChanged);
    connect(&gsi,&DotaGsi::matchStarted,this,[this] { if (celebrationEnabled && !active()) prepare(); });
    connect(&gsi,&DotaGsi::matchEnded,this,[this] { if (!active()) reset(); });
    connect(&gsi,&DotaGsi::won,this,&DotaVictory::celebrate);
}

void DotaVictory::setCelebrationEnabled(bool enabled) {
    celebrationEnabled=enabled;
    if (!enabled) stop();
}

void DotaVictory::configure(bool enabled,const QString &file) {
    stop();
    localFile=file;
    if (enabled || gsi.status()!="off") gsi.configure(enabled);
}

void DotaVictory::setVolume(double volume) {
    gain=volume;
    if (!music) return;
    Effects settings;
    settings.volume=gain;
    music->setEffects(settings);
}

Audio &DotaVictory::output() {
    if (!music) {
        music=std::make_unique<Audio>(nullptr,pcmOut);
        setVolume(gain);
        music->monitorBass(true);
        connect(music.get(),&Audio::bassHit,this,&DotaVictory::beat);
        connect(music.get(),&Audio::tick,this,&DotaVictory::progress);
        connect(music.get(),&Audio::finished,this,&DotaVictory::stop);
        connect(music.get(),&Audio::failed,this,[this] { failed("error"); });
    }
    return *music;
}

bool DotaVictory::simulate(const QString &password) {
    if (!celebrationEnabled || password!="1337") return false;
    celebrate("radiant",38,29,"13 / 3 / 7");
    return true;
}

void DotaVictory::celebrate(QString team,int radiant,int dire,QString kda) {
    if (!celebrationEnabled || active()) return;
    side=team;
    radiantKills=radiant;
    direKills=dire;
    score=kda;
    mode="loading";
    emit changed();
    if (ready) begin();
    else if (!preparing) prepare();
}

void DotaVictory::prepare() {
    if (preparing || ready) return;
    preparing=true;
    idle.stop();
    deadline.start(20000);
    const auto current=[this,id=++generation] { return generation==id; };
    const auto staged=[this,current](bool ok) {
        if (!current()) return;
        if (!ok || (music->duration()>0 && music->duration()<=cue)) { failed("error"); return; }
        deadline.stop();
        preparing=false;
        ready=true;
        if (active()) begin();
    };
    // A separate paused deck keeps the first samples at 00:15 ready without
    // touching the normal playlist, its prefetch buffers or listening history.
    if (!localFile.isEmpty() && QFileInfo(localFile).isFile()) {
        output().stage(QUrl::fromLocalFile(localFile),cue,0,true,staged,10000);
        return;
    }
    if (!cloud.connected()) { failed("login"); return; }
    cloud.trackByLink(link(),[this,current,staged](Tracks tracks,QString error) {
        if (!current()) return;
        if (!error.isEmpty() || tracks.isEmpty() || tracks.first().duration<=cue) {
            failed(error=="login" || error=="expired" ? "login" : "error");
            return;
        }
        const auto track=tracks.first();
        cloud.resolve(track,[this,current,staged](QUrl,QString error) {
            if (current()) staged(error.isEmpty());
        },[this,current,length=track.duration](QUrl url,bool more,auto done) {
            if (current()) output().stage(url,cue,length,true,std::move(done),more ? 3500 : 10000);
        },current);
    });
}

void DotaVictory::begin() {
    emit interruptPlayback();
    mode="playing";
    music->pause(false);
    emit progress();
    emit changed();
}

void DotaVictory::failed(const QString &reason) {
    reset();
    if (!active()) return;
    mode=reason;
    emit changed();
}

void DotaVictory::reset() {
    ++generation;
    deadline.stop();
    preparing=ready=false;
    if (music) {
        music->stop();
        // Let Audio finish its current signal or stage callback before release.
        idle.start(0);
    }
}

void DotaVictory::releaseIdle() {
    if (!ready && !preparing) music.reset();
}

void DotaVictory::stop() {
    reset();
    if (!active()) return;
    mode.clear();
    side.clear();
    radiantKills=direKills=-1;
    score.clear();
    emit changed();
}
