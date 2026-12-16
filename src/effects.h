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
    void process(std::span<float> samples);
    void reset();
    std::array<float,5> levels() const { return bands; }
private:
    struct Filter {
        double b0=1,b1=0,b2=0,a1=0,a2=0;
        double z1[2]{}, z2[2]{};
        void set(int index, double gain);
        double run(double input, int ch);
    };
    Effects config;
    std::array<Filter,7> filters{};
    double phase=0, sub=0, low=0, mid=0, high=0, gain=0;
    float peak=0;
    std::array<float,5> bands{};
    std::vector<float> delay=std::vector<float>(4800);
    int cursor=0;
    bool first=true, equalize=false;
};
