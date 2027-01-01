#pragma once
#include <QQuickPaintedItem>
#include <QImage>
#include <QQmlEngine>
#include <QPointer>
#include <QTimer>
#include <memory>

class Glyph : public QQuickPaintedItem {
    Q_OBJECT
    QML_NAMED_ELEMENT(GlyphMask)
    Q_PROPERTY(QString name MEMBER name NOTIFY nameChanged)
    Q_PROPERTY(QColor ink MEMBER ink NOTIFY inkChanged)
    Q_PROPERTY(qreal progress MEMBER progress NOTIFY progressChanged)
    Q_PROPERTY(qreal pressure MEMBER pressure NOTIFY pressureChanged)
    Q_PROPERTY(qreal blend MEMBER blend NOTIFY blendChanged)
    Q_PROPERTY(int waves MEMBER waves NOTIFY wavesChanged)
public:
    explicit Glyph(QQuickItem *parent=nullptr);
    void paint(QPainter *p) override;
signals:
    void nameChanged();
    void inkChanged();
    void progressChanged();
    void pressureChanged();
    void blendChanged();
    void wavesChanged();
private:
    enum class Design { Layers, Skip, Equalizer, Shuffle, Repeat, Toggle, Volume, Pause, Tracks, History, Playlists, Music };
    Design design=Design::Layers;
    struct Layer {
        QImage mask;
        QPointF shift,origin;
        double angle=0,scaleX=1,scaleY=1,from=1,to=1,delay=0,duration=390;
    };
    void load();
    QList<Layer> layers;
    QString name;
    QColor ink=Qt::white;
    qreal progress=0,pressure=0,blend=0;
    int waves=0;
};

class Cover : public QQuickPaintedItem {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(QUrl source READ source WRITE setSource NOTIFY sourceChanged)
    Q_PROPERTY(QString sleeveKey MEMBER sleeveKey NOTIFY appearanceChanged)
    Q_PROPERTY(QColor tint MEMBER tint NOTIFY appearanceChanged)
    Q_PROPERTY(qreal radius MEMBER radius NOTIFY appearanceChanged)
    Q_PROPERTY(int pixels MEMBER pixels NOTIFY pixelsChanged)
    Q_PROPERTY(QColor glowColor READ glowColor NOTIFY readyChanged)
    Q_PROPERTY(bool ready READ ready NOTIFY readyChanged)
public:
    explicit Cover(QQuickItem *parent=nullptr);
    void paint(QPainter *p) override;
    QUrl source() const { return url; }
    QColor glowColor() const;
    bool ready() const { return !art.isNull(); }
    void setSource(QUrl next);
signals:
    void sourceChanged();
    void appearanceChanged();
    void pixelsChanged();
    void readyChanged();
    void loadFailed();
private:
    void load(bool resizing=false);
    bool overlayArtwork() const;
    bool deferred=false;
    std::unique_ptr<QObject> subscription;
    QTimer retry;
    int attempts=0;
    QColor glow;
    QUrl url;
    QString sleeveKey;
    QImage art;
    QColor tint=Qt::transparent;
    qreal radius=12;
    int serial=0,pixels=96;
};

class SignalBar : public QQuickPaintedItem {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(qreal progress READ barProgress WRITE setProgress NOTIFY progressChanged)
    Q_PROPERTY(QColor ink MEMBER ink NOTIFY changed)
    Q_PROPERTY(QColor endInk MEMBER endInk NOTIFY changed)
    Q_PROPERTY(QVariantList samples MEMBER samples NOTIFY changed)
    Q_PROPERTY(bool live MEMBER live NOTIFY changed)
    Q_PROPERTY(qreal phase MEMBER phase NOTIFY changed)
    Q_PROPERTY(qreal reveal MEMBER reveal NOTIFY changed)
    Q_PROPERTY(bool precise MEMBER precise NOTIFY changed)
    Q_PROPERTY(bool reflected MEMBER reflected NOTIFY changed)
public:
    explicit SignalBar(QQuickItem *parent=nullptr);
    qreal barProgress() const { return progress; }
    void setProgress(qreal value);
    void paint(QPainter *p) override;
signals:
    void progressChanged();
    void changed();
private:
    qreal progress=0,phase=0,reveal=1;
    QColor ink=Qt::white,endInk=Qt::white;
    QVariantList samples;
    bool live=false,precise=false,reflected=false;
};

class ThemeBackdrop : public QQuickPaintedItem {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(QString mode MEMBER mode NOTIFY changed)
    Q_PROPERTY(QColor startColor MEMBER startColor NOTIFY changed)
    Q_PROPERTY(QColor endColor MEMBER endColor NOTIFY changed)
    Q_PROPERTY(QColor accent MEMBER accent NOTIFY changed)
    Q_PROPERTY(QVariantList lights MEMBER lights NOTIFY changed)
    Q_PROPERTY(qreal glowStrength MEMBER glowStrength NOTIFY changed)
    Q_PROPERTY(qreal angle MEMBER angle NOTIFY changed)
    Q_PROPERTY(qreal radius MEMBER radius NOTIFY changed)
public:
    explicit ThemeBackdrop(QQuickItem *parent=nullptr);
    void paint(QPainter *p) override;
signals:
    void changed();
private:
    QString mode;
    QColor startColor,endColor,accent;
    QVariantList lights;
    qreal angle=145,radius=12,glowStrength=1;
};


