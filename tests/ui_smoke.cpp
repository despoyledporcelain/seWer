#include "qmltypes.h"
#include "appicon.h"
#include "dotaui.h"
#include "graphics.h"
#include "fixture_network.h"
#include "windowmaterials.h"
#include <QApplication>
#include <QBuffer>
#include <QClipboard>
#include <QVector2D>
#include <QVector4D>
#include <algorithm>
#include <cmath>
#include <QQmlApplicationEngine>
#include <QQmlComponent>
#include <QQuickWindow>
#include <QQuickItem>
#include <QQuickStyle>
#include <QSignalSpy>
#include <QTemporaryDir>
#include <QTest>
#include <QFile>
#include <QImage>
#include <QNetworkDiskCache>
#include <QPainter>
#include <QFontDatabase>
#include <QtQml/QQmlExtensionPlugin>
Q_IMPORT_QML_PLUGIN(SeWerPlugin)

// Start with distinct bass notes, then switch to a roll over sustained bass.
// Audio goes only to a memory sink.
static bool createPulseTrack(const QString &path) {
    QFile file(path);
    if (!file.open(QIODevice::WriteOnly)) return false;
    constexpr int rate=48000, frames=rate*18;
    QDataStream out(&file);
    out.setByteOrder(QDataStream::LittleEndian);
    out.writeRawData("RIFF",4);
    out << quint32(frames*2+36);
    out.writeRawData("WAVEfmt ",8);
    out << quint32(16) << quint16(1) << quint16(1) << quint32(rate) << quint32(rate*2)
        << quint16(2) << quint16(16);
    out.writeRawData("data",4);
    out << quint32(frames*2);
    for (int i=0;i<frames;++i) {
        const double t=double(i)/rate;
        if (i<rate) {
            out << qint16(24000*std::sin(6.2831853*65*t)*std::exp(-20*std::fmod(t,.4))
                         +3800*std::sin(6.2831853*820*t));
        } else if (i>=3*rate && i<4*rate) {
            out << qint16(4800*std::sin(6.2831853*800*t));
        } else {
            const double age=double((i-rate)%(rate*3/10))/rate;
            out << qint16(8200*std::sin(6.2831853*50*t)
                         +12400*std::sin(6.2831853*190*t)*std::exp(-30*age)
                         +(t>=4 ? 6100*std::sin(6.2831853*800*t) : 0)
                         +5800*std::sin(6.2831853*4600*t)*std::exp(-64*std::fmod(age,.15)));
        }
    }
    return out.status()==QDataStream::Ok;
}

static int runUi(int argc,char **argv) {
    const QByteArray mode=argc>1 ? QByteArray(argv[1]) : QByteArray();
    const bool welcome=mode=="--welcome";
    const bool navigation=mode=="--navigation" || mode=="--navigation-gpu";
    const bool native=mode=="--visualizer-gpu" || mode=="--navigation-gpu" || mode=="--theme-gpu";
    const bool recap=mode=="--recap";
    const bool commands=mode=="--commands";
    const bool visuals=mode=="--visualizer-gpu" || mode=="--visualizer";
    if (native) QQuickWindow::setDefaultAlphaBuffer(true);
    if (!native) {
        qputenv("QT_QPA_PLATFORM","offscreen");
        qputenv("QT_QUICK_BACKEND","software");
    }
    QApplication app(argc,argv);
    app.setApplicationVersion("1.2.3");
    QQuickStyle::setStyle("Basic");
    const QDir fonts(":/sewer/assets/fonts");
    for (const auto &file:fonts.entryList({"*.ttf"})) QFontDatabase::addApplicationFont(fonts.filePath(file));
    QTemporaryDir tmp;
    if (!tmp.isValid()) return 2;
    Profile fixture(tmp.path());
    // The layout and artwork assertions below use the original 900 x 700 viewport.
    fixture.prefs["windowPreset"]="legacy";
    fixture.current.path=tmp.filePath("Song.wav");
    QImage coverImage(768,768,QImage::Format_RGB32);
    coverImage.fill(Qt::black);
    QPainter(&coverImage).drawImage(coverImage.rect(),QImage(":/sewer/assets/icon.png"));
    const auto coverPath=tmp.filePath("cover.png");
    if (!coverImage.save(coverPath)) return 85;
    fixture.current.art=QUrl::fromLocalFile(coverPath).toString();
    fixture.current.title="Song";
    fixture.current.artist="Test";
    fixture.current.duration=120000;
    if (mode=="--theme" || mode=="--theme-gpu") fixture.position=47000;
    fixture.prefs["lyricsOnline"]=false;
    QFile sidecar(tmp.filePath("Song.lrc"));
    if (!sidecar.open(QIODevice::WriteOnly)) return 11;
    sidecar.write("[00:00.01]First\n[00:02.30]<00:02.30>Second <00:04.20>word\n[01:32.50]Third");
    sidecar.close();
    const auto now=QDateTime::currentMSecsSinceEpoch();
    if (navigation) fixture.prefs["autoHideTopbar"]=false;
    const int historySize=navigation ? 200 : 7;
    for (int i=1;i<=historySize;++i) {
        Track entry;
        entry.title=QString("History %1").arg(i);
        entry.artist="Artist";
        entry.id=QString::number(i);
        fixture.remember(entry,now-(historySize-i)*(navigation ? 1LL : 86400000LL));
    }
    if (!welcome && !fixture.save()) return 7;
    if (!Profile::write(tmp.filePath("recent-searches.json"),QJsonDocument::fromVariant(QStringList{"Echo","Waves"}))) return 40;
    QBuffer pcm;
    if ((commands || mode=="--island") && !pcm.open(QIODevice::WriteOnly)) return 414;
    if ((visuals || recap || mode=="--victory") && (!pcm.open(QIODevice::WriteOnly) || !createPulseTrack(fixture.current.path))) return 222;
    if (recap) {
        for (int i=0;i<191;++i)
            fixture.remember(fixture.current,QDateTime::fromMSecsSinceEpoch(now).addDays(-90).toMSecsSinceEpoch()-i);
        fixture.remember(fixture.current,QDateTime::fromMSecsSinceEpoch(now).addDays(-9).toMSecsSinceEpoch());
        fixture.remember(fixture.current,now);
        if (!fixture.save()) return 7;
    }
    const QUrl testCover("https://i1.sndcdn.com/editor-test-t500x500.jpg");
    if (mode=="--editor") {
        // Simulate a bad 500px image and a valid smaller rendition entirely in cache.
        QNetworkDiskCache disk;
        disk.setCacheDirectory(tmp.filePath("artwork"));
        QFile picture(coverPath);
        if (!picture.open(QIODevice::ReadOnly)) return 693;
        for (const auto &url : {testCover,QUrl("https://i1.sndcdn.com/editor-test-large.jpg")}) {
            const auto bytes=url==testCover ? QByteArray("invalid") : picture.readAll();
            QNetworkCacheMetaData meta;
            meta.setUrl(url);
            meta.setExpirationDate(QDateTime::currentDateTimeUtc().addDays(1));
            meta.setRawHeaders({{"Content-Type","image/png"},{"Content-Length",QByteArray::number(bytes.size())}});
            auto *device=disk.prepare(meta);
            if (!device) return 694;
            device->write(bytes);
            disk.insert(device);
        }
    }
    Player player(tmp.path(),{},nullptr,pcm.isOpen() ? &pcm : nullptr);
    bindAppIcon(player);
    StudioPlayer::instance=&player;
#ifdef Q_OS_WIN
    std::unique_ptr<WindowMaterials> materials;
    if (mode=="--theme-gpu") materials=std::make_unique<WindowMaterials>(player);
#endif
    QQmlApplicationEngine engine;
    int warnings=0;
    QObject::connect(&engine,&QQmlEngine::warnings,&app,[&](const QList<QQmlError> &errors){
        warnings+=int(errors.size());
    });
    engine.loadFromModule("SeWer","Main");
    if (engine.rootObjects().isEmpty()) return 3;
    auto *root=engine.rootObjects().first();
    player.start();
    Track t;
    t.id="45"; t.title="Song"; t.artist="Test"; t.duration=123000;
    if (!welcome) {
        player.library()->append(t);
        player.queue()->append(t);
    }
    auto *ui=engine.singletonInstance<QObject *>("SeWer","Ui");
    if (!ui || !root->findChild<QObject *>("center")) return 4;
    QTest::qWait(100);
    auto *shell=qobject_cast<QQuickWindow *>(root);
    auto *theater=root->findChild<QQuickWindow *>("visualizerWindow");
    auto currentWindow=[&] { return theater && theater->isVisible() ? theater : shell; };
    auto bounds=[&](const char *id) {
        auto *item=root->findChild<QQuickItem *>(id);
        if (!item || !item->isVisible()) return QRectF{};
        return item->mapRectToScene(item->boundingRect());
    };
    auto frame=[&](const QString &name) {
        const auto dir=qEnvironmentVariable("SEWER_FRAME_DIR");
        if (!dir.isEmpty()) currentWindow()->grabWindow().save(dir+"/"+name+".png");
    };
    auto arrival=[&] { return root->findChild<QObject *>("workspace")->property("arrival").toReal(); };
    auto separate=[&](bool withRoom=false) {
        QTest::qWait(60);
        const auto center=bounds("center"), pane=bounds("playerPane"), side=bounds("sidePanel");
        const auto room=bounds("roomColumn");
        const auto controls=bounds("playPause"), cover=bounds("squareCover");
        const bool ok=center.width()>=340 && center==pane && pane.contains(controls) &&
            pane.contains(cover) && !cover.intersects(controls) &&
            side.width()>=180 && side.width()<=420 && !pane.intersects(side) &&
            (withRoom ? room.width()>=180 && !room.intersects(pane) && !room.intersects(side) : room.isEmpty());
        if (!ok) qWarning()<<"Window"<<shell->size()<<"center"<<center<<"player"<<pane
                           <<"controls"<<controls<<"cover"<<cover<<"side"<<side<<"room"<<room;
        return ok;
    };
    auto findVisible=[&](auto &self,QQuickItem *parent,const QString &name)->QQuickItem * {
        if (!parent->isVisible()) return nullptr;
        if (parent->objectName()==name) return parent;
        for (auto *child : parent->childItems())
            if (auto *found=self(self,child,name)) return found;
        return nullptr;
    };
    auto locateItem=[&](const QString &name) {return findVisible(findVisible,currentWindow()->contentItem(),name);};
    auto transparentSearch=[&](const QString &name) {
        auto *field=locateItem(name);
        auto *background=field ? field->property("background").value<QQuickItem *>() : nullptr;
        return background && background->property("color").value<QColor>().alpha()==0;
    };
    auto clickItem=[&](const QString &name) {
        auto *item=locateItem(name);
        if (!item) { qWarning()<<"Not visible"<<name; return false; }
        const auto point=item->mapToScene(item->boundingRect().center()).toPoint();
        if (!currentWindow()->contentItem()->boundingRect().contains(point)) { qWarning()<<name<<point; return false; }
        QTest::mouseClick(currentWindow(),Qt::LeftButton,Qt::NoModifier,point);
        QTest::qWait(100);
        return true;
    };
    if (mode=="--editor") {
        Cover cover;
        cover.setProperty("pixels",900);
        cover.setSource(testCover);
        QTest::qWait(750);
        if (!QTest::qWaitFor([&]{return cover.ready();},1500)) return 695;
        Tracks tracks{fixture.current};
        for (int i=1;i<1400;++i) {
            Track song=fixture.current;
            song.path=tmp.filePath(QString("track%1.wav").arg(i));
            song.title=QString("Echo %1").arg(i);
            song.artist=QString("Artist %1").arg(i%23);
            song.duration+=i*1000;
            song.art=i%3 ? QString{} : fixture.current.art+"#"+QString::number(i);
            tracks.append(song);
        }
        FixtureNetwork::setLocalTracks(player,tracks);
        player.setOption("reduceMotion",true);
        auto *ed=player.editor();
        ed->begin(false);
        ed->rename("Late night");
        if (!QTest::qWaitFor([&]{return ed->choices()->count()==1400;})) return 681;
        ed->addMany({5,0,2,4,1,3,3});
        if (ed->rows()->count()!=6 || ed->rows()->tracks().first()!=fixture.current ||
            !QTest::qWaitFor([&]{return ed->choices()->count()==1394;})) return 682;
        if (!clickItem("poolSelect0") || !clickItem("poolSelect1") || !clickItem("addSelection") ||
            ed->rows()->count()!=8) return 683;
        ed->removeMany({1,3});
        ed->undo();
        if (ed->rows()->count()!=8) return 684;
        ed->redo();
        if (ed->rows()->count()!=6 || ed->matchRow("Echo 4",0,1)!=2) return 685;
        ed->undo();
        QTest::qWait(150);
        frame("editor");
        shell->resize(740,540);
        player.setOption("interfaceFontSize",110);
        QTest::qWait(120);
        frame("editor-small");
        if (!clickItem("closeListEditor") || !clickItem("resumeEditing")) return 686;
        ed->artwork(QUrl::fromLocalFile(coverPath));
        if (!QTest::qWaitFor([&]{return ed->customCover();}) || !clickItem("saveListEditor") ||
            !QTest::qWaitFor([&]{return !ed->active();})) return 687;
        ed->begin(false,"Late night");
        if (ed->rows()->count()!=8 || !ed->customCover()) return 688;
        ed->rename("Late night 2");
        ed->save();
        if (!QTest::qWaitFor([&]{return !ed->active();})) return 696;
        const Profile persisted(tmp.path());
        if (persisted.listArtwork.contains("Late night") ||
            persisted.listArtwork.value("Late night 2")!=QUrl::fromLocalFile(coverPath).toString()) return 697;
        ed->discard();
        if (!clickItem("nav-player")) return 689;
        auto *list=locateItem("trackList");
        if (!list || list->property("count").toInt()!=1400) return 690;
        for (int i=0;i<32;++i) {
            list->setProperty("contentY",i*1800.);
            QTest::qWait(16);
        }
        if (!QMetaObject::invokeMethod(list,"positionViewAtEnd")) return 691;
        if (!QTest::qWaitFor([&]{
            auto *last=locateItem("trackArtwork1398");
            return last && last->property("ready").toBool();
        },2500)) return 692;
        frame("large-list");
        return warnings ? 6 : 0;
    }
    if (mode=="--theme" || mode=="--theme-gpu") {
        if (native) {
            const auto graphics=shell->rendererInterface()->graphicsApi();
            qInfo()<<"Theme renderer"<<graphics;
            if (graphics==QSGRendererInterface::Software || graphics==QSGRendererInterface::Unknown) return 617;
        }
        player.applyTheme("cover");
        if (!QTest::qWaitFor([&]{return player.hasColor();}) || !ui->property("coverTheme").toBool()) return 601;
        QTest::qWait(700);
        frame("silver");
        QImage art(512,512,QImage::Format_RGB32);
        {
            QPainter p(&art);
            QLinearGradient sky(0,0,90,512);
            sky.setColorAt(0,QColor("#111827"));
            sky.setColorAt(.38,QColor("#3669ee"));
            sky.setColorAt(.64,QColor("#fa6757"));
            sky.setColorAt(1,QColor("#271232"));
            p.fillRect(art.rect(),sky);
            p.drawImage(QRect(90,90,332,332),QImage(":/sewer/assets/settings-star.png"));
        }
        const QString path=tmp.filePath("duo.png");
        if (!art.save(path)) return 602;
        const auto url=QUrl::fromLocalFile(path).toString();
        FixtureNetwork::replaceArtwork(player,url);
        if (!QTest::qWaitFor([&]{return player.coverSecondary().isValid();})) return 603;
        const auto primary=ui->property("accent").value<QColor>();
        if (primary==ui->property("endAccent").value<QColor>()) return 604;
        QTest::qWait(720);
        const auto glassCoversPlayer=[&] {
            return !bounds("playerGlass").isEmpty() && bounds("playerGlass")==bounds("playerPane");
        };
        if (!glassCoversPlayer()) return 622;
        frame("duo");
        player.setOption("reduceMotion",true);
        player.setOption("playerCoverMode","full");
        QTest::qWait(100);
        if (!glassCoversPlayer() || !locateItem("playerPane")->property("full").toBool()) return 623;
        frame("duo-full");
        player.setOption("playerCoverMode","square");
        QTest::qWait(100);
        auto *visual=ui->property("visual").value<QObject *>();
        if (!visual || !visual->property("dualTone").toBool() ||
            visual->property("secondary").value<QColor>()==visual->property("tint").value<QColor>()) return 610;
        player.setOption("visualCover",true);
        for (int i=0;i<5;++i) {
            player.setOption("visualPreset",i);
            QTest::qWait(45);
            if (!QTest::qWaitFor([&]{
                return locateItem("coverVisualizer") && !bounds("squareCover").isEmpty() &&
                       bounds("squareCover")==bounds("coverVisualizer");
            },500)) {
                qWarning()<<"Preset"<<i<<"cover"<<bounds("squareCover")<<"visualizer"<<bounds("coverVisualizer");
                return 611;
            }
            frame(QString("mode-%1").arg(i));
        }
        for (auto palette : {"original","color","cover","theme"}) {
            player.setOption("visualPalette",palette);
            const bool adaptive=QString(palette)=="cover" || QString(palette)=="theme";
            if (visual->property("dualTone").toBool()!=adaptive) return 612;
        }
        player.setOption("visualCover",false);
        FixtureNetwork::replaceArtwork(player,{});
        if (player.hasColor() || ui->property("accent").value<QColor>()==primary) return 605;
        QTest::qWait(80);
        frame("empty");
        FixtureNetwork::replaceArtwork(player,url);
        if (ui->property("accent").value<QColor>()!=primary) return 606;
        if (!qEnvironmentVariableIsEmpty("SEWER_FRAME_DIR")) {
            shell->resize(900,900);
            QTest::qWait(150);
            frame("tall");
            shell->resize(900,700);
        }
        const auto neutralPlayer=[&](const QString &theme) {
            for (auto name : {"base","ink","muted","glassLight","glassReflection","accent","endAccent","panel","fill"}) {
                const auto color=ui->property(name).value<QColor>();
                if (!color.isValid() || color.red()!=color.green() || color.green()!=color.blue()) {
                    qWarning()<<theme<<"non-neutral color"<<name<<color;
                    return false;
                }
            }
            // Check the drawn controls, including the progress fill, independently of the palette.
            const auto image=shell->grabWindow();
            const auto area=bounds("playerPane");
            const auto artArea=bounds("squareCover").adjusted(-2,-2,2,2);
            const auto dpr=shell->devicePixelRatio();
            if (image.isNull() || bounds("squareCover").isEmpty()) return false;
            for (int y=int(area.top()*dpr);y<int(area.bottom()*dpr);++y) {
                for (int x=int(area.left()*dpr);x<int(area.right()*dpr);++x) {
                    if (artArea.contains(QPointF(x/dpr,y/dpr))) continue;
                    const auto c=image.pixelColor(x,y);
                    // Allow one 8-bit rounding step in composited pixels only.
                    if (std::max({c.red(),c.green(),c.blue()})-std::min({c.red(),c.green(),c.blue()})>1) {
                        qWarning()<<theme<<"non-neutral player pixel"<<x<<y<<c;
                        return false;
                    }
                }
            }
            return true;
        };
        player.applyTheme("default");
        if (ui->property("coverTheme").toBool() || !glassCoversPlayer()) return 607;
        QTest::qWait(100);
        frame("standard");
        if (!neutralPlayer("standard")) return 624;
        for (const QString preset : {"mica","acrylic"}) {
            player.applyTheme(preset);
            QTest::qWait(120);
            if (!glassCoversPlayer()) return 627;
            if (native) qInfo()<<preset<<"backdrop"<<shell->property("materialId");
            frame(preset);
            if (preset=="acrylic" && !neutralPlayer(preset)) return 625;
        }
        player.applyTheme("default");
        player.setThemeField("bgColor","#caff21");
        player.setThemeField("bgMode","cover");
        const auto coverBase=ui->property("base").value<QColor>();
        player.setThemeField("bgColor","#ff2233");
        if (coverBase!=ui->property("base").value<QColor>() || coverBase==QColor("#caff21")) return 630;
        player.setOption("accentMode","color");
        player.setThemeField("accent","#ffaa00");
        if (!ui->property("coverTheme").toBool() || ui->property("accent").value<QColor>()!=QColor("#ffaa00")) return 609;
        player.applyTheme("cover");
        ui->setProperty("page",QString("settings"));
        ui->setProperty("section",QString("appearance"));
        QTest::qWait(450);
        frame("presets");
        if (!native) {
            if (!clickItem("preset-aurora") || player.options()["theme"].toMap()["preset"]!="aurora") return 670;
            player.setOption("interfaceFontSize",108);
            if (!clickItem("saveTheme") || !locateItem("themeName") ||
                !locateItem("themeName")->setProperty("text",QString("Night")) || !clickItem("confirmTheme")) return 671;
            const auto key=player.options()["theme"].toMap()["preset"].toString();
            if (player.options()["userThemes"].toList().size()!=1 || key.isEmpty()) return 672;
            if (!clickItem("preset-vinyl") || player.options()["glassPanels"].toBool() ||
                !clickItem("undoTheme") || player.options()["theme"].toMap()["preset"]!=key ||
                player.options()["interfaceFontSize"].toInt()!=108) return 673;
            player.setOption("interfaceFontSize",105);
            if (!clickItem("saveTheme") || !clickItem("confirmTheme") ||
                player.options()["userThemes"].toList().size()!=1) return 674;
            player.applyTheme("default");
            player.applyTheme(key);
            if (player.options()["interfaceFontSize"].toInt()!=105) return 675;
            player.deleteTheme(key);
        }
        player.applyTheme("hyperglass");
        if (player.options()["hyperglassFrost"].toInt()!=38 || player.options()["hyperglassTint"].toInt()!=55 ||
            player.options()["theme"].toMap()["radius"].toInt()!=20) return 618;
        // Keep the swapchain transparent throughout this test. Simulate a desktop
        // underneath the scene without changing the native window's alpha format.
        ThemeBackdrop desktop(shell->contentItem());
        desktop.setSize(shell->size());
        desktop.setZ(-100);
        desktop.setProperty("mode","gradient");
        desktop.setProperty("radius",20.);
        desktop.setProperty("angle",128.);
        desktop.setProperty("startColor",QColor("#828282"));
        desktop.setProperty("endColor",QColor("#242424"));
        QTest::qWait(100);
        frame("glass-settings");
        auto *settings=locateItem("settingsPane");
        if (!settings || !QMetaObject::invokeMethod(settings,"reveal",Q_ARG(QString,QString("material")))) return 619;
        QTest::qWait(350);
        frame("glass-controls");
        if (!native) {
            if (!QMetaObject::invokeMethod(settings,"openPage",Q_ARG(QString,QString("system")),Q_ARG(QString,QString("appIcon")))) return 658;
            QTest::qWait(350);
            auto icons=player.appIcons();
            if (icons.removeDuplicates() || icons.size()!=24) return 659;
            for (const auto &key : icons)
                if (QImage(":/sewer/assets/"+key+".png").isNull()) return 660;
            const auto prior=app.windowIcon().cacheKey();
            if (!clickItem("appIcon-appicons/04-wave-dark") || player.options()["appIcon"]!="appicons/04-wave-dark" ||
                app.windowIcon().cacheKey()==prior || ui->property("appIcon")!="qrc:/sewer/assets/appicons/04-wave-dark.png") return 661;
            auto *color=locateItem("appIconColor");
            if (!color || !QMetaObject::invokeMethod(color,"chosen",Q_ARG(int,1)) ||
                player.options()["appIcon"]!="appicons/04-wave-light") return 662;
            frame("app-icons");
            if (!QMetaObject::invokeMethod(settings,"openPage",Q_ARG(QString,QString("appearance")),Q_ARG(QString,QString("controls")))) return 655;
            QTest::qWait(100);
            if (!clickItem("glassPanels") || player.options()["glassPanels"].toBool() ||
                player.options()["windowEffect"]!="hyperglass") return 656;
            auto *controls=locateItem("controls");
            auto *surface=controls ? controls->findChild<QObject *>("settingsCardGlass") : nullptr;
            if (!surface || !surface->property("plain").toBool()) return 657;
            QTest::qWait(750);
            frame("plain-settings");
        }
        if (native) {
            desktop.setVisible(false);
            if (!clickItem("glassSystemBlur") || !player.options()["hyperglassBlur"].toBool()) return 620;
            qInfo()<<"HyperGlass backdrop"<<shell->property("materialId");
            if (!clickItem("glassSystemBlur") || player.options()["hyperglassBlur"].toBool() ||
                shell->property("materialId").toInt()!=1) return 621;
            desktop.setVisible(true);
        }
        ui->setProperty("page","player");
        ui->setProperty("panelName","tracks");
        QTest::qWait(100);
        auto *pane=locateItem("browserPane");
        if (!pane || !glassCoversPlayer()) return 615;
        if (!native) {
            auto *surface=locateItem("playerGlass");
            if (!surface || !surface->property("plain").toBool()) return 658;
            frame("plain-player");
            for (const QString preset : {"default","cover","mica","acrylic","hyperglass"}) {
                player.applyTheme(preset);
                player.setOption("glassPanels",false);
                player.setOption("accentMode","color");
                player.setThemeField("accent","#408aff");
                QTest::qWait(60);
                const auto plain=ui->property("panel").value<QColor>();
                if (!surface->property("plain").toBool() || plain.blue()<=plain.red()) return 659;
                frame("plain-blue-"+preset);
                player.setOption("glassPanels",true);
                QTest::qWait(60);
                const auto blue=surface->property("baseColor").value<QColor>();
                if (surface->property("plain").toBool() || blue.blue()<=blue.red()) return 660;
                frame("glass-blue-"+preset);
                player.setThemeField("accent","#ff7040");
                QTest::qWait(60);
                const auto orange=surface->property("baseColor").value<QColor>();
                if (orange.red()<=orange.blue() || blue.alpha()!=orange.alpha()) return 661;
                player.setOption("glassPanels",false);
            }
            player.applyTheme("hyperglass");
            player.setOption("glassPanels",true);
            QTest::qWait(100);
        }
        frame("glass-preset");
        if (!neutralPlayer("hyperglass")) return 626;
        const auto sample=(pane->mapToScene(QPointF(pane->width()/2,pane->height()*.7))*shell->devicePixelRatio()).toPoint();
        player.setOption("hyperglassFrost",0);
        QTest::qWait(100);
        const auto clearPane=shell->grabWindow().pixelColor(sample);
        frame("glass-clear");
        player.setOption("hyperglassFrost",65);
        QTest::qWait(90);
        const auto mattePane=shell->grabWindow().pixelColor(sample);
        if (mattePane.lightness()<=clearPane.lightness()) return 616;
        frame("glass-matte");
        if (!qEnvironmentVariableIsEmpty("SEWER_FRAME_DIR")) {
            // Check the list on a busy surface, including ellipsis and scroll clipping.
            for (int i=0;i<14;++i) {
                Track entry=t;
                entry.id=QString::number(100+i);
                entry.title=i%3==0 ? "A long track title that reaches the duration" : QString("Track %1").arg(i+2);
                entry.artist=QString("Artist %1").arg(i+1);
                entry.art=i%2==0 ? url : fixture.current.art;
                entry.duration=139000+i*7000;
                player.library()->append(entry);
            }
            QTest::qWait(300);
            frame("glass-library");
            desktop.setProperty("startColor",QColor("#faf1ea"));
            desktop.setProperty("endColor",QColor("#ffffff"));
            QTest::qWait(100);
            frame("glass-light");
            desktop.setProperty("startColor",QColor("#080712"));
            desktop.setProperty("endColor",QColor("#151220"));
            QTest::qWait(100);
            frame("glass-dark");
            player.setOption("hyperglassTint",0);
            player.setOption("hyperglassFrost",0);
            desktop.setProperty("startColor",QColor("#285556"));
            desktop.setProperty("endColor",QColor("#1c3757"));
            QTest::qWait(90);
            frame("glass-zero");
            desktop.setVisible(false);
            player.applyTheme("default");
            shell->resize(740,540);
            player.setOption("interfaceFontSize",110);
            QTest::qWait(180);
            frame("standard-small");
        }
        return warnings ? 608 : 0;
    }
    if (mode=="--island") {
        auto *island=root->findChild<QQuickWindow *>("desktopIslandWindow");
        if (!island || island->isVisible()) return 801;
        manageWindowResources(shell,player,engine);
        shell->showMinimized();
        if (!QTest::qWaitFor([&] { return island->isVisible(); },600)) return 802;
        auto capture=[&](const QString &name) {
            const auto dir=qEnvironmentVariable("SEWER_FRAME_DIR");
            if (!dir.isEmpty()) island->grabWindow().save(dir+"/"+name+".png");
        };
        QTest::qWait(400);
        capture("island-compact");
        QTest::mouseMove(island,{200,20});
        QTest::qWait(600);
        capture("island-open");
        for (const auto *name:{"islandLike","islandRepeat"}) {
            auto *item=findVisible(findVisible,island->contentItem(),name);
            if (!item || !item->isEnabled()) return 803;
            QTest::mouseClick(island,Qt::LeftButton,Qt::NoModifier,
                             item->mapToScene(item->boundingRect().center()).toPoint());
        }
        if (!player.liked() || player.options().value("repeat").toInt()!=1) return 804;
        shell->showNormal();
        if (island->isVisible()) return 805;
        player.setOption("desktopIsland",2);
        if (!island->isVisible()) return 807;
        auto *pane=locateItem("playerPane");
        if (!pane || !QTest::qWaitFor([&]{return pane->property("canSwap").toBool();},1000)) return 810;
        Track second;
        second.path=tmp.filePath("Second.wav");
        second.title="Second";
        second.artist="Another artist";
        if (!createPulseTrack(second.path)) return 811;
        player.library()->append(second);
        player.playRow(player.library()->indexOfKey(second.key()));
        if (!QTest::qWaitFor([&]{
            const auto t=pane->property("textMix").toReal();
            return t>0 && t<1 && pane->property("oldTitle")=="Song" && pane->property("title")=="Second" &&
                   pane->property("mix").toReal()<1;
        },1800)) return 812;
        if (!QTest::qWaitFor([&]{
            return pane->property("textMix").toReal()==1 && pane->property("mix").toReal()==1 &&
                   pane->property("sleeveKey")==second.key();
        },1300)) return 813;
        QSignalSpy quitRequested(&engine,&QQmlEngine::quit);
        shell->setProperty("trayEnabled",true);
        shell->close();
        if (shell->isVisible() || !island->isVisible() || !quitRequested.isEmpty()) return 808;
        shell->showNormal();
        shell->setProperty("trayEnabled",false);
        shell->close();
        if (island->isVisible() || quitRequested.isEmpty()) return 809;
        return warnings ? 806 : 0;
    }
    if (mode=="--victory") {
        auto *hud=root->findChild<DotaHud *>("dotaHud");
        if (!hud) return 579;
        const auto frames=qEnvironmentVariable("SEWER_FRAME_DIR");
        for (auto size:{QSize(1280,720),QSize(1920,1080),QSize(1280,960),QSize(3440,1440)}) {
            const QRect client(QPoint(-size.width(),24),size);
            const auto area=DotaHud::placement(client);
            if (!client.contains(area) || area.left()<client.left()+size.width()/2 ||
                area.top()<client.top()+size.height()*.09 || area.bottom()>client.top()+size.height()*.25) return 580;
            const auto closed=DotaHud::placement(client,true,false);
            const auto expanded=DotaHud::placement(client,true,true);
            if (qAbs(closed.center().x()-client.center().x())>1 ||
                qAbs(expanded.center().x()-client.center().x())>1 ||
                expanded.top()<client.top()+size.height()*.12 || closed.top()>=expanded.top()) return 590;
        }
        const QRect client(0,0,1920,1080);
        hud->present(client,false);
        QTest::qWait(120);
        if (!hud->isVisible() || hud->interactive() || !hud->flags().testFlag(Qt::WindowTransparentForInput)) return 581;
        if (!frames.isEmpty()) hud->grabWindow().save(frames+"/dota-idle.png");
        const auto small=hud->width();
        hud->present(client,true);
        if (!QTest::qWaitFor([&] { return hud->expansion()>=.999; },1200)) return 591;
        if (!hud->interactive() || hud->flags().testFlag(Qt::WindowTransparentForInput) ||
            !hud->flags().testFlag(Qt::WindowDoesNotAcceptFocus) || hud->width()<=small) return 582;
        if (!frames.isEmpty()) hud->grabWindow().save(frames+"/dota-alt.png");
        auto *play=findVisible(findVisible,hud->contentItem(),"hudToggle");
        if (!play || !play->isEnabled()) return 583;
        const auto initialVolume=player.options().value("volume").toDouble();
        emit hud->volumeStep(initialVolume>.5 ? -1 : 1);
        if (player.options().value("volume").toDouble()==initialVolume || !hud->isVisible() ||
            !hud->interactive()) return 592;
        auto buttonPoint=play->mapToScene(play->boundingRect().center()).toPoint();
        QTest::mouseClick(hud,Qt::LeftButton,Qt::AltModifier,buttonPoint);
        if (!QTest::qWaitFor([&] { return player.playing(); },2000)) return 584;
        QTest::mouseClick(hud,Qt::LeftButton,Qt::AltModifier,buttonPoint);
        if (player.playing()) return 585;
        hud->present(client,false);
        if (hud->interactive() || !hud->flags().testFlag(Qt::WindowTransparentForInput)) return 586;
        hud->present({},false);
        if (hud->isVisible()) return 587;
        ui->setProperty("section","integrations");
        ui->setProperty("page","settings");
        QTest::qWait(950);
        auto *dota=locateItem("dota");
        if (!dota || !dota->setProperty("status","closeDota") || locateItem("dotaSteamAction")) return 593;
        dota->setProperty("status","steamExit");
        QTest::qWait(100);
        frame("dota-settings");
        if (!clickItem("dotaSteamAction") || !dota->property("confirmExit").toBool() ||
            !clickItem("cancelSteamExit") || dota->property("confirmExit").toBool()) return 594;
        dota->setProperty("status","waiting");
        QTest::qWait(100);
        if (!locateItem("dotaSteamAction") || locateItem("cancelSteamExit")) return 595;
        frame("dota-ready");
        dota->setProperty("status","connected");
        QTest::qWait(100);
        if (!clickItem("dotaDetails")) return 578;
        auto *password=locateItem("victoryPassword");
        if (!password) return 570;
        password->setProperty("text","1336");
        if (!clickItem("simulateVictory") || player.victory()->active()) return 571;
        player.setOption("dotaTrackFile",QUrl::fromLocalFile(fixture.current.path));
        password->setProperty("text","1337");
        if (!clickItem("simulateVictory") || !QTest::qWaitFor([&]{
                return player.victory()->phase()=="playing" && locateItem("stopVictory"); },3000)) return 572;
        QTest::qWait(1100);
        frame("dota-victory");
        if (locateItem("settingsPane") || !locateItem("victoryScene") ||
            locateItem("victoryScene")->size()!=shell->size()) return 588;
        for (auto effect:{"acrylic","mica","hyperglass"}) {
            shell->setProperty("materialId",QString(effect)=="acrylic" ? 3 : QString(effect)=="mica" ? 2 : 1);
            player.setOption("windowEffect",effect);
            shell->resize(740,540);
            QTest::qWait(110);
            frame("dota-"+QString(effect));
            if (!locateItem("stopVictory") || !locateItem("victoryCrest") ||
                locateItem("victoryScene")->size()!=shell->size()) return 589;
        }
        if (!clickItem("stopVictory") || player.victory()->active()) return 573;
        shell->hide();
        auto *toast=root->findChild<QQuickWindow *>("victoryToast");
        if (!toast || !player.victory()->simulate("1337") ||
            !QTest::qWaitFor([&] { return toast->isVisible() && player.victory()->phase()=="playing"; },2500)) return 574;
        auto *stop=findVisible(findVisible,toast->contentItem(),"stopVictory");
        if (!stop || shell->isVisible()) return 575;
        QTest::mouseClick(toast,Qt::LeftButton,Qt::NoModifier,stop->mapToScene(stop->boundingRect().center()).toPoint());
        if (!QTest::qWaitFor([&] { return !toast->isVisible() && !player.victory()->active(); },800)) return 576;
        return warnings ? 577 : 0;
    }
    if (mode=="--verification" || mode.isEmpty()) {
        player.verificationChanged(true);
        if (!QTest::qWaitFor([&] { return locateItem("verificationContainer")!=nullptr; },1500)) return 560;
        auto *container=locateItem("verificationContainer");
        auto *host=container->property("window").value<QWindow *>();
        frame("verification");
        auto *studio=root->findChild<QQuickItem *>("workspace")->parentItem();
        if (!host || !QTest::qWaitFor([&] { return host->parent()==shell && host->isVisible() &&
                host->width()>=400 && host->height()>=350; },800) ||
            !locateItem("cancelVerification") || !studio->property("shortcutsBlocked").toBool()) {
            qWarning()<<"Verification host"<<host<<"size"<<(host ? host->size() : QSize())
                      <<"container"<<container->size()<<"blocked"<<studio->property("shortcutsBlocked");
            return 561;
        }
        player.verificationChanged(false);
        if (!QTest::qWaitFor([&] { return !locateItem("cancelVerification") &&
                !studio->property("shortcutsBlocked").toBool(); },1000)) return 562;
        if (mode=="--verification") return warnings ? 563 : 0;
    }
    if (navigation) {
        auto *mark=locateItem("launchMark");
        if (!mark || mark->width()<=0) return 510;
        int bars=0;
        for (auto *item : mark->childItems()) {
            if (item->objectName()!="launchBar") continue;
            if (!item->isVisible() || item->width()<=0 || item->height()<item->width()) return 510;
            ++bars;
        }
        if (bars!=7) return 510;
        frame("launch");
        if (!QTest::qWaitFor([&] { return !locateItem("launchLogo"); },1200)) return 511;
        FixtureNetwork::attach(player);
        const auto cover=QPointer<QQuickItem>(locateItem("squareCover"));
        auto *feed=locateItem("toggleFeed");
        if (!cover || !feed) return 512;
        const auto point=feed->mapToScene(feed->boundingRect().center()).toPoint();
        if (!clickItem("toggleFeed") || !locateItem("feedList") ||
            feed->mapToScene(feed->boundingRect().center()).toPoint()!=point) return 513;
        QTest::mouseClick(shell,Qt::LeftButton,Qt::NoModifier,point);
        if (ui->property("page")!="player" || !cover || cover!=locateItem("squareCover")) return 514;

        // Interrupt each entry with another real top-bar click. Pages must
        // accept input immediately, even while their contents are moving.
        const auto visit=[&](const char *button, const char *target) {
            if (!clickItem(button)) return false;
            auto *item=locateItem(target);
            if (!item || !item->isEnabled()) {
                qWarning()<<button<<"did not activate"<<target<<ui->property("page")<<player.source();
                return false;
            }
            return true;
        };
        player.library()->append(fixture.current);
        if (!visit("nav-tracks","libraryGrid") || !locateItem("coverFlight") ||
            !visit("nav-history","historyStrip") || locateItem("coverFlight") ||
            !visit("nav-player","squareCover")) return 518;
        for (const bool reduced : {false,true}) {
            player.setOption("reduceMotion",reduced);
            if (!visit("nav-history","historyStrip") || !visit("historyRecapToggle","historyRecap") ||
                !visit("nav-search","query") || player.source()!="search" ||
                !visit("nav-playlists","playlistsPane") || !visit("nav-tracks","libraryGrid") ||
                !visit("toggleFeed","feedList") || !visit("nav-settings","settingsPane") ||
                !visit("nav-player","playerPane")) return 515;
            auto *settings=locateItem("settingsPane");
            if (locateItem("launchLogo") || (settings && settings->isEnabled()) ||
                (reduced && arrival()!=1)) return 516;
            if (!visit("nav-playlists","playlistsPane") || !visit("nav-player","playerPane") ||
                !visit("nav-history","historyStrip") || !visit("nav-player","playerPane")) return 517;
            for (int i=0;i<3;++i) {
                if (!visit("nav-search","query") || player.source()!="search" ||
                    !visit("nav-tracks","libraryGrid") || player.source()!="local") return 519;
            }
            if (!visit("nav-player","playerPane")) return 520;
        }
        auto *play=locateItem("playPause");
        if (!play) return 521;
        QTest::mouseMove(shell,play->mapToScene(play->boundingRect().center()).toPoint());
        if (locateItem("actionHintText") || !QTest::qWaitFor([&]{return locateItem("actionHintText")!=nullptr;},1200)) return 522;
        frame("transport-hint");
        player.setOption("showTooltips",false);
        if (!QTest::qWaitFor([&]{return !locateItem("actionHintText");},500)) return 5231;
        player.setOption("showTooltips",true);
        if (!QTest::qWaitFor([&]{return locateItem("actionHintText")!=nullptr;},1200)) return 5232;
        QTest::mouseMove(shell,QPoint(3,3));
        if (!QTest::qWaitFor([&]{return !locateItem("actionHintText");},500)) return 523;

        for (const bool history : {false,true}) {
            if (!visit(history ? "nav-history" : "nav-tracks",history ? "historyStrip" : "libraryGrid")) return 524;
            if (!history) {
                for (int size : {3,520}) {
                    Tracks tracks{fixture.current};
                    for (int i=1;i<size;++i) {
                        Track row;
                        row.title=QString("Echo %1").arg(i);
                        row.path=tmp.filePath(row.title+".wav");
                        tracks.append(row);
                    }
                    FixtureNetwork::setLocalTracks(player,std::move(tracks));
                    player.setOption("reduceMotion",size==3);
                    auto *grid=locateItem("libraryGrid");
                    if (!grid) return 631;
                    grid->setProperty("currentIndex",size-1);
                    if (size>500) QMetaObject::invokeMethod(grid,"positionViewAtEnd");
                    QTest::qWait(70);
                    if (!transparentSearch("libraryQuery")) return 631;
                    QPointer<QQuickItem> field=locateItem("libraryQuery");
                    if (size>500) {
                        if (field->opacity()!=0 || locateItem("librarySorting")) return 646;
                        frame("library-scrolled");
                        if (!QMetaObject::invokeMethod(grid,"flick",Q_ARG(qreal,0.),Q_ARG(qreal,1200.)) ||
                            !QTest::qWaitFor([&]{return field->opacity()>.98;},1100) ||
                            locateItem("librarySorting") || field->hasActiveFocus()) return 652;
                        QMetaObject::invokeMethod(grid,"cancelFlick");
                        frame("library-peek");
                        if (!QMetaObject::invokeMethod(grid,"flick",Q_ARG(qreal,0.),Q_ARG(qreal,-1100.)) ||
                            !QTest::qWaitFor([&]{return field->opacity()==0;},1100)) return 653;
                        QTest::keyClick(shell,Qt::Key_F,Qt::ControlModifier);
                        QTest::qWait(320);
                        if (!field->hasActiveFocus() || field->opacity()<.99 || locateItem("librarySorting") ||
                            field->property("overlayAmount").toReal()<.99 || transparentSearch("libraryQuery") ||
                            !bounds("libraryGrid").contains(bounds("libraryQuery"))) return 647;
                        frame("library-overlay");
                    } else if (!clickItem("libraryQuery")) return 631;
                    QString typed;
                    for (char c : QByteArray("songx")) {
                        typed+=QChar::fromLatin1(c);
                        QTest::keyClick(shell,c);
                        if (!QTest::qWaitFor([&]{return player.library()->count()==(c=='x' ? 0 : 1);},800)) return 632;
                        QTest::qWait(30);
                        if (!field || !field->hasActiveFocus() || player.query()!=typed || field->property("text")!=typed) {
                            qWarning()<<"Library focus lost after"<<typed<<field.data()<<shell->activeFocusItem()<<player.query();
                            return 633;
                        }
                    }
                    QTest::keyClick(shell,Qt::Key_Backspace);
                    if (!QTest::qWaitFor([&]{return player.library()->count()==1;},800) ||
                        !field || !field->hasActiveFocus() || player.query()!="song") return 634;
                    frame("library-typing");
                    if (!clickItem("libraryQueryClear") || !player.query().isEmpty() ||
                        !field || !field->hasActiveFocus() || player.library()->count()!=size) return 635;
                    QTest::keyClick(shell,Qt::Key_Escape);
                    QTest::qWait(270);
                    if (!field || field->hasActiveFocus() || !locateItem("librarySorting") ||
                        !transparentSearch("libraryQuery")) return 645;
                }
                FixtureNetwork::setLocalTracks(player,{});
                player.setOption("reduceMotion",true);
            }
            player.search("no such song");
            const auto reset=history ? "resetTrackSearch" : "resetLibrarySearch";
            if (!QTest::qWaitFor([&]{return locateItem(reset)!=nullptr;},1000)) return 525;
            frame(history ? "empty-history" : "empty-library");
            if (!clickItem(reset) || !player.query().isEmpty()) return 526;
            auto *query=locateItem(history ? "query" : "libraryQuery");
            if (!query || !query->hasActiveFocus() || locateItem(reset)) return 527;
            if (!history) {
                const auto size=shell->size();
                player.setOption("interfaceFontSize",110);
                shell->resize(740,540);
                QTest::qWait(100);
                const auto sort=bounds("librarySorting");
                if (sort.isEmpty() || query->width()<110 || sort.intersects(bounds("libraryQuery"))) return 532;
                QTest::mouseClick(shell,Qt::LeftButton,Qt::NoModifier,
                                  QPointF(sort.x()+sort.width()*3/8,sort.center().y()).toPoint());
                if (player.order()!=2) return 533;
                QTest::qWait(80);
                frame("library-small");
                shell->resize(size);
                player.setOption("interfaceFontSize",100);
            }
        }
        if (!visit("nav-player","playerPane")) return 528;
        ui->setProperty("panelName","queue");
        QTest::qWait(100);
        const auto queued=player.queue()->tracks();
        const auto current=player.currentKey();
        if (queued.isEmpty() || !clickItem("clearQueue") || player.queue()->tracks()!=queued) return 529;
        frame("confirm-queue");
        if (!clickItem("cancelEdit") || player.queue()->tracks()!=queued) return 530;
        if (!clickItem("clearQueue") || !clickItem("confirmEdit") ||
            player.queue()->count() || player.currentKey()!=current) return 531;
        frame("empty-queue");
        return warnings ? 6 : 0;
    }
    if (welcome) {
        QTest::qWait(750);
        frame("welcome");
        if (!locateItem("welcomeLogin") || !locateItem("welcomeFolder")) return 501;
        player.setOption("language","EN");
        player.setOption("interfaceFontSize",110);
        shell->resize(740,540);
        ui->setProperty("page","tracks");
        QTest::qWait(750);
        frame("welcome-small");
        if (!locateItem("welcomeFolder")) return 503;
        // Offscreen platforms reject WebView creation before opening any browser.
        QSignalSpy notices(&player,&Player::notice);
        if (!clickItem("welcomeLogin") || notices.isEmpty() ||
            notices.first().first().toString()!="webview_failed") return 502;
        player.setFolder(QUrl::fromLocalFile(tmp.path()));
        QTest::qWait(300);
        if (locateItem("welcomeLogin") || !locateItem("libraryGrid")) return 504;
        return warnings ? 6 : 0;
    }
    if (commands) {
        auto press=[&](Qt::Key key,Qt::KeyboardModifiers mods=Qt::NoModifier) {
            QTest::keyClick(shell,key,mods);
            QTest::qWait(70);
        };
        auto open=[&]() {
            press(Qt::Key_K,Qt::ControlModifier);
            auto *field=locateItem("commandInput");
            return field && field->hasActiveFocus();
        };
        auto query=[&](const QString &text) {
            auto *field=locateItem("commandInput");
            if (!field || !field->setProperty("text",text)) return false;
            QTest::qWait(100);
            return true;
        };
        QTest::qWait(450);
        if (!open()) return 380;
        press(Qt::Key_F11);
        press(Qt::Key_M,Qt::ControlModifier);
        if (theater->isVisible() || player.options()["muted"].toBool()) return 381;
        frame("commands");
        press(Qt::Key_Down);
        press(Qt::Key_Return);
        if (locateItem("commandInput") || ui->property("panelName")!="queue") return 382;
        if (!open() || !query("not_a_command")) return 383;
        press(Qt::Key_Return);
        if (!locateItem("commandInput")) return 384;
        press(Qt::Key_Escape);
        if (locateItem("commandInput") || ui->property("panelName")!="queue") return 385;
        if (!open() || !query("TTF") || !locateItem("command-setting-type")) return 386;
        press(Qt::Key_Return);
        QTest::qWait(550);
        if (ui->property("section")!="appearance" || ui->property("appearanceTab")!=1 ||
            !bounds("settingsScroll").intersects(bounds("type"))) return 387;
        frame("commands-font");
        if (!clickItem("settingsCommands") || !query("ызщешан") || !clickItem("command-setting-spotify")) return 388;
        QTest::qWait(450);
        if (ui->property("section")!="library" || !bounds("settingsScroll").intersects(bounds("spotify"))) return 389;
        player.setOption("reduceMotion",true);
        player.setOption("language","EN");
        shell->resize(740,540);
        player.saveList("Midnight Ride");
        if (!open() || !query("ride mid") || !locateItem("command-playlist-Midnight Ride")) return 390;
        frame("commands-list");
        press(Qt::Key_Return);
        if (player.source()!="list" || player.listName()!="Midnight Ride" ||
            player.playing() || ui->property("page")!="tracks") return 391;
        if (!open() || !query("обновления") || !locateItem("command-setting-updates")) return 392;
        press(Qt::Key_Return);
        if (!bounds("settingsScroll").intersects(bounds("updates"))) return 393;
        if (!open() || !query("bug report")) return 400;
        press(Qt::Key_Return);
        auto *report=locateItem("reportBug"),*idea=locateItem("suggestFeature");
        const QString form="https://github.com/despoyledporcelain/seWer/issues/new?template=";
        const auto *releases=locateItem("projectReleases");
        if (!releases || releases->property("destination").toString()!=
            "https://github.com/despoyledporcelain/seWer/releases/latest") return 413;
        if (!report || !idea || !bounds("settingsScroll").contains(bounds("reportBug")) ||
            report->property("destination").toString()!=form+"bug.yml&version=1.2.3" ||
            idea->property("destination").toString()!=form+"idea.yml") return 401;
        frame("commands-feedback");
        if (!open() || !query("итоги")) return 395;
        press(Qt::Key_Return);
        if (!locateItem("historyRecap")) return 396;
        press(Qt::Key_F, Qt::ControlModifier);
        auto *historySearch=locateItem("query");
        if (locateItem("historyRecap") || !historySearch || !historySearch->hasActiveFocus()) return 397;
        press(Qt::Key_4);
        if (player.library()->count()!=1 || player.query()!="4") return 398;
        press(Qt::Key_Escape);
        if (locateItem("query") || player.library()->count()!=7 || ui->property("page")!="tracks") return 399;
        if (!open() || !query("open lyrics")) return 402;
        press(Qt::Key_Return);
        if (!QTest::qWaitFor([&]{return player.lines().size()==3 && locateItem("lyricLines");},2000)) return 403;
        ui->setProperty("fullText",true);
        QTest::qWait(160);
        press(Qt::Key_F,Qt::ControlModifier);
        auto *input=locateItem("lyricFindInput");
        if (!input || !input->hasActiveFocus() || !player.query().isEmpty()) return 404;
        const auto start=player.position();
        input->setProperty("text","I");
        QTest::qWait(120);
        auto *counter=locateItem("lyricFindCount");
        if (!counter || counter->property("text")!="1 / 2" || !locateItem("lyricFoundRow")) return 405;
        press(Qt::Key_Return);
        if (counter->property("text")!="2 / 2" || player.position()!=start) return 406;
        frame("find-lyrics");
        press(Qt::Key_Return,Qt::ShiftModifier);
        if (counter->property("text")!="1 / 2" || !clickItem("lyricFindNext") || counter->property("text")!="2 / 2") return 407;
        press(Qt::Key_Return,Qt::ControlModifier);
        if (locateItem("lyricFindInput") || player.position()!=92500 || !ui->property("fullText").toBool()) {
            qWarning()<<"Lyric seek"<<player.position()<<ui->property("fullText")<<locateItem("lyricFindInput");
            return 408;
        }
        if (!clickItem("lyricFindOpen")) return 409;
        input=locateItem("lyricFindInput");
        if (!input || !input->setProperty("text","nothing found")) return 410;
        press(Qt::Key_Return);
        if (locateItem("lyricFindSeek") || locateItem("lyricFoundRow") || player.position()!=92500) return 411;
        press(Qt::Key_Escape);
        if (locateItem("lyricFindInput") || !ui->property("fullText").toBool()) return 412;
        ui->setProperty("fullText",false);
        const auto drive=tmp.filePath("Night Drive.wav"), snow=tmp.filePath("Тёплый снег.wav");
        if (!createPulseTrack(drive) || !QFile::copy(drive,snow)) return 415;
        player.setOption("minDuration",0);
        player.addPaths({drive,snow},false);
        if (!QTest::qWaitFor([&]{return !player.scanning() && player.library()->count()==2;},4000)) return 416;
        auto *api=FixtureNetwork::attach(player);
        player.selectSource("sc");
        if (!QTest::qWaitFor([&]{return player.library()->indexOfKey("sc:987")>=0;},3000)) return 417;
        player.selectSource("history");
        player.search("4");
        const auto driveKey="local:"+drive.toCaseFolded(), snowKey="local:"+snow.toCaseFolded();
        const auto before=player.currentKey();
        const auto requests=api->requests.size();
        auto hit=[&](const QString &key) {
            return QTest::qWaitFor([&]{return locateItem("command-track-"+key)!=nullptr;},2000);
        };
        if (!open() || !query("saved") || !hit("sc:987") || locateItem("commandNext-0")) return 418;
        press(Qt::Key_Return,Qt::ShiftModifier);
        if (!locateItem("commandInput") || player.manualCount() || player.useQuickTrack("sc:987",true)) return 419;
        if (!query("night") || !hit(driveKey) || !locateItem("command-playlist-Midnight Ride")) return 430;
        press(Qt::Key_Tab);
        if (locateItem("command-playlist-Midnight Ride") || !hit(driveKey) ||
            !clickItem("commandTracksOnly") || !locateItem("command-playlist-Midnight Ride")) return 431;
        if (!query("drive ni") || !hit(driveKey)) return 420;
        frame("commands-track");
        if (api->requests.size()!=requests || player.source()!="history" || player.query()!="4" ||
            player.library()->count()!=1 || player.currentKey()!=before || player.playing()) return 421;
        press(Qt::Key_Return,Qt::ShiftModifier);
        if (locateItem("commandInput") || player.manualCount()!=1 || player.queue()->tracks().first().key()!=driveKey ||
            player.currentKey()!=before || player.playing()) return 422;
        if (!open() || !query("снег тепл") || !hit(snowKey) || !clickItem("commandNext-0")) return 423;
        if (player.manualCount()!=2 || player.queue()->tracks().first().key()!=snowKey || player.playing()) return 424;
        if (!open() || !query("saved") || !hit("sc:987")) return 425;
        FixtureNetwork::detach(player);
        QTest::qWait(250);
        if (locateItem("command-track-sc:987") || player.useQuickTrack("sc:987",false)) return 426;
        auto *field=locateItem("commandInput");
        if (!field || !field->setProperty("text","тёплый") || !field->setProperty("text","тшпре вкшму")) return 427;
        // Enter before the debounce expires must apply to the last query only.
        press(Qt::Key_Return);
        if (!QTest::qWaitFor([&]{return player.currentKey()==driveKey && player.playing() && !pcm.data().isEmpty();},4000)) {
            qWarning()<<"Quick play"<<player.currentKey()<<player.playing()<<player.source()<<locateItem("commandInput");
            return 428;
        }
        if (player.source()!="history" || player.query()!="4" || player.manualCount()!=2 ||
            player.playingSource()!="local") {
            qWarning()<<"Quick play context"<<player.source()<<player.query()<<player.manualCount()<<player.playingSource();
            return 429;
        }
        return warnings ? 394 : 0;
    }
    if (recap) {
        player.selectSource("history");
        ui->setProperty("page","tracks");
        QTest::qWait(700);
        auto metric=[&](int i) {
            auto *label=locateItem("recapMetric"+QString::number(i));
            return label ? label->property("text").toInt() : -1;
        };
        if (!clickItem("historyRecapToggle") || !locateItem("historyRecap") ||
            locateItem("trackList") || !locateItem("recapTrack4") || locateItem("recapTrack5")) return 360;
        auto spaced=[&] {
            auto centerX=[&](int i) {
                auto *label=locateItem("recapMetric"+QString::number(i));
                return label ? label->mapToScene(label->boundingRect().center()).x() : -1.;
            };
            const auto left=centerX(0),middle=centerX(1),right=centerX(2);
            return qAbs(middle-shell->width()/2.)<3 && middle-left>120 && right-middle>120;
        };
        frame("recap-week");
        if (!spaced()) return 370;
        auto exportCard=[&](const QString &name) {
            if (!clickItem("recapCardOpen") || !locateItem("recapCard")) return false;
            auto *dialog=root->findChild<QObject *>("recapDialog");
            auto *status=locateItem("recapExportStatus");
            if (!dialog || !status || !clickItem("recapSwatch2")) return false;
            QTest::qWait(160);
            frame(name+"-preview");
            const auto path=tmp.filePath(name+".png");
            if (!QMetaObject::invokeMethod(dialog,"save",Q_ARG(QUrl,QUrl::fromLocalFile(path)))) return false;
            if (!QTest::qWaitFor([&]{return QFile::exists(path) && !status->property("text").toString().isEmpty();},3000)) return false;
            const QImage image(path);
            if (image.size()!=QSize(1080,1350) || image.pixelColor(10,10).alpha()!=255 ||
                image.pixelColor(868,174).lightness()<238) return false;
            if (app.platformName()=="offscreen") {
                // This platform uses a process-local clipboard.
                app.clipboard()->clear();
                if (!clickItem("recapCopy") ||
                    !QTest::qWaitFor([&]{return app.clipboard()->image().size()==image.size();},3000)) return false;
            }
            const auto dir=qEnvironmentVariable("SEWER_FRAME_DIR");
            if (!dir.isEmpty()) image.save(dir+"/"+name+".png");
            QTest::keyClick(shell,Qt::Key_Escape);
            QTest::qWait(110);
            return !locateItem("recapCard");
        };
        if (!exportCard("poster-week")) return 372;
        if (!clickItem("recapPeriod30") || metric(0)!=9 || metric(1)!=8 || metric(2)!=2) return 361;
        frame("recap-month");
        if (!clickItem("recapDay0") || metric(0)!=0 || locateItem("recapTrack0") || locateItem("recapCardOpen")) return 362;
        if (!clickItem("recapDay20") || metric(0)!=1 || !locateItem("recapTrack0")) return 363;
        frame("recap-day");
        if (!exportCard("poster-day")) return 374;
        if (!clickItem("recapReset") || metric(0)!=9 || !clickItem("recapTrack0")) return 364;
        if (!QTest::qWaitFor([&]{return player.playing() && !pcm.data().isEmpty();},3000)) return 365;
        player.toggle();
        player.setOption("language","EN");
        player.setOption("reduceMotion",true);
        player.setOption("interfaceFontSize",110);
        shell->resize(580,520);
        QTest::qWait(260);
        frame("recap-compact");
        if (!spaced()) return 371;
        if (!exportCard("poster-small")) return 373;
        for (int i=1;i<=3;++i) FixtureNetwork::logPlay(player,fixture.current,now-i);
        if (!clickItem("recapPeriod0") || !QTest::qWaitFor([&]{return metric(0)==203;},2000) ||
            player.library()->count()!=200 || locateItem("recapDay0")) return 375;
        if (!exportCard("poster-all")) return 376;
        if (!clickItem("recapPeriod7") || !QTest::qWaitFor([&]{return metric(0)==11;},2000)) return 377;
        if (!clickItem("historyRecapToggle") || !locateItem("historyStrip") || locateItem("historyRecap")) return 366;
        if (!clickItem("historyRecapToggle")) return 367;
        player.clearHistory();
        QTest::qWait(100);
        if (locateItem("historyRecapToggle") || locateItem("historyRecap") || !locateItem("trackList")) return 368;
        QSignalSpy cleared(&player,&Player::recapReady);
        player.requestRecap(0,QDateTime::currentDateTime(),-1);
        if (!cleared.wait(3000) || cleared.last().at(1).toMap().value("plays",-1).toInt()!=0) return 378;
        return warnings ? 369 : 0;
    }
    if (argc>1 && QByteArray(argv[1])=="--spotify") {
        ui->setProperty("section","library");
        ui->setProperty("page","settings");
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        if (!QTest::qWaitFor([&]{return locateItem("spotifyOpen")!=nullptr;},3000)) return 261;
        QTest::qWait(550);
        frame("spotify-card");
        auto *job=player.spotify();
        auto *link=locateItem("spotifyLink");
        if (!link || !link->setProperty("text","https://open.spotify.com/track/invalid") ||
            !clickItem("spotifyOpen") || job->error()!="link" || !clickItem("spotifyFinish")) return 270;
        QFile json(tmp.filePath("Playlist1.json"));
        if (!json.open(QIODevice::WriteOnly)) return 262;
        json.write(R"({"playlists":[{"name":"Cloud Nine","items":[
            {"track":{"trackName":"Hello","artistName":"Band"}},
            {"track":{"trackName":"Night","artistName":"Blue"}}]}]})");
        json.close();
        job->load({QUrl::fromLocalFile(json.fileName())});
        if (!QTest::qWaitFor([&]{return job->stage()=="select";},2000) || !clickItem("spotifyOpen")) return 263;
        frame("spotify-select");
        if (!clickItem("spotifyStart") || !net->pending("/search/tracks")) return 264;
        net->pending("/search/tracks")->complete(R"({"collection":[{"id":7,"title":"Hello","duration":120000,
            "user":{"username":"Band"},"media":{"transcodings":[{"url":"https://api-v2.soundcloud.com/stream/a","format":{"protocol":"hls"}}]}}]})");
        if (!QTest::qWaitFor([&]{return net->pending("/search/tracks")!=nullptr;},2000)) return 265;
        net->pending("/search/tracks")->complete(R"({"collection":[{"id":8,"title":"Night - Live","duration":150000,
            "user":{"username":"Blue"},"media":{"transcodings":[{"url":"https://api-v2.soundcloud.com/stream/b","format":{"protocol":"hls"}}]}},
            {"id":9,"title":"Night - Remix","duration":148000,
            "user":{"username":"Blue"},"media":{"transcodings":[{"url":"https://api-v2.soundcloud.com/stream/b","format":{"protocol":"hls"}}]}}]})");
        if (!QTest::qWaitFor([&]{return job->stage()=="done";},3000)) return 268;
        ui->setProperty("playlistCloud",true);
        ui->setProperty("page","playlists");
        QTest::qWait(600);
        frame("spotify-tile");
        auto *origin=locateItem("playlistOrigin0");
        if (!origin || origin->property("text")!="Spotify" || !clickItem("spotifyVersions0")) return 272;
        frame("spotify-review");
        if (job->selected()!=2 || !clickItem("spotifyRow0")) return 266;
        frame("spotify-options");
        if (!clickItem("spotifyChoose0") || job->selected()!=2 || !clickItem("spotifySave")) return 267;
        if (!QTest::qWaitFor([&]{return job->stage()=="done";},3000)) return 268;
        frame("spotify-saved");
        if (!clickItem("spotifyFinish") || ui->property("page")!="playlists" ||
            !player.playlists().contains("Cloud Nine")) return 271;
        return warnings ? 269 : 0;
    }
    if (visuals) {
        player.setOption("autoHideTopbar",false);
        QTest::qWait(550);
        const auto initialGeometry=shell->geometry();
        QTest::mouseDClick(shell,Qt::LeftButton,Qt::NoModifier,QPoint(210,bounds("topBar").center().toPoint().y()));
        QTest::qWait(100);
        if (shell->geometry()!=initialGeometry || shell->visibility()!=QWindow::Windowed) return 251;
        auto *state=ui->property("visual").value<QObject *>();
        if (!state || !clickItem("visualPicker")) return 223;
        QTest::qWait(180);
        frame("visual-picker");
        auto selectPalette=[&](int index, const char *name) {
            auto *bar=locateItem("visualPalette");
            if (!bar) return false;
            const auto pt=bar->mapToScene(QPointF(bar->width()*(index+.5)/4,bar->height()/2));
            QTest::mouseClick(shell,Qt::LeftButton,Qt::NoModifier,pt.toPoint());
            QTest::qWait(180);
            return player.options()["visualPalette"].toString()==name;
        };
        if (!selectPalette(2,"color") || !locateItem("visualColor")) return 244;
        player.setOption("visualColor","#28bda1");
        QTest::qWait(240);
        if (state->property("tint").value<QColor>().name()!="#28bda1") return 245;
        frame("visual-custom");
        if (!selectPalette(1,"cover") || !selectPalette(0,"theme")) return 246;
        player.setOption("windowEffect","acrylic");
        QTest::qWait(440);
        if (state->property("tint").value<QColor>().saturation()!=0 ||
            state->property("amount").toReal()!=1) return 247;
        frame("visual-acrylic");
        if (!selectPalette(3,"original")) return 248;
        player.setOption("windowEffect","off");
        QTest::qWait(300);
        if (state->property("amount").toReal()!=0) return 249;
        if (!clickItem("visualPreset0")) return 224;
        // The last frame of the scale-in can arrive after the 390 ms animation.
        QQuickItem *cover=nullptr;
        if (!QTest::qWaitFor([&]{
            cover=locateItem("coverVisualizer");
            return cover && cover->property("active").toBool() && cover->scale()==1 &&
                   bounds("squareCover")==bounds("coverVisualizer");
        },1200)) {
            qWarning()<<"Visualizer placement"<<bounds("squareCover")<<bounds("coverVisualizer")<<state->property("cover");
            frame("visual-placement");
            return 225;
        }
        QSignalSpy hits(&player,&Player::bassHit);
        QSignalSpy drums(&player,&Player::drumHit);
        QSignalSpy cues(&player,&Player::dropApproaching);
        QSignalSpy drops(&player,&Player::dropHit);
        player.toggle();
        if (!QTest::qWaitFor([&] {
            return !hits.isEmpty() && state->property("kick").toReal()>.04 &&
                   state->property("sound").value<QVector4D>().y()>.05 && state->property("time").toReal()>0;
        },3500)) return 226;
        const auto initialKick=state->property("kick").toReal();
        emit player.bassHit(.9);
        if (state->property("kick").toReal()!=initialKick) return 250;
        frame("visual-liquid");
        if (!theater) return 254;
        auto restored=[&] {
            return QTest::qWaitFor([&] { return !theater->isVisible() &&
                shell->visibility()==QWindow::Windowed && shell->geometry()==initialGeometry; },1300);
        };
        if (!clickItem("visualPicker")) return 227;
        QTest::qWait(160);
        if (!clickItem("expandVisualizer")) return 227;
        QTest::qWait(35);
        const auto scene=bounds("travelingVisualizer");
        if (scene.width()<=bounds("squareCover").width() || scene.width()>=theater->width()) return 252;
        frame("visual-enter");
        if (!QTest::qWaitFor([&] { return state->property("reveal").toReal()==1; },1200)) return 253;
        if (!locateItem("fullVisualizer") || theater->visibility()!=QWindow::FullScreen || shell->geometry()!=initialGeometry || cover->property("active").toBool()) return 228;
        // The fixture deliberately has a quiet section at 3--4 seconds.
        // Allow one full subsequent roll after the theater transition.
        if (!QTest::qWaitFor([&] {
            return drums.size()>=2 && state->property("drums").value<QVector2D>().x()>.35 &&
                   state->property("beat").toReal()>state->property("kick").toReal();
        },3500)) {
            qWarning()<<"Visualizer drum response"<<drums.size()<<state->property("drums")
                      <<state->property("beat")<<state->property("kick")<<player.position()
                      <<state->property("listening");
            return 255;
        }
        frame("stage-liquid");
        QTest::keyClick(currentWindow(),Qt::Key_Right);
        QTest::qWait(600);
        if (state->property("preset").toInt()!=1) return 229;
        frame("stage-silk");
        if (!clickItem("stagePreset2")) return 230;
        QTest::qWait(600);
        if (state->property("preset").toInt()!=2) return 231;
        frame("stage-stars");
        if (!QTest::qWaitFor([&] { return state->property("accent").value<QVector4D>().x()>.15; },2200)) {
            qWarning()<<"Missing pre-drop motion"<<player.position()<<cues.size()<<drops.size();
            return 257;
        }
        if (cues.size()!=1 || !drops.isEmpty()) return 258;
        if (!QTest::qWaitFor([&] {
            return drops.size()==1 && state->property("accent").value<QVector4D>().y()>.3 &&
                   state->property("camera").value<QVector4D>().z()>.012;
        },800)) return 259;
        for (int preset : {3,4}) {
            if (!clickItem(QString("stagePreset%1").arg(preset))) return 261;
            QTest::qWait(550);
            if (state->property("preset").toInt()!=preset) return 262;
            frame(preset==3 ? "stage-void" : "stage-chrome");
        }
        QTest::keyClick(currentWindow(),Qt::Key_Right);
        if (state->property("preset").toInt()!=0) return 263;
        QTest::keyClick(currentWindow(),Qt::Key_Left);
        if (state->property("preset").toInt()!=4) return 264;
        auto *stage=locateItem("fullVisualizer");
        if (!stage) return 238;
        if (!native) {
            if (!QTest::qWaitFor([&] { return !stage->property("controlsShown").toBool(); },3400)) return 239;
            QTest::qWait(320);
            QTest::mouseMove(currentWindow(),QPoint(163,195));
            if (!QTest::qWaitFor([&] { return stage->property("controlsShown").toBool(); },500)) return 240;
        }
        QTest::keyClick(currentWindow(),Qt::Key_Escape);
        QTest::qWait(165);
        frame("visual-return");
        if (!restored() || !cover->property("active").toBool()) return 232;
        frame("visual-chrome");
        player.toggle();
        if (!QTest::qWaitFor([&] { return state->property("velocity").toReal()==0; },2000)) return 233;
        if (!state->property("drums").value<QVector2D>().isNull()) return 256;
        if (state->property("camera").value<QVector4D>().z()!=0 ||
            state->property("accent").value<QVector4D>().y()!=0) return 260;
        if (!clickItem("visualPicker")) return 234;
        QTest::qWait(160);
        if (!clickItem("visualPreset3") || state->property("preset").toInt()!=3) return 265;
        if (!clickItem("visualPicker")) return 234;
        QTest::qWait(160);
        if (!clickItem("visualPreset4") || state->property("preset").toInt()!=4) return 266;
        if (!clickItem("visualPicker")) return 234;
        QTest::qWait(160);
        if (!clickItem("restoreArtwork")) return 234;
        QTest::qWait(420);
        if (cover->property("active").toBool() || state->property("awake").toBool()) return 235;
        QTest::keyClick(currentWindow(),Qt::Key_F11);
        QTest::qWait(155);
        if (!locateItem("fullVisualizer")) return 236;
        QTest::keyClick(currentWindow(),Qt::Key_F11);
        if (!restored() || cover->property("active").toBool()) return 237;
        player.setOption("playerCoverMode","full");
        player.setOption("visualCover",true);
        QTest::qWait(490);
        if (bounds("coverVisualizer")!=bounds("playerPane")) return 241;
        frame("visual-full-panel");
        QTest::mouseDClick(shell,Qt::LeftButton,Qt::NoModifier,bounds("playerPane").center().toPoint());
        QTest::qWait(350);
        if (!locateItem("fullVisualizer")) return 242;
        QTest::keyClick(currentWindow(),Qt::Key_Escape);
        if (!restored() || !cover->property("active").toBool()) return 243;
        // A live timeline needs the five bands but not the visualizer's beat analysis.
        // Once the last reader hides, the output thread must stop producing levels.
        ui->setProperty("panelName",QString{});
        player.setOption("visualCover",false);
        player.setOption("progressBarStyle","classic");
        player.toggle();
        const auto hasLevels=[&] {
            const auto bands=player.levels();
            return std::any_of(bands.cbegin(),bands.cend(),[](const QVariant &v){return v.toDouble()>0;});
        };
        if (!QTest::qWaitFor([&]{return player.playing() && !hasLevels() && !cover->property("active").toBool();},1500)) return 801;
        const auto stoppedTime=state->property("time");
        const auto before=player.position();
        player.setOption("progressBarStyle","live");
        if (!QTest::qWaitFor(hasLevels,1200)) return 802;
        player.setBackground(true);
        if (!QTest::qWaitFor([&]{return !hasLevels();},1000)) return 803;
        player.setBackground(false);
        if (!QTest::qWaitFor(hasLevels,1200)) return 804;
        player.setOption("progressBarStyle","classic");
        if (!QTest::qWaitFor([&]{return !hasLevels();},1000) || player.position()<=before ||
            state->property("time")!=stoppedTime || ui->property("beatMode").toInt()!=0) return 805;
        player.toggle();
        qInfo()<<"Visualizer completed. Bass hits"<<hits.size()<<"drum accents"<<drums.size()<<"QML warnings"<<warnings;
        return warnings ? 6 : 0;
    }
    const bool autoHide=player.options()["autoHideTopbar"].toBool();
    player.setOption("autoHideTopbar",false);
    QTest::qWait(400);
    if (locateItem("toggleParty") || !clickItem("toggleFeed")) return 200;
    QTest::qWait(300);
    if (!locateItem("feedEmpty") || !bounds("sidePanel").isEmpty() || !locateItem("miniTrack")) return 201;
    frame("feed-logged-out");
    {
        auto *api=FixtureNetwork::attach(player);
        auto *feed=player.feed();
        const auto source=player.source();
        const auto mix=Track::fromCloud({{"id",46},{"title","Mix"},{"duration",910000}});
        if (!QTest::qWaitFor([&] { return feed->rowCount()==5 && !feed->loading(); },1000)) {
            qWarning()<<"Feed on sign-in"<<api->hits("/stream")<<feed->rowCount()<<feed->loading()<<feed->error();
            return 207;
        }
        QTest::qWait(180);
        if (!locateItem("feedWave0") || !locateItem("feedByline1") ||
            !locateItem("feedByline1")->property("text").toString().contains("3umph")) return 202;
        for (auto *name : {"feedByline0","feedByline1","feedAuthor1"}) {
            auto *link=locateItem(name);
            auto *caption=link ? link->property("contentItem").value<QQuickItem *>() : nullptr;
            if (!caption || caption->property("truncated").toBool()) return 654;
        }
        frame("feed");
        auto *glass=locateItem("feedGlass1");
        if (!glass || !glass->property("inset").toBool() ||
            glass->parentItem()->property("color").value<QColor>().alpha()!=0) return 648;
        const auto playingKey=player.currentKey();
        const auto visitProfile=[&](const char *name,const char *id) {
            if (!clickItem(name) || player.source()!="artist" || player.artist()["id"]!=id ||
                player.currentKey()!=playingKey || !locateItem("artistHeader")) return false;
            if (!clickItem("artistBack") || ui->property("page")!="feed" ||
                !locateItem("feedList") || player.currentKey()!=playingKey) return false;
            QTest::qWait(360);
            return true;
        };
        if (!visitProfile("feedByline0","151")) return 649;
        locateItem("feedList")->setProperty("contentY",100);
        QTest::qWait(70);
        if (!visitProfile("feedByline1","152") || !visitProfile("feedAuthor1","153") ||
            qAbs(locateItem("feedList")->property("contentY").toReal()-100)>2) return 650;
        if (feed->openProfile(0,true) || feed->openProfile(3,true) || feed->openProfile(-1,false)) return 651;
        if (!clickItem("feedFilter0") || feed->rowCount()!=3 ||
            !clickItem("feedFilter2") || feed->rowCount()!=1 ||
            !clickItem("feedFilter3") || feed->rowCount()!=1 ||
            !clickItem("feedLike0") || !player.isLiked(mix.key()) || api->likeHits(mix.id)!=1) return 203;
        if (!clickItem("feedRefresh") || api->hits("/stream")!=2 || feed->rowCount()!=1) return 204;
        shell->resize(740,540);
        QTest::qWait(120);
        frame("feed-small");
        FixtureNetwork::pausedTrack(player,mix,0);
        if (!clickItem("feedWave0") || qAbs(player.position()-mix.duration/2)>2000) return 205;
        FixtureNetwork::pausedTrack(player,fixture.current,0);
        if (!clickItem("feedLike0") || player.isLiked(mix.key()) || !clickItem("feedFilter1") ||
            feed->rowCount()!=5 || player.source()!=source) return 206;
        feed->loadMore();
        if (!QTest::qWaitFor([&] { return feed->rowCount()==6 && !feed->loading(); },1000) ||
            feed->hasMore() || api->hits("/stream")!=3) return 208;
        // Opening an already selected title must not toggle playback or replace the catalog.
        auto *cards=locateItem("feedList");
        if (!cards || feed->indexOfKey(mix.key())!=1) return 320;
        cards->setProperty("contentY",cards->property("originY").toReal()+190);
        const auto song=feed->index(1).data(feed->roleNames().key("song")).toMap();
        FixtureNetwork::pausedTrack(player,Track::fromMap(song),12000);
        QTest::qWait(70);
        if (!clickItem("feedTrack1")) return 321;
        QTest::qWait(720);
        auto *rows=locateItem("trackList");
        if (!rows || rows->property("count").toInt()!=6 || !locateItem("sidebarSource") ||
            !locateItem("currentTrackRow") || locateItem("query") || player.source()!=source ||
            player.resolving() || player.position()!=12000 || player.playingSource()!="feed") return 322;
        frame("sidebar-feed");
        if (!clickItem("sidebarQueue") || !clickItem("collectionBack") ||
            !locateItem("currentTrackRow") || !clickItem("playerTitle") || !locateItem("trackHighlight")) return 323;
        player.setOption("bottomDock",true);
        QTest::qWait(100);
        auto *ribbon=locateItem("ribbonList");
        if (!ribbon || ribbon->property("count").toInt()!=6 || !locateItem("currentTrackRow")) return 324;
        frame("sidebar-feed-strip");
        player.setOption("bottomDock",false);
        QTest::qWait(100);
        if (!clickItem("sidebarSource")) return 325;
        cards=locateItem("feedList");
        if (!cards || qAbs(cards->property("contentY").toReal()-cards->property("originY").toReal()-190)>1 ||
            api->hits("/stream")!=3 || player.source()!=source) return 326;
        FixtureNetwork::pausedTrack(player,fixture.current,0);
        if (!clickItem("feedFilter3") || feed->indexOfKey(mix.key())!=0) return 332;
        api->delay=true;
        if (!clickItem("feedPlay0") || player.pendingTrackKey()!=mix.key() ||
            ui->property("page")!="feed" || !clickItem("miniTrack")) return 333;
        QTest::qWait(700);
        rows=locateItem("trackList");
        if (!rows || rows->property("count").toInt()!=1 || !ui->property("feedPanel").toBool() ||
            !locateItem("pendingTrackRow") || player.source()!=source) return 334;
        QPointer<QQuickItem> subtitle;
        for (auto *item:locateItem("pendingTrackRow")->findChildren<QQuickItem *>())
            if (item->property("loadingMix").isValid()) { subtitle=item; break; }
        if (!subtitle || !QTest::qWaitFor([&]{return subtitle && subtitle->property("loadingMix").toReal()==1;},1000))
            return 831;
        const auto loadingText=subtitle->property("text").toString();
        QSignalSpy opacityChanges(subtitle,&QQuickItem::opacityChanged);
        frame("sidebar-filtered");
        player.toggle();
        if (!QTest::qWaitFor([&]{return subtitle && subtitle->property("loadingMix").toReal()==0;},1000) ||
            subtitle->property("text").toString()==loadingText || subtitle->opacity()!=1 ||
            (!ui->property("reduced").toBool() && opacityChanges.size()<2)) return 832;
        api->delay=false;
        if (!clickItem("sidebarSource") || feed->filter()!=FeedModel::Mixes) return 335;
        FixtureNetwork::detach(player);
    }
    QTest::keyClick(shell,Qt::Key_Escape);
    shell->resize(900,700);
    QTest::qWait(730);
    if (ui->property("page")!="player" || !separate()) return 212;
    player.setOption("autoHideTopbar",autoHide);
    QTest::qWait(450);
    if (!separate()) return 45;
    if (bounds("sidePanel").width()!=252 || bounds("center").width()!=612 ||
        !bounds("sidePanel").contains(bounds("trackList"))) return 50;
    shell->resize(900,900);
    if (!separate()) return 140;
    const auto plain=bounds("squareCover");
    if (plain.width()<550 || !bounds("playerStar").isEmpty() || plain.intersects(bounds("upperCaption"))) return 149;
    frame("player-standard");
    player.setOption("progressBarStyle","live");
    QTest::qWait(80);
    auto *wave=root->findChild<QQuickItem *>("waveProgress");
    if (!wave || !wave->isVisible() || bounds("squareCover").intersects(bounds("seek"))) return 142;
    {
        auto *volume=locateItem("volumeRail");
        if (!volume) return 270;
        const auto initial=player.options().value("volume");
        player.setOption("muted",true);
        QList<double> audible;
        const auto watch=QObject::connect(&player,&Player::optionsChanged,&app,[&] {
            if (!player.options().value("muted").toBool())
                audible.append(player.options().value("volume").toDouble());
        });
        if (!QMetaObject::invokeMethod(volume,"setLevel",Q_ARG(double,.25))) return 271;
        QObject::disconnect(watch);
        if (audible.size()!=1 || qAbs(audible.first()-std::pow(.25,2.2))>.00001) return 272;
        player.setOption("volume",initial);
        auto *seek=locateItem("seek");
        if (!seek) return 273;
        const auto point=bounds("seek").center().toPoint();
        QTest::mousePress(shell,Qt::LeftButton,Qt::NoModifier,point);
        if (!seek->property("pressed").toBool()) return 274;
        FixtureNetwork::pausedTrack(player,t,3200);
        QTest::mouseRelease(shell,Qt::LeftButton,Qt::NoModifier,point);
        if (player.position()!=3200 || qAbs(seek->property("value").toReal()-3200)>1) {
            qWarning()<<"Seek after track change"<<player.position()<<seek->property("value");
            return 275;
        }
        FixtureNetwork::pausedTrack(player,fixture.current,0);
        QTest::mouseClick(shell,Qt::LeftButton,Qt::NoModifier,point);
        if (qAbs(player.position()-60000)>1000) return 276;
        auto *edit=root->findChild<QObject *>("editDialog");
        auto rename=[&](int row) {
            return QMetaObject::invokeMethod(ui,"editRequested",Q_ARG(QString,QString("track")),
                Q_ARG(int,row),Q_ARG(QString,QString("Song"))) && edit->property("visible").toBool();
        };
        if (!edit || !rename(-1)) return 277;
        emit player.trackChanged();
        player.library()->replace({t,fixture.current});
        if (!edit->property("visible").toBool()) return 278;
        FixtureNetwork::pausedTrack(player,t,0);
        if (edit->property("visible").toBool()) return 279;
        FixtureNetwork::pausedTrack(player,fixture.current,0);
        if (!rename(0)) return 280;
        player.library()->move(0,1);
        if (edit->property("visible").toBool()) return 281;
        player.library()->replace({t});
    }
    player.seek(49000);
    wave->setProperty("samples",QVariantList{.91,.56,.64,.65,.66});
    QTest::qWait(40);
    frame("player-live");
    player.setOption("progressBarStyle","waveform");
    QTest::qWait(60);
    if (wave->isVisible() || player.waveformLoading()) return 143;
    // Let the auto-hiding toolbar finish moving the entire workspace first.
    QTest::qWait(950);
    const auto waitingCover=bounds("squareCover");
    FixtureNetwork::startWaveform(player);
    QTest::qWait(220);
    if (!wave->isVisible() || wave->property("phase").toReal()<=0) return 144;
    frame("player-loading");
    QVariantList samples;
    for (int i=0;i<144;++i) samples.append(.2+.8*qAbs(qSin(i*.71)*qCos(i*.095)));
    FixtureNetwork::completeWaveform(player,samples);
    QTest::qWait(180);
    const auto reveal=wave->property("reveal").toReal();
    if (reveal<=0 || reveal>=1 || bounds("squareCover")!=waitingCover) {
        qWarning()<<"Waveform reveal"<<reveal<<waitingCover<<bounds("squareCover");
        return 145;
    }
    frame("player-reveal");
    if (!QTest::qWaitFor([&]{return wave->property("reveal").toReal()==1;},900)) return 146;
    // The presentation curve emphasizes the shape of compressed songs;
    // the native analysis samples must still stay untouched.
    const auto rendered=wave->property("samples").toList();
    if (player.waveform()!=samples || rendered.size()!=samples.size()) return 146;
    for (qsizetype i=0;i<samples.size();++i) {
        const double level=samples.at(i).toDouble();
        const double expected=level*(.18+.82*level*level);
        if (qAbs(rendered.at(i).toDouble()-expected)>1e-6) return 146;
    }
    frame("player-wave");
    player.setOption("reduceMotion",true);
    FixtureNetwork::completeWaveform(player,{});
    if (wave->isVisible()) return 147;
    player.setOption("reduceMotion",false);
    player.seek(0);
    player.setOption("progressBarStyle","classic");
    player.selectSource("sc");
    for (int i=0;i<80;++i) {
        auto row=t;
        row.id=QString::number(1200+i);
        row.title=QString(96,'X');
        if (i==47) row=fixture.current;
        player.library()->append(row);
    }
    shell->resize(740,540);
    player.setOption("sideWidth",420);
    if (!separate()) return 46;
    if (locateItem("librarySource") || !locateItem("libraryQueue") || !locateItem("query")) return 662;
    frame("likes-sidebar");
    shell->resize(1260,820);
    if (!separate()) return 47;
    player.setOption("sideWidth",252);
    shell->resize(900,900);
    auto navigate=[&](QString page) {
        return QMetaObject::invokeMethod(ui,"navigate",Q_ARG(QString,page));
    };
    QTest::qWait(80);
    auto verifyLocate=[&](bool horizontal) {
        const auto name=horizontal ? "ribbonList" : "trackList";
        const auto axis=horizontal ? "contentX" : "contentY";
        auto *list=locateItem(name);
        if (!list || player.locate()!=47) return false;
        list->setProperty(axis,0);
        if (!clickItem("playerTitle")) return false;
        if (!QTest::qWaitFor([&] {
            const auto offset=list->property(axis).toReal();
            return offset>0 && !locateItem("trackHighlight");
        },350)) return false;
        if (!QTest::qWaitFor([&] { return locateItem("trackHighlight")!=nullptr; },800)) return false;
        QTest::qWait(145);
        frame(horizontal ? "locate-strip" : "locate-side");
        auto *highlight=locateItem("trackHighlight");
        if (!highlight || highlight->opacity()<.3) return false;
        const auto delta=highlight->mapToScene(highlight->boundingRect().center())-
                         list->mapToScene(list->boundingRect().center());
        return qAbs(horizontal ? delta.x() : delta.y())<2;
    };
    if (!verifyLocate(false)) { qWarning()<<"Sidebar locate failed"; return 260; }
    player.setOption("bottomDock",true);
    QTest::qWait(80);
    if (!verifyLocate(true)) { qWarning()<<"Strip locate failed"; return 261; }
    player.setOption("bottomDock",false);
    QTest::qWait(80);
    if (!QMetaObject::invokeMethod(ui,"collapse")) return 262;
    QTest::qWait(450);
    if (!clickItem("playerTitle") || !QTest::qWaitFor([&]{return locateItem("trackHighlight")!=nullptr;},1100))
        { qWarning()<<"Folded locate failed"; return 263; }
    player.setOption("reduceMotion",true);
    auto *sideList=locateItem("trackList");
    if (!sideList) return 264;
    sideList->setProperty("contentY",0);
    if (!clickItem("playerTitle") || sideList->property("contentY").toReal()<1000 ||
        player.currentKey()!=fixture.current.key() || player.playing()) return 265;
    player.setOption("reduceMotion",false);
    if (!navigate("library")) return 100;
    QTest::qWait(100);
    if (bounds("flyingArtwork").isEmpty()) return 101;
    auto *landing=root->findChild<QQuickItem *>("coverFlight");
    auto *workspace=root->findChild<QQuickItem *>("workspace");
    QTest::qWait(100);
    if (!workspace->isVisible() || workspace->property("shaderActive").toBool() ||
        workspace->opacity()>=1) return 104;
    const auto dest=landing->mapRectToScene(landing->property("end").toRectF());
    const auto viewport=bounds("libraryGrid");
    if (!viewport.contains(dest) || qAbs(viewport.center().y()-dest.center().y())>55) {
        qWarning()<<"Landing outside centre"<<dest<<viewport;
        return 102;
    }
    frame("landing");
    QTest::qWait(500);
    auto *libraryGrid=root->findChild<QQuickItem *>("libraryGrid");
    if (!libraryGrid || !libraryGrid->property("currentItem").value<QQuickItem *>() ||
        libraryGrid->property("count").toInt()!=80 || libraryGrid->property("cellWidth").toReal()<146) return 82;
    auto clickCover=[&] {
        auto *grid=root->findChild<QQuickItem *>("libraryGrid");
        auto *tile=grid ? grid->property("currentItem").value<QQuickItem *>() : nullptr;
        auto *button=tile ? tile->findChild<QObject *>("openLibraryTrack") : nullptr;
        return button && QMetaObject::invokeMethod(button,"clicked") && ui->property("page")=="player";
    };
    QPointer<QQuickItem> shared=libraryGrid->property("currentItem").value<QQuickItem *>()->property("artSlot").value<QQuickItem *>()->property("image").value<QQuickItem *>();
    if (workspace->isVisible()) return 105;
    frame("landed");
    if (!shared || qAbs(shared->mapRectToScene(shared->boundingRect()).center().y()-viewport.center().y())>55) {
        if (shared) qWarning()<<"Final slot"<<shared->mapRectToScene(shared->boundingRect());
        return 103;
    }
    if (!navigate("player")) return 86;
    QTest::qWait(130);
    if (!QFile::exists(":/sewer/assets/arrival.frag.qsb") || !(arrival()>0 && arrival()<1)) return 95;
    frame("hero");
    const auto airborne=bounds("flyingArtwork");
    if (airborne.isEmpty() || airborne==bounds("squareCover")) return 87;
    auto *flight=root->findChild<QQuickItem *>("coverFlight");
    if (!flight || flight->mapRectToScene(flight->property("end").toRectF())!=bounds("squareCover")) return 91;
    for (int i=0;i<6;++i) {
        const auto before=bounds("flyingArtwork");
        if (!navigate(i%2 ? "player" : "library")) return 111;
        const auto after=bounds("flyingArtwork");
        if (after.isEmpty() || (before.center()-after.center()).manhattanLength()>1 ||
            qAbs(before.width()-after.width())>1) return 112;
        QTest::qWait(95);
        if (!QTest::qWaitFor([&] {
            return shared && shared->parentItem()==root->findChild<QQuickItem *>("flyingArtwork") &&
                   flight->property("progress").toReal()>0;
        },180)) return 113;
    }
    QTest::qWait(820);
    if (arrival()!=1 || !bounds("coverFlight").isEmpty() || bounds("squareCover").isEmpty()) return 88;
    if (!shared || shared->parentItem()!=root->findChild<QQuickItem *>("squareCover")) return 92;
    if (!locateItem("currentTrackRow") || !locateItem("trackList") ||
        locateItem("trackList")->property("contentY").toReal()<1000) return 327;
    if (shared->property("pixels").toInt()!=900) return 148;
    shell->resize(900,700);
    QTest::qWait(60);
    ui->setProperty("page",QString("tracks"));
    QTest::qWait(100);
    if (!shared || shared->parentItem()!=root->findChild<QQuickItem *>("flyingArtwork")) return 93;
    QTest::qWait(520);
    if (!shared || !shared->parentItem() || shared->parentItem()->property("image").value<QQuickItem *>()!=shared) return 94;
    if (!clickCover() || bounds("coverFlight").isEmpty()) return 89;
    ui->setProperty("page",QString("tracks"));
    player.setOption("reduceMotion",true);
    QTest::qWait(100);
    if (!bounds("coverFlight").isEmpty() || !clickCover() || !bounds("coverFlight").isEmpty()) return 90;
    player.setOption("reduceMotion",false);
    player.selectSource("local");
    if (!QFile::copy(":/sewer/assets/fonts/inter.ttf",tmp.filePath("custom.ttf"))) return 20;
    player.importFont(QUrl::fromLocalFile(tmp.filePath("custom.ttf")));
    if (player.customFont().isEmpty() || player.options()["interfaceFont"]!=player.customFont()) return 21;
    player.setOption("interfaceFont","Nunito");
    player.selectSource("search");
    ui->setProperty("page",QString("tracks"));
    QTest::qWait(70);
    auto *recents=root->findChild<QObject *>("recentQueries");
    if (!recents || recents->property("count").toInt()!=2) return 41;
    QTest::qWait(550);
    frame("search-idle");
    if (!transparentSearch("query") || locateItem("query")->hasActiveFocus()) return 230;
    if (!clickItem("query") || !locateItem("query")->hasActiveFocus()) return 231;
    QTest::keyClick(shell,Qt::Key_Down);
    QTest::keyClick(shell,Qt::Key_Down);
    QTest::qWait(180);
    if (recents->property("choice").toInt()!=1 || locateItem("query")->property("focusAmount").toReal()<.95) return 636;
    frame("search-focus");
    QTest::keyClick(shell,Qt::Key_Return);
    if (player.query()!="Waves" || !clickItem("queryClear") || !player.query().isEmpty() ||
        !locateItem("query")->hasActiveFocus()) return 637;
    QTest::qWait(450);
    QTest::mouseClick(shell,Qt::LeftButton,Qt::NoModifier,QPoint(35,145));
    if (locateItem("query")->hasActiveFocus()) return 232;
    const auto idleField=bounds("query");
    player.forgetSearch("echo");
    QTest::qWait(35);
    if (recents->property("count").toInt()!=1) return 42;
    player.forgetSearch();
    FixtureNetwork::attach(player);
    player.search("Band");
    player.refresh();
    QTest::qWait(150);
    if (!locateItem("bestResult") || !locateItem("artistCard0") || !locateItem("resultRow")) return 71;
    QTest::qWait(420);
    frame("search-results");
    if (bounds("bestResult").top()<bounds("trackList").top()) return 300;
    const auto resultField=bounds("query");
    if (resultField.width()<=idleField.width() || resultField.y()>=idleField.y()) return 114;
    auto visitSidebar=[&](const QString &row,const QString &shot,const QString &back="sidebarSource") {
        const auto source=player.source(),query=player.query();
        FixtureNetwork::pausedTrack(player,player.library()->tracks().first(),1500);
        QTest::qWait(80);
        if (!clickItem(row)) return false;
        QTest::qWait(720);
        frame(shot);
        auto *list=locateItem("trackList");
        auto *active=locateItem("currentTrackRow");
        if (!list || !active || !list->boundingRect().contains(active->mapToItem(list,active->boundingRect().center())) ||
            !separate() || ui->property("page")!="player" || ui->property("panelName")!="tracks" ||
            ui->property("feedPanel").toBool() || player.resolving() || player.position()!=1500 ||
            locateItem("artistCard0") || locateItem("searchPlaylist0") || !clickItem(back)) return false;
        QTest::qWait(590);
        FixtureNetwork::pausedTrack(player,fixture.current,0);
        return ui->property("page")=="tracks" && player.source()==source && player.query()==query;
    };
    ui->setProperty("panelName","queue");
    if (!visitSidebar("bestResult","sidebar-search")) return 328;
    if (!clickItem("searchPlaylist0") || player.listName()!="301" || !clickItem("collectionBack")) return 301;
    QTest::qWait(500);
    if (!locateItem("bestResult") || !clickItem("searchTab1") ||
        locateItem("bestResult") || !locateItem("resultRow")) return 302;
    if (!clickItem("searchTab3") || !locateItem("artistCard0") || locateItem("resultRow")) return 303;
    if (!clickItem("searchTab2") || !locateItem("searchPlaylist0")) return 304;
    QTest::qWait(250);
    frame("search-playlists");
    if (!clickItem("playlistLike301") || player.source()!="search" || player.cloudLists().size()!=1 ||
        !locateItem("playlistLike301") || !locateItem("playlistLike301")->property("selected").toBool()) return 351;
    if (!clickItem("searchPlaylist0") || player.source()!="cloudList" || player.library()->count()!=2 ||
        locateItem("editCurrentList") || !locateItem("playCollection")) return 305;
    if (!clickItem("playlistLike301") || !player.cloudLists().isEmpty() ||
        player.searchPlaylist().value("id")!="301") return 352;
    frame("search-open-playlist");
    if (!visitSidebar("currentTrackRow","sidebar-playlist","collectionSource")) return 329;
    if (!clickItem("collectionBack") || player.source()!="search" || player.query()!="Band" ||
        !locateItem("searchPlaylist0") || ui->property("searchTab").toInt()!=2) return 306;
    if (!clickItem("searchTab0") || !locateItem("bestResult")) return 307;
    QTest::qWait(520);
    player.setDownloads(QUrl::fromLocalFile(tmp.path()));
    if (!QMetaObject::invokeMethod(ui,"rowMenu",Q_ARG(int,0),Q_ARG(double,120.),Q_ARG(double,100.))) return 78;
    QTest::qWait(50);
    if (!qEnvironmentVariableIsEmpty("SEWER_FRAME_DIR")) QTest::qWait(280);
    frame("track-actions");
    if (!clickItem("downloadOriginal")) return 79;
    if (!QTest::qWaitFor([&]{ auto *item=locateItem("downloadOriginal"); return item && item->isEnabled(); },3000)) return 82;
    auto *name=locateItem("downloadName");
    if (!name || !name->property("text").toString().contains("Hello")) return 80;
    name->setProperty("text","Test: file");
    if (!clickItem("saveDownload") || !QTest::qWaitFor([&]{ return !locateItem("downloadName"); },3000) ||
        !QFile::exists(tmp.filePath("Test_ file.flac"))) return 81;
    if (!clickItem("bestLike") || !player.isLiked("sc:7") || player.resolving()) return 72;
    if (!clickItem("artistCard0") || player.source()!="artist" || !locateItem("artistPlay")) return 73;
    if (!clickItem("tracksTab") || player.artist().value("popular").toBool()) return 74;
    if (!clickItem("popularTab") || !player.artist().value("popular").toBool()) return 75;
    player.setOption("sideWidth",210);
    if (!visitSidebar("resultRow","sidebar-artist")) return 330;
    player.setOption("sideWidth",252);
    if (!clickItem("artistBack") || player.source()!="search" || !locateItem("bestResult")) return 76;
    player.search("nobody");
    player.refresh();
    QTest::qWait(100);
    if (locateItem("bestResult") || !locateItem("artistCard0")) return 77;
    if (!clickItem("searchTab2") || locateItem("searchPlaylist0")) return 308;
    player.search("grid");
    player.refresh();
    QTest::qWait(600);
    auto *playlistRows=locateItem("trackList");
    if (!playlistRows || playlistRows->property("count").toInt()!=4) return 309;
    playlistRows->setProperty("contentY",playlistRows->property("originY").toReal()+160);
    QTest::qWait(80);
    if (!clickItem("searchPlaylist8") || player.listName()!="409" || !clickItem("collectionBack")) return 310;
    QTest::qWait(100);
    playlistRows=locateItem("trackList");
    if (!playlistRows || qAbs(playlistRows->property("contentY").toReal() -
        playlistRows->property("originY").toReal()-160)>1) return 311;
    player.search("");
    if (ui->property("searchTab").toInt()!=0) return 312;
    FixtureNetwork::detach(player);
    player.selectSource("history");
    ui->setProperty("page",QString("tracks"));
    QTest::qWait(150);
    auto *strip=root->findChild<QObject *>("historyStrip");
    if (!strip || !bounds("query").isEmpty()) return 8;
    const auto historyTop=bounds("historyStrip").top();
    const auto progress=strip->property("arrival").toReal();
    if (qAbs(historyTop-bounds("trackList").top())>1 || !(progress>0 && progress<1)) {
        qWarning()<<"History header"<<historyTop<<bounds("trackList")<<progress;
        return 109;
    }
    frame("recent-entry");
    QTest::qWait(500);
    if (qAbs(bounds("historyStrip").top()-bounds("trackList").top())>1) return 110;
    frame("recent-open");
    strip->setProperty("selectedKey","sc:4");
    if (strip->property("selected").toInt()!=3) return 9;
    if (!visitSidebar("currentTrackRow","sidebar-history")) return 331;
    player.search("History 6");
    QTest::qWait(60);
    if (player.library()->count()!=1) return 10;
    player.search("");
    player.enqueue(1);
    player.enqueue(3,true);
    player.setOption("language","EN");
    QTest::qWait(70);
    player.setOption("language","RU");
    player.selectSource("local");
    player.library()->append(t);
    player.saveList("Smoke");
    player.addToList("Smoke",0);
    player.addToList("Smoke",-1);
    player.selectSource("list","Smoke");
    player.moveInList(0,1);
    QTest::qWait(65);
    if (player.library()->tracks().first().title!="Song" || !player.rowInfo(0).value("local").toBool()) return 19;
    player.enqueue(-1);
    player.enqueue(-1,true);
    ui->setProperty("page",QString("playlists"));
    QTest::qWait(100);
    auto *grid=root->findChild<QQuickItem *>("playlistGrid");
    auto *filter=root->findChild<QQuickItem *>("filterPlaylists");
    if (!grid || filter || grid->property("count").toInt()!=1) return 54;
    const auto cell=grid->property("cellWidth").toInt();
    if (cell!=int(grid->width())/qMax(1,int(grid->width()/146))) return 55;
    QTest::qWait(450);
    auto *tile=grid->property("currentItem").value<QQuickItem *>();
    if (!tile) return 57;
    auto *browse=tile->findChild<QQuickItem *>("browsePlaylist0");
    auto *cover=tile->findChild<QQuickItem *>("playPlaylist0");
    if (!browse || !cover || cover->width()<130 || cover->height()!=cover->width() ||
        browse->mapRectToScene(browse->boundingRect()).intersects(cover->mapRectToScene(cover->boundingRect()))) return 58;
    const auto queueBefore=player.queue()->tracks();
    player.selectSource("local");
    if (!QMetaObject::invokeMethod(browse,"clicked")) return 59;
    QTest::qWait(80);
    if (ui->property("page")!="tracks" || player.listName()!="Smoke" || player.source()!="list" ||
        player.queue()->tracks()!=queueBefore || player.resolving() || bounds("editCurrentList").isEmpty() ||
        bounds("playCollection").isEmpty()) return 60;
    for (auto page : {"tracks","playlists","settings","player"}) {
        ui->setProperty("page",QString(page));
        if (QString(page)=="settings" && !qEnvironmentVariableIsEmpty("SEWER_FRAME_DIR"))
            QTest::qWait(3100); // Let the queue notification clear before rendering the settings pages.
        if (QString(page)=="settings") for (auto sec : {"system","playback","library","lyrics","appearance","discord","about"}) {
            ui->setProperty("section",QString(sec));
            QTest::qWait(45);
            if (!qEnvironmentVariableIsEmpty("SEWER_FRAME_DIR")) {
                QTest::qWait(410);
                frame("settings-"+QString(sec));
            }
            if (QString(sec)=="playback") {
                auto *graph=locateItem("fadePreview");
                if (!graph) return 233;
                const auto p=graph->mapToScene(QPointF(graph->width()*.75,graph->height()/2)).toPoint();
                QTest::mouseClick(shell,Qt::LeftButton,Qt::NoModifier,p);
                if (player.options().value("crossfade").toDouble()<=0) return 234;
                QTest::qWait(280);
                frame("crossfade");
                player.setOption("crossfade",0.);
            }
            if (QString(sec)=="library") {
                FixtureNetwork::attach(player);
                FixtureNetwork::session(player).setSession(QString(24,'a'),QString(32,'b'),"91","Test",
                                                          QUrl::fromLocalFile(coverPath).toString());
                auto *portrait=locateItem("accountPortrait");
                if (!portrait || !QTest::qWaitFor([&]{
                    auto *image=portrait->findChild<Cover *>();
                    return image && image->ready() && portrait->width()==96 && portrait->height()==96;
                },1500)) return 235;
                frame("account-avatar");
                FixtureNetwork::detach(player);
                auto *button=root->findChild<QObject *>("soundCloudSignIn");
                auto *forget=root->findChild<QObject *>("forgetSoundCloudSession");
                const int windows=app.allWindows().size();
                QSignalSpy notices(&player,&Player::notice);
                if (!button || !QMetaObject::invokeMethod(button,"clicked")) return 69;
                QTest::qWait(35);
                if (player.online() || player.signingIn() || app.allWindows().size()!=windows ||
                    notices.size()!=1 || notices.first().value(0)!="webview_failed") return 70;
                auto *yes=root->findChild<QObject *>("confirmForgetSession");
                auto *no=root->findChild<QObject *>("cancelForgetSession");
                if (!forget || !yes || !no || !QMetaObject::invokeMethod(forget,"clicked") ||
                    !yes->property("visible").toBool() || !no->property("visible").toBool() ||
                    !QMetaObject::invokeMethod(no,"clicked") || yes->property("visible").toBool() ||
                    notices.size()!=1 || !QMetaObject::invokeMethod(forget,"clicked") ||
                    !QMetaObject::invokeMethod(yes,"clicked") ||
                    notices.size()!=2 || notices.last().value(0)!="session_deleted") return 110;
                if (!qEnvironmentVariableIsEmpty("SEWER_FRAME_DIR")) QTest::qWait(3100);
            }
            if (QString(sec)=="lyrics") {
                player.setOption("lyricsOnline",true);
                player.setOption("lyricsSources",QStringList{"lrclib","genius"});
                auto *sources=locateItem("lyricsSources");
                auto *scroll=locateItem("settingsScroll");
                if (!sources || !scroll) return 78;
                QTest::qWait(430);
                scroll->setProperty("contentY",scroll->property("contentHeight").toReal()-scroll->height());
                QTest::qWait(80);
                const auto top=sources->mapToScene(QPointF(20,25)).toPoint();
                QTest::mousePress(shell,Qt::LeftButton,Qt::NoModifier,top);
                QTest::mouseMove(shell,top+QPoint(0,57),40);
                QTest::mouseRelease(shell,Qt::LeftButton,Qt::NoModifier,top+QPoint(0,57));
                QTest::qWait(200);
                frame("source-order");
                if (player.options().value("lyricsSources").toStringList()!=QStringList({"genius","lrclib"})) return 239;
                player.setOption("lyricsOnline",false);
                auto *follow=root->findChild<QObject *>("lyricsFollow");
                if (!follow || !QMetaObject::invokeMethod(follow,"clicked") ||
                    player.options().value("lyricsFollow").toBool()) return 12;
                QMetaObject::invokeMethod(follow,"clicked");
                if (!player.options().value("lyricsFollow").toBool()) return 13;
            }
            if (QString(sec)=="appearance") {
                auto *tabs=root->findChild<QObject *>("appearanceTabs");
                auto *marker=locateItem("settingsHighlight");
                auto *caption=locateItem("settingsTitle");
                auto *choice=tabs ? tabs->findChild<QQuickItem *>("choiceHighlight") : nullptr;
                if (!marker || !caption || !choice || choice->width()<=0) return 123;
                if (!QTest::qWaitFor([&]{return marker->property("progress").toReal()==1 &&
                        caption->opacity()==1;},800)) return 124;
                const auto initialY=marker->y(),initialHeight=marker->height();
                ui->setProperty("section","library");
                if (!QTest::qWaitFor([&]{return marker->height()>initialHeight+2 &&
                        marker->y()<initialY && caption->opacity()<1;},300)) return 125;
                frame("settings-slide");
                ui->setProperty("section","appearance");
                if (!QTest::qWaitFor([&]{return marker->y()==initialY && marker->height()==initialHeight &&
                        caption->opacity()==1 && caption->property("title")==QString::fromUtf8("Оформление");},800)) return 126;
                tabs=root->findChild<QObject *>("appearanceTabs");
                choice=tabs ? tabs->findChild<QQuickItem *>("choiceHighlight") : nullptr;
                if (!choice) return 127;
                const auto startX=choice->x(),startWidth=choice->width();
                for (int tab : {1,2,0}) {
                    if (!tabs || !QMetaObject::invokeMethod(tabs,"chosen",Q_ARG(int,tab))) return 83;
                    QTest::qWait(30);
                    if (tab==1 && !QTest::qWaitFor([&]{return choice->x()>startX && choice->width()>startWidth;},250)) return 128;
                    if (ui->property("appearanceTab").toInt()!=tab || !locateItem("saveTheme")) return 84;
                    if (tab==2) {
                        auto *preview=locateItem("coverPreview");
                        auto *image=preview ? preview->findChild<Cover *>() : nullptr;
                        if (!image || !QTest::qWaitFor([&]{return image->ready();},1500)) return 161;
                        player.setOption("coverTintMode","color");
                        player.setOption("coverTintColor","#ff2060");
                        player.setOption("coverTint",1.);
                        player.setOption("coverEffect","acrylic");
                        player.setOption("coverTransparency",40);
                        if (!qFuzzyCompare(image->opacity(),.6) || preview->property("color").value<QColor>().alpha()!=0) return 162;
                        if (!QTest::qWaitFor([&]{return image->property("tint").value<QColor>()==QColor("#ff2060");},1200)) return 163;
                        auto painted=[&] {
                            QImage sample(112,112,QImage::Format_ARGB32_Premultiplied);
                            sample.fill(Qt::transparent);
                            QPainter painter(&sample);
                            image->paint(&painter);
                            painter.end();
                            return sample;
                        };
                        const auto tinted=painted();
                        auto *mono=locateItem("monochromeCover");
                        if (!mono || !QMetaObject::invokeMethod(mono,"clicked")) return 168;
                        if (!QTest::qWaitFor([&]{return image->property("tint").value<QColor>()==QColor(Qt::black);},1200)) return 169;
                        const auto gray=painted();
                        for (int y=0;y<112;++y) for (int x=0;x<112;++x) {
                            const auto c=gray.pixel(x,y);
                            if (qRed(c)!=qGreen(c) || qBlue(c)!=qGreen(c)) return 170;
                        }
                        QImage red(112,112,QImage::Format_RGB32);
                        red.fill(Qt::red);
                        const auto redPath=tmp.filePath("red.png");
                        if (!red.save(redPath)) return 171;
                        const auto previous=image->source();
                        image->setSource(QUrl::fromLocalFile(redPath));
                        if (!QTest::qWaitFor([&]{return image->ready();},1000)) return 172;
                        if (painted().pixelColor(56,56)!=QColor(77,77,77)) return 173;
                        player.setOption("coverTint",.5);
                        if (!QTest::qWaitFor([&]{return image->property("tint").value<QColor>().alpha()==128;},900)) return 174;
                        const auto half=painted().pixelColor(56,56);
                        if (qAbs(half.red()-166)>1 || qAbs(half.green()-39)>1 || half.green()!=half.blue()) return 175;
                        image->setSource(previous);
                        if (!QTest::qWaitFor([&]{return image->ready();},1000)) return 176;
                        player.applyTheme("cover");
                        if (image->opacity()!=1 || !QTest::qWaitFor([&]{return !image->property("tint").value<QColor>().alpha();},900)) return 164;
                        const auto original=painted();
                        auto lum=[](QRgb c){return .30*qRed(c)+.59*qGreen(c)+.11*qBlue(c);};
                        int colored=0;
                        for (int y=8;y<104;++y) for (int x=8;x<104;++x) {
                            const auto a=original.pixel(x,y), b=tinted.pixel(x,y);
                            if (qAbs(lum(a)-lum(b))>2 || qAlpha(a)!=qAlpha(b)) return 166;
                            if (qRed(b)>qGreen(b)+10 && b!=a) ++colored;
                        }
                        if (colored<100) return 167;
                    }
                }
                // Simulate the color behind the window. Native DWM blur is unavailable offscreen.
                const auto originalColor=shell->color();
                shell->setColor(QColor("#47415f"));
                player.applyTheme("mica");
                shell->setProperty("materialId",2);
                auto *micaCard=locateItem("material");
                if (!micaCard || micaCard->property("color").value<QColor>().alphaF()>=0.4) return 165;
                shell->setProperty("materialId",1);
                player.applyTheme("hyperglass");
                QTest::qWait(400);
                auto *material=locateItem("material");
                if (!material || material->property("color").value<QColor>().alphaF()>=0.4) return 119;
                frame("settings-hyperglass");
                player.setOption("hyperglassFrost",60);
                player.setOption("hyperglassTint",70);
                QTest::qWait(60);
                if (material->property("color").value<QColor>().alphaF()>=0.2) return 120;
                frame("settings-frost");
                player.applyTheme("acrylic");
                shell->setProperty("materialId",3);
                player.setOption("acrylicTransparency",60);
                QTest::qWait(80);
                if (material->property("color").value<QColor>().alphaF()>=0.2) return 121;
                frame("settings-acrylic");
                shell->setColor(originalColor);
                shell->setProperty("materialId",1);
                player.applyTheme("default");
                auto *glass=material->findChild<QObject *>("settingsCardGlass");
                const auto lightPanel=[&] {
                    return glass && glass->property("inset").toBool() &&
                           material->property("color").value<QColor>().alpha()==0 &&
                           glass->property("baseColor").value<QColor>().alphaF()<0.05;
                };
                if (!lightPanel() || locateItem("backgroundColor")) return 122;
                player.setThemeField("bgColor","#29390f");
                player.setThemeField("bgColor2","#0e1804");
                player.setThemeField("bgMode","color");
                QTest::qWait(80);
                if (!lightPanel() || !locateItem("backgroundColor") || locateItem("backgroundColor2")) return 122;
                frame("settings-color");
                player.setThemeField("bgMode","gradient");
                player.setThemeField("accentGrad",true);
                player.setOption("coverTintMode","color");
                QTest::qWait(40);
                auto *save=root->findChild<QObject *>("saveTheme");
                if (!lightPanel() || !locateItem("backgroundColor") || !locateItem("backgroundColor2")) return 122;
                frame("settings-gradient");
                auto *modeChoice=locateItem("backgroundMode");
                auto *appearanceScroll=locateItem("settingsScroll");
                if (!modeChoice || !appearanceScroll ||
                    !QMetaObject::invokeMethod(modeChoice,"chosen",Q_ARG(int,3))) return 638;
                QTest::qWait(100);
                if (locateItem("backgroundColor") || locateItem("backgroundColor2") ||
                    ui->property("base").value<QColor>()==QColor("#29390f")) return 639;
                appearanceScroll->setProperty("contentY",bounds("background").top()-bounds("settingsScroll").top()-8);
                QTest::qWait(460);
                frame("settings-cover-background");
                if (!QMetaObject::invokeMethod(modeChoice,"chosen",Q_ARG(int,2)) ||
                    ui->property("base").value<QColor>()!=QColor("#29390f")) return 640;
                if (!save || !QMetaObject::invokeMethod(save,"clicked") || !locateItem("themeName") ||
                    !locateItem("themeName")->setProperty("text",QString("Gradient")) || !clickItem("confirmTheme") ||
                    player.options().value("userThemes").toList().size()!=1) return 22;
                player.applyTheme("cover");
                QTest::qWait(40);
            }
            if (QString(sec)=="about") {
                shell->resize(740,540);
                player.setOption("interfaceFontSize",110);
                player.setOption("reduceMotion",true);
                QTest::qWait(80);
                if (!clickItem("settings-playback") || ui->property("section")!="playback") return 114;
                if (bounds("settingsHighlight")!=bounds("settings-playback") ||
                    !bounds("settingsOldTitle").isEmpty()) return 129;
                frame("settings-small");
                auto *search=locateItem("settingsSearch");
                if (!search || !QMetaObject::invokeMethod(ui,"showSearch") || !search->hasActiveFocus()) return 115;
                if (!transparentSearch("settingsSearch")) return 641;
                search->setProperty("text","gradient");
                QTest::qWait(80);
                QTest::keyClick(shell,Qt::Key_Down);
                QTest::qWait(50);
                if (!locateItem("result-background") || !locateItem("result-background")->property("selected").toBool()) return 642;
                frame("settings-search");
                QTest::keyClick(shell,Qt::Key_Return);
                QTest::qWait(100);
                if (!bounds("settingsScroll").intersects(bounds("background")) ||
                    !QMetaObject::invokeMethod(ui,"showSearch") || !search->hasActiveFocus()) return 643;
                search->setProperty("text","xyz");
                if (!clickItem("settingsSearchClear") || !search->hasActiveFocus() || !search->property("text").toString().isEmpty()) return 644;
                search->setProperty("text","TTF");
                QTest::qWait(60);
                if (!clickItem("result-type") || ui->property("section")!="appearance" ||
                    ui->property("appearanceTab")!=1 || !search->property("text").toString().isEmpty()) return 116;
                auto *scroll=locateItem("settingsScroll");
                if (!scroll || scroll->property("contentY").toReal()<=0 ||
                    !bounds("settingsScroll").intersects(bounds("type"))) {
                    qWarning()<<"Search destination"<<bounds("type")<<bounds("settingsScroll")
                              <<(scroll ? scroll->property("contentY") : QVariant());
                    return 117;
                }
                frame("settings-fonts");
                const auto savedY=scroll->property("contentY").toReal();
                if (!navigate("player")) return 266;
                QTest::qWait(100);
                if (locateItem("settingsScroll") || !navigate("settings")) return 267;
                QTest::qWait(120);
                scroll=locateItem("settingsScroll");
                search=locateItem("settingsSearch");
                if (!search || !scroll || ui->property("section")!="appearance" ||
                    ui->property("appearanceTab")!=1 || qAbs(scroll->property("contentY").toReal()-savedY)>1) {
                    qWarning()<<"Settings restore failed"<<savedY<<(scroll ? scroll->property("contentY") : QVariant());
                    return 268;
                }
                player.setOption("language","EN");
                search->setProperty("text",QString::fromUtf8("прокси"));
                QTest::qWait(50);
                if (!clickItem("result-connection") || !bounds("settingsScroll").intersects(bounds("connection"))) return 118;
                frame("settings-connection");
                player.setOption("language","RU");
                player.setOption("interfaceFontSize",100);
                player.setOption("reduceMotion",false);
                shell->resize(900,700);
                QTest::qWait(120);
            }
        }
        QTest::qWait(60);
    }
    if (!QTest::qWaitFor([&]{ return arrival()>0 && arrival()<1; }, 400)) {
        qWarning() << "Missing player transition" << arrival() << ui->property("reduced") << ui->property("page");
        return 96;
    }
    frame("settings");
    QTest::qWait(700);
    frame("open");
    auto action=[&](const char *id) {
        auto *button=root->findChild<QObject *>(id);
        if (!button || !QMetaObject::invokeMethod(button,"clicked")) { qWarning()<<"missing"<<id; return false; }
        QTest::qWait(40);
        return true;
    };
    auto *dockItem=root->findChild<QQuickItem *>("foldSidebar");
    if (!dockItem || !action("togglePanels")) return 55;
    QTest::qWait(125);
    frame("fold");
    const auto mid=dockItem->property("reveal").toReal();
    auto *star=dockItem->findChild<QQuickItem *>("foldStar");
    if (!star || !star->isVisible() || star->opacity()<=0) return 54;
    if (!(mid>0 && mid<1 && bounds("center").width()>612 && bounds("center").width()<876)) {
        qWarning()<<"Missing dock animation"<<mid<<bounds("center"); return 56;
    }
    if (!action("togglePanels")) return 57;
    QTest::qWait(650);
    if (!separate()) return 58;
    const auto openCover=bounds("squareCover");
    if (bounds("upperCaption").isEmpty() || !bounds("lowerCaption").isEmpty()) return 97;
    if (!action("togglePanels")) return 59;
    QTest::qWait(530);
    frame("closed");
    if (!bounds("upperCaption").isEmpty() || bounds("lowerCaption").isEmpty() ||
        bounds("squareCover").center().y()>=openCover.center().y()) return 98;
    if (!bounds("sidePanel").isEmpty() || bounds("center").width()!=876) return 60;
    player.setOption("reduceMotion",true);
    if (!action("togglePanels") || !separate() || !action("togglePanels") || dockItem->isVisible()) return 61;
    if (!action("togglePanels") || !separate()) return 62;
    player.setOption("reduceMotion",false);
    auto *ed=player.editor();
    ed->begin(false,"Smoke");
    QTest::qWait(90);
    auto *popup=root->findChild<QObject *>("listEditor");
    if (!popup || !popup->property("visible").toBool() || ed->rows()->count()!=2) return 63;
    ed->move(0,1);
    if (!QMetaObject::invokeMethod(popup,"exitEditor") || popup->property("guard")!="discard") return 64;
    ed->discard();
    QTest::qWait(50);
    if (popup->property("visible").toBool()) return 65;
    // The party UI is hidden, but retain coverage of room panel placement.
    auto toggleRoom=[&] {
        const bool ok=QMetaObject::invokeMethod(ui,"togglePanel",Q_ARG(QString,QStringLiteral("party")));
        QTest::qWait(40);
        return ok;
    };
    if (!toggleRoom() || !ui->property("roomOpen").toBool()) return 23;
    if (!separate(true)) return 48;
    shell->resize(740,540);
    if (!separate(true)) return 51;
    shell->resize(900,700);
    if (!action("togglePanels") || ui->property("hasPanels").toBool()) return 24;
    if (!action("togglePanels") || !ui->property("roomOpen").toBool() ||
        ui->property("panelName").toString()!="tracks") return 25;
    QTest::qWait(640);
    if (!toggleRoom() || ui->property("roomOpen").toBool()) return 26;
    auto dock=[&](QString side) {
        const auto ok=QMetaObject::invokeMethod(ui,"dock",Q_ARG(QString,side));
        QTest::qWait(45);
        return ok;
    };
    if (!dock("bottom") || !root->findChild<QObject *>("bottomStrip")) return 27;
    if (bounds("bottomStrip").intersects(bounds("playerPane")) || !bounds("sidePanel").isEmpty()) return 52;
    if (!action("toggleEffects") || ui->property("stripVisible").toBool()) return 28;
    if (!action("toggleEffects") || !ui->property("stripVisible").toBool()) return 29;
    if (!dock("left") || player.options()["playerLibrarySide"]!="left") return 30;
    if (!separate() || bounds("sidePanel").right()>bounds("playerPane").left()) return 49;
    auto pullDock=[&](int dx, const QString &expected) {
        const auto start=bounds("libraryGrip").center().toPoint();
        const auto end=start+QPoint(dx,0);
        QTest::mousePress(shell,Qt::LeftButton,Qt::NoModifier,start);
        QTest::mouseMove(shell,start+QPoint(dx/5,0),20);
        QTest::mouseMove(shell,end,20);
        QTest::qWait(90);
        const auto x=bounds("sidePanel").center().x();
        frame("drag"+QString::number(dx));
        QTest::mouseRelease(shell,Qt::LeftButton,Qt::NoModifier,end);
        QTest::qWait(410);
        if (x<=138 || x>=762 || player.options()["playerLibrarySide"]!=expected || !separate()) {
            qWarning()<<"Drag failed"<<dx<<start<<x<<player.options()["playerLibrarySide"];
            return false;
        }
        return true;
    };
    if (!pullDock(110,"left") || !pullDock(330,"right") || !pullDock(-330,"left")) return 99;
    player.setOption("fxPlacement","window");
    player.setOption("lyricsPlacement","window");
    player.setOption("partyPlacement","window");
    if (!action("toggleEffects") || !action("toggleLyrics")) return 31;
    auto *left=root->findChild<QQuickWindow *>("attachedPanel-left");
    auto *right=root->findChild<QQuickWindow *>("attachedPanel-right");
    if (!left || !right || !left->isVisible() || !right->isVisible() || player.lines().size()!=3) return 32;
    if (!toggleRoom() || ui->property("leftWindow")!="party" || ui->property("rightWindow")!="lyrics") return 33;
    // PanelSwitch keeps the outgoing window alive until its animation finishes.
    auto windowsVisible=[&](bool visible) {
        return QTest::qWaitFor([&] {
            return left->isVisible()==visible && right->isVisible()==visible &&
                (!visible || (left->opacity()>.99 && right->opacity()>.99));
        },1200);
    };
    if (!action("togglePanels") || !windowsVisible(false)) return 34;
    if (!action("togglePanels") || !windowsVisible(true)) return 35;
    if (!action("toggleLyrics") || !toggleRoom()) return 36;
    if (!windowsVisible(false)) return 37;
    for (auto key : {"fxPlacement","lyricsPlacement","partyPlacement"}) player.setOption(key,"sidebar");
    player.setOption("progressBarStyle","live");
    QTest::qWait(50);
    auto *signalBar=root->findChild<QObject *>("waveProgress");
    if (!signalBar || !signalBar->property("visible").toBool()) return 38;
    player.setOption("progressBarStyle","waveform");
    if (signalBar->property("visible").toBool()) return 39;
    player.setOption("progressBarStyle","classic");
    for (auto panel : {"queue","effects","lyrics","tracks",""}) {
        ui->setProperty("panelName",QString(panel));
        QTest::qWait(50);
        if (QString(panel)=="queue") {
            QTest::qWait(400);
            auto beforeDrag=player.queue()->tracks();
            if (player.manualCount()<2 || beforeDrag.size()<2) return 236;
            auto *grip=locateItem("queueGrip0");
            if (!grip) return 237;
            const auto start=grip->mapToScene(grip->boundingRect().center()).toPoint();
            const auto end=start+QPoint(0,44);
            QSignalSpy moves(player.queue(),&QAbstractItemModel::rowsMoved);
            QTest::mousePress(shell,Qt::LeftButton,Qt::NoModifier,start);
            QTest::mouseMove(shell,end,35);
            QTest::qWait(180);
            frame("queue-moving");
            QTest::mouseRelease(shell,Qt::LeftButton,Qt::NoModifier,end);
            beforeDrag.move(0,1);
            if (moves.size()!=1 || player.queue()->tracks()!=beforeDrag) return 238;
            player.removeQueued(0);
            QTest::qWait(60);
        }
        if (QString(panel)=="lyrics") {
            if (player.lines().size()!=3) return 14;
            player.setOption("lyricsEffect","lift");
            player.seek(3100);
            QTest::qWait(55);
            if (player.currentLine()!=1) return 15;
            if (player.wordEnd()!=7) return 43;
            player.seek(4200);
            QTest::qWait(40);
            if (player.wordEnd()!=11) return 44;
            const auto bar=bounds("lyricsGrip").center().toPoint();
            const auto before=bounds("lyricLines");
            if (before.isEmpty() || !bounds("lyricsMenu").isEmpty()) return 106;
            QTest::mouseClick(shell,Qt::LeftButton,Qt::NoModifier,bar);
            QTest::qWait(320);
            if (bounds("lyricsMenu").isEmpty() || bounds("lyricLines")!=before) return 107;
            frame("lyrics-menu");
            QTest::mousePress(shell,Qt::LeftButton,Qt::NoModifier,bar);
            QTest::mouseMove(shell,bar+QPoint(40,0),20);
            QTest::mouseMove(shell,bar+QPoint(340,0),20);
            QTest::mouseRelease(shell,Qt::LeftButton,Qt::NoModifier,bar+QPoint(340,0));
            QTest::qWait(550);
            if (!bounds("lyricsMenu").isEmpty() || player.options()["playerLibrarySide"]!="right") return 108;
            frame("lyrics-hidden");
            QTest::mouseClick(shell,Qt::LeftButton,Qt::NoModifier,bounds("lyricsGrip").center().toPoint());
            QTest::qWait(300);
            auto *edit=root->findChild<QObject *>("editLyrics");
            if (!edit || !QMetaObject::invokeMethod(edit,"clicked")) return 16;
            QTest::qWait(60);
            player.setLyricsQuery("artist","new title");
            if (player.lyricsQuery().value("title")!="new title") return 17;
            player.setLyricsQuery({},{});
            if (player.lines().size()!=3) return 18;
            ui->setProperty("fullText",true);
            QTest::qWait(45);
            ui->setProperty("fullText",false);
            QTest::qWait(45);
        }
    }
    player.setOption("language","EN");
    ui->setProperty("panelName",QString("tracks"));
    QTest::qWait(80);
    if (!root->findChild<QObject *>("playerPane")) return 5;
    if (!separate()) return 53;
    qInfo() << "UI paths completed. QML warnings" << warnings;
    return warnings ? 6 : 0;
}

int main(int argc,char **argv) {
    const int result=runUi(argc,argv);
    if (result) qCritical()<<"UI check failed with code"<<result;
    return result;
}

