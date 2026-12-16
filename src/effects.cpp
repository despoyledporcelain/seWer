#include "effects.h"
#include "media.h"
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

void Processor::reset() {
    auto f = config;
    *this=Processor();
    configure(f);
}

void Processor::configure(const Effects &next) {
    if (first) gain=next.volume;
    if (first || next.gains!=config.gains) {
        equalize=false;
        for (int i=0;i<7;++i) {
            filters[i].set(i,next.gains[i]);
            equalize |= next.gains[i]!=0;
        }
    }
    if (config.spatial!=next.spatial) std::fill(delay.begin(),delay.end(),0);
    first=false;
    config=next;
}

void Processor::process(std::span<float> samples) {
    const double x=config.orbit ? config.x*std::cos(phase)-config.z*std::sin(phase) : config.x;
    const double pan=qBound(-1.,x,1.)*(config.phones?.92:.68);
    const double left=std::sqrt(1-pan), right=std::sqrt(1+pan);
    const double dist=1-.18*std::hypot(config.x,config.z);
    const double gainStep=(config.volume-gain)/std::max<size_t>(1,samples.size()/2);
    if (config.spatial && config.orbit)
        phase=std::fmod(phase+pi*samples.size()/(Media::rate*config.period),2*pi);
    std::array<float,5> meters{};
    for (size_t i=0;i+1<samples.size();i+=2) {
        double l=samples[i],r=samples[i+1];
        if (equalize) for (auto &eq : filters) {
            l=eq.run(l,0); r=eq.run(r,1);
        }
        if (config.spatial) {
            auto center=(l+r)*.5, side=(l-r)*.5*config.width;
            auto echoL=delay[cursor], echoR=delay[cursor+1];
            delay[cursor]=float(l+echoR*.35);
            delay[cursor+1]=float(r+echoL*.39);
            cursor=(cursor+2)%int(delay.size());
            l=std::lerp(l,dist*((center+side)*left+echoL*config.room*.36),config.mix);
            r=std::lerp(r,dist*((center-side)*right+echoR*config.room*.36),config.mix);
        }
        auto mono=(l+r)*.5;
        sub+=.00977*(mono-sub);
        low+=.02966*(mono-low);
        mid+=.18896*(mono-mid);
        high+=.54406*(mono-high);
        meters[0]=std::max(meters[0],float(std::abs(sub)));
        meters[1]=std::max(meters[1],float(std::abs(low-sub)));
        meters[2]=std::max(meters[2],float(std::abs(mid-low)));
        meters[3]=std::max(meters[3],float(std::abs(high-mid)));
        meters[4]=std::max(meters[4],float(std::abs(mono-high)));
        gain+=gainStep;
        peak=std::max(peak*.9997f,float(std::max(std::abs(l),std::abs(r))*gain));
        const auto amp=gain/std::max(1.f,peak);
        samples[i]=float(qBound(-1.,l*amp,1.));
        samples[i+1]=float(qBound(-1.,r*amp,1.));
    }
    gain=config.volume;
    for (size_t i=0;i<bands.size();++i) bands[i]=std::max(bands[i]*.86f, std::min(1.f,meters[i]*3));
}
