#pragma once
#include <QVariantMap>
#include <array>
#include <span>
#include <vector>

struct Effects {
    std::array<double,7> gains{};
    double volume = .7, speed = 1, pitch = 0;
    bool shiftPitch = true;
    double fade = 0, intro = 0;
    QString curve = "power";
    bool smart = true;
    bool spatial = false, orbit = false, phones = true;
    double x=.62, z=0, mix=.7, width=.65, room=.15, period=20;
    static Effects from(const QVariantMap &data);
    static QVariantList preset(const QString &name);
    double introSeconds(double duration) const;
    double fadeSeconds(double outgoing, double incoming) const;
    std::pair<float,float> envelope(double progress) const;
};

class Processor {
public:
    void configure(const Effects &next);
    void process(std::span<float> samples,bool meter=true,bool overlay=false);
    void reset();
    std::array<float,5> levels() const { return bands; }
    std::array<float,6> islandLevels() const { return islandBands; }
    double orbitPhase() const { return phase; }
private:
    struct Filter {
        double b0=1,b1=0,b2=0,a1=0,a2=0;
        double z1[2]{}, z2[2]{};
        void set(int index, double gain);
        double run(double input, int ch);
    };
    struct Equalizer {
        std::array<double,7> gains{};
        std::array<Filter,7> filters{};
        int count=0;
        void prepare(const std::array<double,7> &target);
        void run(double &left,double &right);
    };
    Effects config;
    Equalizer eq, previousEq;
    int eqRemaining=0;
    using SpatialMix = std::array<double,5>;
    // Direct left/right, opposite channel into left/right, reflection.
    SpatialMix stage{1,1,0,0,0}, stageGoal{1,1,0,0,0}, stageStep{};
    int stageRemaining=0;
    double phase=0, sub=0, low=0, mid=0, high=0, gain=0;
    float peak=0;
    std::array<float,5> bands{};
    double lowerMid=0;
    std::array<float,6> islandBands{};
    std::vector<float> delay=std::vector<float>(4800);
    int cursor=0;
    bool first=true;
};
