#pragma once

#include <QMatrix4x4>
#include <QQmlEngine>
#include <QVector2D>
#include <array>

// One simulation shared by the picker, artwork and stage, even during a fade.
class VisualDynamics : public QObject {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(QVector4D camera READ camera NOTIFY changed FINAL)
    Q_PROPERTY(QVector4D accent READ accent NOTIFY changed FINAL)
    Q_PROPERTY(QVector4D character READ character NOTIFY changed FINAL)
    Q_PROPERTY(QMatrix4x4 dropsA READ dropsA NOTIFY changed FINAL)
    Q_PROPERTY(QMatrix4x4 dropsB READ dropsB NOTIFY changed FINAL)
public:
    explicit VisualDynamics(QObject *parent=nullptr);
    QVector4D camera() const { return view; }
    QVector4D accent() const { return pulse; }
    QVector4D character() const { return music; }
    QMatrix4x4 dropsA() const { return beads[0]; }
    QMatrix4x4 dropsB() const { return beads[1]; }
    Q_INVOKABLE void reset();
    Q_INVOKABLE void prepare(int milliseconds);
    Q_INVOKABLE void release();
    Q_INVOKABLE void strike(float strength,float brightness);
    Q_INVOKABLE void advance(float dt,float time,QVector4D flow,QVector4D bands,QVector4D traits);
signals:
    void changed();
private:
    struct Drop { QVector2D position, velocity; float radius=0; };
    std::array<Drop,7> drops;
    std::array<QMatrix4x4,2> beads;
    QVector4D view, pulse, music;
    QVector2D aim, pan;
    float zoom=0, speed=0, tension=0, remaining=0, duration=0;
    float age=2, burst=0, flutter=0, flight=0;
    void simulate(float dt,float time,QVector4D flow,QVector4D bands);
    void pack();
};
