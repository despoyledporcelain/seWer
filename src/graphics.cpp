#include "graphics.h"
#include "media.h"
#include "track.h"
#include <QBuffer>
#include <QCache>
#include <QFile>
#include <QFutureWatcher>
#include <QImageReader>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include "qmltypes.h"
#include <QPainter>
#include <QPainterPath>
#include <QRegularExpression>
#include <QtConcurrentRun>
#include <cmath>
#include <QtMath>

namespace {
QCache<QString,QImage> &pictures() {
    static QCache<QString,QImage> cache(48*1024);
    return cache;
}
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
    const int count=live ? qBound(12,qRound(w/4.2),360) : int(samples.size());
    if (!count) return;
    const double pitch=w/count,stroke=std::clamp(pitch*.51,1.,4.);
    const double mark=progress*w;
    QLinearGradient silver(0,0,0,h);
    silver.setColorAt(0,ink);
    silver.setColorAt(.46,QColor(232,232,241));
    silver.setColorAt(1,endInk);
    QLinearGradient gradient(0,0,w,0);
    gradient.setColorAt(0,ink);
    gradient.setColorAt(1,endInk);
    p->setPen(QPen(QBrush(live ? silver : gradient),stroke,Qt::SolidLine,Qt::RoundCap));
    for (int i=0;i<count;++i) {
        const auto x=(i+.5)*pitch;
        p->setOpacity(x<=mark ? 1. : .31);
        if (live) {
            double amplitude=0;
            if (samples.size()==5) {
                const double u=4.*i/(count-1);
                const int band=std::min(3,int(u));
                amplitude=std::lerp(samples.at(band).toDouble(),samples.at(band+1).toDouble(),u-band);
                amplitude*=.55+.45*std::abs(std::sin(i*.79+band)*std::cos(i*.31));
            }
            const auto bar=2.2+std::max(0.,h*.5-5)*amplitude;
            p->drawLine(QPointF(x,h/2-bar),QPointF(x,h/2+bar));
        } else {
            const auto a=samples.at(i).toDouble();
            p->drawLine(QPointF(x,h*(.59-.49*a)),QPointF(x,h*(.64+.26*a)));
        }
    }
    if (precise) {
        p->setOpacity(1);
        p->setPen(QPen(Qt::white,1.5));
        p->drawLine(QPointF(mark,0),QPointF(mark,h));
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
        color.setAlphaF(alpha);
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
    connect(this,&Cover::pixelsChanged,this,&Cover::load);
}
QColor Cover::glowColor() const { return ready() ? Media::accent(art) : QColor(Qt::transparent); }
void Cover::setSource(QUrl next) {
    if (url==next) return;
    url=std::move(next);
    emit sourceChanged();
    load();
}
void Cover::load() {
    ++serial;
    art={};
    emit readyChanged();
    update();
    if (url.isEmpty()) return;
    const QString key=url.toString()+"#"+QString::number(pixels);
    if (auto *cached=pictures().object(key)) {
        art=*cached;
        emit readyChanged();
        update();
        return;
    }
    if (url.isLocalFile()) { decode(serial,key,{},url.toLocalFile()); return; }
    if (!StudioPlayer::instance) return;
    StudioPlayer::instance->loadArtwork(url,this,[this,key,id=serial](QByteArray bytes) {
        if (id==serial) decode(id,key,std::move(bytes),{});
    });
}

void Cover::decode(int generation,QString key,QByteArray bytes,QString path) {
    auto *watch=new QFutureWatcher<QImage>(this);
    connect(watch,&QFutureWatcher<QImage>::finished,this,[this,watch,key,generation] {
        watch->deleteLater();
        if (generation!=serial || watch->isCanceled()) return;
        art=watch->result();
        if (!art.isNull()) pictures().insert(key,new QImage(art),int(art.sizeInBytes()/1024)+1);
        emit readyChanged();
        update();
    });
    watch->setFuture(QtConcurrent::run([bytes=std::move(bytes),path=std::move(path),size=pixels] {
        QImageReader reader;
        QBuffer buffer;
        if (path.isEmpty()) { buffer.setData(bytes); buffer.open(QIODevice::ReadOnly); reader.setDevice(&buffer); }
        else reader.setFileName(path);
        reader.setAutoTransform(true);
        auto s=reader.size();
        if (s.isValid() && s.width()>size && s.height()>size)
            reader.setScaledSize(s.scaled(size,size,Qt::KeepAspectRatioByExpanding));
        return reader.read();
    }));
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
    p->drawImage(rect,art);
    if (tint.alpha()>0) {
        p->setCompositionMode(QPainter::CompositionMode_SoftLight);
        p->fillRect(rect,tint);
    }
}


