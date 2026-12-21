#include "graphics.h"
#include "dotaui.h"
#include "track.h"
#include <QFile>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include "qmltypes.h"
#include <QPainter>
#include <QPainterPath>
#include <QRegularExpression>
#include <cmath>
#include <QtMath>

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
    connect(this,&Glyph::inkChanged,this,[this]{update();});
}
void Glyph::load() {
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
        auto raw=assets.value(name).toObject().value("layers").toArray();
        for (auto v:raw) {
            const auto o=v.toObject();
            Layer l;
            auto origin=values(o.value("origin").toString()),t=values(o.value("transform").toString());
            l.mask=QImage::fromData(QByteArray::fromBase64(o.value("src").toString().section(',',1).toLatin1()));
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
            l.angle=name=="settings" ? 36 : 0;
            l.scaleX=l.scaleY=1.09;
            list << l;
        }
        loaded.insert(name,list);
    }
    layers=loaded.value(name);
    update();
}

void Glyph::paint(QPainter *p) {
    p->setRenderHint(QPainter::SmoothPixmapTransform);
    const auto box=boundingRect();
    for (const auto &l:std::as_const(layers)) {
        auto a=std::clamp((progress*440-l.delay)/std::max(l.duration,1.),0.,1.);
        p->save();
        p->setOpacity(std::lerp(l.from,l.to,a));
        auto o=QPointF(l.origin.x()*width(),l.origin.y()*height());
        p->translate(o+QPointF(l.shift.x()*width()*a,l.shift.y()*height()*a));
        p->rotate(l.angle*a);
        p->scale(std::lerp(1.,l.scaleX,a),std::lerp(1.,l.scaleY,a));
        p->translate(-o);
        p->drawImage(box,l.mask);
        p->restore();
    }
    p->setCompositionMode(QPainter::CompositionMode_SourceIn);
    p->fillRect(box,ink);
}

SignalBar::SignalBar(QQuickItem *parent):QQuickPaintedItem(parent) {
    connect(this,&SignalBar::changed,this,[this]{update();});
}

void SignalBar::paint(QPainter *p) {
    const auto w=width(),h=height();
    if (w<1 || h<1) return;
    p->setRenderHint(QPainter::Antialiasing);
    const double mark=progress*w;
    double markerY=h*.5;
    QLinearGradient gradient(0,0,w,0);
    gradient.setColorAt(0,ink);
    gradient.setColorAt(1,endInk);
    if (reflected) {
        const int count=std::max(1,int(w/3));
        const auto baseline=std::floor(h*.69);
        for (int i=0;i<count;++i) {
            const auto u=(i+.5)/count;
            const auto level=samples.isEmpty() ? .48 :
                std::clamp(samples.at(int(u*samples.size())).toDouble(),.0,1.);
            const auto x=std::floor(i*w/count);
            const auto color=x<mark ? ink : endInk;
            p->fillRect(QRectF(x,baseline-(baseline-2)*level-2,2,(baseline-2)*level+2),color);
            p->setOpacity(.32);
            p->fillRect(QRectF(x,baseline+2,2,(h-baseline-2)*level),color);
            p->setOpacity(1);
        }
        return;
    }
    if (live) {
        // The two edges meet at the ends. Bass moves the whole ribbon,
        // upper bands add shorter ripples to its reflected edge.
        double band[5]{};
        if (samples.size()==5)
            for (int i=0;i<5;++i) band[i]=std::sqrt(std::clamp(samples.at(i).toDouble(),0.,1.));
        const auto t=phase*2*M_PI;
        const int steps=qBound(48,qCeil(w/3),480);
        QPainterPath crest,reflection;
        crest.moveTo(0,h/2);
        reflection.moveTo(0,h/2);
        for (int i=1;i<=steps;++i) {
            const double u=double(i)/steps,x=u*w,a=u*2*M_PI;
            const double edge=std::min(1.,std::min(u,1-u)*5);
            const double envelope=(h*.5-2)*edge*edge*(3-2*edge);
            const double swell=.46*band[0]*std::sin(2*a-t)+.28*band[1]*std::sin(3*a+2*t);
            const double ripple=.26*band[2]*std::sin(5*a-2*t)+.15*band[3]*std::sin(8*a+3*t);
            const auto y=h*.5+envelope*(swell+ripple*.6);
            const auto prev=crest.currentPosition();
            if (prev.x()<=mark && x>=mark)
                markerY=std::lerp(prev.y(),y,(mark-prev.x())/(x-prev.x()));
            crest.lineTo(x,y);
            reflection.lineTo(x,h*.5-envelope*(swell*.65-ripple+.13*band[4]*std::sin(12*a-4*t)));
        }
        auto ribbon=crest;
        ribbon.connectPath(reflection.toReversed());
        for (int pass=0;pass<2;++pass) {
            p->save();
            p->setClipRect(pass ? QRectF(0,0,mark,h) : QRectF(mark,0,w-mark,h));
            const double strength=pass ? 1. : .45;
            p->setOpacity(.42*strength);
            p->fillPath(ribbon,gradient);
            p->setOpacity(.8*strength);
            p->strokePath(reflection,QPen(gradient,1.6));
            p->setOpacity(strength);
            p->strokePath(crest,QPen(gradient,3.8,Qt::SolidLine,Qt::RoundCap,Qt::RoundJoin));
            p->strokePath(crest,QPen(QColor(255,255,255,155),1.2));
            p->restore();
        }
    } else {
        const bool loading=samples.isEmpty();
        const int count=loading ? qBound(12,qRound(w/4),144) : std::min(int(samples.size()),std::max(1,int(w/3)));
        const double pitch=w/count,stroke=std::clamp(pitch*.64,1.5,4.5);
        p->setPen(QPen(QBrush(gradient),stroke,Qt::SolidLine,Qt::RoundCap));
        for (int i=0;i<count;++i) {
            const double u=(i+.5)/count,x=u*w;
            double amplitude=0;
            if (loading) {
                const auto d=(u-1.6*phase+.3)*6;
                amplitude=.38*std::exp(-d*d);
            } else {
                const auto k=std::clamp((reveal-.58*u)/.42,0.,1.);
                const auto value=samples.at(int(u*samples.size())).toDouble();
                amplitude=value*k*k*(3-2*k);
            }
            const double span=std::max(0.,h-stroke-4)*amplitude;
            const auto played=std::clamp((mark-x)/pitch+.5,0.,1.);
            p->setOpacity(.39+.61*played);
            p->drawLine(QPointF(x,h*.5-1-span*.50),QPointF(x,h*.5+1+span*.43));
        }
    }
    p->setOpacity(1);
    if (live && w>=18 && h>=18) {
        p->translate(std::clamp(mark,9.,w-9.),std::clamp(markerY,9.,h-9.));
        QRadialGradient glow(0,0,13);
        glow.setColorAt(0,QColor(255,255,255,185));
        glow.setColorAt(1,Qt::transparent);
        p->fillRect(QRectF(-13,-13,26,26),glow);
        // Same rounded tips and concave sides as BrandStar.qml.
        p->scale(.42,.42);
        QPainterPath star;
        star.moveTo(-2,-17);
        QTransform turn;
        for (int i=0;i<4;++i) {
            star.quadTo(turn.map(QPointF(0,-23)),turn.map(QPointF(2,-17)));
            star.cubicTo(turn.map(QPointF(6,-6)),turn.map(QPointF(6,-6)),turn.map(QPointF(17,-2)));
            turn.rotate(90);
        }
        p->fillPath(star,Qt::white);
    }
}

ThemeBackdrop::ThemeBackdrop(QQuickItem *parent):QQuickPaintedItem(parent) {
    connect(this,&ThemeBackdrop::changed,this,[this]{update();});
}

void ThemeBackdrop::paint(QPainter *p) {
    const auto rect=boundingRect();
    if (rect.isEmpty()) return;
    p->setRenderHint(QPainter::Antialiasing);
    QPainterPath edge;
    edge.addRoundedRect(rect,radius,radius);
    if (mode=="gradient") {
        const double a=qDegreesToRadians(angle);
        QPointF dir(std::sin(a),-std::cos(a));
        dir*=(width()*std::abs(dir.x())+height()*std::abs(dir.y()))*.5;
        QLinearGradient gradient(rect.center()-dir,rect.center()+dir);
        gradient.setColorAt(0,startColor);
        gradient.setColorAt(1,endColor);
        p->fillPath(edge,gradient);
        return;
    }
    p->fillPath(edge,startColor);
    if (mode=="halo") {
        QRadialGradient gradient(rect.center(),width()/2);
        QColor color=accent;
        for (const auto &[stop,opacity] : {std::pair{0.,.42}, {.25,.36}, {.50,.26}, {.62,.14},
                                          {.72,.06}, {.82,.024}, {.91,.008}, {.97,.002}, {1.,0.}}) {
            color.setAlphaF(opacity);
            gradient.setColorAt(stop,color);
        }
        p->fillPath(edge,gradient);
        return;
    }
    if (mode=="glow") {
        QRadialGradient gradient(rect.center(),width()/2);
        QColor color=accent;
        color.setAlphaF(.20);
        gradient.setColorAt(0,color);
        color.setAlphaF(.065);
        gradient.setColorAt(.5,color);
        color.setAlpha(0);
        gradient.setColorAt(1,color);
        p->fillPath(edge,gradient);
        return;
    }
    if (mode!="cover") return;
    p->setClipPath(edge);
    auto glow=[&](double x,double y,double sx,double sy,double alpha) {
        p->save();
        p->translate(width()*x,height()*y);
        p->scale(width()*sx,height()*sy);
        QRadialGradient gradient(0,0,.62);
        QColor color=accent;
        color.setAlphaF(alpha*glowStrength);
        gradient.setColorAt(0,color);
        color.setAlpha(0);
        gradient.setColorAt(1,color);
        p->fillRect(QRectF(-.62,-.62,1.24,1.24),gradient);
        p->restore();
    };
    glow(.18,0,1.3,1,.28);
    glow(.86,1,1,.85,.17);
}

Cover::Cover(QQuickItem *parent):QQuickPaintedItem(parent) {
    setAntialiasing(true);
    connect(this,&Cover::appearanceChanged,this,[this]{ update(); });
    connect(this,&Cover::pixelsChanged,this,[this]{ load(true); });
    if (auto *player=StudioPlayer::instance) {
        connect(player,&Player::releaseCovers,this,[this,player] {
            // The overlay stays on screen after the main window is minimized.
            // trimVisuals also cancels pending decodes, so resume an unfinished one.
            if (overlayArtwork()) {
                if (!ready() && !url.isEmpty()) load(true);
                return;
            }
            // Keep the one shared sleeve for an immediate first frame after
            // restore. Drop thumbnails, unmounted artwork and oversized images.
            if (pixels==900 && isVisible() && ready() && art.sizeInBytes()<=4*1024*1024 &&
                url==player->currentArtwork()) return;
            ++serial;
            deferred=!url.isEmpty();
            if (!art.isNull()) {
                art={};
                emit readyChanged();
                update();
            }
        });
        auto resume=[this,player] {
            if (deferred && isVisible() && (!player->background() || overlayArtwork())) load(true);
        };
        connect(player,&Player::backgroundChanged,this,resume);
        connect(this,&QQuickItem::visibleChanged,this,resume);
        connect(this,&QQuickItem::windowChanged,this,resume);
    }
}
bool Cover::overlayArtwork() const {
    return pixels>0 && pixels<=128 && qobject_cast<DotaHud *>(window());
}
QColor Cover::glowColor() const { return ready() ? glow : QColor(Qt::transparent); }
void Cover::setSource(QUrl next) {
    if (url==next) return;
    url=std::move(next);
    emit sourceChanged();
    load();
}
void Cover::load(bool resizing) {
    ++serial;
    // A library thumbnail stays on screen while the player decodes a larger copy.
    if (!resizing) {
        art={};
        emit readyChanged();
        update();
    }
    auto *player=StudioPlayer::instance;
    const bool overlay=overlayArtwork();
    deferred=player && player->background() && !url.isEmpty() && !overlay;
    if (!player || url.isEmpty() || deferred) return;
    player->requestCover(url,pixels,this,[this,id=serial](const QImage &image,QColor color) {
        if (serial!=id) return;
        if (image.isNull()) {
            emit loadFailed();
            return;
        }
        art=image;
        glow=color;
        emit readyChanged();
        update();
    },overlay);
}

namespace {
// CSS mix-blend-mode: color. SetLum shifts the tint to the source luminance,
// then ClipColor reduces chroma just enough to stay inside the RGB gamut.
QImage colorBlend(const QImage &source,const QColor &tint) {
    const double r=tint.red(),g=tint.green(),b=tint.blue();
    const double lum=.30*r+.59*g+.11*b;
    const double low=lum-std::min({r,g,b}),high=std::max({r,g,b})-lum;
    QRgb ramp[256];
    for (int l=0;l<256;++l) {
        double scale=1;
        if (low>l) scale=l/low;
        if (high>255-l) scale=(255-l)/high;
        auto channel=[&](double value){ return qRound(l+(value-lum)*scale); };
        ramp[l]=qRgb(channel(r),channel(g),channel(b));
    }
    const int strength=tint.alpha();
    QImage result=source.convertToFormat(QImage::Format_ARGB32);
    auto *data=result.bits();
    for (int y=0;y<result.height();++y) {
        auto *line=reinterpret_cast<QRgb *>(data+y*result.bytesPerLine());
        for (int x=0;x<result.width();++x) {
            const QRgb pixel=line[x];
            const auto mapped=ramp[(30*qRed(pixel)+59*qGreen(pixel)+11*qBlue(pixel)+50)/100];
            auto mix=[strength](int a,int b){return (a*(255-strength)+b*strength+127)/255;};
            line[x]=qRgba(mix(qRed(pixel),qRed(mapped)),mix(qGreen(pixel),qGreen(mapped)),
                          mix(qBlue(pixel),qBlue(mapped)),qAlpha(pixel));
        }
    }
    return result;
}
}

void Cover::paint(QPainter *p) {
    if (art.isNull()) return;
    p->setRenderHint(QPainter::SmoothPixmapTransform);
    p->setRenderHint(QPainter::Antialiasing);
    auto size=QSizeF(art.size()).scaled(boundingRect().size(),Qt::KeepAspectRatioByExpanding);
    auto rect=QRectF(QPointF(),size);
    rect.moveCenter(boundingRect().center());
    QPainterPath shape;
    shape.addRoundedRect(boundingRect(),radius,radius);
    p->setClipPath(shape);
    p->drawImage(rect,tint.alpha()>0 ? colorBlend(art,tint) : art);
}


