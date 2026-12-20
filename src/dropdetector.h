#pragma once

#include "media.h"
#include <algorithm>
#include <array>
#include <cmath>
#include <span>

// Reads a second, read-only cursor in the decoder queue. The following
// quarter second must confirm a change of section before we cue the camera.
class DropDetector {
public:
    static constexpr int aheadMs=440;
    static constexpr int ahead=Media::rate*aheadMs/1000;
    static constexpr int hop=Media::rate/50;
    static constexpr int confirmation=12;

    // Missing audio is unknown, never a breakdown. Preserve the cooldown.
    void gap(int frames) {
        low=sub=power=bass=presence=0;
        count=filled=0;
        cooldown=(std::max)(0,cooldown-frames);
    }

    // Positive result is the number of frames until the leading edge, measured
    // from the start of the corresponding output block. Blocks are <= one hop.
    int inspect(std::span<const float> stereo) {
        int cue=0;
        for (size_t i=0;i+1<stereo.size();i+=2) {
            const double x=(stereo[i]+stereo[i+1])*.5;
            low+=.0188*(x-low);
            sub+=.0188*(low-sub);
            power+=x*x;
            bass+=sub*sub;
            presence+=(x-low)*(x-low);
            if (++count<hop) continue;
            count=0;
            const Level level{std::sqrt(power/hop),std::sqrt(bass/hop),std::sqrt(presence/hop)};
            power=bass=presence=0;
            if (cooldown>0) cooldown-=hop;
            if (!push(level)) continue;
            cooldown=Media::rate*18;
            cue=ahead-confirmation*hop+int(i/2+1);
        }
        return cue;
    }

private:
    struct Level { double mix=0, bass=0, presence=0; };
    static constexpr int previous=75, build=50;
    std::array<Level,previous+build+confirmation> history{};
    int filled=0, count=0, cooldown=0;
    double low=0, sub=0, power=0, bass=0, presence=0;

    Level average(int first,int length) const {
        Level sum;
        for (int i=first;i<first+length;++i) {
            sum.mix+=history[i].mix;
            sum.bass+=history[i].bass;
            sum.presence+=history[i].presence;
        }
        return {sum.mix/length,sum.bass/length,sum.presence/length};
    }
    bool push(Level level) {
        std::move(history.begin()+1,history.end(),history.begin());
        history.back()=level;
        if (filled<int(history.size())) ++filled;
        if (filled<int(history.size()) || cooldown>0) return false;
        constexpr int onset=previous+build;
        const auto before=average(0,previous);
        const auto bed=average(previous,build);
        const auto after=average(onset,confirmation);
        // A musical bed must remain audible. Reject dead air, fades, solo
        // sub notes and simple gain changes that preserve the spectral balance.
        if (bed.mix<.035 || bed.mix<before.mix*.30 || bed.presence<.03 ||
            after.mix<(std::max)(.10,bed.mix*1.16) ||
            after.presence<(std::max)(bed.presence*1.06,after.mix*.5) ||
            after.bass<(std::max)(.075,bed.bass*1.65) ||
            after.bass*bed.mix<1.32*bed.bass*after.mix) return false;
        // Either bass was withdrawn or a rising build introduced a new low end.
        if (bed.bass>.7*before.bass && bed.mix<before.mix*1.18) return false;
        for (int i=previous;i<onset;++i)
            if (history[i].bass>after.bass*.95) return false;
        const auto lead=average(onset-4,4);
        const auto tail=average(onset+confirmation/2,confirmation/2);
        return history[onset].mix>lead.mix*1.10 && tail.bass>after.bass*.65 &&
               tail.mix>bed.mix*1.08;
    }
};
