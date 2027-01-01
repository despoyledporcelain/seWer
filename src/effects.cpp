#include "effects.h"
#include "media.h"
#include <algorithm>
#include <cmath>
#include <numbers>

namespace {
constexpr double pi = std::numbers::pi;
constexpr double hz[] = {60,170,350,1000,3500,8000,15000};
double value(const QVariantMap &m, const QString &key, double fallback, double min, double max) {
    bool ok;
    auto v=m.value(key).toDouble(&ok);
    return ok && std::isfinite(v) ? qBound(min,v,max) : fallback;
}
}

Effects Effects::from(const QVariantMap &data) {
    Effects f;
    auto gains=data.value("eqGains").toList();
    if (data.value("eqOn").toBool() && gains.size()==7)
        for (int i=0;i<7;++i) f.gains[i]=qBound(-12.,gains.at(i).toDouble(),12.);
    f.volume=value(data,"volume",.7,0,1);
    f.speed=value(data,"speed",1,.75,1.25);
    f.pitch=std::round(value(data,"pitch",0,-12,12));
    f.shiftPitch=data.value("shiftPitch",true).toBool();
    f.fade=value(data,"crossfade",0,0,12);
    f.curve=data.value("crossfadeCurve","power").toString();
    f.smart=data.value("crossfadeSmart",true).toBool();
    f.intro=value(data,"crossfadeIntro",0,0,10);
    auto s=data.value("spatial").toMap();
    f.spatial=s.value("enabled").toBool();
    f.orbit=s.value("mode")=="orbit";
    f.phones=s.value("output")!="speakers";
    f.x=value(s,"x",.62,-1,1);
    f.z=value(s,"z",0,-1,1);
    auto r=std::max(1.,std::hypot(f.x,f.z));
    f.x/=r; f.z/=r;
    f.mix=value(s,"mix",70,0,100)/100;
    f.room=value(s,"room",15,0,100)/100;
    f.width=value(s,"width",65,0,100)/100;
    f.period=value(s,"period",20,4,60);
    return f;
}

QVariantList Effects::preset(const QString &name) {
    static const QMap<QString,QVariantList> presets{
        {"flat",{0,0,0,0,0,0,0}}, {"bass",{7,5,1,-1,-1,0,1}},
        {"vocal",{-3,-1,2,5,3,1,0}}, {"treble",{-2,-1,0,0,2,4,5}},
        {"punch",{-1,4,3,-1,0,1,-1}}, {"air",{-1,-2,-1,0,0,1,6}},
        {"rock",{3,2,-1,-2,2,3,2}}, {"electro",{4,3,0,-2,0,2,3}}
    };
    return presets.value(name);
}

double Effects::introSeconds(double duration) const {
    return duration>0 ? std::min(intro,duration/4) : intro;
}

double Effects::fadeSeconds(double outgoing, double incoming) const {
    auto t=fade;
    if (smart) for (auto len : {outgoing, incoming-introSeconds(incoming)})
        if (len>0) t=std::min(t,len/(speed*4));
    return t;
}

std::pair<float,float> Effects::envelope(double progress) const {
    auto p=qBound(0.,progress,1.);
    if (curve=="linear" || p==0 || p==1) return {float(1-p),float(p)};
    if (curve=="smooth") p=p*p*(3-2*p);
    return {float(std::cos(p*pi/2)),float(std::sin(p*pi/2))};
}

void Processor::Filter::set(int index, double gain) {
    const double A=std::pow(10.,gain/40.);
    const double omega=2*pi*hz[index]/Media::rate, c=std::cos(omega), s=std::sin(omega);
    double a0;
    if (index==0 || index==6) {
        const double sign=index==0 ? 1 : -1;
        const double beta=std::sqrt(2*A)*s;
        const double sum=A+1, diff=A-1;
        b0=A*(sum-sign*diff*c+beta);
        b1=2*A*(sign*diff-sum*c);
        b2=A*(sum-sign*diff*c-beta);
        a0=sum+sign*diff*c+beta;
        a1=-2*(sign*diff+sum*c);
        a2=sum+sign*diff*c-beta;
    } else {
        const auto alpha=s/2;
        b0=1+alpha*A; b1=-2*c; b2=1-alpha*A;
        a0=1+alpha/A; a1=-2*c; a2=1-alpha/A;
    }
    b0/=a0; b1/=a0; b2/=a0; a1/=a0; a2/=a0;
}

double Processor::Filter::run(double input, int ch) {
    double out=input*b0+z1[ch];
    z1[ch]=b1*input-a1*out+z2[ch];
    z2[ch]=b2*input-a2*out;
    return out;
}

void Processor::Equalizer::prepare(const std::array<double,7> &target) {
    gains=target;
    count=0;
    for (int i=0;i<7;++i) {
        if (target[i]==0) continue;
        auto &filter=filters[count++];
        filter=Filter{};
        filter.set(i,target[i]);
    }
}

void Processor::Equalizer::run(double &left,double &right) {
    for (int i=0;i<count;++i) {
        left=filters[i].run(left,0);
        right=filters[i].run(right,1);
    }
}

void Processor::reset() {
    auto f = config;
    *this=Processor();
    configure(f);
}

void Processor::configure(const Effects &next) {
    if (first) {
        gain=next.volume;
        eq.prepare(next.gains);
    }
    first=false;
    config=next;
}

void Processor::process(std::span<float> samples,bool meter,bool overlay) {
    const auto frames=samples.size()/2;
    if (!frames) return;
    // Crossfade two stable filters rather than changing feedback coefficients
    // underneath an existing delay state. Coalesce rapid slider edits.
    constexpr int eqFrames=Media::rate*15/1000;
    if (!eqRemaining && eq.gains!=config.gains) {
        previousEq=eq;
        eq.prepare(config.gains);
        eqRemaining=eqFrames;
    }
    SpatialMix target{1,1,0,0,0};
    if (config.spatial) {
        const double x=config.orbit ? config.x*std::cos(phase)-config.z*std::sin(phase) : config.x;
        const double pan=qBound(-1.,x,1.)*(config.phones?.92:.68);
        const double wet=(1-.18*std::hypot(config.x,config.z))*config.mix;
        const double dry=1-config.mix;
        const double left=wet*std::sqrt(1-pan)*.5, right=wet*std::sqrt(1+pan)*.5;
        target={dry+left*(1+config.width), dry+right*(1+config.width),
                left*(1-config.width),right*(1-config.width),wet*config.room*.36};
        if (config.orbit)
            phase=std::fmod(phase+2*pi*frames/(Media::rate*config.period),2*pi);
    }
    // Smooth panning, width, room and bypass in the sample domain.
    constexpr int stageFrames=Media::rate/100;
    if (target!=stageGoal) {
        stageGoal=target;
        stageRemaining=stageFrames;
        for (size_t j=0;j<stage.size();++j) stageStep[j]=(target[j]-stage[j])/stageFrames;
    }
    const bool renderStage=config.spatial || stageRemaining;
    if (!meter) bands.fill(0);
    if (!overlay) islandBands.fill(0);
    if (!meter && !overlay) {
        sub=low=lowerMid=mid=high=0;
        // A peak at or below unity cannot affect this or any later sample.
        // Keep the normal path for overloads, limiter release and all ramps.
        if (!renderStage && !eq.count && !eqRemaining && gain==config.volume && peak<=1.f &&
            std::all_of(samples.begin(),samples.end(),[this](float v) { return std::abs(v)*gain<=1.; })) {
            if (gain!=1.) for (auto &v : samples) v=float(v*gain);
            return;
        }
    }
    const double gainStep=(config.volume-gain)/frames;
    std::array<float,5> meters{};
    std::array<double,6> energy{};
    for (size_t i=0;i+1<samples.size();i+=2) {
        double l=samples[i],r=samples[i+1];
        if (eqRemaining) {
            double oldL=l,oldR=r;
            previousEq.run(oldL,oldR);
            eq.run(l,r);
            const double t=1.-double(eqRemaining--)/eqFrames;
            const double weight=t*t*(3-2*t);
            l=std::lerp(oldL,l,weight);
            r=std::lerp(oldR,r,weight);
        } else if (eq.count) {
            eq.run(l,r);
        }
        if (renderStage) {
            if (stageRemaining) {
                for (size_t j=0;j<stage.size();++j) stage[j]+=stageStep[j];
                if (!--stageRemaining) stage=stageGoal;
            }
            auto echoL=delay[cursor], echoR=delay[cursor+1];
            delay[cursor]=float(l+echoR*.35);
            delay[cursor+1]=float(r+echoL*.39);
            cursor=(cursor+2)%int(delay.size());
            const double left=l*stage[0]+r*stage[2]+echoL*stage[4];
            r=r*stage[1]+l*stage[3]+echoR*stage[4];
            l=left;
        }
        if (meter || overlay) {
            auto mono=(l+r)*.5;
            sub+=.00977*(mono-sub);
            low+=.02966*(mono-low);
            mid+=.18896*(mono-mid);
            high+=.54406*(mono-high);
            if (meter) {
                meters[0]=std::max(meters[0],float(std::abs(sub)));
                meters[1]=std::max(meters[1],float(std::abs(low-sub)));
                meters[2]=std::max(meters[2],float(std::abs(mid-low)));
                meters[3]=std::max(meters[3],float(std::abs(high-mid)));
                meters[4]=std::max(meters[4],float(std::abs(mono-high)));
            }
            if (overlay) {
                // Split the broad mid band at 650 Hz. Keep the existing five peak meters intact.
                lowerMid+=.08157*(mono-lowerMid);
                const std::array<double,6> signal{sub,low-sub,lowerMid-low,mid-lowerMid,high-mid,mono-high};
                for (size_t j=0;j<signal.size();++j) energy[j]+=signal[j]*signal[j];
            }
        }
        gain+=gainStep;
        peak=std::max(peak*.9997f,float(std::max(std::abs(l),std::abs(r))*gain));
        const auto amp=gain/std::max(1.f,peak);
        samples[i]=float(qBound(-1.,l*amp,1.));
        samples[i+1]=float(qBound(-1.,r*amp,1.));
    }
    if (renderStage && !config.spatial && !stageRemaining) std::fill(delay.begin(),delay.end(),0);
    gain=config.volume;
    if (meter)
        for (size_t i=0;i<bands.size();++i) bands[i]=std::max(bands[i]*.86f, std::min(1.f,meters[i]*3));
    if (overlay) {
        // Hold short transients across display frames regardless of the audio block size.
        const auto decay=float(std::exp(-double(frames)/(.045*Media::rate)));
        for (size_t i=0;i<energy.size();++i)
            islandBands[i]=std::max(islandBands[i]*decay,float(std::sqrt(energy[i]/frames)));
    } else lowerMid=low;
}
