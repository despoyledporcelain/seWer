#include "visualdynamics.h"

#include <algorithm>
#include <cmath>

namespace {
QVector2D direction(float a) { return {std::cos(a),std::sin(a)}; }
}

VisualDynamics::VisualDynamics(QObject *parent) : QObject(parent) {
    for (size_t i=0;i<drops.size();++i)
        drops[i]={direction(i*2.39f)*(.66f+.022f*i),{},.045f+.009f*i};
    pack();
    reset();
}

void VisualDynamics::reset() {
    for (auto &drop:drops) drop.velocity={};
    remaining=duration=tension=speed=zoom=burst=flutter=0;
    age=2;
    aim=pan={};
    music={};
    view={0,0,0,flight};
    pulse={0,0,1,0};
    emit changed();
}

void VisualDynamics::prepare(int milliseconds) {
    remaining=duration=std::clamp(milliseconds*.001f,.06f,.5f);
}

void VisualDynamics::release() {
    remaining=0;
    age=0;
    speed=2.15f;
    for (auto &d:drops)
        d.velocity+=d.position.normalized()*(4.4f-13.f*d.radius);
}

void VisualDynamics::strike(float strength,float brightness) {
    const float loose=music.z()*music.y();
    flutter=std::clamp(flutter+.55f*brightness+.4f*strength,0.f,1.f);
    // Busy, irregular passages flex the surface rather than shaking the frame.
    speed+=strength*(.66f+.32f*music.x()-.48f*loose);
    for (auto &d:drops) {
        const auto n=d.position.normalized();
        const auto tangent=QVector2D(-n.y(),n.x());
        const float side=std::sin(flight*3.f+n.x()*5.f+n.y()*2.f);
        d.velocity+=n*(strength*(1.9f-7.f*d.radius))+
                    tangent*(side*brightness*(.32f+loose));
    }
}

void VisualDynamics::advance(float dt,float time,QVector4D flow,QVector4D bands,QVector4D traits) {
    dt=std::clamp(dt,0.f,.05f);
    music+=(traits-music)*(1.f-std::exp(-4.f*dt));
    // Integrate with bounded substeps for consistent spring motion on slow GPUs.
    const int steps=(std::max)(1,int(std::ceil(dt*120.f)));
    for (int i=0;i<steps;++i) simulate(dt/steps,time,flow,bands);
    view={pan.x(),pan.y(),std::clamp(zoom-.056f*tension,-.07f,.065f),flight};
    pulse={tension,burst,(std::min)(1.f,age/1.35f),flutter};
    pack();
    emit changed();
}

void VisualDynamics::simulate(float dt,float time,QVector4D flow,QVector4D bands) {
    age=(std::min)(2.f,age+dt);
    burst=(1.f-std::exp(-48.f*age))*std::exp(-3.1f*age);
    if (age>=2) burst=0;
    flutter*=std::exp(-12.f*dt);
    if (remaining>0) {
        remaining=(std::max)(0.f,remaining-dt);
        const float t=1.f-remaining/duration;
        tension=t*t*(3.f-2.f*t);
    } else tension*=std::exp(-26.f*dt);

    const float drive=music.w()*music.y();
    const float depth=music.x();
    const float target=.017f*depth*bands.x()+.019f*burst;
    speed+=dt*(180.f*(target-zoom)-17.f*speed);
    zoom+=dt*speed;
    flight+=dt*(.08f*bands.y()+.21f*depth+.18f*drive+1.6f*burst);
    const QVector2D focus(std::sin(.67f*time+.45f*flow.y()),std::cos(.55f*time+.29f*flow.x()));
    aim+=dt*(16.f*(focus*(.009f+.014f*depth+.017f*drive+.05f*burst)-pan)-6.f*aim);
    pan+=aim*dt;

    // Tether the satellite drops to the surface. Pressure pushes them free,
    // surface tension pulls them back, with less drag on small beads.
    const float slow=.46f*time+.29f*flow.y();
    for (size_t i=0;i<drops.size();++i) {
        auto &d=drops[i];
        const float j=float(i);
        const float a=j*2.39f+slow*(.52f+.11f*j)+.28f*std::sin(j*4.3f+time)+.14f*std::sin(j*3.1f+flow.w());
        const float r=.69f+.11f*std::cos(j*3.5f+slow+.36f*flow.x())-.11f*tension;
        const float swell=.5f+.5f*std::sin(j*2.3f+slow);
        d.radius+=(.04f+.069f*swell+.019f*bands.w()-d.radius)*dt*6.f;
        d.velocity+=dt*((direction(a)*r-d.position)*(88.f+36.f*drive)-d.velocity*(6.f+30.f*d.radius));
        d.position+=dt*d.velocity;
        const float limit=.94f-d.radius;
        if (d.position.lengthSquared()>limit*limit) {
            const auto normal=d.position.normalized();
            d.position=normal*limit;
            d.velocity-=normal*(1.28f*QVector2D::dotProduct(d.velocity,normal));
        }
        for (size_t k=0;k<i;++k) {
            auto &other=drops[k];
            const auto delta=d.position-other.position;
            const float distance=delta.length();
            const float overlap=d.radius+other.radius-distance;
            if (overlap<=0 || distance<.0001f) continue;
            const auto normal=delta/distance;
            const float closing=QVector2D::dotProduct(other.velocity-d.velocity,normal);
            const auto impulse=normal*(dt*110.f*overlap+.47f*(std::max)(0.f,closing));
            d.velocity+=impulse;
            other.velocity-=impulse;
        }
    }
}

void VisualDynamics::pack() {
    for (size_t i=0;i<drops.size();++i) {
        const auto &d=drops[i];
        beads[i/4].setColumn(int(i%4),QVector4D(d.position,d.radius,(std::min)(1.f,.4f*d.velocity.length())));
    }
}
