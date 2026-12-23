#pragma once
#include <QStringList>
#include <functional>

// Only operate on the selected Steam account and app 570.
class DotaSteam {
public:
    DotaSteam();
    void setup(const QString &steamRoot,const QString &endpointKey={});
    void confirmConnection();
    QString update();
    bool requestExit() const;
private:
    friend class CoreTests;
    enum class Running { Unknown, Neither, Steam, Dota };
    static Running running();
    std::function<Running()> processes;
    std::function<QString(const QString &)> selectedAccount;
    std::function<bool(const QString &,const QStringList &,const QString &)> launch;
    QString root,account,endpoint;
    qint64 lastModified=-1;
    bool waiting=false;
};
