#include "qmltypes.h"
#include "appicon.h"
#include <QApplication>
#include "mediakeys.h"
#include <QDir>
#include <QStandardPaths>
#include <QFontDatabase>
#include <QQuickWindow>
#include <QQuickStyle>
#include <QMenu>
#include <QSystemTrayIcon>
#include <QLockFile>
#include <QLocalServer>
#include <QJsonArray>
#include <QQmlApplicationEngine>
#include <QNetworkProxy>
#include <QQuickItem>
#include <QKeyEvent>
#include <QSettings>
#include <QWindow>
#include <QClipboard>
#include <QtQml/QQmlExtensionPlugin>
Q_IMPORT_QML_PLUGIN(SeWerPlugin)
#include "windowmaterials.h"

namespace {
void bringToFront(QQuickWindow *window) {
    if (window->visibility()==QWindow::Minimized || !window->isVisible()) window->showNormal();
    window->raise(); window->requestActivate();
}

class Keys final : public QObject {
public:
    explicit Keys(Player &session) : player(session) {}
    bool eventFilter(QObject *target, QEvent *event) override {
        if (event->type()!=QEvent::KeyPress) return false;
        auto *key=static_cast<QKeyEvent *>(event);
        if (auto *w=qobject_cast<QQuickWindow *>(target)) {
            if (w->activeFocusItem() && w->activeFocusItem()->flags().testFlag(QQuickItem::ItemAcceptsInputMethod))
                return false;
            if (key->key()==Qt::Key_Space && !key->isAutoRepeat() && !key->modifiers()) player.toggle();
            else return false;
        } else return false;
        return true;
    }
private:
    Player &player;
};
}

int main(int argc,char **argv) {
    QQuickWindow::setDefaultAlphaBuffer(true);
    QApplication app(argc,argv);
    app.setApplicationName("seWer");
    app.setApplicationVersion(SEWER_VERSION);

    QThreadPool::globalInstance()->setMaxThreadCount(2);
    QQuickStyle::setStyle("Basic");
    const auto home=QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation);
    auto roaming=qEnvironmentVariable("APPDATA",home);
    const auto dir=roaming+"/sewer-qt";
    QDir().mkpath(dir);
    auto files=app.arguments().mid(1);
    QString endpoint="sewer-qt-"+QString::number(qHash(dir,0),16);
    QLockFile lock(dir+"/instance.lock");
    if (!lock.tryLock(0)) {
        QLocalSocket client;
        client.connectToServer(endpoint);
        if (!client.waitForConnected(1500)) return 1;
        client.write(QJsonDocument(QJsonArray::fromStringList(files)).toJson(QJsonDocument::Compact));
        client.waitForBytesWritten(1000);
        client.disconnectFromServer();
        return 0;
    }
    const QDir fonts(":/sewer/assets/fonts");
    for (const auto &name:fonts.entryList({"*.ttf"})) QFontDatabase::addApplicationFont(fonts.filePath(name));
    Player player(dir,roaming+"/sewer-tauri");
    QSystemTrayIcon tray;
    bindAppIcon(player,&tray);
    StudioPlayer::instance=&player;
#ifdef Q_OS_WIN
    WindowMaterials materials(player);
#endif
    QQmlApplicationEngine engine;
    auto *net=engine.networkAccessManager();
    auto applyProxy=[net,&player,last=-1]() mutable {
        const auto prefs=player.options();
        const int port=prefs.value("scLocalProxy").toBool()?prefs.value("scLocalProxyPort").toInt():0;
        if (port==last) return;
        last=port;
        net->setProxy(port?QNetworkProxy(QNetworkProxy::HttpProxy,"127.0.0.1",port):QNetworkProxy());
    };
    applyProxy();
    QObject::connect(&player,&Player::optionsChanged,net,applyProxy);
    engine.loadFromModule("SeWer","Main");
    if (engine.rootObjects().isEmpty()) return 2;
    auto *window=qobject_cast<QQuickWindow *>(engine.rootObjects().first());
    if (!window) return 3;
    auto *updates=engine.singletonInstance<Updater *>("SeWer","Updates");
    QTimer periodic;
    periodic.setInterval(6*60*60*1000);
    auto checkUpdates=[&] {
        if (player.options().value("autoUpdates").toBool()) updates->check(true);
    };
    if (updates && QGuiApplication::platformName()=="windows") {
        QTimer::singleShot(12000,&app,checkUpdates);
        QObject::connect(&periodic,&QTimer::timeout,&app,checkUpdates);
        periodic.start();
    }
    manageWindowResources(window,player,engine);
#ifdef Q_OS_WIN
    // Offscreen Qt has no real HWND and must never register global shortcuts.
    std::unique_ptr<QObject> mediaKeys;
    if (QGuiApplication::platformName()=="windows") mediaKeys=installMediaKeys(player,*window);
#endif
    Keys keys(player);
    app.installEventFilter(&keys);
    QLocalServer server;
    server.setSocketOptions(QLocalServer::UserAccessOption);
    server.listen(endpoint);
    QObject::connect(&server,&QLocalServer::newConnection,&app,[&] {
        auto *client=server.nextPendingConnection();
        if (!client) return;
        QObject::connect(client,&QLocalSocket::disconnected,client,&QObject::deleteLater);
        QObject::connect(client,&QLocalSocket::readyRead,client,[client,&player,window]{
            const auto paths=QJsonDocument::fromJson(client->readAll()).toVariant().toStringList();
            bringToFront(window);
            if (!paths.isEmpty()) player.addPaths(paths,true);
        });
    });

    QMenu menu;
    auto *open=menu.addAction("seWer",[window]{bringToFront(window);});
    menu.setDefaultAction(open);
    auto *victoryStop=menu.addAction("",player.victory(),&DotaVictory::stop);
    auto *toggle=menu.addAction("",&player,&Player::toggle);
    auto *prev=menu.addAction("",&player,&Player::previous);
    auto *next=menu.addAction("",&player,&Player::next);
    menu.addSeparator();
    auto *quit=menu.addAction("",&app,&QCoreApplication::quit);
    tray.setContextMenu(&menu);
    QObject::connect(&tray,&QSystemTrayIcon::activated,window,[window](auto reason){
        if (reason==QSystemTrayIcon::Trigger || reason==QSystemTrayIcon::DoubleClick) bringToFront(window);
    });
    bool showTrayHint=false;
    auto refreshTrayHint=[&] {
        tray.setToolTip(showTrayHint ? player.track().value("title").toString().left(120) : QString());
    };
    auto refresh=[&] {
        const auto prefs=player.options();
        const bool ru=prefs.value("language")=="RU";
        victoryStop->setVisible(player.victory()->active());
        victoryStop->setText(ru ? "Остановить музыку победы" : "Stop victory music");
        toggle->setText(ru ? "Воспроизведение / пауза" : "Play / pause");
        prev->setText(ru ? "Предыдущий трек" : "Previous track");
        next->setText(ru ? "Следующий трек" : "Next track");
        quit->setText(ru ? "Выйти" : "Quit");
        const bool tooltips=prefs.value("showTooltips",true).toBool();
        if (showTrayHint!=tooltips) {
            showTrayHint=tooltips;
            refreshTrayHint();
        }
        tray.setVisible(prefs.value("minimizeToTray").toBool() && QSystemTrayIcon::isSystemTrayAvailable());
        window->setProperty("trayEnabled",tray.isVisible());
    };
    QObject::connect(&player,&Player::optionsChanged,&app,refresh);
    QObject::connect(player.victory(),&DotaVictory::changed,&menu,refresh);
    QObject::connect(&player,&Player::trackChanged,&app,refreshTrayHint);
    bool autoStart=player.options().value("startWithWindows").toBool();
    QObject::connect(&player,&Player::optionsChanged,&app,[&] {
        bool enabled=player.options().value("startWithWindows").toBool();
        if (enabled==autoStart) return;
        QSettings run("HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Run",QSettings::NativeFormat);
        if (enabled) run.setValue("seWerQt","\""+QDir::toNativeSeparators(app.applicationFilePath())+"\"");
        else run.remove("seWerQt");
        autoStart=enabled;
    });
    refresh();
    player.start(QGuiApplication::platformName()=="windows");
    if (!files.isEmpty()) player.addPaths(files,true);
    auto result=app.exec();
    app.removeEventFilter(&keys);
    return result;
}
