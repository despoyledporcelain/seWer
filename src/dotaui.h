#pragma once
#include <QQuickWindow>
#include <QTimer>
#include <QQmlEngine>

class DotaHud : public QQuickWindow {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(bool armed READ armed WRITE setArmed NOTIFY armedChanged)
    Q_PROPERTY(bool interactive READ interactive NOTIFY interactiveChanged)
    Q_PROPERTY(bool inGame MEMBER inGame NOTIFY inGameChanged)
    Q_PROPERTY(qreal expansion READ expansion WRITE setExpansion NOTIFY expansionChanged)
public:
    DotaHud();
    bool armed() const { return poll.isActive(); }
    void setArmed(bool enabled);
    bool interactive() const { return held; }
    qreal expansion() const { return progress; }
    void setExpansion(qreal value);
    static QRect placement(const QRect &client,bool inGame=false,bool expanded=true);
    void present(const QRect &client,bool alt);
signals:
    void armedChanged();
    void interactiveChanged();
    void inGameChanged();
    void expansionChanged();
    void volumeStep(int steps);
protected:
    bool nativeEvent(const QByteArray &type,void *message,qintptr *result) override;
private:
    void refresh();
    void updatePlacement();
    QRect gameClient;
    qreal progress=0;
    QTimer poll;
    quintptr foreground=0;
    bool game=false,held=false;
    bool inGame=false;
    int wheelDelta=0;
};
