#pragma once
#include <QQuickItem>
#include <QtQml/qqmlregistration.h>

class RecapExport : public QObject {
    Q_OBJECT
    QML_ELEMENT
public:
    Q_INVOKABLE void save(QQuickItem *card,const QUrl &file);
    Q_INVOKABLE void copy(QQuickItem *card);
signals:
    void finished(bool success,bool copied);
private:
    void render(QQuickItem *card,const QString &path,bool copy);
};
