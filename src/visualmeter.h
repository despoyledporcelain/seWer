#pragma once

#include "media.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <utility>

// Runs on the output thread. All timing below is in samples or 10 ms hops,
// independent of device write sizes and the scene's frame rate.
class VisualMeter {
public:
    struct Hit {
        double bass=0, impact=0, snap=0;
    };

    // Continuous traits, not a genre label. Sustained lows, onset density,
    // irregular phrasing and percussive weight can coexist and change mid-song.
    struct Character {
        double depth=0, density=0, irregularity=0, drive=0;
    } music;

    Hit sample(double mono,double gain,bool visual=true) {
        // Keep the 145 Hz double low pass and 20 ms integration for the
        // original bass spring. Its gate and cooldown are independent of rolls.
        low+=.0188*(mono-low);
        sub+=.0188*(low-sub);
        bassEnergy+=sub*sub;
        auto bassLevel=[&] { return std::sqrt(std::exchange(bassEnergy,0.)/(2*hop))/gain; };
        // Lyric markers and the victory screen use only the 20 ms bass gate.
        if (!visual) {
            if (++frames<2*hop) return {};
            frames=0;
            return {bassHit(bassLevel())};
        }
        // Separate the thump, the midrange attack and the bright edge. A
        // distorted kick can actually *lower* the sub level on its leading edge.
        lower+=.035*(mono-lower);
        upper+=.19*(mono-upper);
        bodyEnergy+=(lower-sub)*(lower-sub);
        midEnergy+=(upper-lower)*(upper-lower);
        highEnergy+=(mono-upper)*(mono-upper);
        if (++frames<hop) return {};
        frames=0;
        auto rms=[gain](double &energy) {
            return std::sqrt(std::exchange(energy,0.)/hop)/gain;
        };
        const double mid=rms(midEnergy), high=rms(highEnergy);
        auto hit=drums(rms(bodyEnergy)+.75*mid,high+.30*mid);
        half=!half;
        if (!half) {
            const double level=bassLevel();
            hit.bass=bassHit(level);
            const double depth=std::clamp((level-.035)/(.10+mid+high),0.,1.);
            music.depth+=.035*(depth-music.depth);
        }
        return hit;
    }

    // Collect the first 50 ms of an attack so that its click and body are
    // presented together. The device queue lets us schedule back to the onset.
    static constexpr int attackMs=50;

private:
    static constexpr int hopMs=10;
    static constexpr int hop=Media::rate*hopMs/1000;
    static constexpr int attackHops=attackMs/hopMs;
    static constexpr int minSpacing=90/hopMs;
    static constexpr int rollSpan=500/hopMs;
    static constexpr int spacingTolerance=50/hopMs;
    static constexpr int rollHold=600/hopMs;
    static constexpr int idle=rollSpan+1;
    int frames=0, hold=0;
    bool half=false;
    double low=0, sub=0, lower=0, upper=0;
    double bassEnergy=0, bodyEnergy=0, midEnergy=0, highEnergy=0;
    double fast=0, floor=0, peak=0;

    double bassHit(double rms) {
        const double rise=rms-fast;
        const double gate=(std::max)({.046,floor*1.28,peak*.42});
        fast+=.48*rise;
        floor+=.055*(rms-floor);
        peak=(std::max)(rms,peak*.974);
        if (hold>0) { --hold; return 0; }
        if (rms<gate || rise<(std::max)(.019,floor*.32)) return 0;
        hold=10;
        return std::clamp(.32+rise*2.7+rms*.95,.35,1.);
    }

    struct Band {
        double envelope=0, baseline=0;
        double rise(double level) {
            envelope+=.55*(level-envelope);
            const double change=envelope-baseline;
            baseline+=.26*change;
            return change;
        }
    } body, edge;
    int age=idle, roll=0;
    double weight=0, brightness=0;
    std::array<int,3> intervals{idle,idle,idle};
    std::array<bool,4> heavy{};

    Hit drums(double thump,double crack) {
        music.density*=.989;
        music.drive*=.988;
        music.irregularity*=.994;
        const double punch=body.rise(thump);
        const double detail=edge.rise(crack);
        // Follow quieter masters, with a noise floor for fades and silence.
        const double scale=std::clamp(2.*(body.baseline+edge.baseline),.7,1.);
        const double force=punch/(.092*scale), light=detail/(.027*scale);
        if (roll>0) --roll;
        if (age<idle) ++age;
        if (age>=minSpacing && (std::max)(force,light)>=1.) {
            intervals={intervals[1],intervals[2],age};
            age=0;
            weight=brightness=0;
        }
        if (age>=attackHops) return {};
        weight=(std::max)(weight,force);
        brightness=(std::max)(brightness,light);
        if (age!=attackHops-1) return {};

        // Require four tightly spaced attacks with at least two substantial
        // hits. Isolated snares and a steady stream of hats keep the old motion.
        heavy={heavy[1],heavy[2],heavy[3],weight>=1.12};
        const auto [shortest,longest]=std::minmax_element(intervals.begin(),intervals.end());
        const double bodyWeight=std::clamp(weight*.75,0.,1.);
        music.density=(std::min)(1.,music.density+.085+.095*bodyWeight);
        music.drive=(std::min)(1.,music.drive+.32*bodyWeight);
        if (*longest<idle) {
            const double uneven=std::clamp(double(*longest-*shortest-3)/12.,0.,1.);
            music.irregularity+=.26*(uneven-music.irregularity);
        }
        if (intervals[0]+intervals[1]+intervals[2]<=rollSpan && *longest-*shortest<=spacingTolerance
            && std::count(heavy.begin(),heavy.end(),true)>=2)
            roll=rollHold;
        if (!roll) return {};
        return {0,std::clamp((weight-.35)*.72,0.,1.),std::clamp(brightness*.48,.18,1.)};
    }
};
