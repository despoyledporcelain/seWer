#include "graphics.h"
#include <QBuffer>
#include <QFile>
#include <QImageReader>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QPainter>
#include <QPainterPath>
#include <QRegularExpression>
#include <algorithm>
#include <cmath>

namespace {
QJsonObject readLayers() {
    QFile f(":/sewer/assets/motion-icons.json");
    if (!f.open(QIODevice::ReadOnly)) return {};
    return QJsonDocument::fromJson(f.readAll()).object();
}
}
Glyph::Glyph(QQuickItem *parent):QQuickPaintedItem(parent) {
    setAntialiasing(true);
    connect(this,&Glyph::nameChanged,this,&Glyph::load);
    connect(this,&Glyph::progressChanged,this,[this]{update();});
    connect(this,&Glyph::pressureChanged,this,[this]{update();});
    connect(this,&Glyph::blendChanged,this,[this]{update();});
    connect(this,&Glyph::wavesChanged,this,[this]{update();});
    connect(this,&Glyph::inkChanged,this,[this]{update();});
}
void Glyph::load() {
    layers.clear();
    // Geometry with moving joints is drawn directly into the same transparent
    // surface as the sprite layers. A material can sample just this item.
    static const QHash<QString,Design> designs={
        {"player/next",Design::Skip},{"player/previous",Design::Skip},
        {"island/next",Design::Skip},{"island/previous",Design::Skip},{"forward",Design::Skip},
        {"player/equalizer",Design::Equalizer},{"equalizer",Design::Equalizer},
        {"player/shuffle",Design::Shuffle},{"player/repeat",Design::Repeat},{"player/repeat-one",Design::Repeat},
        {"player/volume",Design::Volume},{"player/toggle",Design::Toggle},{"pause",Design::Pause},
        {"topbar/tracks",Design::Tracks},{"queue/toggle",Design::Tracks},
        {"topbar/history",Design::History},{"history",Design::History},
        {"topbar/playlists",Design::Playlists},{"playlists",Design::Playlists},
        {"topbar/player",Design::Music},{"player",Design::Music}
    };
    design=designs.value(name,Design::Layers);
    if (name.isEmpty() || design!=Design::Layers) {
        update();
        return;
    }
    static const auto assets=readLayers();
    static const QRegularExpression digits("[-+]?[0-9]*\\.?[0-9]+");
    auto values=[](const QString &s) {
        QList<double> list;
        auto it=digits.globalMatch(s);
        while (it.hasNext()) list.append(it.next().captured().toDouble());
        return list;
    };
    static QHash<QString,QList<Layer>> loaded;
    if (!loaded.contains(name)) {
        QList<Layer> list;
        static const QHash<QString,QString> aliases={
            {"search","topbar/search"},{"local","topbar/source-folder"}
        };
        auto raw=assets.value(aliases.value(name,name)).toObject().value("layers").toArray();
        for (auto v:raw) {
            const auto o=v.toObject();
            Layer l;
            auto origin=values(o.value("origin").toString()),t=values(o.value("transform").toString());
            QBuffer source;
            source.setData(QByteArray::fromBase64(o.value("src").toString().section(',',1).toLatin1()));
            source.open(QIODevice::ReadOnly);
            QImageReader reader(&source);
            if (reader.format()=="svg") reader.setScaledSize(QSize(96,96));
            l.mask=reader.read();
            l.origin={origin.value(0,50)/100.,origin.value(1,50)/100.};
            l.shift={t.value(0)/100.,t.value(1)/100.};
            l.angle=t.value(2); l.scaleX=t.value(3,1); l.scaleY=t.value(4,1);
            l.from=o.value("baseOpacity").toDouble(1);
            l.to=o.value("opacity").toDouble(1);
            l.delay=o.value("delay").toDouble();
            l.duration=o.value("duration").toDouble(390);
            list << l;
        }
        if (list.isEmpty()) {
            Layer l;
            l.mask=QImage(":/sewer/assets/"+name+".png");
            l.origin={.5,.5};
            if (name=="settings") l.angle=60;
            else if (name=="theme") l.angle=-22;
            else if (name=="edit") { l.angle=-13; l.shift={.045,-.045}; }
            else if (name=="play") { l.shift={.075,0}; l.scaleX=1.15; l.scaleY=1.08; }
            else if (name=="system") l.shift={0,.095};
            else if (name=="wave") { l.scaleY=1.12; l.shift={.06,.04}; }
            else { l.scaleX=l.scaleY=1.09; l.angle=-7; }
            list << l;
        }
        loaded.insert(name,list);
    }
    layers=loaded.value(name);
    update();
}

namespace {
double ease(double t) {
    t=std::clamp(t,0.,1.);
    return t*t*(3-2*t);
}

// Normalized 100-unit coordinates. The front arrow leads, then settles as
// the second catches up. Reversing the same timeline always closes the gap.
void skip(QPainter &p,bool back,bool island,double t,double press) {
    if (back) { p.translate(100,0); p.scale(-1,1); }
    const double lead=ease(t/.6), tail=ease((t-.28)/.72);
    for (int i=0;i<2;++i) {
        p.save();
        const double dx=i ? 9*lead-3*tail+4*press : 5*tail-2*lead+8*press;
        p.translate((island ? 11 : 15)+(island ? 39 : 34)*i+dx,50);
        p.scale(island ? 1 : .94,island ? .72 : 1-.08*(i ? tail : lead));
        QPainterPath triangle;
        triangle.moveTo(0,-27);
        triangle.quadTo(0,-38,8,-31);
        triangle.lineTo(36,-5);
        triangle.quadTo(41,0,36,5);
        triangle.lineTo(8,31);
        triangle.quadTo(0,38,0,27);
        triangle.closeSubpath();
        p.setOpacity(i || island ? 1 : .46+.32*(lead-tail)+.15*press);
        p.fillPath(triangle,Qt::white);
        p.restore();
    }
}

void equalizer(QPainter &p,double t,double press) {
    for (int i=0;i<3;++i) {
        const double x=20.5+i*29.5;
        const double travel=ease((t-i*.15)/.70);
        const double y=41.5+(i==1 ? 21-26*travel+13*press : (i ? 18 : 26)*travel-10*press);
        p.setPen(Qt::NoPen);
        p.setBrush(Qt::white);
        p.drawRoundedRect(QRectF(x-4.5,12,9,y-21),4.5,4.5);
        p.drawRoundedRect(QRectF(x-4.5,y+9,9,79-y),4.5,4.5);
        p.setOpacity(.60);
        p.drawEllipse(QPointF(x,y),12.5,12.5);
        p.setOpacity(1);
    }
}

// Apply alpha after joining the strokes, so their seams don't show through.
void fadeBack(QPainter &p) {
    p.save();
    p.setCompositionMode(QPainter::CompositionMode_DestinationIn);
    p.fillRect(QRectF(-150,-150,300,300),QColor(255,255,255,112));
    p.restore();
}

void shuffle(QPainter &p,double t,double press) {
    for (int i=0;i<2;++i) {
        p.save();
        if (!i) { p.translate(0,100); p.scale(1,-1); }
        const double spread=ease((t-i*.2)/.8);
        const double start=74+9*spread-7*press, end=28-9*spread+7*press;
        const double bend=5*spread-6*press;
        QPainterPath lane;
        lane.moveTo(14,start);
        lane.cubicTo(48+bend,start,40-bend,end,74,end);
        lane.lineTo(74+3*press,end);
        p.setPen(QPen(Qt::white,15,Qt::SolidLine,Qt::RoundCap));
        p.drawPath(lane);
        QPainterPath tip;
        tip.moveTo(72,end-14);
        tip.lineTo(87+5*press,end);
        tip.lineTo(72,end+14);
        tip.closeSubpath();
        p.setPen(QPen(Qt::white,5,Qt::SolidLine,Qt::RoundCap,Qt::RoundJoin));
        p.setBrush(Qt::white);
        p.drawPath(tip);
        if (!i) fadeBack(p);
        p.restore();
    }
}

void repeatArrows(QPainter &p,bool one,double t,double press) {
    for (int i=0;i<2;++i) {
        p.save();
        if (i) { p.translate(100,100); p.rotate(180); }
        const double travel=ease((t-i*.2)/.8);
        const double x=one && !i ? 53 : 75;
        const double dx=(one && !i ? 3 : 7)*travel-4*press;
        QPainterPath hook;
        hook.moveTo(20,46+7*travel);
        hook.quadTo(20,27,39,27);
        hook.lineTo(x+dx,27);
        p.setPen(QPen(Qt::white,15,Qt::SolidLine,Qt::RoundCap));
        p.drawPath(hook);
        p.setPen(QPen(Qt::white,5,Qt::SolidLine,Qt::RoundCap,Qt::RoundJoin));
        p.setBrush(Qt::white);
        p.drawPolygon(QPolygonF{{x-3+dx,12},{x+12+dx,27},{x-3+dx,42}});
        if (!i) fadeBack(p);
        p.restore();
    }
    if (one) {
        p.setPen(QPen(Qt::white,8,Qt::SolidLine,Qt::RoundCap,Qt::RoundJoin));
        p.drawPolyline(QPolygonF{{76,18},{83,13},{83,39}});
    }
}

void tracks(QPainter &p,double t,double press) {
    p.setPen(QPen(Qt::white,8.5,Qt::SolidLine,Qt::RoundCap));
    p.setOpacity(.43);
    for (int i=0;i<4;++i) {
        const double phase=ease((t-i*.13)/.61);
        const double end=(i<2 ? 59 : 38)+(i%2 ? 6 : -13)*phase;
        p.drawLine(QPointF(12,28+17*i),QPointF(end,28+17*i));
    }
    p.setOpacity(1);
    p.translate(68,58-6*ease(t)+4*press);
    p.rotate(-10*ease(t)+6*press);
    p.setBrush(Qt::white);
    p.setPen(Qt::NoPen);
    p.drawEllipse(QPointF(-10,14),20,20);
    p.drawRoundedRect(QRectF(-2,-46,12,60),6,6);
    p.drawRoundedRect(QRectF(-2,-46,29,15),6,6);
}

void history(QPainter &p,double t,double press) {
    p.translate(50,50);
    p.save();
    p.rotate(-34*ease(t)+12*press);
    p.setPen(QPen(Qt::white,8,Qt::SolidLine,Qt::RoundCap,Qt::RoundJoin));
    p.drawArc(QRectF(-37,-37,74,74),198*16,292*16);
    p.setBrush(Qt::white);
    p.drawPolygon(QPolygonF{{-28,-30},{-30,-20},{-20,-21}});
    p.restore();
    fadeBack(p);
    p.rotate(-102*ease(t)+23*press);
    p.setPen(QPen(Qt::white,10,Qt::SolidLine,Qt::RoundCap,Qt::RoundJoin));
    p.drawPolyline(QPolygonF{{0,-20},{0,0},{11,11}});
}

void playlists(QPainter &p,double t,double press) {
    p.setBrush(Qt::white);
    p.setPen(Qt::NoPen);
    p.drawRoundedRect(QRectF(16,16-9*ease(t)+4*press,68,18),7,7);
    p.setCompositionMode(QPainter::CompositionMode_Source);
    p.setBrush(QColor(255,255,255,110));
    p.drawRoundedRect(QRectF(8,24,84,60),8,8);
    p.setBrush(Qt::white);
    p.translate(6*ease((t-.18)/.82),0);
    p.setPen(QPen(Qt::white,9,Qt::SolidLine,Qt::RoundCap,Qt::RoundJoin));
    p.drawPolygon(QPolygonF{{41,42},{62,54},{41,66}});
}

void music(QPainter &p,double t,double press) {
    p.setBrush(Qt::white);
    p.setPen(Qt::NoPen);
    const double left=11*ease(t/.72), right=11*ease((t-.28)/.72);
    for (int i=0;i<2;++i) {
        const double x=i ? 70 : 23;
        const double y=69-(i ? right : left)+9*press;
        p.drawEllipse(QPointF(x,y),18,18);
        p.drawRoundedRect(QRectF(x+5,23,13,y-23),6,6);
    }
    fadeBack(p);
    p.translate(58,25);
    p.rotate(-8*ease(t)+4*press);
    p.drawRoundedRect(QRectF(-30,-12,60,24),9,9);
}

// Use the existing play/pause morph, with a forward lean for play and
// independent travel for the two pause bars.
void toggle(QPainter &p,double blend,double t,double press) {
    p.scale(100./36,100./36);
    p.translate(18+(1-blend)*(2.4*ease(t)+press),18);
    p.rotate(-8*std::sin(M_PI*blend));
    p.translate(-18,-18);
    p.setPen(QPen(Qt::white,4,Qt::SolidLine,Qt::RoundCap,Qt::RoundJoin));
    p.setBrush(Qt::white);
    auto half=[&](double left,double right,double a,double b,double shift) {
        left+=shift*blend;
        right+=shift*blend;
        p.drawPolygon(QPolygonF{{left,18-a},{right,18-b},{right,18+b},{left,18+a}});
    };
    half(10-blend,19-6*blend,10,5+5*blend,1.35*press-1.6*ease(t/.72));
    half(19+4*blend,28-blend,5+5*blend,10*blend,1.6*ease((t-.25)/.75)-1.35*press);
}

void speaker(QPainter &p,int waves,double t,double press) {
    p.scale(100./18,100./18);
    p.setPen(QPen(Qt::white,1.6,Qt::SolidLine,Qt::RoundCap,Qt::RoundJoin));
    p.setBrush(Qt::white);
    p.translate(-.85*ease(t)+press,0);
    p.drawPolygon(QPolygonF{{2,7},{5,7},{9,3.5},{9,14.5},{5,11},{2,11}});
    p.setBrush(Qt::NoBrush);
    if (waves<0) {
        p.translate(14+.9*ease(t),9);
        p.rotate(90*ease(t));
        p.drawLine(-2,-2,2,2);
        p.drawLine(-2,2,2,-2);
    }
    for (int i=0;i<waves;++i) {
        const double r=5+3*i+1.6*ease((t-.27*i)/.73)-press;
        p.drawArc(QRectF(8-r,9-r,2*r,2*r),-632,1264);
    }
}
}

void Glyph::paint(QPainter *p) {
    if (name.isEmpty() || width()<=0 || height()<=0) return;
    p->save();
    p->setRenderHints(QPainter::Antialiasing | QPainter::SmoothPixmapTransform);
    p->scale(width()/100,height()/100);
    const double t=progress, hover=ease(t);
    p->translate(50,50);
    p->scale(1-.12*pressure,1-.15*pressure);
    p->translate(-50,-50);
    switch (design) {
    case Design::Tracks: tracks(*p,t,pressure); break;
    case Design::History: history(*p,t,pressure); break;
    case Design::Playlists: playlists(*p,t,pressure); break;
    case Design::Music: music(*p,t,pressure); break;
    case Design::Repeat: repeatArrows(*p,name=="player/repeat-one",t,pressure); break;
    case Design::Skip:
        skip(*p,name.endsWith("previous"),name.startsWith("island/"),t,pressure);
        break;
    case Design::Equalizer:
        equalizer(*p,t,pressure);
        break;
    case Design::Shuffle:
        shuffle(*p,t,pressure);
        break;
    case Design::Toggle:
        toggle(*p,blend,t,pressure);
        break;
    case Design::Volume:
        speaker(*p,waves,t,pressure);
        break;
    case Design::Pause:
        p->setPen(Qt::NoPen);
        p->setBrush(Qt::white);
        for (int i=0;i<2;++i) {
            const double move=ease((t-i*.25)/.75);
            const double gap=6*move-5*pressure;
            p->drawRoundedRect(QRectF(i ? 58+gap : 25-gap,16-4*move,17,68+8*move),6,6);
        }
        break;
    case Design::Layers:
        for (const auto &l:std::as_const(layers)) {
            const double start=std::clamp(l.delay/160.,0.,.5);
            const double span=std::clamp(l.duration/440.,.5,1-start);
            const double a=ease((t-start)/span);
            p->save();
            p->setOpacity(std::lerp(l.from,l.to,a));
            const QPointF origin=l.origin*100;
            p->translate(origin+l.shift*(100*a));
            if (name=="heart0" || name=="heart1") {
                const double beat=std::sin(M_PI*hover);
                p->translate(0,-5*hover+2*pressure);
                p->scale(1+.075*beat,1+.17*beat+.055*hover);
            } else {
                p->rotate(l.angle*(a+.2*pressure));
                p->scale(std::lerp(1.,l.scaleX,a),std::lerp(1.,l.scaleY,a));
            }
            p->translate(-origin);
            p->drawImage(QRectF(0,0,100,100),l.mask);
            p->restore();
        }
    }
    p->restore();
    p->save();
    p->setCompositionMode(QPainter::CompositionMode_SourceIn);
    p->fillRect(boundingRect(),ink);
    p->restore();
}
