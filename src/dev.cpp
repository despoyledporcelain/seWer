#include "qmltypes.h"
#include "media.h"
#include <QNetworkProxy>
#include <QApplication>
#include <QDir>
#include <QFileSystemWatcher>
#include <QFontDatabase>
#include <QLockFile>
#include <QQmlApplicationEngine>
#include <QQuickStyle>
#include <QQuickWindow>
#include <QTimer>
#include <QNetworkAccessManager>
#include <QtQml/QQmlExtensionPlugin>
Q_IMPORT_QML_PLUGIN(SeWerPlugin)

#include <QTemporaryDir>
#include "windowmaterials.h"

int main(int argc, char **argv) {
    QQuickWindow::setDefaultAlphaBuffer(true);
    QApplication app(argc,argv);
    app.setApplicationName("seWer Dev");
    app.setApplicationVersion(SEWER_VERSION);
    app.setWindowIcon(QIcon(":/sewer/assets/icon.png"));
    QQuickStyle::setStyle("Basic");
    const QDir fonts(":/sewer/assets/fonts");
    for (const auto &file:fonts.entryList({"*.ttf"})) QFontDatabase::addApplicationFont(fonts.filePath(file));
    const auto profile=QDir("out/dev-profile").absolutePath();
    if (!QDir().mkpath(profile)) return 1;
    QLockFile lock(profile+"/instance.lock");
    if (!lock.tryLock()) return 2;
    Player player(profile,profile+"/legacy");
    StudioPlayer::instance=&player;
#ifdef Q_OS_WIN
    WindowMaterials materials(player);
#endif
    QDir ui("ui");
    std::unique_ptr<QTemporaryDir> current;
    std::unique_ptr<QQmlApplicationEngine> engine;
    QFileSystemWatcher watcher;
    QTimer debounce;
    debounce.setSingleShot(true);
    auto reload=[&] {
        auto imports=std::make_unique<QTemporaryDir>();
        if (!imports->isValid() || !QDir(imports->path()).mkdir("SeWer")) return;
        QDir module(imports->filePath("SeWer"));
        QFile manifest(module.filePath("qmldir"));
        if (!manifest.open(QIODevice::WriteOnly)) return;
        manifest.write("module SeWer\noptional plugin sewer_uiplugin\nclassname SeWerPlugin\n");
        for (const auto &name:ui.entryList({"*.qml"})) {
            if (name=="Ui.qml") manifest.write("singleton ");
            manifest.write(name.chopped(4).toUtf8()+" 254.0 "+name.toUtf8()+"\n");
        }
        manifest.close();
        for (const auto &file:ui.entryList({"*.qml"})) {
            const auto path=ui.absoluteFilePath(file);
            if (!QFile::copy(path,module.filePath(file))) { qWarning()<<"Cannot copy"<<path; return; }
            if (!watcher.files().contains(path)) watcher.addPath(path);
        }
        auto next=std::make_unique<QQmlApplicationEngine>();
        auto *net=next->networkAccessManager();
        auto applyProxy=[net,&player,last=-1]() mutable {
            const auto prefs=player.options();
            const int port=prefs.value("scLocalProxy").toBool()?prefs.value("scLocalProxyPort").toInt():0;
            if (port==last) return;
            last=port;
            net->setProxy(port?QNetworkProxy(QNetworkProxy::HttpProxy,"127.0.0.1",port):QNetworkProxy());
        };
        applyProxy();
        QObject::connect(&player,&Player::optionsChanged,net,applyProxy);
        next->addImportPath(imports->path());
        if (engine) next->setInitialProperties({{"launching",false}});
        next->load(QUrl::fromLocalFile(module.filePath("Main.qml")));
        if (next->rootObjects().isEmpty()) {
            qWarning()<<"Fix the QML error and save again.";
            return;
        }
        auto *window=qobject_cast<QQuickWindow *>(next->rootObjects().first());
        if (engine) {
            auto *old=qobject_cast<QQuickWindow *>(engine->rootObjects().first());
            window->setGeometry(old->geometry());
            if (old->visibility()==QWindow::Maximized) window->showMaximized();
        }
        engine=std::move(next);
        manageWindowResources(window,player,*engine);
        current=std::move(imports);
        qInfo()<<"[dev] UI loaded";
    };
    watcher.addPath(ui.absolutePath());
    const QDir shaders(app.applicationDirPath()+"/.qsb/assets");
    if (shaders.exists()) {
        watcher.addPath(shaders.path());
        for (const auto &file:shaders.entryList({"*.qsb"})) watcher.addPath(shaders.filePath(file));
    }
    auto changed=[&]{debounce.start(160);};
    QObject::connect(&watcher,&QFileSystemWatcher::fileChanged,&app,changed);
    QObject::connect(&watcher,&QFileSystemWatcher::directoryChanged,&app,changed);
    QObject::connect(&debounce,&QTimer::timeout,&app,reload);
    reload();
    player.start(QGuiApplication::platformName()=="windows");
    return app.exec();
}


