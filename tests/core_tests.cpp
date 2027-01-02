#include <QTest>
#include <QSignalSpy>
#include <QJsonArray>
#include <QBuffer>
#include <QNetworkDiskCache>
#include <QTcpServer>
#include <QTcpSocket>
#include <QScopeGuard>
#include <QTemporaryDir>
#include <QTemporaryFile>
#include <QDataStream>
#include <QDir>
#include <cmath>
#include "media.h"
#include "dotalaunch.h"
#include "effects.h"
#include "audio.h"
#include "visualmeter.h"
#include "dropdetector.h"
#include "profile.h"
#include "lyrics.h"
#include "party.h"
#include "cloud.h"
#include "player.h"
#include "updater.h"
#include "waveform.h"
#include "fixture_network.h"
#include "searchtext.h"

static QString createWave(const QString &dir, int seconds = 2, int rate = 44100, int amplitude = 16800) {
    auto path = dir + "/Исполнитель - Музыка.wav";
    QFile file(path);
    if (!file.open(QIODevice::WriteOnly)) return {};
    QDataStream out(&file);
    out.setByteOrder(QDataStream::LittleEndian);
    quint32 length = seconds * rate * 2;
    out.writeRawData("RIFF",4);
    out << quint32(length+36);
    out.writeRawData("WAVEfmt ",8);
    out << quint32(16) << quint16(1) << quint16(1) << quint32(rate) << quint32(rate*2)
        << quint16(2) << quint16(16);
    out.writeRawData("data",4);
    out << length;
    for (int i=0; i<seconds*rate; ++i) out << qint16(amplitude*std::sin(i*440*6.283185307/rate));
    return path;
}

class CoreTests : public QObject {
    Q_OBJECT
private slots:
    void dotaLaunchOptions() {
        using namespace DotaLaunch;
        const QByteArray start="\"UserLocalConfigStore\" { \"Software\" { \"valve\" { \"Steam\" { \"apps\" {\n"
            "\"730\" { \"LaunchOptions\" \"-foo\" }\n"
            "\"570\" { \"Other\" \"keep me\" \"LaunchOptions\" \"";
        const QByteArray end="\" } } } } } }";
        for (auto args:{"-novid +name \\\"two words\\\" -nojoy", "-vulkan  ", "", "-gamestateintegrationExtra"}) {
            auto original=start+args+end;
            auto data=original;
            const bool space=*args && !QByteArray(args).endsWith(' ');
            QCOMPARE(ensureFlag(data),Result::Changed);
            QCOMPARE(data,start+args+(space ? " " : "")+"-gamestateintegration"+end);
            const auto saved=data;
            QCOMPARE(ensureFlag(data),Result::Unchanged);
            QCOMPARE(data,saved);
        }
        auto existing=start+"-novid -gamestateintegration -high"+end;
        QCOMPARE(ensureFlag(existing),Result::Unchanged);
        auto malformed=start+"broken";
        QCOMPARE(ensureFlag(malformed),Result::Invalid);
        auto fresh=start.left(start.indexOf("\"570\""))+"} } } } }";
        QCOMPARE(ensureFlag(fresh),Result::Changed);
        QCOMPARE(ensureFlag(fresh),Result::Unchanged);
        QVERIFY(fresh.contains("\"730\" { \"LaunchOptions\" \"-foo\" }"));
    }

    void dotaSteamSetup() {
        QTemporaryDir tmp;
        QVERIFY(tmp.isValid());
        Profile prefs(tmp.path());
        QVERIFY(prefs.prefs["dotaVictory"].toBool());
        QVERIFY(prefs.prefs["dotaOverlay"].toBool());
        prefs.prefs["dotaVictory"]=false;
        QVERIFY(prefs.save());
        QVERIFY(!Profile(tmp.path()).prefs.value("dotaVictory").toBool());

        using Running=DotaSteam::Running;
        auto state=Running::Dota;
        DotaGsi gsi;
        auto &steam=gsi.steam;
        steam.processes=[&] { return state; };
        steam.selectedAccount=[](const QString &) { return QStringLiteral("123"); };
        int exits=0;
        steam.launch=[&](const QString &exe,const QStringList &args,const QString &dir) {
            ++exits;
            return exe==tmp.filePath("steam.exe") && args==QStringList{"-shutdown"} && dir==tmp.path();
        };
        QVERIFY(QDir(tmp.path()).mkpath("userdata/123/config"));
        QFile config(tmp.filePath("userdata/123/config/localconfig.vdf"));
        const QByteArray original=R"("UserLocalConfigStore" { "Software" { "Valve" { "Steam" { "apps" { "570" { "LaunchOptions" "-novid" } } } } } })";
        QVERIFY(config.open(QIODevice::WriteOnly));
        QCOMPARE(config.write(original),original.size());
        config.close();
        auto read=[&] {
            QFile file(config.fileName());
            return file.open(QIODevice::ReadOnly) ? file.readAll() : QByteArray{};
        };
        gsi.configure(true,tmp.path());
        steam.setup(tmp.path());
        gsi.updateSteam();
        QCOMPARE(gsi.status(),"closeDota");
        QVERIFY(!gsi.requestSteamExit());
        state=Running::Steam;
        gsi.updateSteam();
        QCOMPARE(gsi.status(),"steamExit");
        QCOMPARE(exits,0);
        QVERIFY(gsi.requestSteamExit());
        QCOMPARE(exits,1);
        QCOMPARE(read(),original);
        state=Running::Neither;
        gsi.updateSteam();
        QCOMPARE(gsi.status(),"waiting");
        const auto saved=read();
        QCOMPARE(saved,QByteArray(original).replace("-novid","-novid -gamestateintegration"));
        gsi.configure(false);
        QCOMPARE(gsi.status(),"off");
        QCOMPARE(read(),saved);
        state=Running::Steam;
        gsi.configure(true,tmp.path());
        steam.setup(tmp.path());
        gsi.updateSteam();
        QCOMPARE(gsi.status(),"waiting");
        QVERIFY(!gsi.requestSteamExit());
        QCOMPARE(exits,1);
        QCOMPARE(read(),saved);
    }

    void dotaPackets() {
        QTemporaryDir tmp;
        QVERIFY(tmp.isValid());
        DotaGsi gsi;
        gsi.configure(true,tmp.path());
        QCOMPARE(gsi.status(),"waiting");
        QVERIFY(!gsi.token.isEmpty());
        const auto config=gsi.configPath;
        QVERIFY(QFile::exists(config));
        QSignalSpy wins(&gsi,&DotaGsi::won);
        QJsonObject player{{"activity","playing"},{"team_name","dire"},{"kills",7},{"deaths",1},{"assists",5}};
        QJsonObject map{{"matchid","12345678901"},{"win_team","none"},{"game_state","DOTA_GAMERULES_STATE_GAME_IN_PROGRESS"}};
        auto packet=[&] {
            return QJsonObject{{"auth",QJsonObject{{"token",gsi.token}}},{"provider",QJsonObject{{"appid",570}}},
                               {"map",map},{"player",player}};
        };
        auto invalid=packet();
        invalid.remove("auth");
        QVERIFY(!gsi.acceptState(invalid));
        // Real loopback request, including a split POST body.
        QTcpSocket socket;
        socket.setProxy(QNetworkProxy::NoProxy);
        socket.connectToHost(QHostAddress::LocalHost,gsi.server.serverPort());
        QVERIFY(socket.waitForConnected(2000));
        auto bytes=QJsonDocument(packet()).toJson(QJsonDocument::Compact);
        socket.write("POST /victory HTTP/1.1\r\nContent-Length: "+QByteArray::number(bytes.size())+"\r\n\r\n"+bytes.left(10));
        QTest::qWait(20);
        QCOMPARE(gsi.status(),"waiting");
        socket.write(bytes.mid(10));
        QTRY_VERIFY(socket.bytesAvailable()>0);
        QVERIFY(socket.readAll().contains("200 OK"));
        QCOMPARE(gsi.status(),"connected");
        map["radiant_score"]=19;
        map["dire_score"]=27;
        map["game_state"]="DOTA_GAMERULES_STATE_POST_GAME";
        map["win_team"]="none";
        QVERIFY(gsi.acceptState(packet()));
        QCOMPARE(wins.count(),0);
        map.remove("radiant_score");
        map.remove("dire_score");
        map["win_team"]="dire";
        QVERIFY(gsi.acceptState(packet()));
        QVERIFY(gsi.acceptState(packet()));
        QCOMPARE(wins.count(),1);
        QCOMPARE(wins.first().first().toString(),"dire");
        QCOMPARE(wins.first().at(1).toInt(),19);
        QCOMPARE(wins.first().at(2).toInt(),27);
        QCOMPARE(wins.first().last().toString(),"7 / 1 / 5");
        map["matchid"]="12345678902";
        map["game_state"]="DOTA_GAMERULES_STATE_GAME_IN_PROGRESS";
        map["win_team"]="none";
        QVERIFY(gsi.acceptState(packet()));
        map["win_team"]="radiant";
        QVERIFY(gsi.acceptState(packet()));
        map["matchid"]="12345678903";
        player["activity"]="spectating";
        map["win_team"]="dire";
        QVERIFY(gsi.acceptState(packet()));
        QCOMPARE(wins.count(),1);
        const auto livePacket=packet();
        const auto liveKey=gsi.token;
        gsi.configure(false);
        QVERIFY(!QFile::exists(config));
        QVERIFY(!gsi.server.isListening());
        QVERIFY(!gsi.acceptState(livePacket));
        gsi.configure(true,tmp.path());
        QCOMPARE(gsi.status(),"waiting");
        QCOMPARE(gsi.token,liveKey);
        QVERIFY(gsi.acceptState(livePacket));
        QCOMPARE(gsi.status(),"connected");
        QCOMPARE(wins.count(),1);
        gsi.configure(false);
    }

    void dotaMusic() {
        QTemporaryDir tmp;
        const auto path=createWave(tmp.path(),22,48000);
        QVERIFY(!path.isEmpty());
        QBuffer pcm;
        QVERIFY(pcm.open(QIODevice::WriteOnly));
        Player p(tmp.path(),{},nullptr,&pcm);
        auto &v=*p.victory();
        QVERIFY(!v.simulate("13370"));
        QVERIFY(!v.active());
        p.setOption("dotaTrackFile",QUrl::fromLocalFile(path));
        Track t;
        t.title="Saved"; t.path=path; t.duration=22000;
        FixtureNetwork::pausedTrack(p,t,3500);
        p.queue()->append(t);
        p.setBackground(true);
        v.gsi.configure(true,tmp.path());
        QJsonObject map{{"matchid","12345678904"},{"win_team","none"},{"game_state","DOTA_GAMERULES_STATE_GAME_IN_PROGRESS"}};
        const auto packet=[&] {
            return QJsonObject{{"auth",QJsonObject{{"token",v.gsi.token}}},{"provider",QJsonObject{{"appid",570}}},
                               {"map",map},{"player",QJsonObject{{"activity","playing"},{"team_name","radiant"}}}};
        };
        QVERIFY(v.gsi.acceptState(packet()));
        QTRY_VERIFY(v.ready);
        QCOMPARE(v.music->position(),15000);
        QVERIFY(!v.music->playing());
        QVERIFY(pcm.data().isEmpty());
        map["win_team"]="radiant";
        map["game_state"]="DOTA_GAMERULES_STATE_POST_GAME";
        QVERIFY(v.gsi.acceptState(packet()));
        QCOMPARE(v.phase(),"playing");
        QVERIFY(v.music->playing());
        QTRY_VERIFY(v.music->position()>15000);
        v.stop();
        QVERIFY(v.gsi.acceptState(packet()));
        QVERIFY(!v.active());
        v.gsi.configure(false);
        QCOMPARE(p.position(),3500);
        QCOMPARE(p.currentKey(),t.key());
        QCOMPARE(p.queue()->count(),1);
        QVERIFY(!p.playing());
        QVERIFY(!v.active());
        p.toggle();
        QTRY_VERIFY(p.playing());
        QVERIFY(v.simulate("1337"));
        QTRY_COMPARE(v.phase(),"playing");
        QVERIFY(!p.playing());
        const auto paused=p.position();
        p.toggle();
        QVERIFY(!v.active());
        QVERIFY(!p.playing());
        QCOMPARE(p.position(),paused);
        QCOMPARE(p.queue()->count(),1);
        p.setOption("dotaTrackFile","");
        auto *net=FixtureNetwork::attach(p);
        net->delay=true;
        QVERIFY(v.simulate("1337"));
        auto *reply=net->pending("/resolve");
        QVERIFY(reply);
        QCOMPARE(QUrlQuery(reply->url()).queryItemValue("url",QUrl::FullyDecoded),v.link());
        v.stop();
        reply->complete("{}");
        QVERIFY(!v.active());
        QVERIFY(!p.playing());
        QVERIFY(v.simulate("1337"));
        reply=net->pending("/resolve");
        QVERIFY(reply);
        const QJsonObject track{{"kind","track"},{"id",112233},{"title","Victory"},
                                 {"duration",90000},{"permalink_url",v.link()}};
        reply->complete(QJsonDocument(track).toJson());
        QTRY_VERIFY(net->pending("/tracks/112233"));
        v.stop();
    }

    void visualDropPreview() {
        constexpr int rate=Media::rate;
        // A two-bar backing, one second without bass, then a full section,
        // a single kick, a gain change, or a discontinuity in the preview.
        enum Pattern { Return, Isolated, Gain, Gap, Silence };
        for (auto pattern:{Return,Isolated,Gain,Gap,Silence}) {
            DropDetector detector;
            std::array<float,2*DropDetector::hop> pcm;
            int cues=0;
            for (int n=0;n<6*rate;) {
                const int frames=(std::min)({6*rate-n,DropDetector::hop,317+n%611});
                for (int j=0;j<frames;++j) {
                    const double t=double(n+j)/rate;
                    const double beat=.34*std::sin(6.283185307*50*t);
                    const double melody=.17*std::sin(6.283185307*800*t);
                    const bool cut=t>=2 && t<3;
                    double sample=cut ? melody : beat+1.35*melody;
                    if (pattern==Isolated && t>=3.08) sample=melody;
                    if (pattern==Gain) sample=(cut ? .35 : 1.)*(beat+melody);
                    if (pattern==Silence && cut) sample=0;
                    pcm[2*j]=pcm[2*j+1]=float(sample);
                }
                if (pattern==Gap && n>=rate*2 && n<rate*2+960) detector.gap(frames);
                else if (const int cue=detector.inspect(std::span(pcm).first(frames*2))) {
                    ++cues;
                    QCOMPARE(n+cue-DropDetector::ahead,3*rate);
                }
                n+=frames;
            }
            QCOMPARE(cues,pattern==Return ? 1 : 0);
        }
    }

    void visualCharacter() {
        VisualMeter bass, pad, drums, broken;
        const auto tone=[](double t,double hz) { return std::sin(6.283185307*t*hz); };
        for (int i=0;i<Media::rate*5;++i) {
            const double t=double(i)/Media::rate;
            bass.sample(.48*tone(t,55),1);
            pad.sample(.31*tone(t,700),1);
            drums.sample(.63*tone(t,230)*std::exp(-27*std::fmod(t,.125)),1);
            const double cycle=std::fmod(t,.5);
            const double age=cycle>=.375 ? cycle-.375 : cycle>=.125 ? cycle-.125 : cycle;
            broken.sample(.63*tone(t,230)*std::exp(-27*age),1);
        }
        QVERIFY(bass.music.depth>pad.music.depth+.6);
        QVERIFY(drums.music.drive>pad.music.drive+.45);
        QVERIFY(drums.music.density>pad.music.density+.45);
        QVERIFY(broken.music.irregularity>drums.music.irregularity+.28);
    }

    void visualDrums() {
        constexpr int rate=Media::rate;
        auto tone=[](double t,double hz) { return std::sin(6.283185307*t*hz); };
        for (const double gain : {.12,1.}) {
            VisualMeter meter;
            int bass=0, impacts=0, accents=0;
            for (int i=0;i<rate*4;++i) {
                const double t=double(i)/rate;
                // A sustained sub masks the alternating kick and bright offbeat.
                const double body=.47*tone(t,190)*std::exp(-30*(i%(rate*3/10))/rate);
                const double edge=.24*tone(t,4600)*std::exp(-64*(i%(rate*3/20))/rate);
                const auto hit=meter.sample(gain*(.25*tone(t,50)+body+edge),gain);
                if (hit.bass) ++bass;
                if (!hit.snap) continue;
                QVERIFY(hit.impact>=0 && hit.impact<=1 && hit.snap>0 && hit.snap<=1);
                const int onset=(i+1)*1000/rate-VisualMeter::attackMs;
                QVERIFY(onset>=450);
                QVERIFY(onset%150<=20);
                if (hit.impact>.42) {
                    QCOMPARE(onset/150%2,0);
                    ++impacts;
                } else {
                    QCOMPARE(onset/150%2,1);
                    ++accents;
                }
            }
            QVERIFY(bass<4);
            QVERIFY(impacts>=10 && accents>=10);
            for (int i=0;i<rate;++i) {
                const auto hit=meter.sample(0,gain);
                QVERIFY(!hit.bass && !hit.snap);
            }
            // The same meter must go back to the slow spring after a break.
            int after=0;
            for (int i=0;i<rate;++i) {
                const double t=double(i)/rate;
                const double kick=.7*tone(t,65)*std::exp(-20*std::fmod(t,.5));
                const auto hit=meter.sample(gain*kick,gain);
                QVERIFY(!hit.snap);
                if (hit.bass) ++after;
            }
            QCOMPARE(after,2);
        }
    }

    void visualOrdinaryBeats() {
        for (const int interval : {400,500,750}) {
            VisualMeter meter;
            int count=0;
            for (int i=0;i<Media::rate*3;++i) {
                const double t=double(i)/Media::rate;
                const double age=double(i%(Media::rate*interval/1000))/Media::rate;
                const auto hit=meter.sample(.7*std::sin(6.283185307*65*t)*std::exp(-20*age),1.);
                QVERIFY(!hit.snap);
                if (hit.bass) {
                    QVERIFY(age<.04);
                    ++count;
                }
            }
            QCOMPARE(count,(3000+interval-1)/interval);
        }
        // Fast hats over an unbroken note must not drive the entire scene.
        VisualMeter meter;
        for (int i=0;i<Media::rate*3;++i) {
            const double t=double(i)/Media::rate;
            const double hat=.32*std::sin(6.283185307*9500*t)*std::exp(-55*std::fmod(t,.125));
            const auto hit=meter.sample(.5*std::sin(6.283185307*50*t)+hat,1.);
            QVERIFY(!hit.snap);
        }
    }

    void updateTrust() {
        QFile fixture(QFINDTESTDATA("update-sample.json"));
        QVERIFY(fixture.open(QIODevice::ReadOnly));
        auto raw=fixture.readAll();
        QCOMPARE(Updater::verify(raw)["version"].toString(),QString("0.0.1"));
        auto obj=QJsonDocument::fromJson(raw).object();
        obj["payload"]="ZmFrZQ==";
        QVERIFY(Updater::verify(QJsonDocument(obj).toJson()).isEmpty());
        QVERIFY(Updater::verify("{}").isEmpty());
        QVERIFY(Updater::newer("0.10.0","0.9.9"));
        for (auto v:{"0.5.0","0.4.9","0.6.1-beta","1.0.0/evil","1.0.0.0","01.0.0"})
            QVERIFY(!Updater::newer(v,"0.5.0"));
        QTemporaryFile file;
        QVERIFY(file.open());
        file.write("abc");
        file.close();
        QVERIFY(Updater::matches(file.fileName(),"ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad"));
        QVERIFY(!Updater::matches(file.fileName(),QString(64,'0')));
    }
    void themeMaterials() {
        QTemporaryDir tmp;
        QString id;
        {
            Player player(tmp.path(),{});
            QCOMPARE(player.options()["glassPanels"],true);
            player.setOption("glassPanels",false);
            player.setOption("coverTintMode","color");
            player.applyTheme("cover");
            QCOMPARE(player.options()["coverTintMode"],"off");
            QCOMPARE(player.options()["accentMode"],"cover");
            player.setOption("coverTintMode","cover");
            player.applyTheme("acrylic");
            QCOMPARE(player.options()["accentMode"],"off");
            QCOMPARE(player.options()["coverTintMode"],"off");
            player.setOption("windowEffect","hyperglass");
            player.setOption("hyperglassTint",37);
            player.setOption("hyperglassFrost",82);
            player.setOption("hyperglassBlur",true);
            player.setOption("coverTintMode","color");
            player.setOption("coverTintColor","#1299ff");
            player.setOption("coverTint",.3);
            player.setOption("coverTransparency",87);
            player.setOption("glassPanels",false);
            QVERIFY(player.saveTheme("Glass"));
            id=player.options()["theme"].toMap()["preset"].toString();
            player.applyTheme("hyperglass");
            QCOMPARE(player.options()["glassPanels"],true);
            QCOMPARE(player.options()["hyperglassBlur"],false);
            QCOMPARE(player.options()["hyperglassTint"],55);
            QCOMPARE(player.options()["hyperglassFrost"],38);
            player.save();
        }
        Player restored(tmp.path(),{});
        QCOMPARE(restored.options()["glassPanels"],true);
        restored.applyTheme(id);
        const auto prefs=restored.options();
        QCOMPARE(prefs["glassPanels"],false);
        QCOMPARE(prefs["windowEffect"],"hyperglass");
        QCOMPARE(prefs["hyperglassTint"],37);
        QCOMPARE(prefs["hyperglassFrost"],82);
        QCOMPARE(prefs["hyperglassBlur"],true);
        QCOMPARE(prefs["coverTintMode"],"color");
        QCOMPARE(prefs["coverTintColor"],"#1299ff");
        QCOMPARE(prefs["coverTint"].toDouble(),.3);
        QCOMPARE(prefs["coverTransparency"],60);
        QCOMPARE(prefs["coverEffect"],"acrylic");
        QCOMPARE(prefs["accentMode"],"off");
    }

    void themeRoundTrip() {
        QTemporaryDir tmp;
        const QVariantMap options{
            {"interfaceFont","Inter"},{"interfaceFontSize",108},{"glassPanels",false},
            {"liquidScroll",false},{"liquidStrength",85},{"liquidReturnSpeed",90},
            {"autoHideTopbar",true},{"uiHidden",QVariantMap{{"history",true},{"miniPlayer",true}}},
            {"playerCoverMode","full"},{"progressBarStyle","live"},
            {"playerLibrarySide","left"},{"sideWidth",317},{"bottomDock",true},
            {"fxPlacement","window"},{"partyPlacement","window"},{"lyricsPlacement","window"},
            {"ambientGlow",false},{"visualPalette","color"},{"visualColor","#1357bc"},
            {"visualPreset",3},{"visualCover",true},{"lyricsSize",31},{"lyricsCentered",true},
            {"lyricsEffect","lift"},{"lyricsSync","line"},{"accentMode","windows"},
            {"windowEffect","acrylic"},{"acrylicTransparency",24},{"hyperglassBlur",true},
            {"hyperglassFrost",32},{"hyperglassTint",70},{"coverEffect","acrylic"},
            {"coverTransparency",44},{"coverTint",.74},{"coverTintColor","#80ffc1"},{"coverTintMode","color"}
        };
        QString id;
        QVariantMap values;
        {
            Player player(tmp.path(),{});
            const auto initial=player.options();
            QCOMPARE(initial["theme"].toMap()["preset"],"cover");
            for (auto it=options.cbegin();it!=options.cend();++it) {
                player.setOption(it.key(),it.value());
                QVERIFY2(player.options()["theme"].toMap()["preset"].toString().isEmpty(),qPrintable(it.key()));
                QCOMPARE(player.options()["themeSource"],"cover");
                player.setOption(it.key(),initial.value(it.key()));
                QCOMPARE(player.options()["theme"].toMap()["preset"],"cover");
            }
            for (auto it=options.cbegin();it!=options.cend();++it) player.setOption(it.key(),it.value());
            player.setThemeField("accentGrad",true);
            player.setThemeField("bgAngle",335);
            player.setThemeField("radius",17);
            QVERIFY(player.saveTheme("  Моя тема  "));
            values=player.options()["theme"].toMap();
            id=values.value("preset").toString();
            QVERIFY(!id.isEmpty());
            auto saved=player.options()["userThemes"].toList().first().toMap();
            QCOMPARE(saved["name"],"Моя тема");
            QCOMPARE(saved["v"],values);
            auto settings=saved["appearance"].toMap();
            for (auto it=options.cbegin();it!=options.cend();++it) QCOMPARE(settings.value(it.key()),it.value());
            for (auto key : {"userThemes","themeSource","theme","language","volume","windowPreset","reduceMotion","playerOrnaments",
                             "musicFolder","lyricsSources","lyricsFollow","lyricOffset","discordRpc","autoUpdates"})
                QVERIFY2(!settings.contains(key),key);
            player.setOption("volume",.3);
            player.setOption("reduceMotion",true);
            player.setOption("language","EN");
            QCOMPARE(player.options()["theme"].toMap()["preset"],id);
            for (const auto &entry : player.builtInThemes()) {
                const auto builtIn=entry.toMap();
                player.applyTheme(builtIn["id"].toString());
                const auto actual=player.options();
                QCOMPARE(actual["theme"],builtIn["v"]);
                QCOMPARE(Profile::appearance(actual),builtIn["appearance"].toMap());
                QCOMPARE(actual["volume"].toDouble(),.3);
                QCOMPARE(actual["reduceMotion"],true);
                QCOMPARE(actual["language"],"EN");
                player.applyTheme(id);
                QCOMPARE(player.options()["theme"].toMap(),values);
                QCOMPARE(Profile::appearance(player.options()),settings);
            }
            player.setThemeField("radius",18);
            player.save();
        }
        Player restored(tmp.path(),{});
        QCOMPARE(restored.options()["themeSource"],id);
        QCOMPARE(restored.options()["theme"].toMap()["preset"],"");
        restored.setThemeField("radius",17);
        QCOMPARE(restored.options()["theme"].toMap(),values);
        restored.applyTheme("vinyl");
        restored.applyTheme(id);
        for (auto it=options.cbegin();it!=options.cend();++it) QCOMPARE(restored.options().value(it.key()),it.value());
        restored.setOption("interfaceFontSize",101);
        QVERIFY(!restored.updateTheme("vinyl","No"));
        QVERIFY(!restored.updateTheme("","No"));
        QVERIFY(restored.updateTheme(id,""));
        QCOMPARE(restored.options()["userThemes"].toList().first().toMap()["name"],"Моя тема");
        QVERIFY(restored.updateTheme(id,"Renamed"));
        auto saved=Profile(tmp.path()).prefs;
        QCOMPARE(saved["userThemes"].toList().size(),1);
        QCOMPARE(saved["userThemes"].toList().first().toMap()["name"],"Renamed");
        QCOMPARE(saved["theme"].toMap()["preset"],id);
        restored.applyTheme("sunset");
        restored.applyTheme(id);
        QCOMPARE(restored.options()["interfaceFontSize"],101);
        restored.deleteTheme(id);
        QCOMPARE(restored.options()["themeSource"],"");
        QCOMPARE(restored.options()["theme"].toMap()["preset"],"");
        QCOMPARE(restored.options()["interfaceFontSize"],101);
    }

    void themeUndo() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        player.applyTheme("acrylic");
        player.setOption("liquidStrength",65);
        const auto snapshot=player.options();
        QSignalSpy changes(&player,&Player::optionsChanged);
        player.customizeTheme({{"bgMode","gradient"},{"bgColor","#123"},{"accent","#aabb00"},
                               {"preset","vinyl"},{"volume",0},{"language","EN"},{"glassPanels",false}});
        QCOMPARE(changes.size(),1);
        QCOMPARE(player.options()["windowEffect"],"off");
        QCOMPARE(player.options()["accentMode"],"color");
        QCOMPARE(player.options()["theme"].toMap()["bgColor"],"#112233");
        QCOMPARE(player.options()["themeSource"],"acrylic");
        QCOMPARE(player.options()["theme"].toMap()["preset"],"");
        QCOMPARE(player.options()["language"],"RU");
        QCOMPARE(player.options()["glassPanels"],true);
        QVERIFY(player.saveTheme("Custom"));
        player.setOption("volume",.15);
        changes.clear();
        player.restoreAppearance(snapshot);
        QCOMPARE(changes.size(),1);
        QCOMPARE(player.options()["userThemes"].toList().size(),1);
        QCOMPARE(player.options()["volume"].toDouble(),.15);
        QCOMPARE(player.options()["theme"],snapshot["theme"]);
        QCOMPARE(player.options()["themeSource"],"acrylic");
        QCOMPARE(Profile::appearance(player.options()),Profile::appearance(snapshot));
        player.setOption("liquidStrength",40);
        QCOMPARE(player.options()["theme"].toMap()["preset"],"acrylic");
    }

    void themeValidation() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        const QVariantMap invalid{{"volume",0},{"userThemes",QVariantList{}},{"interfaceFontSize",999},
            {"glassPanels",false},{"coverTransparency",-5},{"playerCoverMode","bad"},
            {"progressBarStyle","other"},{"interfaceFontFile","../font"},{"visualColor","not a color"},
            {"uiHidden",QVariantMap{{"miniPlayer",true},{"bad",true}}}};
        const QVariantMap user{{"id","vinyl"},{"v",QVariantMap{}},{"appearance",invalid}};
        QVariantList list;
        for (int i=0;i<30;++i) list.append(user);
        player.setOption("userThemes",list);
        const auto saved=player.options()["userThemes"].toList();
        QCOMPARE(saved.size(),24);
        const auto id=saved.first().toMap()["id"].toString();
        QVERIFY(id!="vinyl");
        player.applyTheme(id);
        QCOMPARE(player.options()["volume"].toDouble(),.7);
        QCOMPARE(player.options()["glassPanels"],false);
        QCOMPARE(player.options()["interfaceFontSize"],110);
        QCOMPARE(player.options()["interfaceFontFile"],"");
        QCOMPARE(player.options()["coverTransparency"],0);
        QCOMPARE(player.options()["playerCoverMode"],"square");
        QCOMPARE(player.options()["progressBarStyle"],"classic");
        QCOMPARE(player.options()["visualColor"],"#9382ff");
        QCOMPARE(player.options()["uiHidden"].toMap().size(),1);
        QVERIFY(!player.saveTheme("Overflow"));
        QVERIFY(player.updateTheme(id,"Replace"));
        QCOMPARE(player.options()["userThemes"].toList().size(),24);
        QCOMPARE(player.options()["theme"].toMap()["preset"],id);
    }

    void themeMigration() {
        QTemporaryDir tmp;
        const auto original=tmp.filePath("legacy"),dir=tmp.filePath("qt");
        QVariantMap theme{{"bgMode","gradient"},{"bgAngle",800},{"accent","#abc"},
            {"radius",45},{"bgColor2","bad color"}};
        QVariantMap user{{"id","first"},{"name","My theme"},{"v",theme}};
        QVariantMap data{{"theme",theme},{"fxPlacement","window"},{"lyricsPlacement","player"},
            {"partyPlacement","window"},{"progressBarStyle","live"},{"userThemes",QVariantList{user,user}}};
        QVERIFY(Profile::write(original+"/settings.json",QJsonDocument::fromVariant(data)));
        Player player(dir,original);
        auto prefs=player.options();
        QCOMPARE(prefs["fxPlacement"],"window");
        QCOMPARE(prefs["partyPlacement"],"window");
        QCOMPARE(prefs["lyricsPlacement"],"sidebar");
        QCOMPARE(prefs["theme"].toMap()["bgAngle"],360);
        QCOMPARE(prefs["theme"].toMap()["radius"],28);
        QCOMPARE(prefs["theme"].toMap()["accent"],"#aabbcc");
        QCOMPARE(prefs["theme"].toMap()["bgColor2"],"#1b1030");
        auto users=prefs["userThemes"].toList();
        QCOMPARE(users.size(),2);
        QVERIFY(users.first().toMap()["id"]!=users.last().toMap()["id"]);
        player.applyTheme("mica");
        QCOMPARE(player.options()["windowEffect"],"mica");
        QCOMPARE(player.options()["progressBarStyle"],"classic");
        player.applyTheme("first");
        QCOMPARE(player.options()["theme"].toMap()["bgMode"],"gradient");
        QCOMPARE(player.options()["progressBarStyle"],"live");
        QCOMPARE(player.options()["fxPlacement"],"window");
        QCOMPARE(player.options()["accentMode"],"color");
        player.setThemeField("accent2","#bbff99");
        player.saveTheme("Mint");
        player.deleteTheme("first");
        player.save();
        Profile saved(dir);
        QCOMPARE(saved.prefs["userThemes"].toList().size(),2);
        QCOMPARE(saved.prefs["theme"].toMap()["accent2"],"#bbff99");
        QCOMPARE(saved.prefs["progressBarStyle"],"live");
    }

    void soundCloudWaveform() {
        QVERIFY(Waveform::validUrl(QUrl("https://wave.sndcdn.com/f.json")));
        QVERIFY(!Waveform::validUrl(QUrl("https://evil.invalid/f.png")));
        QVERIFY(!Waveform::validUrl(QUrl("file:///C:/test.png")));
        auto waveform=Waveform::decode(R"({"height":100,"samples":[0,25,50,100]})",false);
        QCOMPARE(waveform.size(),4);
        QCOMPARE(waveform.first().toDouble(),0.);
        QCOMPARE(waveform.last().toDouble(),1.);
        QVERIFY(waveform.at(1).toDouble()<waveform.at(2).toDouble());
        QVERIFY(Waveform::decode(R"({"height":0,"samples":[20,50]})",false).isEmpty());
        QVERIFY(Waveform::decode(QByteArray(1024*1024+1,'X'),true).isEmpty());
        QImage mask(512,32,QImage::Format_ARGB32);
        mask.fill(Qt::transparent);
        for (int i=0;i<512;++i)
            for (int y=0;y<1+i/17;++y) mask.setPixelColor(i,y,Qt::white);
        QBuffer png;
        QVERIFY(png.open(QIODevice::WriteOnly));
        QVERIFY(mask.save(&png,"PNG"));
        auto imageWave=Waveform::decode(png.data(),true);
        QCOMPARE(imageWave.size(),144);
        QVERIFY(imageWave.first().toDouble()<imageWave.last().toDouble());
        Processor processor;
        processor.configure(Effects{});
        std::array<float,1920> data{};
        for (int i=0;i<960;++i) data[2*i]=data[2*i+1]=std::sin(i*.1);
        processor.process(data);
        auto levels=processor.levels();
        QCOMPARE(levels.size(),5);
        for (float v : levels) QVERIFY(v>0 && v<=1);
    }

    void independentMeters() {
        Processor reference, output;
        Effects settings;
        for (int block=0;block<24;++block) {
            if (block==6) settings.volume=.93;
            if (block==12) settings.gains[2]=4;
            if (block==18) settings.spatial=true;
            reference.configure(settings);
            output.configure(settings);
            std::array<float,1920> data{};
            for (int i=0;i<960;++i)
                data[2*i]=data[2*i+1]=float(std::sin(i*.1)*(block==8 ? 2 : .8));
            auto expected=data;
            reference.process(expected,true,true);
            const bool levels=block%4==2 || block%4==3;
            const bool island=block%4==1 || block%4==3;
            output.process(data,levels,island);
            QVERIFY(data==expected);
            QCOMPARE(output.levels()[0]>0,levels);
            QCOMPARE(output.islandLevels()[0]>0,island);
        }
        VisualMeter bass,full;
        for (int i=0;i<48000;++i) {
            const auto v=.8*std::sin(i*.008)*std::exp(-.0004*(i%16000));
            const auto hit=bass.sample(v,1.,false);
            const auto detailed=full.sample(v,1.);
            if (hit.bass!=detailed.bass || hit.impact || hit.snap)
                QFAIL("Bass-only detection must preserve onsets without drum events");
        }
    }

    void repeatPreview() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Track a,b;
        a.path=createWave(tmp.path(),2);
        b.path=tmp.filePath("last.wav");
        QVERIFY(QFile::copy(a.path,b.path));
        a.duration=b.duration=2000;
        Player player(tmp.path(),{},nullptr,&output);
        player.setOption("repeat",1);
        player.setOption("crossfade",.5);
        player.library()->replace({a,b});
        player.playRow(1);
        QTRY_COMPARE(player.currentKey(),b.key());
        QTRY_VERIFY(player.position()>100);
        QCOMPARE(player.queue()->count(),0);
        player.setOption("repeat",0);
        player.save();
        QVERIFY(Profile(tmp.path()).queue.isEmpty());
        player.next();
        QVERIFY(!player.resolving());
        player.setOption("repeat",1);
        QTRY_COMPARE_WITH_TIMEOUT(player.currentKey(),a.key(),3500);
        QCOMPARE(player.queue()->count(),1);
        QCOMPARE(player.queue()->tracks().first(),b);
    }

    void spotifyPublicLink() {
        const QString id="0123456789abcdefghijkL";
        const QString base="https://open.spotify.com/";
        for (const auto &prefix : QStringList{base+"playlist/",base+"intl-ru/playlist/",base+"embed/playlist/","spotify:playlist:"})
            QCOMPARE(SpotifyArchive::playlistId(prefix+id+"?si=discard"),id);
        for (const auto &prefix : QStringList{base+"track/",base+"collection/","https://open.spotify.com.example/playlist/",
                                              "https://open.spotify.com@elsewhere.com/playlist/"})
            QVERIFY(SpotifyArchive::playlistId(prefix+id).isEmpty());
        const QByteArray html=R"(<script id="__NEXT_DATA__" type="application/json">
          {"props":{"pageProps":{"state":{"data":{"entity":{"name":"Mix","uri":"spotify:playlist:0123456789abcdefghijkL",
            "trackList":[{"title":"Test","subtitle":"Band","duration":180000,"uri":"spotify:track:abc"},
            {"title":"Podcast","uri":"spotify:episode:b"}]}}}}}}</script>)";
        const auto result=SpotifyArchive::publicPlaylist(html,id);
        QVERIFY(result.error.isEmpty());
        QCOMPARE(result.lists.size(),1);
        QCOMPARE(result.lists.first().name,"Mix");
        QCOMPARE(result.lists.first().tracks.size(),1);
        QCOMPARE(result.lists.first().tracks.first().artist,"Band");
        QCOMPARE(result.lists.first().tracks.first().duration,180000);
        QCOMPARE(result.skipped,1);
        QCOMPARE(SpotifyArchive::publicPlaylist(html,"other").error,"unavailable");
        QCOMPARE(SpotifyArchive::publicPlaylist("no data",id).error,"unavailable");
    }

    void spotifyImport() {
        QTemporaryDir tmp;
        const auto file=tmp.filePath("Playlist1.json");
        QFile json(file);
        QVERIFY(json.open(QIODevice::WriteOnly));
        json.write(R"({"tracks":[{"artist":"Band","track":"One","uri":"spotify:track:a","duration_ms":100000}],
            "playlists":[{"name":"Mix","items":[{"episode":{}},
              {"track":{"artistName":"Band","trackName":"Two","trackUri":"spotify:track:b"}},
              {"track":{"artistName":"Band","trackName":"One","trackUri":"spotify:track:a"}},
              {"track":{"artistName":"Band","trackName":"One","trackUri":"spotify:track:a"}}]}]})");
        json.close();
        Player player(tmp.path(),{});
        player.saveList("Mix");
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        auto *job=player.spotify();
        job->load({QUrl::fromLocalFile(file)});
        QTRY_COMPARE(job->stage(),"select");
        QCOMPARE(job->selected(),2);
        QCOMPARE(job->skipped(),1);
        job->selectAll(false);
        job->toggle(0);
        job->toggle(1);
        job->start();
        QCOMPARE(job->total(),2);
        auto *first=net->pending("/search/tracks");
        QVERIFY(first);
        job->pause();
        first->complete(R"({"collection":[]})");
        QCOMPARE(job->processed(),0);
        job->start();
        auto *retry=net->pending("/search/tracks");
        QVERIFY(retry);
        retry->complete("{}",503);
        QCOMPARE(job->stage(),"search");
        QCOMPARE(job->processed(),0);
        QTRY_VERIFY(net->pending("/search/tracks"));
        auto *response=net->pending("/search/tracks");
        QVERIFY(response);
        auto track=[](int id,QString title,int ms) {
            return QVariantMap{{"id",id},{"title",title},{"user",QVariantMap{{"username","Band"}}},{"duration",ms},
                {"media",QVariantMap{{"transcodings",QVariantList{QVariantMap{
                    {"format",QVariantMap{{"protocol","hls"}}},{"url","https://api-v2.soundcloud.com/stream/a"}}}}}}};
        };
        auto reply=[](QVariantList rows){return QJsonDocument::fromVariant(QVariantMap{{"collection",rows}}).toJson();};
        auto blocked=track(5,"One",100000);
        blocked["policy"]="SNIP";
        response->complete(reply({blocked,track(8,"One (Slowed)",100000),track(9,"One",140000),track(7,"Band - ONE",100900)}));
        QTRY_VERIFY(net->pending("/search/tracks"));
        net->pending("/search/tracks")->complete(reply({track(3,"Two (Remix)",90000)}));
        QTRY_COMPARE(job->stage(),"done");
        QCOMPARE(job->selected(),2);
        QCOMPARE(job->uncertain(),1);
        QCOMPARE(job->saved().size(),2);
        const auto likesName=job->saved().first();
        QVERIFY(job->versions("Mix (2)"));
        QCOMPARE(job->stage(),"review");
        QCOMPARE(job->selected(),2);
        QCOMPARE(job->options(1).size(),3);
        QCOMPARE(job->options(1).first().toMap().value("key"),"sc:7");
        job->search(0,"a different version");
        QVERIFY(net->pending("/search/tracks"));
        net->pending("/search/tracks")->complete(reply({track(4,"Two - Band",90000)}));
        QCOMPARE(job->selected(),2);
        job->filter(true);
        QCOMPARE(job->rowCount(),1);
        job->choose(0,1);
        QCOMPARE(job->rowCount(),0);
        job->save();
        QTRY_COMPARE(job->stage(),"done");
        QCOMPARE(job->saved().size(),1);
        Profile restored(tmp.path());
        QVERIFY(restored.lists.value("Mix").isEmpty());
        const auto mix=restored.lists.value("Mix (2)");
        QCOMPARE(mix.size(),2);
        QCOMPARE(mix.at(0).id,"4");
        QCOMPARE(mix.at(1).id,"7");
        QCOMPARE(restored.lists.value(likesName).size(),1);
        QVERIFY(restored.spotifyLists.contains("Mix (2)"));
        player.saveList("Renamed","Mix (2)");
        QVERIFY(job->versions("Renamed"));
        QCOMPARE(job->uncertain(),0);
        job->reset();
        player.deleteList("Renamed");
        player.saveList("Renamed");
        QVERIFY(!job->versions("Renamed"));
    }

    void playlistsAndFavorites() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        Track a,b;
        a.path=tmp.filePath("first.wav");
        b.path=tmp.filePath("second.wav");
        a.title="One"; b.title="Two";
        a.duration=45000; b.duration=65000;
        a.art=QUrl::fromLocalFile(tmp.filePath("cover.jpg")).toString();
        player.library()->replace({a,b});
        player.toggleLike(0);
        QVERIFY(!QFile::exists(tmp.filePath("sc_likes.json")));
        QVERIFY(player.rowInfo(0).value("liked").toBool());
        player.saveList("Songs");
        player.addToList("Songs",0);
        player.addToList("Songs",1);
        player.addToList("Songs",1);
        auto summary=player.localLists().first().toMap();
        QCOMPARE(summary.value("duration").toString(),"1:50");
        QCOMPARE(summary.value("count").toInt(),2);
        QCOMPARE(summary.value("cover").toString(),a.art);
        QVERIFY(!summary.value("cloudOnly").toBool());
        player.selectSource("list","Songs");
        player.moveInList(1,0);
        QCOMPARE(player.library()->tracks().first(),b);
        player.search("Two");
        player.moveInList(0,1);
        QCOMPARE(player.library()->count(),1);
        player.search("");
        QCOMPARE(player.library()->tracks().first(),b);
        player.saveList("Renamed","Songs");
        player.save();
        Player reopened(tmp.path(),{});
        reopened.selectSource("list","Renamed");
        QCOMPARE(reopened.library()->tracks().first(),b);
        reopened.selectSource("favorites");
        QCOMPARE(reopened.library()->tracks().first(),a);
    }

    void soundCloudProxyTunnel() {
        QTcpServer proxy;
        QVERIFY(proxy.listen(QHostAddress::LocalHost,0));
        Media::setCloudProxyPort(proxy.serverPort());
        const auto restore=qScopeGuard([] { Media::setCloudProxyPort(0); });
        Mixer mixer;
        mixer.stage(QUrl("https://playback.media-streaming.soundcloud.cloud/test/playlist.m3u8"),0,10000);
        QTRY_VERIFY_WITH_TIMEOUT(proxy.hasPendingConnections() || mixer.stageFailed(),3000);
        auto *socket=proxy.nextPendingConnection();
        QVERIFY2(socket,"HLS did not reach the local HTTP proxy");
        QTRY_VERIFY(socket->canReadLine());
        const auto request=socket->readLine();
        socket->write("HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\n\r\n");
        socket->disconnectFromHost();
        QVERIFY(request.startsWith("CONNECT playback.media-streaming.soundcloud.cloud:443 "));
        QTRY_VERIFY(mixer.stageFailed());
    }

    void soundCloudReroutePendingHls() {
        QTcpServer oldProxy,newProxy;
        QVERIFY(oldProxy.listen(QHostAddress::LocalHost,0));
        QVERIFY(newProxy.listen(QHostAddress::LocalHost,0));
        const auto restore=qScopeGuard([] { Media::setCloudProxyPort(0); });
        Media::setCloudProxyPort(oldProxy.serverPort());
        Mixer mixer;
        mixer.stage(QUrl("https://cf.sndcdn.com/test.m3u8"),0,10000);
        QTRY_VERIFY_WITH_TIMEOUT(oldProxy.hasPendingConnections(),3000);
        auto *oldSocket=oldProxy.nextPendingConnection();
        QTRY_VERIFY(oldSocket->canReadLine());
        QVERIFY(oldSocket->readLine().startsWith("CONNECT cf.sndcdn.com:443 "));
        Media::setCloudProxyPort(newProxy.serverPort());
        mixer.reconnectNetwork();
        QTRY_VERIFY_WITH_TIMEOUT(newProxy.hasPendingConnections(),3000);
        auto *socket=newProxy.nextPendingConnection();
        QTRY_VERIFY(socket->canReadLine());
        QVERIFY(socket->readLine().startsWith("CONNECT cf.sndcdn.com:443 "));
        socket->write("HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\n\r\n");
        socket->disconnectFromHost();
        oldSocket->disconnectFromHost();
        QTRY_VERIFY_WITH_TIMEOUT(mixer.stageFailed(),3000);
        QVERIFY(!oldProxy.hasPendingConnections());
    }

    void soundCloudProxyRetry() {
        QTcpServer proxy,replacement;
        QVERIFY(proxy.listen(QHostAddress::LocalHost,0));
        QVERIFY(replacement.listen(QHostAddress::LocalHost,0));
        const auto restore=qScopeGuard([] { Media::setCloudProxyPort(0); });
        QList<quint16> connections;
        for (auto *server : {&proxy,&replacement}) {
          connect(server,&QTcpServer::newConnection,server,[&,server] {
            auto *socket=server->nextPendingConnection();
            connect(socket,&QTcpSocket::readyRead,socket,[&,socket] {
                if (!socket->peek(socket->bytesAvailable()).contains("\r\n\r\n")) return;
                QVERIFY(socket->readAll().startsWith("CONNECT cf.sndcdn.com:443 "));
                connections.append(socket->localPort());
                socket->write("HTTP/1.1 503 Service Unavailable\r\nContent-Length: 0\r\n\r\n");
                socket->disconnectFromHost();
            });
          });
        }

        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        player.setOption("scLocalProxyPort",proxy.serverPort());
        player.setOption("scLocalProxy",true);
        FixtureNetwork::holdHappCheck(player);
        auto track=Track::fromCloud({{"id",4},{"title","Echo"}});
        track.streamEndpoints={QUrl("https://api-v2.soundcloud.com/stream/proxied")};
        player.library()->replace({track});
        const QSignalSpy notices(&player,&Player::notice);
        player.playRow(0);
        QTRY_VERIFY_WITH_TIMEOUT(FixtureNetwork::waitingForHapp(player),5000);
        QCOMPARE(net->hits("/stream/proxied"),1);
        QVERIFY(notices.isEmpty());
        FixtureNetwork::finishHappCheck(player,replacement.serverPort());
        QTRY_COMPARE_WITH_TIMEOUT(notices.size(),1,5000);
        QCOMPARE(notices.first().first().toString(),"stream_proxy_failed");
        QCOMPARE(net->hits("/stream/proxied"),2);
        QCOMPARE(connections,QList<quint16>({proxy.serverPort(),replacement.serverPort()}));
        QVERIFY(player.online());
        FixtureNetwork::holdHappCheck(player);
        player.playRow(0);
        QTRY_VERIFY_WITH_TIMEOUT(FixtureNetwork::waitingForHapp(player),5000);
        player.toggle();
        FixtureNetwork::finishHappCheck(player,proxy.serverPort());
        QCOMPARE(player.options().value("scLocalProxyPort").toInt(),int(replacement.serverPort()));
        QCOMPARE(net->hits("/stream/proxied"),3);
        FixtureNetwork::holdHappCheck(player);
        player.playRow(0);
        QTRY_VERIFY_WITH_TIMEOUT(FixtureNetwork::waitingForHapp(player),5000);
        player.setOption("scLocalProxy",false);
        FixtureNetwork::finishHappCheck(player,proxy.serverPort());
        QVERIFY(!player.options().value("scLocalProxy").toBool());
        QCOMPARE(player.options().value("scLocalProxyPort").toInt(),int(replacement.serverPort()));
        QVERIFY(!player.resolving());
    }

    void soundCloudDirectRecovery() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        FixtureNetwork::holdHappCheck(player);
        auto track=Track::fromCloud({{"id",4},{"title","Echo"},{"duration",45000}});
        track.streamEndpoints={QUrl("https://api-v2.soundcloud.com/stream/a")};
        const QSignalSpy notices(&player,&Player::notice);
        net->delay=true;
        FixtureNetwork::interruptStream(player,track,13250);
        QCOMPARE(player.position(),13250);
        QVERIFY(player.resolving());
        QVERIFY(!FixtureNetwork::waitingForHapp(player));
        QCOMPARE(net->hits("/stream/a"),1);
        QVERIFY(notices.isEmpty());
        player.toggle();
        net->delayed.last()->complete({},503);
        QVERIFY(!player.resolving());
        QVERIFY(notices.isEmpty());
        FixtureNetwork::interruptStream(player,track,13500);
        QVERIFY(!player.resolving());
        QCOMPARE(net->hits("/stream/a"),1);
        QCOMPARE(notices.size(),1);
    }

    void soundCloudTransientFallback() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        auto track=Track::fromCloud({{"id",4},{"title","Echo"}});
        track.streamEndpoints={QUrl("https://api-v2.soundcloud.com/stream/down"),
                               QUrl("https://api-v2.soundcloud.com/stream/missing")};
        QString reason;
        cloud.resolve(track,[&](QUrl,QString error){reason=error;});
        QTRY_VERIFY(!reason.isEmpty());
        QCOMPARE(reason,"network");
        QCOMPARE(net->hits("/stream/missing"),1);
        track.streamEndpoints.append(QUrl("https://api-v2.soundcloud.com/stream/b"));
        QUrl played;
        cloud.resolve(track,[&](QUrl url,QString error){played=url; reason=error;});
        QTRY_COMPARE(played.path(),"/b");
        QVERIFY(reason.isEmpty());
    }

    void soundCloudPrimeRetry() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Player player(tmp.path(),{},nullptr,&output);
        auto *net=FixtureNetwork::attach(player);
        Track current;
        current.path=createWave(tmp.path(),8);
        current.duration=8000;
        auto next=Track::fromCloud({{"id",4},{"title","Echo"}});
        next.streamEndpoints={QUrl("https://api-v2.soundcloud.com/stream/down")};
        player.library()->replace({current,next});
        player.playRow(0);
        QTRY_COMPARE_WITH_TIMEOUT(net->hits("/stream/down"),2,4000);
        QVERIFY(player.playing());
        QCOMPARE(player.queue()->count(),1);
        player.removeQueued(0);
        QCOMPARE(player.queue()->count(),0);
    }

    void libraryCache() {
        QTemporaryDir tmp;
        {
            Player player(tmp.path(),{});
            FixtureNetwork::attach(player);
            player.selectSource("sc");
            QTRY_VERIFY(!player.fetching());
            QCOMPARE(player.library()->count(),1);
        }
        {
            Player player(tmp.path(),{});
            auto *net=FixtureNetwork::attach(player);
            net->delay=true;
            player.selectSource("sc");
            QVERIFY(player.fetching());
            QCOMPARE(player.library()->count(),1);
            QCOMPARE(player.library()->tracks().first().id,"987");
            QCOMPARE(player.library()->tracks().first().art,"https://i1.sndcdn.com/test-t500x500.jpg");
        }
        auto path=tmp.filePath("sc_likes.json");
        auto data=Profile::read(path).toVariant().toMap();
        data["account"]="92";
        QVERIFY(Profile::write(path,QJsonDocument::fromVariant(data)));
        Player other(tmp.path(),{});
        FixtureNetwork::attach(other)->delay=true;
        other.selectSource("sc");
        QCOMPARE(other.library()->count(),0);
    }

    void soundCloudSignOutKeepsBrowserProfile() {
        QTemporaryDir tmp;
        const auto browser=tmp.filePath("soundcloud-webview");
        QVERIFY(QDir().mkpath(browser));
        QFile saved(tmp.filePath("soundcloud.session"));
        QVERIFY(saved.open(QIODevice::WriteOnly));
        saved.write("fixture");
        saved.close();
        Player player(tmp.path(),{});
        FixtureNetwork::attach(player);
        QVERIFY(player.online());
        player.signOutSoundCloud();
        QVERIFY(!player.online());
        QVERIFY(!saved.exists());
        QVERIFY(QDir(browser).exists());
    }

    void artworkCache_data() {
        QTest::addColumn<QString>("host");
        QTest::newRow("original") << QStringLiteral("i1.sndcdn.com");
        QTest::newRow("mirror") << QStringLiteral("i2.sndcdn.com");
    }

    void artworkCache() {
        QFETCH(QString,host);
        QTemporaryDir tmp;
        QUrl url("https://i1.sndcdn.com/test-t500x500.jpg");
        {
            QNetworkDiskCache disk;
            disk.setCacheDirectory(tmp.filePath("artwork"));
            QNetworkCacheMetaData meta;
            auto cached=url;
            cached.setHost(host);
            meta.setUrl(cached);
            meta.setExpirationDate(QDateTime::currentDateTimeUtc().addDays(1));
            meta.setRawHeaders({{"Content-Type","image/jpeg"},{"Content-Length","5"}});
            auto *device=disk.prepare(meta);
            QVERIFY(device);
            device->write("bytes");
            disk.insert(device);
        }
        Player player(tmp.path(),{});
        int hits=0;
        auto check=[&](QByteArray data){ QCOMPARE(data,"bytes"); ++hits; };
        player.loadArtwork(url,this,check);
        player.loadArtwork(url,this,check);
        QTRY_COMPARE_WITH_TIMEOUT(hits,2,1000);
    }

    void soundCloudSharePendingStream() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        auto track=Track::fromCloud({{"id",4901},{"title","Echo"}});
        int cancelled=0,probes=0;
        bool priming=true;
        QUrl played;
        cloud.resolve(track,[&](QUrl,QString){++cancelled;},{},[&]{return priming;});
        priming=false;
        cloud.resolve(track,[&](QUrl url,QString){played=url;},
            [&](QUrl,bool,std::function<void(bool)> ready){ ++probes; ready(true); });
        QCOMPARE(net->hits("/tracks/4901"),1);
        net->delayed.first()->complete(net->response(net->requests.first()));
        QCOMPARE(net->hits("/stream/a"),1);
        track.streamEndpoints={QUrl("https://api-v2.soundcloud.com/stream/a")};
        QUrl parallel;
        cloud.resolve(track,[&](QUrl url,QString){parallel=url;});
        QCOMPARE(net->hits("/stream/a"),1);
        net->delayed.last()->complete(net->response(track.streamEndpoints.first()));
        QCOMPARE(played.path(),"/a");
        QCOMPARE(parallel,played);
        QCOMPARE(probes,1);
        QCOMPARE(cancelled,0);
        cloud.resolve(track,[&](QUrl,QString){++cancelled;});
        cloud.setSession({},{},"92","Other");
        cloud.resolve(track,[&](QUrl url,QString){played=url;});
        QCOMPARE(net->hits("/stream/a"),3);
        net->delayed.at(2)->complete({},503);
        QCOMPARE(cancelled,0);
        net->delayed.last()->complete(net->response(QUrl("https://api-v2.soundcloud.com/stream/b")));
        QCOMPARE(played.path(),"/b");
    }

    void soundCloudProtectedStreams() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Player player(tmp.path(),{},nullptr,&output);
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        const auto track=Track::fromCloud({{"id",4901},{"title","Echo"}});
        player.library()->replace({track});
        QSignalSpy unavailable(&player,&Player::trackUnavailable);
        const auto variant=[](QString protocol,QString path,bool snipped=false) {
            return QVariantMap{{"format",QVariantMap{{"protocol",protocol}}},{"snipped",snipped},
                               {"url","https://api-v2.soundcloud.com/stream/"+path}};
        };
        QVariantList variants{variant("cbc-encrypted-hls","cbc"),variant("ctr-encrypted-hls","ctr"),
                              variant("hls","preview",true)};
        const auto metadata=[&](QString policy) {
            return QJsonDocument::fromVariant(QVariantMap{{"policy",policy},{"streamable",true},
                {"media",QVariantMap{{"transcodings",variants}}}}).toJson();
        };
        player.playRow(0);
        QTRY_VERIFY(net->pending("/tracks/4901"));
        net->pending("/tracks/4901")->complete(metadata("ALLOW"));
        QTRY_COMPARE(unavailable.count(),1);
        QCOMPARE(player.failedTrackKey(),track.key());
        QVERIFY(player.failedTrackProtected());
        QCOMPARE(net->hits("/stream/cbc")+net->hits("/stream/ctr")+net->hits("/stream/preview"),0);
        player.playRow(0);
        QVERIFY(!player.failedTrackProtected());
        QTRY_VERIFY(net->pending("/tracks/4901"));
        net->pending("/tracks/4901")->complete(metadata("BLOCK"));
        QTRY_COMPARE(player.failedTrackKey(),track.key());
        QVERIFY(!player.failedTrackProtected());
        variants.append(variant("hls","a"));
        player.playRow(0);
        QTRY_VERIFY(net->pending("/tracks/4901"));
        net->pending("/tracks/4901")->complete(metadata("ALLOW"));
        QTRY_VERIFY(net->pending("/stream/a"));
        QVERIFY(!player.failedTrackProtected());
        player.toggle();
    }

    void soundCloudEarlyLikeVariants() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        bool synced=false;
        cloud.likes([&](Tracks,QString error){ QVERIFY(error.isEmpty()); synced=true; });
        auto item=QJsonDocument::fromJson(net->response(QUrl("https://api-v2.soundcloud.com/tracks/4901"))).object();
        item["id"]=4901;
        item["title"]="First";
        net->delayed.last()->complete(QJsonDocument(QJsonObject{
            {"collection",QJsonArray{QJsonObject{{"track",item}}}},{"next_href","?offset=1"}}).toJson());
        auto *second=net->pending("/users/91/likes");
        QVERIFY(second && !synced);
        const auto track=Track::fromCloud({{"id",4901},{"title","Restored"}});
        QUrl played;
        cloud.resolve(track,[&](QUrl url,QString){played=url;});
        QCOMPARE(net->hits("/tracks/4901"),0);
        auto *stream=net->pending("/stream/a");
        QVERIFY(stream);
        QCOMPARE(stream->request().priority(),QNetworkRequest::HighPriority);
        stream->complete(net->response(stream->url()));
        QCOMPARE(played.path(),"/a");
        second->complete(R"({"collection":[]})");
        QVERIFY(synced);
        cloud.reconnectProxy();
        cloud.resolve(track,[](QUrl,QString){});
        QCOMPARE(net->hits("/tracks/4901"),1);
    }

    void soundCloudShareWaveformAndPlayback() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        const auto track=Track::fromCloud({{"id",4901},{"title","Echo"}});
        QUrl played,wave;
        cloud.waveform(track,[&](QUrl url,QString){wave=url;});
        cloud.resolve(track,[&](QUrl url,QString){played=url;});
        QCOMPARE(net->hits("/tracks/4901"),1);
        auto item=QJsonDocument::fromJson(net->response(net->requests.first())).object();
        item["waveform_url"]="https://wave.sndcdn.com/f.json";
        net->delayed.first()->complete(QJsonDocument(item).toJson());
        QCOMPARE(wave.path(),"/f.json");
        QCOMPARE(net->hits("/stream/a"),1);
        net->delayed.last()->complete(net->response(net->requests.last()));
        QCOMPARE(played.path(),"/a");
    }

    void soundCloudCancelledCacheProbe() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        auto track=Track::fromCloud({{"id",4901},{"title","Echo"}});
        track.streamEndpoints={QUrl("https://api-v2.soundcloud.com/stream/a")};
        int success=0;
        auto done=[&](QUrl url,QString){ if (!url.isEmpty()) ++success; };
        auto accept=[](QUrl,bool,std::function<void(bool)> ready){ ready(true); };
        cloud.resolve(track,done,accept);
        QTRY_COMPARE(success,1);
        bool current=true;
        std::function<void(bool)> late;
        cloud.resolve(track,done,[&](QUrl,bool,std::function<void(bool)> ready){late=ready;},[&]{return current;});
        QVERIFY(late);
        current=false;
        cloud.resolve(track,done,accept);
        late(false);
        QCOMPARE(success,2);
        QCOMPARE(net->hits("/stream/a"),1);
        // A genuine rejection still gets a fresh signed address.
        cloud.resolve(track,done,[](QUrl,bool cached,std::function<void(bool)> ready){ready(!cached);});
        QTRY_COMPARE(success,3);
        QCOMPARE(net->hits("/stream/a"),2);
    }

    void soundCloudRestoredStreamVariants() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        auto track=Track::fromCloud({{"id",4901},{"title","Echo"}});
        int ready=0;
        const auto done=[&](QUrl url,QString error) {
            QVERIFY(error.isEmpty());
            QCOMPARE(url.path(),"/a");
            ++ready;
        };
        cloud.resolve(track,done);
        QTRY_COMPARE(ready,1);
        cloud.resolve(track,done);
        QTRY_COMPARE(ready,2);
        QCOMPARE(net->hits("/tracks/4901"),1);
        QCOMPARE(net->hits("/stream/a"),2);
        cloud.setSession(QString(24,'c'),QString(32,'d'),"92","Other");
        cloud.resolve(track,done);
        QTRY_COMPARE(ready,3);
        QCOMPARE(net->hits("/tracks/4901"),2);
    }

    void soundCloudHoverClick() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Player player(tmp.path(),{},nullptr,&output);
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        auto t=Track::fromCloud({{"id",4901},{"title","Echo"}});
        player.library()->replace({t});
        player.warmTrack("sc:999");
        player.warmTrack(t.key());
        player.warmTrack(t.key());
        QCOMPARE(net->hits("/tracks/999"),0);
        QCOMPARE(net->hits("/tracks/4901"),1);
        auto *metadata=net->pending("/tracks/4901");
        QVERIFY(metadata);
        metadata->complete(net->response(metadata->url()));
        auto *stream=net->pending("/stream/a");
        QVERIFY(stream);
        QVERIFY(!player.resolving() && player.currentKey().isEmpty());
        player.playRow(0);
        QCOMPARE(net->hits("/tracks/4901"),1);
        QCOMPARE(net->hits("/stream/a"),1);
        QCOMPARE(player.pendingTrackKey(),t.key());
        player.toggle();
        stream->complete(net->response(stream->url()));
        QVERIFY(!player.resolving() && player.currentKey().isEmpty());
        QCOMPARE(output.size(),0);
    }

    void streamFallback() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        auto track=Track::fromCloud({{"id",4},{"title","Echo"}});
        track.streamEndpoints={QUrl("https://api-v2.soundcloud.com/stream/a"),QUrl("https://api-v2.soundcloud.com/stream/b")};
        QList<bool> fallback;
        QUrl played;
        cloud.resolve(track,[&](QUrl url,QString error) {
            QVERIFY(error.isEmpty());
            played=url;
        },[&](QUrl url,bool more,std::function<void(bool)> ready) {
            fallback.append(more);
            ready(url.path()=="/b");
        });
        QTRY_COMPARE(played.path(),"/b");
        QCOMPARE(fallback,QList<bool>({true,false}));
        QCOMPARE(net->requests.size(),2);
        played.clear();
        cloud.resolve(track,[&](QUrl url,QString error) {
            QVERIFY(error.isEmpty());
            played=url;
        },[](QUrl,bool,std::function<void(bool)> ready){ready(true);});
        QCOMPARE(played.path(),"/b");
        QCOMPARE(net->requests.size(),2);
        net->stallFirst=true;
        played.clear();
        cloud.resolve(track,[&](QUrl url,QString error) {
            QVERIFY(error.isEmpty());
            played=url;
        });
        QTRY_COMPARE_WITH_TIMEOUT(played.path(),"/b",6500);
        QCOMPARE(net->requests.size(),4);
        net->stallFirst=false;
        track.streamEndpoints.last()=QUrl("https://api-v2.soundcloud.com/stream/missing");
        QString reason;
        cloud.resolve(track,[&](QUrl,QString error){reason=error;},
            [](QUrl,bool,std::function<void(bool)> ready){ready(false);});
        QTRY_COMPARE(reason,"decode");
    }
    void geniusCleanupAndTiming() {
        QCOMPARE(Lyrics::geniusText(R"html(<div data-lyrics-container="true">[Intro: artist]<br>
            (producer)<br>[Verse] One (two)<br>Three<br>42Embed</div>)html"),
            QStringLiteral("One (two)\nThree"));
        const auto rows=Lyrics::parse("[00:01.250] One<00:01.720> two<00:02.500>\n"
                                      "Unmatched\n[00:04.220] Three<00:05.000>");
        QCOMPARE(rows.size(),3);
        QCOMPARE(rows[0].toMap().value("text").toString(),QStringLiteral("One two"));
        QCOMPARE(rows[1].toMap().value("time").toInt(),-1);
        QCOMPARE(Lyrics::lineAt(rows,4220),2);
        qint64 finish=0;
        const auto words=Lyrics::words(rows[0].toMap(),4220,&finish);
        QCOMPARE(words.size(),2);
        QCOMPARE(words[0].first,1250);
        QCOMPARE(words[1].first,1720);
        QCOMPARE(finish,2500);
    }
    void lyricsGeniusNames() {
        auto track=Track::fromCloud({{"id",4},{"title","горьких снов (prod. tewiq)"}});
        track.artist="3umph archive";
        LyricsQuery archive(track,false);
        QCOMPARE(archive.searches.first().first,"3umph");
        QCOMPARE(archive.searches.first().second,"горьких снов");
        QVERIFY(archive.match("горьких снов (bitter dreams)","3umph")>=90);
        QCOMPARE(archive.match("горьких снов (bitter dreams)","Other"),0);
        track.artist="айшитеру";
        track.title="кости";
        LyricsQuery manual(track,true);
        QVERIFY(manual.match("кости (bones)","айшитеру (ayshiteru)")>=90);
        QCOMPARE(manual.match("кости (bones)","Other"),0);
        bool same=true;
        QVERIFY(manual.match("кости (Remix)","айшитеру",&same)<90);
        QVERIFY(!same);
        track.artist="tryavoid #backspace";
        track.title="200 банкнот (nobody1, rayx)";
        LyricsQuery credit(track,false);
        QVERIFY(credit.matchGenius("200 банкнот","tryavoid")>=90);
        QCOMPARE(credit.matchGenius("200 банкнот","Other"),0);
        track.title="200 банкнот";
        QCOMPARE(LyricsQuery(track,false).matchGenius(track.title,"Other"),0);
        track.title="счастливым";
        QVERIFY(LyricsQuery(track,false).matchGenius("счастливым (happy)","tryavoid")>=90);
        track.artist.clear();
        QVERIFY(LyricsQuery(track,true).matchGenius("счастливым (happy)","tryavoid")>0);
    }
    void lyricsPartialCache() {
        QTemporaryDir tmp;
        Lyrics lyrics;
        auto *net=FixtureNetwork::attach(lyrics);
        auto track=Track::fromCloud({{"id",4},{"title","Echo"}});
        track.artist="Band";
        QSignalSpy spy(&lyrics,&Lyrics::result);
        lyrics.fetch(track,tmp.path(),true,false,{},false,{"lrclib"});
        QTRY_COMPARE(spy.size(),2);
        const auto count=net->requests.size();
        lyrics.fetch(track,tmp.path(),true,false,{},false,{"lrclib","genius"});
        QCOMPARE(spy.size(),3);
        QCOMPARE(spy.last().first().toList().first().toMap().value("text"),"Alternate");
        QTRY_VERIFY(lyrics.sources().last().toMap().value("available").toBool());
        QCOMPARE(net->requests.size(),count+2);
        QCOMPARE(net->requests.at(count).path(),"/api/search/song");
        QCOMPARE(spy.size(),3);
        lyrics.select("genius");
        QCOMPARE(spy.last().first().toList().size(),2);
    }
    void lyricsSources() {
        QTemporaryDir tmp;
        Lyrics lyrics;
        auto *net=FixtureNetwork::attach(lyrics);
        auto track=Track::fromCloud({{"id",4},{"title","Echo"}});
        track.artist="Band";
        QSignalSpy spy(&lyrics,&Lyrics::result);
        const auto sources=Lyrics::cleanSources({"lrclib","unknown","genius","lrclib"});
        QCOMPARE(sources,QStringList({"lrclib","genius"}));
        lyrics.fetch(track,tmp.path(),true,false,{},false,sources);
        QTRY_COMPARE(spy.size(),2);
        QTRY_COMPARE(lyrics.sources().last().toMap().value("available").toBool(),true);
        QCOMPARE(spy.last().first().toList().first().toMap().value("text"),"Alternate");
        const auto count=net->requests.size();
        lyrics.select("genius");
        const auto lines=spy.last().first().toList();
        QCOMPARE(lines.size(),2);
        QCOMPARE(lines[0].toMap().value("text"),"One & two");
        QCOMPARE(lines[1].toMap().value("text"),"Three!");
        lyrics.fetch(track,tmp.path(),false,false,{},false,{"genius","lrclib"});
        QCOMPARE(spy.last().first().toList(),lines);
        QCOMPARE(net->requests.size(),count);
        lyrics.select("lrclib");
        QCOMPARE(spy.last().first().toList().first().toMap().value("text"),"Alternate");
        lyrics.fetch(track,tmp.path(),true,true,{},false,{"genius"});
        QTRY_COMPARE(spy.size(),7);
        QCOMPARE(net->requests.size(),count+2);
        net->delay=true;
        lyrics.fetch(track,tmp.path(),true,true,{},false,sources);
        lyrics.cancel();
        QCOMPARE(spy.size(),8);
        track.artist="Холод (archive)";
        track.title="Снег (Remix)";
        LyricsQuery query(track,false);
        bool timed=true;
        QVERIFY(query.match("Sneg","Kholod",&timed)>0);
        QVERIFY(!timed);
        QVERIFY(query.match("Sneg (Remix)","Holod",&timed)>0);
        QVERIFY(timed);
        QCOMPARE(query.match("Sneg","Other"),0);
    }
    void searchText() {
        QCOMPARE(SearchText::query(" ✞трек✞ (archive) #333 🎶"),"трек");
        QCOMPARE(SearchText::query("song w/ @name"),"song");
        QCOMPARE(SearchText::query("@user"),"user");
        QCOMPARE(SearchText::query("🔥"),"🔥");
        QCOMPARE(SearchText::artist("東京"),"東京");
        QCOMPARE(SearchText::artist("𓇢𓆸𝘭𝘶𝘹 𝘢𝘦𝘵𝘦𝘳𝘯𝘢 (archive)"),"𝘭𝘶𝘹 𝘢𝘦𝘵𝘦𝘳𝘯𝘢");
        auto track=Track::fromCloud({{"id",7},{"title","Artist — Track (feat. X)"},{"playback_count",7896543210LL},
            {"published_at","2024-02-29T15:00:00Z"},{"likes_count",87}});
        SearchText::clean(track);
        QCOMPARE(track.artist,"Artist");
        QCOMPARE(track.title,"Track");
        QCOMPARE(track.releaseYear,2024);
        const auto fallback=Track::fromCloud({{"id",8},{"display_date","unknown"},{"created_at","2021-08-16T12:00:00Z"}});
        QCOMPARE(fallback.releaseYear,2021);
        QCOMPARE(Track::fromMap(track.snapshot()),track);
        track.publisherArtist=true;
        track.title="Other - Song";
        SearchText::clean(track);
        QCOMPARE(track.artist,"Artist");
        QCOMPARE(track.title,"Other - Song");
    }
    void searchAndArtistPages() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        player.setOption("scTitles",QVariantMap{{"8","My title #1"}});
        player.selectSource("search");
        player.search("✞Echo✞ (archive)");
        player.refresh();
        QTRY_VERIFY(!player.fetching());
        QCOMPARE(player.library()->count(),2);
        QCOMPARE(player.recentSearches().first(),"✞Echo✞ (archive)");
        QCOMPARE(player.library()->tracks()[1].title,"My title #1");
        QCOMPARE(player.library()->first().value("trackTitle"),"Hello");
        for (auto url : net->requests) if (url.path().startsWith("/search/"))
            QCOMPARE(QUrlQuery(url).queryItemValue("q"),"Echo");
        player.loadMore();
        QTRY_COMPARE(player.library()->count(),3);
        player.openArtist(0);
        QTRY_VERIFY(!player.fetching());
        QCOMPARE(player.source(),"artist");
        QVERIFY(player.hasMore());
        player.loadMore();
        QTRY_COMPARE(player.library()->count(),2);
        net->failTracks=true;
        player.artistTab(false);
        QTRY_VERIFY(player.fetchFailed());
        net->failTracks=false;
        player.refresh();
        QTRY_COMPARE(player.library()->count(),1);
        QVERIFY(!player.fetchFailed());
        player.artistTab(true);
        QCOMPARE(player.library()->count(),2);
        QCOMPARE(net->hits("/users/42/toptracks"),2);
        QVERIFY(!player.hasMore());
        player.backFromArtist();
        QCOMPARE(player.source(),"search");
        QCOMPARE(player.artists().size(),1);
        QCOMPARE(player.library()->count(),3);
        QCOMPARE(player.query(),"✞Echo✞ (archive)");
        player.search("changed");
        QCOMPARE(player.library()->count(),0);
        net->delay=true;
        player.refresh();
        QCOMPARE(net->delayed.size(),3);
        player.search("");
        for (auto reply : net->delayed) reply->complete(net->response(reply->url()));
        QVERIFY(!player.fetching());
        QVERIFY(player.artists().isEmpty());
        QVERIFY(player.searchPlaylists().isEmpty());
        QCOMPARE(player.library()->count(),0);
        QCOMPARE(player.recentSearches().size(),1);
    }
    void playlistSearch() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        player.selectSource("search");
        player.search("Band");
        player.refresh();
        QTRY_VERIFY(!player.fetching());
        QCOMPARE(player.searchPlaylists().size(),5);
        QCOMPARE(player.searchPlaylists().at(1).toMap()["id"],"302");
        QVERIFY(player.morePlaylists());
        player.loadMorePlaylists();
        QTRY_VERIFY(!player.fetching());
        QVERIFY(!player.morePlaylists());
        QCOMPARE(player.searchPlaylists().size(),6);
        player.openSearchPlaylist(0);
        QTRY_VERIFY(!player.fetching());
        QCOMPARE(player.source(),"cloudList");
        QCOMPARE(player.searchPlaylist()["title"],"Midnight radio");
        QCOMPARE(player.library()->tracks().first().id,"81");
        QVERIFY(player.cloudLists().isEmpty());
        player.search("Blue");
        QCOMPARE(player.library()->count(),1);
        FixtureNetwork::showArtist(player);
        player.backFromArtist();
        QCOMPARE(player.searchPlaylist()["id"],"301");
        player.backFromPlaylist();
        QCOMPARE(player.query(),"Band");
        QCOMPARE(player.source(),"search");
        QCOMPARE(player.library()->tracks().first().id,"7");
        QCOMPARE(player.searchPlaylists().size(),6);
        QVERIFY(player.hasMore());
        QCOMPARE(net->hits("/search/playlists"),2);
        net->delay=true;
        player.search("only playlists");
        player.refresh();
        net->pending("/search/tracks")->complete(R"({"collection":[]})");
        net->pending("/search/users")->complete(R"({"collection":[]})");
        QVERIFY(player.fetching());
        net->pending("/search/playlists")->complete(
            "{\"collection\":[{\"id\":22,\"title\":\"Test\",\"artwork_url\":\"file:///bad\","
            "\"tracks\":[{\"artwork_url\":\"https://i1.sndcdn.com/song-large.jpg\"}]}]}");
        QTRY_VERIFY(!player.fetching());
        QCOMPARE(player.recentSearches().first(),"only playlists");
        QCOMPARE(player.searchPlaylists().first().toMap()["cover"],"https://i1.sndcdn.com/song-t500x500.jpg");
        player.search("broken response");
        player.refresh();
        net->pending("/search/playlists")->complete("{}");
        net->pending("/search/tracks")->complete(R"({"collection":[{"id":77,"title":"Still here"}]})");
        net->pending("/search/users")->complete(R"({"collection":[]})");
        QTRY_VERIFY(!player.fetching());
        QVERIFY(player.playlistsFailed());
        QVERIFY(!player.fetchFailed());
        QCOMPARE(player.library()->count(),1);
    }
    void artistSearch() {
        QVariantMap profile{{"id",42},{"username","  Listener "},{"avatar_url","file:///local.jpg"},{"followers_count",32}};
        const auto users=Cloud::mapArtists({profile,profile,QVariantMap{{"id","1/2"},{"username","bad"}},
            QVariantMap{{"urn","soundcloud:users:77"},{"username","Second"}}});
        QCOMPARE(users.size(),2);
        QCOMPARE(users.first().toMap().value("name").toString(),"Listener");
        QVERIFY(users.first().toMap().value("avatar").toString().isEmpty());
        QCOMPARE(users.last().toMap().value("id").toString(),"77");
        auto track=Track::fromCloud({{"id",142},{"user",profile},{"title","Echo"},{"tag_list","house"}});
        QCOMPARE(track.artistId,"42");
        QCOMPARE(track.uploader,"  Listener ");
        QCOMPARE(Track::fromMap(track.snapshot()),track);
        QTemporaryDir tmp;
        const auto file=tmp.filePath("recent-searches.json");
        QVERIFY(Profile::write(file,QJsonDocument::fromVariant(QStringList{" a ","A","b","c","d","e","f","g"})));
        Player player(tmp.path(),{});
        QCOMPARE(player.recentSearches().size(),6);
        player.forgetSearch("A");
        QCOMPARE(player.recentSearches().first(),"b");
        QCOMPARE(Profile::read(file).toVariant().toList().size(),5);
        player.forgetSearch();
        QVERIFY(player.recentSearches().isEmpty());
    }

    void playlistIntegrity() {
        Track a,b;
        a.id="730"; b.id="804";
        QVariantMap data{{"user_id",45},{"id",423},{"track_count",2},{"title","Set"},
            {"tracks",QVariantList{QVariantMap{{"id",730}},QVariantMap{{"id",804}}}}};
        QCOMPARE(Cloud::trackIds({a,b}),QVariantList({730LL,804LL}));
        QCOMPARE(Cloud::validateList(data,"45","423","Set",{a,b}),QString{});
        QCOMPARE(Cloud::validateList(data,"55","423","Set",{a,b}),"denied");
        QCOMPARE(Cloud::validateList(data,"45","423","Set",{b,a}),"list_changed");
        QCOMPARE(Cloud::validateList(data,"45","423","Draft",{a,b}),"list_changed");
        data["track_count"]=3;
        QCOMPARE(Cloud::validateList(data,"45","423","Set",{a,b}),"list_incomplete");
        data["track_count"]=0;
        data.remove("tracks");
        QCOMPARE(Cloud::validateList(data,"45","423","Set",{}),"list_incomplete");
        b.path="C:/Music/t.wav";
        QVERIFY(Cloud::trackIds({a,b}).isEmpty());
    }

    void playlistDraft() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        Track a,b;
        a.id="3"; a.title="Song"; b.id="4"; b.title="Track";
        player.library()->replace({a,b});
        player.saveList("Before");
        player.addToList("Before",0);
        player.enqueue(1);
        auto *ed=player.editor();
        ed->begin(false,"Before",1);
        QVERIFY(ed->dirty());
        QCOMPARE(ed->rows()->count(),2);
        ed->move(1,0);
        ed->rename("After");
        ed->discard();
        QVERIFY(!player.playlists().contains("After"));
        ed->begin(false,"Before",1);
        ed->move(1,0);
        ed->rename("After");
        ed->save();
        QVERIFY(!ed->active());
        QCOMPARE(player.playlists(),QStringList{"After"});
        Profile saved(tmp.path());
        QCOMPARE(saved.lists.value("After"),Tracks({b,a}));
        QCOMPARE(saved.queue,Tracks({b}));
        ed->begin(false,"After");
        ed->remove(0);
        ed->discard();
        player.selectSource("list","After");
        QCOMPARE(player.library()->count(),2);
        ed->begin(true,"123");
        QVERIFY(!ed->active());
    }

    void playlistDraftConflict() {
        QTemporaryDir tmp;
        const auto a=Track::fromCloud({{"id",7},{"title","One"}});
        const auto b=Track::fromCloud({{"id",8},{"title","Two"}});
        Profile saved(tmp.path());
        saved.lists["Album"]={a};
        QVERIFY(saved.save());
        Player player(tmp.path(),{});
        auto *ed=player.editor();
        ed->begin(false,"Album");
        ed->rename("Draft");
        player.library()->replace({b});
        player.addToList("Album",0);
        ed->save();
        QVERIFY(ed->active());
        QCOMPARE(ed->error(),"list_changed");
        QVERIFY(ed->dirty());
        ed->discard();
        player.save();
        QCOMPARE(Profile(tmp.path()).lists.value("Album"),Tracks({a,b}));
        ed->begin(false,"Album");
        ed->remove(0);
        player.deleteList("Album");
        ed->save();
        QCOMPARE(ed->error(),"list_changed");
        QVERIFY(player.playlists().isEmpty());
    }

    void playlistDraftKeepsMetadata() {
        QTemporaryDir tmp;
        auto a=Track::fromCloud({{"id",7},{"title","One"}});
        auto b=Track::fromCloud({{"id",8},{"title","Two"}});
        Profile saved(tmp.path());
        saved.lists["Album"]={a,b};
        QVERIFY(saved.save());
        Player player(tmp.path(),{});
        player.selectSource("list","Album");
        auto *ed=player.editor();
        ed->begin(false,"Album");
        ed->move(0,1);
        player.renameTrack(0,"Intro");
        ed->save();
        QVERIFY(!ed->active());
        a.title="Intro";
        QCOMPARE(player.library()->tracks(),Tracks({b,a}));
        QCOMPARE(Profile(tmp.path()).lists.value("Album"),Tracks({b,a}));
    }

    void playlistPlayback() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        const auto wav=createWave(tmp.path(),10);
        Tracks rows;
        for (auto title : {"one","two","three","four","manual"}) {
            Track t;
            t.path=tmp.filePath(QString(title)+".wav");
            t.title=title;
            t.duration=10000;
            QVERIFY(QFile::copy(wav,t.path));
            rows.append(t);
        }
        Profile fixture(tmp.path());
        fixture.lists["A"]=rows.mid(0,3);
        fixture.lists["B"]={rows[3],rows[4]};
        QVERIFY(fixture.save());
        {
            Player player(tmp.path(),{},nullptr,&output);
            player.start();
            player.selectSource("list","B");
            player.enqueue(1);
            player.selectSource("list","A",true);
            QTRY_COMPARE(player.currentKey(),rows[0].key());
            QCOMPARE(player.playingList(),"A");
            QCOMPARE(player.queue()->tracks(),Tracks({rows[4],rows[1],rows[2]}));
            player.moveInList(2,1);
            QCOMPARE(player.queue()->tracks(),Tracks({rows[4],rows[2],rows[1]}));
            player.selectSource("list","B");
            QCOMPARE(player.playingList(),"A");
            player.addToList("A",0);
            QCOMPARE(player.queue()->tracks(),Tracks({rows[4],rows[2],rows[1],rows[3]}));
            player.next();
            QTRY_COMPARE(player.currentKey(),rows[4].key());
            auto *ed=player.editor();
            ed->begin(false,"A");
            ed->rename("Renamed");
            ed->remove(1);
            ed->move(2,1);
            ed->save();
            QVERIFY(!ed->active());
            QCOMPARE(player.playingList(),"Renamed");
            QCOMPARE(player.listName(),"B");
            QCOMPARE(player.queue()->tracks(),Tracks({rows[3],rows[1]}));
            QCOMPARE(player.currentKey(),rows[4].key());
            QCOMPARE(Profile(tmp.path()).origin.key,"Renamed");
            player.next();
            QTRY_COMPARE(player.currentKey(),rows[3].key());
            player.selectSource("list","Renamed");
            player.removeFromList(1);
            QCOMPARE(player.currentKey(),rows[3].key());
            QCOMPARE(player.queue()->tracks(),Tracks({rows[1]}));
            player.enqueue(0);
        }
        Player restored(tmp.path(),{},nullptr,&output);
        QCOMPARE(restored.playingList(),"Renamed");
        QCOMPARE(restored.queue()->tracks(),Tracks({rows[0],rows[1]}));
        restored.deleteList("Renamed");
        QVERIFY(restored.playingList().isEmpty());
        QCOMPARE(restored.manualCount(),1);
        QCOMPARE(restored.queue()->tracks(),Tracks({rows[0]}));
    }

    void playlistPlaybackGuards() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Track a,b,c;
        a.path=createWave(tmp.path(),8);
        a.title="red 1";
        b.path=tmp.filePath("red.wav"); b.title="red 2";
        c.path=tmp.filePath("blue.wav"); c.title="blue";
        QVERIFY(QFile::copy(a.path,b.path));
        QVERIFY(QFile::copy(a.path,c.path));
        Track missing;
        missing.path=tmp.filePath("missing.wav");
        Profile fixture(tmp.path());
        fixture.lists["All"]={a,c,b};
        fixture.lists["Missing"]={missing};
        fixture.lists["Empty"]={};
        QVERIFY(fixture.save());
        Player player(tmp.path(),{},nullptr,&output);
        player.start();
        player.selectSource("list","All");
        player.search("red");
        player.playRow(0);
        QTRY_COMPARE(player.currentKey(),a.key());
        QCOMPARE(player.queue()->tracks(),Tracks({b}));
        player.search("");
        player.moveInList(1,2);
        QCOMPARE(player.queue()->tracks(),Tracks({b}));
        player.selectSource("list","Missing",true);
        QTRY_VERIFY(!player.resolving());
        QCOMPARE(player.playingList(),"All");
        QCOMPARE(player.currentKey(),a.key());
        player.selectSource("list","Empty",true);
        QCOMPARE(player.queue()->tracks(),Tracks({b}));
        player.setOption("shuffle",true);
        player.selectSource("list","All",true);
        QTRY_VERIFY(!player.resolving());
        QCOMPARE(player.queue()->count(),2);
        player.removeFromList(1);
        QCOMPARE(player.queue()->tracks(),Tracks({c}));
        player.enqueue(0);
        player.exitPlaylist();
        QCOMPARE(player.source(),"local");
        QVERIFY(player.playingList().isEmpty());
        QCOMPARE(player.currentKey(),a.key());
        QCOMPARE(player.queue()->tracks(),Tracks({a}));
        player.selectSource("list","All",true);
        player.clearQueue();
        QTest::qWait(70);
        QVERIFY(player.playingList().isEmpty());
        QCOMPARE(player.queue()->count(),0);
    }

    void accountAvatarRecovery() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        cloud.checkSession();
        QVERIFY(net->pending("/me"));
        net->pending("/me")->complete(R"({"id":91,"username":"Test"})");
        cloud.requestAccountAvatar();
        cloud.requestAccountAvatar();
        QCOMPARE(net->hits("/users/91"),1);
        QVERIFY(net->pending("/users/91"));
        net->pending("/users/91")->complete("{\"id\":91,\"username\":\"Test\",\"avatar_url\":\"https://i1.sndcdn.com/avatar-large.jpg\"}");
        QCOMPARE(cloud.accountAvatar(),"https://i1.sndcdn.com/avatar-large.jpg");
        cloud.setSession();
        QVERIFY(cloud.accountAvatar().isEmpty());
    }

    void isolatedUnauthorizedResponse() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        QSignalSpy recovery(&cloud,&Cloud::recoveryRequested);
        QString error="pending";
        cloud.likes([&](Tracks,QString err){ error=err; });
        net->delayed.first()->complete({},401);
        QCOMPARE(net->hits("/me"),1);
        net->delayed.last()->complete(R"({"id":91,"username":"Test"})");
        QCOMPARE(error,"denied");
        QCOMPARE(recovery.size(),0);
        QVERIFY(cloud.connected());
        QVERIFY(cloud.sessionState().isEmpty());
    }

    void likeCompletesDuringSessionCheck() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        player.library()->replace({Track::fromCloud({{"id",7},{"title","Echo"}})});
        player.toggleLike(0);
        auto &cloud=FixtureNetwork::session(player);
        cloud.artist("42",[](QVariant,QString){});
        net->delayed.last()->complete({},401);
        QCOMPARE(player.sessionState(),"checking");
        auto *put=net->pending("/graphql");
        QVERIFY(put);
        put->complete(net->likeSuccess(true));
        QCOMPARE(player.pendingLikes(),0);
        QVERIFY(player.isLiked("sc:7"));
        net->delayed.last()->complete({},503);
        QCOMPARE(player.sessionState(),"network");
        QCOMPARE(net->likeHits("7"),1);
        QVERIFY(player.isLiked("sc:7"));
    }

    void cloudDownloadOptions() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        QVariantMap options;
        QString error="pending";
        cloud.downloadOptions("7",[&](QVariant info,QString err){options=info.toMap();error=err;});
        net->delayed.last()->complete(net->response(net->requests.last()));
        QCOMPARE(net->requests.last().path(),QString("/tracks/7/download"));
        net->delayed.last()->complete(net->response(net->requests.last()));
        auto sniff=net->delayed.last().data();
        QVERIFY(sniff);
        QCOMPARE(sniff->url().path(),QString("/original.flac"));
        QVERIFY(sniff->request().hasRawHeader("Range"));
        sniff->complete("fLaC-test");
        QVERIFY(error.isEmpty());
        QCOMPARE(options.value("original").toBool(),true);
        QCOMPARE(options.value("high").toBool(),true);
        QCOMPARE(options.value("low").toBool(),true);
        QCOMPARE(options.value("originalExtension").toString(),QString("flac"));
    }

    void rejectPartialCloudDownload() {
        QTemporaryDir tmp;
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        const auto target=tmp.filePath("file.flac");
        QString error="pending";
        cloud.download("7",target,"original",[&](QVariant,QString err){error=err;},[](qint64,qint64){});
        net->delayed.last()->complete(net->response(net->requests.last()));
        QCOMPARE(net->hits("/original.flac"),1);
        const auto req=net->delayed.last()->request();
        QVERIFY(!req.hasRawHeader("Authorization"));
        QCOMPARE(req.attribute(QNetworkRequest::RedirectPolicyAttribute).toInt(),
                 int(QNetworkRequest::UserVerifiedRedirectPolicy));
        net->delayed.last()->complete("fLaC-test",206);
        QCOMPARE(error,"network");
        QVERIFY(!QFile::exists(target));
    }

    void simultaneousSessionRecovery() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        QSignalSpy recovery(&cloud,&Cloud::recoveryRequested);
        QStringList results;
        auto done=[&](QVariant,QString err){results.append(err);};
        const auto track=Track::fromCloud({{"id",7},{"title","Echo"}});
        cloud.setLike(track,true,done);
        cloud.artist("42",done);
        cloud.artists("x",done);
        net->delayed.at(0)->complete({},401);
        net->delayed.at(1)->complete({},401);
        QCOMPARE(net->hits("/me"),1);
        net->delayed.last()->complete({},401);
        QCOMPARE(recovery.size(),1);
        cloud.artist("43",done);
        QCOMPARE(net->hits("/users/43"),0);
        QVERIFY(!cloud.renewSession(QString(24,'c'),QString(32,'b'),"92"));
        QVERIFY(results.isEmpty());
        QVERIFY(cloud.renewSession(QString(24,'c'),QString(32,'b'),"91"));
        net->delayed.at(2)->complete({},401);
        QCOMPARE(net->hits("/me"),1);
        QCOMPARE(net->likeHits("7"),2);
        QCOMPARE(net->hits("/users/43"),1);
        QCOMPARE(net->hits("/search/users"),2);
        QCOMPARE(net->delayed.size(),8);
        for (int i=4;i<8;++i) {
            const auto req=net->delayed.at(i)->request();
            QCOMPARE(req.rawHeader("Authorization"),QByteArray("OAuth ")+QByteArray(24,'c'));
            QCOMPARE(req.attribute(QNetworkRequest::CookieLoadControlAttribute).toInt(),int(QNetworkRequest::Manual));
            const auto body=req.url().path()=="/users/43" ? QByteArray(R"({"id":43,"username":"Band"})")
                                                        : net->response(req.url());
            const bool repeated=Cloud::validLikeEndpoint(req.url());
            net->delayed.at(i)->complete(body,repeated ? 401 : 200);
        }
        QCOMPARE(results.size(),4);
        QCOMPARE(results.count("like_401"),1);
        QCOMPARE(recovery.size(),1);
        QVERIFY(cloud.connected());
    }

    void webLikeContract() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        const auto track=Track::fromCloud({{"id",7},{"title","Echo"}});
        QString result="pending";
        auto done=[&](QVariant,QString error){ result=error; };
        cloud.setLike(track,true,done);
        const auto req=net->delayed.last()->request();
        QCOMPARE(req.url().host(),"graph.soundcloud.com");
        QCOMPARE(req.url().path(),"/graphql");
        QCOMPARE(req.attribute(QNetworkRequest::CustomVerbAttribute).toByteArray(),"POST");
        QCOMPARE(req.rawHeader("Content-Type"),"application/json");
        QVERIFY(Cloud::validLikeEndpoint(req.url()));
        QCOMPARE(net->likeHits("7"),1);
        QCOMPARE(net->likeVariables.last().value("like"),QVariant(true));
        net->delayed.last()->complete({},403);
        QCOMPARE(net->requests.last().path(),"/me/track_likes/ids");
        net->delayed.last()->complete(R"({"collection":[]})");
        QCOMPARE(result,"like_web_403");
        QCOMPARE(net->requests.size(),2);
        cloud.setLike(track,true,done);
        net->delayed.last()->complete(R"({"errors":[{"extensions":{"code":"UNAUTHENTICATED"}}]})");
        QCOMPARE(net->requests.last().host(),"api-v2.soundcloud.com");
        QCOMPARE(net->requests.last().path(),"/me");
        net->delayed.last()->complete(R"({"id":91,"username":"Test"})");
        QCOMPARE(result,"like_401");
        QCOMPARE(net->requests.size(),4);
        cloud.setLike(track,false,done);
        QCOMPARE(net->requests.last().path(),"/graphql");
        QCOMPARE(net->likeVariables.last().value("like"),QVariant(false));
        net->delayed.last()->complete({},403);
        net->delayed.last()->complete(R"({"collection":[7]})");
        QCOMPARE(result,"like_web_403");
        QVERIFY(cloud.renewSession(QString(24,'d'),QString(32,'b'),"91"));
        cloud.setLike(track,false,done);
        QCOMPARE(net->requests.last(),req.url());
        net->delayed.last()->complete(net->likeSuccess(false));
        QVERIFY(result.isEmpty());
        cloud.setLike(track,true,done);
        net->delayed.last()->complete(R"({"data":{"likeTrack":{"__typename":"LikeTrackFailedError"}}})");
        net->delayed.last()->complete(R"({"collection":[]})");
        QCOMPARE(result,"unverified");
    }

    void refusedTrackLikeChecksServerBeforeRollback() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        QSignalSpy notices(&player,&Player::notice);
        const auto track=Track::fromCloud({{"id",7},{"title","Echo"}});
        player.library()->replace({track});
        player.toggleLike(0);
        net->delayed.last()->complete(R"({"errors":[{"extensions":{"code":"FORBIDDEN"}}]})");
        QCOMPARE(player.pendingLikes(),1);
        QCOMPARE(net->requests.last().path(),"/me/track_likes/ids");
        net->delayed.last()->complete(R"({"collection":[5],"next_href":"?offset=1"})");
        net->delayed.last()->complete(R"({"collection":["soundcloud:tracks:7"]})");
        QVERIFY(player.isLiked(track.key()));
        QCOMPARE(player.pendingLikes(),0);
        QCOMPARE(net->likeHits("7"),1);
        player.toggleLike(0);
        net->delayed.last()->complete({},403);
        net->delayed.last()->complete(R"({"collection":[]})");
        QVERIFY(!player.isLiked(track.key()));
        QCOMPARE(net->likeHits("7"),2);
        QVERIFY(notices.isEmpty());
        FixtureNetwork::session(player).setWriteTransport(
            [](QUrl,QByteArray,QVariantMap,QString,QString,Cloud::LikeReply reply) {
                reply(403,{},"verification_required");
                return true;
            });
        player.toggleLike(0);
        net->delayed.last()->complete({},503);
        QVERIFY(!player.isLiked(track.key()));
        QCOMPARE(player.pendingLikes(),0);
        QCOMPARE(notices.size(),1);
        QCOMPARE(notices.first().first().toString(),"like_verification");
    }

    void cancelledVerificationReleasesNextWrite() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        FixtureNetwork::attach(player);
        auto &cloud=FixtureNetwork::session(player);
        QList<Cloud::LikeReply> replies;
        cloud.setWriteTransport([&](QUrl,QByteArray,QVariantMap,QString,QString,Cloud::LikeReply reply) {
            replies.append(std::move(reply));
            return true;
        });
        const auto track=Track::fromCloud({{"id",7},{"title","Echo"}});
        player.library()->replace({track});
        QSignalSpy offered(&player,&Player::likePageAvailable);
        QSignalSpy notices(&player,&Player::notice);
        player.toggleLike(0);
        QString followError;
        cloud.follow("12",true,[&](QVariant,QString error) { followError=error; });
        QCOMPARE(replies.size(),1);
        replies.takeFirst()(403,{},"verification_cancelled");
        QCOMPARE(player.pendingLikes(),0);
        QVERIFY(!player.isLiked(track.key()));
        QCOMPARE(notices.size(),1);
        QCOMPARE(notices.first().first().toString(),"verification_cancelled");
        QVERIFY(offered.isEmpty());
        QCOMPARE(replies.size(),1);
        replies.takeFirst()(403,{},"verification_required");
        QCOMPARE(followError,"verification_required");
        QVERIFY(replies.isEmpty());
    }

    void likeRefusalKeepsOriginalTrack() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        QSignalSpy offered(&player,&Player::likePageAvailable);
        auto t=Track::fromCloud({{"id",7},{"title","Echo"},{"permalink_url","https://soundcloud.com/band/echo"}});
        player.library()->replace({t});
        player.toggleLike(0);
        player.library()->replace({Track::fromCloud({{"id",8},{"title","Different"}})});
        net->delayed.last()->complete({},403);
        net->delayed.last()->complete(R"({"collection":[]})");
        QCOMPARE(offered.size(),1);
        QCOMPARE(offered.first().first().toString(),"https://soundcloud.com/band/echo");
        QVERIFY(!player.isLiked("sc:7"));
        QCOMPARE(player.pendingLikes(),0);
        player.toggleLike(0);
        net->delayed.last()->complete({},403);
        net->delayed.last()->complete(R"({"collection":[]})");
        QCOMPARE(offered.size(),1);
        player.refreshLikes();
        net->delayed.last()->complete(R"({"collection":[{"track":{"id":7,"title":"Echo"}}]})");
        QVERIFY(player.isLiked("sc:7"));
        QCOMPARE(net->likeHits("7"),1);
    }

    void soundCloudLimitAndBadReply() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        QString error="pending";
        auto done=[&](QVariant,QString err){error=err;};
        cloud.follow("42",true,done);
        net->delayed.last()->complete({},403);
        QCOMPARE(error,"denied");
        cloud.follow("43",true,done);
        QCOMPARE(net->delayed.size(),2);
        net->delayed.last()->complete("<html>login</html>");
        QCOMPARE(error,"unverified");
        cloud.follow("44",true,done);
        net->delayed.last()->complete({},204);
        QVERIFY(error.isEmpty());
        cloud.follow("45",true,done);
        net->delayed.last()->complete({},429,"120");
        QCOMPARE(error,"limited");
        QVERIFY(cloud.writeDelay()>110000);
        cloud.follow("46",false,done);
        QCOMPARE(net->hits("/me/followings/46"),0);
        cloud.artist("42",done);
        QCOMPARE(net->hits("/users/42"),1);
        net->delayed.last()->complete(net->response(net->requests.last()));
        QVERIFY(error.isEmpty());
    }

    void optimisticLikesAndRefresh() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        player.selectSource("sc");
        player.selectSource("search");
        const auto t=Track::fromCloud({{"id",7},{"title","Echo"}});
        player.library()->replace({t});
        player.toggleLike(0);
        QVERIFY(player.isLiked(t.key()));
        QCOMPARE(player.pendingLikes(),1);
        auto *put=net->pending("/graphql");
        QVERIFY(put);
        put->complete(net->likeSuccess(true));
        QCOMPARE(player.pendingLikes(),0);
        auto *get=net->pending("/users/91/likes");
        QVERIFY(get);
        get->complete(net->response(get->url()));
        QCOMPARE(player.source(),"search");
        QVERIFY(player.isLiked("sc:987"));
        QVERIFY(player.isLiked(t.key()));
        player.selectSource("sc");
        QCOMPARE(player.library()->count(),2);
        QCOMPARE(net->hits("/users/91/likes"),1);
        player.refresh();
        player.toggleLike(1);
        QVERIFY(!player.isLiked("sc:987"));
        net->delayed.last()->complete({},403);
        net->delayed.last()->complete(R"({"collection":[987]})");
        QCOMPARE(player.library()->count(),2);
        QCOMPARE(player.library()->tracks().at(1).id,"987");
        player.toggleLike(1);
        net->delayed.last()->complete(net->likeSuccess(false));
        get=net->pending("/users/91/likes");
        QVERIFY(get);
        get->complete(net->response(get->url()));
        QVERIFY(!player.isLiked("sc:987"));
        QCOMPARE(player.library()->count(),0);
    }

    void lastLikeWins() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        player.library()->replace({Track::fromCloud({{"id",7},{"title","Echo"}})});
        player.toggleLike(0);
        player.toggleLike(0);
        QVERIFY(!player.isLiked("sc:7"));
        QCOMPARE(net->likeHits("7"),1);
        net->delayed.last()->complete(net->likeSuccess(true));
        QTRY_COMPARE(net->likeHits("7"),2);
        QCOMPARE(net->likeVariables.last().value("like"),QVariant(false));
        net->delayed.last()->complete(net->likeSuccess(false));
        QCOMPARE(player.pendingLikes(),0);
        QVERIFY(!player.isLiked("sc:7"));
        player.toggleLike(0);
        player.toggleLike(0);
        player.toggleLike(0);
        net->delayed.last()->complete(net->likeSuccess(true));
        QCOMPARE(net->likeHits("7"),3);
        QCOMPARE(player.pendingLikes(),0);
        QVERIFY(player.isLiked("sc:7"));
    }

    void offlineLikesSurviveRestart() {
        QTemporaryDir tmp;
        {
            Player player(tmp.path(),{});
            auto *net=FixtureNetwork::attach(player);
            net->delay=true;
            player.selectSource("sc");
            net->delayed.last()->complete(net->response(net->requests.last()));
            player.toggleLike(0);
            net->delayed.last()->complete({},503);
            QCOMPARE(player.pendingLikes(),1);
            QVERIFY(!player.isLiked("sc:987"));
        }
        Player restored(tmp.path(),{});
        auto *net=FixtureNetwork::attach(restored);
        net->delay=true;
        QCOMPARE(restored.pendingLikes(),1);
        restored.selectSource("sc");
        net->delayed.last()->complete(net->response(net->requests.last()));
        QCOMPARE(net->likeHits("987"),1);
        QCOMPARE(restored.library()->count(),0);
        auto *reply=net->delayed.last().data();
        restored.signOutSoundCloud();
        reply->complete(net->likeSuccess(false));
        QCOMPARE(restored.pendingLikes(),0);
        QVERIFY(!QFile::exists(tmp.filePath("sc_likes.json")));
    }

    void expiredSessionKeepsLibrary() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        player.selectSource("sc");
        net->delayed.last()->complete(net->response(net->requests.last()));
        player.refresh();
        net->delayed.last()->complete({},401);
        QCOMPARE(net->hits("/me"),1);
        net->delayed.last()->complete({},401);
        QCOMPARE(player.sessionState(),"expired");
        QVERIFY(player.online());
        QCOMPARE(player.source(),"sc");
        QCOMPARE(player.library()->count(),1);
        player.toggleLike(0);
        QCOMPARE(player.pendingLikes(),1);
        QCOMPARE(net->likeHits("987"),0);
        QVERIFY(FixtureNetwork::session(player).renewSession(QString(24,'c'),QString(32,'b'),"91"));
        QTRY_COMPARE(net->likeHits("987"),1);
        net->pending("/graphql")->complete(net->likeSuccess(false));
        QCOMPARE(player.pendingLikes(),0);
    }

    void followWhileChangingPage() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        FixtureNetwork::showArtist(player);
        auto *check=net->pending("/users/91/followings");
        QVERIFY(check);
        check->complete(R"({"collection":[]})");
        player.toggleFollow();
        player.backFromArtist();
        FixtureNetwork::showArtist(player);
        QVERIFY(player.artist().value("followBusy").toBool());
        QCOMPARE(net->hits("/users/91/followings"),1);
        auto *follow=net->pending("/me/followings/42");
        QVERIFY(follow);
        follow->complete({},204);
        for (auto r : net->delayed)
            if (r->url().path()=="/users/42") r->complete(net->response(r->url()));
        QVERIFY(player.artist().value("following").toBool());
        QCOMPARE(player.artist().value("followers").toInt(),11);
        QVERIFY(!player.artist().value("followBusy").toBool());
    }

    void streamRouteAndInvalidData() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        auto track=Track::fromCloud({{"id",4},{"title","Echo"}});
        QString reason="pending";
        auto done=[&](QUrl,QString error){reason=error;};
        cloud.resolve(track,done);
        net->delayed.last()->complete("{}");
        QCOMPARE(reason,"network");
        reason="pending";
        track.streamEndpoints={QUrl("https://api-v2.soundcloud.com/stream/a")};
        cloud.resolve(track,done);
        cloud.reconnectProxy();
        net->delayed.last()->complete(net->response(net->requests.last()));
        QCOMPARE(reason,"pending");
        QCOMPARE(net->hits("/stream/a"),2);
        net->delayed.last()->complete("{}");
        QCOMPARE(reason,"network");
    }

    void soundCloudLikePages() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        Tracks likes;
        QString error="pending";
        cloud.likes([&](Tracks tracks,QString err) { likes=tracks; error=err; });
        net->delayed.last()->complete(R"({"collection":[{"track":{"id":7,"title":"First","duration":-50}},
            {"playlist":{"id":15,"title":"Set"}}],"next_href":"?offset=2&client_id=outdated"})");
        QCOMPARE(error,"pending");
        QCOMPARE(net->hits("/users/91/likes"),2);
        QCOMPARE(QUrlQuery(net->requests.last()).queryItemValue("offset"),"2");
        net->delayed.last()->complete(R"({"collection":[{"track":{"id":7,"title":"Duplicate"}},
            {"track":{"id":8,"title":"Second","duration":90000000}}],"next_href":null})");
        QVERIFY(error.isEmpty());
        QCOMPARE(likes.size(),2);
        QCOMPARE(likes.first().title,"First");
        QCOMPARE(likes.first().duration,0);
        QCOMPARE(likes.last().id,"8");
        QCOMPARE(likes.last().duration,86400000);
    }

    void soundCloudRejectsBrokenPages() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        QString error;
        auto receive=[&](Tracks tracks,QString err) { QVERIFY(tracks.isEmpty()); error=err; };
        for (const auto *body : {R"({"collection":null})",R"({"collection":[{}]})",
                 R"({"collection":[],"next_href":42})",R"({"collection":[],"next_href":"/users/92/likes"})",
                 "{\"collection\":[],\"next_href\":\"https://example.org/users/91/likes\"}"}) {
            error.clear();
            cloud.likes(receive);
            net->delayed.last()->complete(body);
            QCOMPARE(error,"network");
        }
        error.clear();
        const auto before=net->requests.size();
        cloud.likes(receive);
        net->delayed.last()->complete(R"({"collection":[{"track":{"id":7,"title":"Partial"}}],"next_href":"?offset=1"})");
        net->delayed.last()->complete(R"({"collection":[],"next_href":"?limit=200&client_id=other"})");
        QCOMPARE(net->requests.size(),before+2);
        QCOMPARE(error,"network");

        error="pending";
        cloud.likes(receive);
        for (int page=1;page<=100;++page) {
            QCOMPARE(error,"pending");
            const auto body=QStringLiteral(R"({"collection":[],"next_href":"?offset=%1"})").arg(page);
            net->delayed.last()->complete(body.toUtf8());
        }
        QCOMPARE(error,"network");

        error.clear();
        cloud.search("abc",0,[&](Tracks rows,int next,QString err) { QCOMPARE(next,-1); receive(rows,err); });
        net->delayed.last()->complete(R"({"collection":{}})");
        QCOMPARE(error,"network");
        error="pending";
        cloud.artists("abc",[&](QVariant rows,QString err) { QCOMPARE(rows.toList().size(),1); error=err; });
        net->delayed.last()->complete(R"({"collection":[{"id":32,"username":"Band"}],"next_href":"?offset=1"})");
        QVERIFY(error.isEmpty());
    }

    void soundCloudFollowingPages() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        QVariant following;
        QString error;
        auto receive=[&](QVariant value,QString err) { following=value; error=err; };
        cloud.checkFollowing("45",receive);
        net->delayed.last()->complete(R"({"collection":[{"id":3}],"next_href":"/users/91/followings?offset=1"})");
        QCOMPARE(net->hits("/users/91/followings"),2);
        net->delayed.last()->complete(R"({"collection":[{"urn":"soundcloud:users:45"}]})");
        QVERIFY(error.isEmpty());
        QCOMPARE(following,QVariant(true));
        cloud.checkFollowing("45",receive);
        net->delayed.last()->complete(R"({"collection":[],"next_href":{}})");
        QCOMPARE(error,"network");
        QVERIFY(!following.isValid());
        cloud.checkFollowing("45",receive);
        net->delayed.last()->complete(R"({"collection":[],"next_href":null})");
        QVERIFY(error.isEmpty());
        QCOMPARE(following,QVariant(false));
    }

    void soundCloudPlaylistSnapshot() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        QString error;
        QVariantList lists;
        cloud.playlists([&](QVariant rows,QString err) { lists=rows.toList(); error=err; });
        net->delayed.last()->complete(R"({"collection":[{"id":40,"user_id":91,"title":"Mine"}]})");
        QCOMPARE(net->hits("/users/91/playlist_likes"),1);
        net->delayed.last()->complete({},503);
        QCOMPARE(net->hits("/users/91/likes"),1);
        net->delayed.last()->complete({},503);
        QCOMPARE(error,"liked_failed");
        QCOMPARE(lists.size(),1);
        QVERIFY(lists.first().toMap().value("own").toBool());

        auto edit=[&](QVariantMap,Tracks rows,QString err) { QVERIFY(rows.isEmpty()); error=err; };
        cloud.editList("40",edit);
        net->delayed.last()->complete(R"({"id":40,"user_id":92,"title":"Other","track_count":1,"tracks":[{"id":8}]})");
        QCOMPARE(error,"denied");
        cloud.editList("40",edit);
        net->delayed.last()->complete(R"({"id":40,"user_id":91,"title":"Mine","track_count":2,"tracks":[{"id":8}]})");
        QCOMPARE(error,"list_incomplete");
        QCOMPARE(net->hits("/tracks"),0);
    }

    void playlistLikesAndPartialRefresh() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        QTRY_VERIFY(player.listsStatus().isEmpty());
        net->delay=true;
        player.loadPlaylists();
        net->delayed.last()->complete(R"({"collection":[{"id":40,"user_id":91,"title":"Mine"}]})");
        net->delayed.last()->complete({},404);
        net->delayed.last()->complete(R"({"collection":[{"track":{"id":7,"title":"Song"}},{"playlist":null},
            {"playlist":{"id":55,"user_id":42,"title":"Set","is_album":true}}]})");
        QCOMPARE(player.cloudLists().size(),2);
        QVERIFY(player.cloudLists().last().toMap().value("album").toBool());
        player.loadPlaylists();
        net->delayed.last()->complete(R"({"collection":[{"id":40,"user_id":91,"title":"Updated"}]})");
        net->delayed.last()->complete({},503);
        net->delayed.last()->complete({},503);
        QCOMPARE(player.cloudLists().size(),2);
        QCOMPARE(player.cloudLists().first().toMap().value("title"),"Updated");
        QCOMPARE(player.listsStatus(),"liked_failed");
        player.loadPlaylists();
        net->delayed.last()->complete(R"({"collection":[{"id":40,"user_id":91,"title":"Updated"}]})");
        net->delayed.last()->complete(R"({"collection":[{"playlist":{"id":55,"title":"Set","user_id":42}}]})");
        player.togglePlaylistLike("40");
        QCOMPARE(net->hits("/users/91/playlist_likes/40"),0);
        player.selectSource("cloudList","55");
        net->delayed.last()->complete(R"({"id":55,"track_count":0,"tracks":[]})");
        player.togglePlaylistLike("55");
        player.togglePlaylistLike("55");
        QCOMPARE(net->hits("/users/91/playlist_likes/55"),1);
        net->delayed.last()->complete("null");
        QCOMPARE(player.cloudLists().size(),2);
        net->delayed.last()->complete(R"({"collection":[]})");
        QCOMPARE(player.cloudLists().size(),1);
        QCOMPARE(player.openedPlaylist().value("title"),"Set");
        player.togglePlaylistLike("55");
        net->delayed.last()->complete({},204);
        net->delayed.last()->complete(R"({"collection":[12],"next_href":"?offset=1"})");
        net->delayed.last()->complete(R"({"collection":["soundcloud:playlists:55"]})");
        QCOMPARE(player.cloudLists().size(),2);
        QVERIFY(player.pendingPlaylistLikes().isEmpty());
        player.togglePlaylistLike("55");
        net->delayed.last()->complete({},403);
        QCOMPARE(player.cloudLists().size(),2);
        QVERIFY(player.pendingPlaylistLikes().isEmpty());
    }

    void deletedPlaylistStaysGoneDuringRefresh() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        QTRY_VERIFY(player.listsStatus().isEmpty());
        net->delay=true;
        const QByteArray set=R"({"id":40,"user_id":91,"title":"Mine","track_count":0,"tracks":[]})";
        const auto stale=R"({"collection":[)"+set+"]}";
        player.loadPlaylists();
        net->delayed.last()->complete(stale);
        net->delayed.last()->complete(R"({"collection":[]})");
        QCOMPARE(player.cloudLists().size(),1);
        auto *editor=player.editor();
        editor->begin(true,"40");
        net->delayed.last()->complete(set);
        QVERIFY(editor->active() && !editor->busy());
        editor->erase();
        net->delayed.last()->complete(set);
        QCOMPARE(net->delayed.last()->request().attribute(QNetworkRequest::CustomVerbAttribute).toByteArray(),"DELETE");
        net->delayed.last()->complete({},204);
        QVERIFY(!editor->active());
        QVERIFY(player.cloudLists().isEmpty());
        net->delayed.last()->complete(stale);
        net->delayed.last()->complete(R"({"collection":[]})");
        QVERIFY(player.cloudLists().isEmpty());
    }

    void serializedSoundCloudWrites() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        QList<Cloud::LikeReply> replies;
        QStringList requests;
        cloud.setWriteTransport([&](QUrl url,QByteArray method,QVariantMap,QString,QString,Cloud::LikeReply reply) {
            requests.append(QString::fromLatin1(method)+" "+url.path());
            replies.append(reply);
            return true;
        });
        QStringList errors;
        auto done=[&](QVariant,QString err){errors.append(err);};
        Track track; track.id="7";
        cloud.setLike(track,true,done);
        cloud.follow("42",true,done);
        cloud.follow("43",false,done);
        QCOMPARE(requests,QStringList{"POST /graphql"});
        replies.takeFirst()(200,{},net->likeSuccess(true));
        QCOMPARE(requests.last(),"POST /me/followings/42");
        replies.takeFirst()(429,"45",{});
        QCOMPARE(errors,QStringList({"","limited","limited"}));
        QCOMPARE(requests.size(),2);
        cloud.setSession("token","client","91");
        cloud.follow("44",true,done);
        cloud.follow("45",true,done);
        cloud.setSession("other","client","92");
        cloud.follow("46",true,done);
        cloud.follow("47",true,done);
        replies.takeFirst()(200,{},"true");
        QCOMPARE(requests.last(),"POST /me/followings/46");
        replies.takeFirst()(204,{},{});
        QCOMPARE(requests.last(),"POST /me/followings/47");
        replies.takeFirst()(204,{},{});
        QVERIFY(!requests.contains("POST /me/followings/45"));
        QCOMPARE(errors.size(),5);
    }

    void soundCloudPlaylistHydration() {
        Cloud cloud;
        auto *net=FixtureNetwork::attach(cloud);
        net->delay=true;
        Tracks tracks;
        QString error="pending";
        cloud.playlistTracks("40",[&](Tracks rows,QString err) { tracks=rows; error=err; });
        net->delayed.last()->complete(R"({"id":40,"track_count":4,"tracks":[{"id":8},{"id":9},{"id":10},{"id":8}]})");
        QCOMPARE(net->hits("/playlists/40/tracks"),0);
        QCOMPARE(net->hits("/tracks"),1);
        const auto batch=R"({"collection":[{"id":10,"title":"Third"},{"id":8,"title":"First"}]})";
        net->delayed.last()->complete(batch);
        QVERIFY(error.isEmpty());
        QCOMPARE(tracks.size(),3);
        QCOMPARE(tracks.at(0).id,"8");
        QCOMPARE(tracks.at(1).id,"10");
        QCOMPARE(tracks.at(2).id,"8");

        cloud.playlistTracks("40",[&](Tracks rows,QString err) { tracks=rows; error=err; });
        net->delayed.last()->complete(R"({"id":40,"track_count":2,"tracks":[{"id":10,"title":"Available"}]})");
        net->delayed.last()->complete({},404);
        QVERIFY(error.isEmpty());
        QCOMPARE(tracks.size(),1);
        QCOMPARE(tracks.first().id,"10");

        cloud.editList("40",[&](QVariantMap,Tracks rows,QString err) { tracks=rows; error=err; });
        net->delayed.last()->complete(R"({"id":40,"user_id":91,"title":"Mine","track_count":4,
                                         "tracks":[{"id":8},{"id":9},{"id":10},{"id":8}]})");
        net->delayed.last()->complete(batch);
        QCOMPARE(error,"list_incomplete");
        QVERIFY(tracks.isEmpty());
    }

    void pagesWithRepeatedTracks() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        player.selectSource("search");
        player.search("Band");
        player.refresh();
        QTRY_VERIFY(!player.fetching());
        QCOMPARE(player.library()->count(),2);
        net->delay=true;
        player.loadMore();
        auto *page=net->pending("/search/tracks");
        QVERIFY(page);
        page->complete(R"({"collection":[{"id":7,"title":"Duplicate"}],"total_results":4})");
        QCOMPARE(player.library()->count(),2);
        QVERIFY(player.hasMore());
        player.loadMore();
        page=net->pending("/search/tracks");
        QVERIFY(page);
        QCOMPARE(QUrlQuery(page->url()).queryItemValue("offset"),"3");
        page->complete(R"({"collection":[{"id":9,"title":"Last"}],"total_results":4})");
        QCOMPARE(player.library()->count(),3);
        QVERIFY(!player.hasMore());
        net->delay=false;
        player.openArtist(0);
        QTRY_VERIFY(!player.fetching());
        net->delay=true;
        player.loadMore();
        page=net->pending("/users/42/toptracks");
        QVERIFY(page);
        page->complete(R"({"collection":[{"id":7,"title":"Duplicate"}],"next_href":"?offset=2"})");
        QCOMPARE(player.library()->count(),1);
        QVERIFY(player.hasMore());
        player.loadMore();
        page=net->pending("/users/42/toptracks");
        QVERIFY(page);
        page->complete(R"({"collection":[{"id":10,"title":"Last"}]})");
        QCOMPARE(player.library()->count(),2);
        QVERIFY(!player.hasMore());
    }

    void searchPage() {
        Track a,b,c;
        a.id="10"; b.id="11"; c.id="12";
        const auto page=unseenTracks({a},{a,b,b,c,Track{}});
        QCOMPARE(page,Tracks({b,c}));
        TrackModel m;
        m.append(a);
        auto first=QPersistentModelIndex(m.index(0));
        m.extend(page);
        QCOMPARE(m.count(),3);
        QVERIFY(first.isValid());
        QCOMPARE(m.tracks().at(2),c);
        QVariantMap data{{"collection",QVariantList{1,2}},{"total_results",6}};
        QCOMPARE(Cloud::nextOffset(data,2),4);
        QCOMPARE(Cloud::nextOffset(data,4),-1);
        data["next_href"]="";
        QCOMPARE(Cloud::nextOffset(data,2),-1);
        QCOMPARE(Cloud::nextOffset({},0),-1);
    }

    void feedPagesAndRecovery() {
        QTemporaryDir tmp;
        Player player(tmp.path(),{});
        auto *net=FixtureNetwork::attach(player);
        auto *feed=player.feed();
        net->delay=true;
        feed->refresh();
        feed->refresh();
        QCOMPARE(net->hits("/stream"),1);
        QVERIFY(feed->loading());
        auto *reply=net->pending("/stream");
        QVERIFY(reply);
        reply->complete(net->response(reply->url()));
        QCOMPARE(feed->rowCount(),5);
        QVERIFY(feed->hasMore());
        const auto roles=feed->roleNames();
        QCOMPARE(feed->index(1).data(roles.key("actor")).toString(),"3umph");
        QCOMPARE(feed->index(1).data(roles.key("song")).toMap().value("artist").toString(),"studio");
        QCOMPARE(feed->index(4).data(roles.key("song")).toMap().value("id").toString(),"49");
        feed->loadMore();
        feed->loadMore();
        QCOMPARE(net->hits("/stream"),2);
        QVERIFY(net->pending("/stream"));
        net->pending("/stream")->complete({},503);
        QCOMPARE(feed->error(),"network");
        QCOMPARE(feed->rowCount(),5);
        feed->loadMore();
        QCOMPARE(net->hits("/stream"),2);
        feed->retry();
        reply=net->pending("/stream");
        QVERIFY(reply);
        QCOMPARE(QUrlQuery(reply->url()).queryItemValue("cursor"),"more");
        feed->setFilter(FeedModel::ShortTracks);
        QSignalSpy appended(feed,&QAbstractItemModel::rowsInserted);
        reply->complete(net->response(reply->url()));
        QCOMPARE(appended.count(),1);
        QCOMPARE(feed->rowCount(),2);
        QVERIFY(!feed->hasMore() && feed->error().isEmpty());
        feed->setFilter(FeedModel::All);
        QCOMPARE(feed->rowCount(),6);
        feed->refresh();
        QVERIFY(net->pending("/stream"));
        net->pending("/stream")->complete("{\"collection\":[],\"next_href\":\"https://example.org/stream\"}");
        QCOMPARE(feed->error(),"feed_format");
        QCOMPARE(feed->rowCount(),6);
        feed->retry();
        reply=net->pending("/stream");
        QVERIFY(reply);
        FixtureNetwork::detach(player);
        reply->complete(net->response(reply->url()));
        QCOMPARE(feed->rowCount(),0);
        QVERIFY(!feed->hasMore() && !feed->loading() && feed->error().isEmpty());
    }

    void feedActionsUseFilteredRows() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Player player(tmp.path(),{},nullptr,&output);
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        const auto single=Track::fromCloud({{"id",71},{"title","Single"},{"duration",60000}});
        const auto mix=Track::fromCloud({{"id",72},{"title","Mix"},{"duration",960000}});
        player.library()->replace({single});
        auto *feed=player.feed();
        feed->refresh();
        QVERIFY(net->pending("/stream"));
        net->pending("/stream")->complete(R"({"collection":[
            {"type":"track","track":{"id":71,"title":"Single","duration":60000}},
            {"type":"track-repost","user":{"username":"Label"},"track":{"id":72,"title":"Mix","duration":960000}}
        ]})");
        feed->setFilter(FeedModel::Mixes);
        feed->enqueue(-1);
        feed->enqueue(1);
        QCOMPARE(player.manualCount(),0);
        feed->enqueue(0);
        QCOMPARE(player.manualCount(),1);
        QCOMPARE(player.queue()->tracks(),Tracks{mix});
        feed->play(0);
        QCOMPARE(player.pendingTrackKey(),mix.key());
        QCOMPARE(player.library()->tracks(),Tracks{single});
        player.toggle();
        FixtureNetwork::detach(player);
        QCOMPARE(feed->rowCount(),0);
        feed->play(0);
        QVERIFY(!player.resolving());
    }

    void stationSupersedesPendingDecoder() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Profile saved(tmp.path());
        saved.current=Track::fromCloud({{"id",71},{"title","Seed"},{"duration",60000}});
        saved.allowStation=true;
        saved.queueLocal=false;
        QVERIFY(saved.save());
        Player player(tmp.path(),{},nullptr,&output);
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        Track local;
        local.path=createWave(tmp.path(),3);
        player.library()->replace({local});
        player.playRow(0);
        QCOMPARE(player.pendingTrackKey(),local.key());
        player.next();
        const QString path="/stations/soundcloud:track-stations:71/tracks";
        QVERIFY(net->pending(path));
        QTest::qWait(250);
        QVERIFY(!player.playing());
        QCOMPARE(output.size(),0);
        QVERIFY(player.pendingTrackKey().isEmpty());
        player.next();
        QCOMPARE(net->hits(path),1);
        player.toggle();
        net->pending(path)->complete(R"({"collection":[{"id":72,"title":"Late"}]})");
        QVERIFY(!player.resolving());
        QCOMPARE(player.currentKey(),saved.current.key());
        QCOMPARE(net->hits("/tracks/72"),0);
    }

    void stationOnCurrent() {
        QTemporaryDir tmp;
        Profile saved(tmp.path());
        saved.current.id="71";
        saved.current.title="Seed";
        saved.current.duration=60000;
        saved.position=17000;
        saved.queueLocal=false;
        QVERIFY(saved.save());
        Player player(tmp.path(),{});
        FixtureNetwork::attach(player);
        player.selectSource("sc");
        QTRY_VERIFY(!player.fetching());
        QVERIFY(player.pinCurrent());
        player.toggleLike(-1);
        QTRY_VERIFY(!player.pinCurrent());
        player.search("absent");
        QCOMPARE(player.library()->count(),0);
        QVERIFY(!player.pinCurrent());
        player.enqueue(-1);
        player.station(-1);
        QTRY_COMPARE(player.source(),"station");
        QCOMPARE(player.position(),17000);
        QCOMPARE(player.library()->count(),2);
        QCOMPARE(player.manualCount(),1);
        QCOMPARE(player.queue()->count(),2);
        QCOMPARE(player.queue()->tracks().last().id,"72");
        player.exitPlaylist();
        QCOMPARE(player.source(),"sc");
        QCOMPARE(player.queue()->count(),1);
        QCOMPARE(player.position(),17000);
    }

    void importRespectsNewerPlayback() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        const auto incoming=createWave(tmp.path(),5);
        Track chosen;
        chosen.path=tmp.filePath("chosen.wav");
        QVERIFY(QFile::copy(incoming,chosen.path));
        Player player(tmp.path(),{},nullptr,&output);
        player.addPaths({incoming},true);
        QVERIFY(player.scanning());
        player.library()->replace({chosen});
        player.playRow(0);
        QTRY_VERIFY(!player.scanning() && !player.resolving());
        QCOMPARE(player.library()->count(),1);
        QCOMPARE(player.library()->tracks().first().path,incoming);
        QCOMPARE(player.currentKey(),chosen.key());
    }

    void importWithMissingFolder() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Player player(tmp.path(),{},nullptr,&output);
        player.setOption("musicFolder",tmp.filePath("disconnected"));
        QSignalSpy notices(&player,&Player::notice);
        const auto incoming=createWave(tmp.path(),5);
        player.addPaths({incoming},true);
        QTRY_VERIFY(!player.scanning() && !player.resolving());
        QCOMPARE(notices.size(),1);
        QCOMPARE(notices.first().first().toString(),"folder");
        QCOMPARE(player.library()->count(),1);
        QCOMPARE(player.track().value("path").toString(),incoming);
    }

    void pinOnEmptySourceChange() {
        QTemporaryDir tmp;
        Profile saved(tmp.path());
        saved.current.path=tmp.filePath("missing.wav");
        QVERIFY(saved.save());
        Player player(tmp.path(),{});
        player.selectSource("history");
        QVERIFY(!player.pinCurrent());
        QSignalSpy pin(&player,&Player::pinChanged);
        player.selectSource("local");
        QVERIFY(player.pinCurrent());
        QVERIFY(!pin.isEmpty());
    }

    void renameWhileOpeningPlaylist() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Track a,b;
        a.path=createWave(tmp.path(),5);
        b.path=tmp.filePath("second.wav");
        QVERIFY(QFile::copy(a.path,b.path));
        Profile saved(tmp.path());
        saved.lists["Album"]={a,b};
        QVERIFY(saved.save());
        Player player(tmp.path(),{},nullptr,&output);
        player.selectSource("list","Album",true);
        QVERIFY(player.resolving());
        player.renameTrack(0,"Intro");
        player.renameTrack(1,"Outro");
        QTRY_COMPARE(player.currentKey(),a.key());
        QCOMPARE(player.track().value("title").toString(),"Intro");
        QCOMPARE(player.queue()->count(),1);
        QCOMPARE(player.queue()->tracks().first().title,"Outro");
        player.save();
        const Profile restored(tmp.path());
        QCOMPARE(restored.cycle.at(0).title,"Intro");
        QCOMPARE(restored.cycle.at(1).title,"Outro");
    }

    void queueSources() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Track a,b;
        a.path=createWave(tmp.path(),5);
        b.id="16"; b.title="cloud";
        Player player(tmp.path(),{},nullptr,&output);
        player.library()->replace({b,a});
        player.enqueue(0);
        player.enqueue(1);
        QCOMPARE(player.manualCount(),1);
        QCOMPARE(player.queue()->tracks().first(),b);
        player.playRow(1);
        QTRY_COMPARE(player.currentKey(),a.key());
        QCOMPARE(player.manualCount(),1);
        QCOMPARE(player.queue()->tracks().first(),a);
        player.save();
        Profile restored(tmp.path());
        QCOMPARE(restored.parked,Tracks({b}));
        QCOMPARE(restored.queue,Tracks({a}));
        player.playRow(0);
        QTRY_VERIFY(!player.resolving());
        QCOMPARE(player.currentKey(),a.key());
        QCOMPARE(player.queue()->tracks().first(),a);
    }

    void queueTransactions() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        auto path=createWave(tmp.path(),10);
        Tracks tracks;
        for (auto name : {"one","two","three","four","broken"}) {
            Track t;
            t.path=tmp.path()+"/"+name+".wav";
            t.title=name;
            t.duration=10000;
            if (t.title!="broken") QVERIFY(QFile::copy(path,t.path));
            tracks.append(t);
        }
        Player player(tmp.path(),{},nullptr,&output);
        player.start();
        player.library()->replace(tracks);
        player.playRow(0);
        QCOMPARE(player.queue()->count(),0);
        QTRY_COMPARE(player.currentKey(),tracks[0].key());
        QTRY_VERIFY(output.size()>0);
        QCOMPARE(player.queue()->count(),4);
        player.enqueue(3);
        player.enqueue(2,true);
        QCOMPARE(player.manualCount(),2);
        QCOMPARE(player.queue()->tracks().first().title,"three");
        player.moveQueued(0,1);
        player.moveQueued(1,2);
        QCOMPARE(player.queue()->tracks().first().title,"four");
        QCOMPARE(player.queue()->tracks().at(1).title,"three");
        player.setOption("shuffle",true);
        player.setOption("shuffle",false);
        QCOMPARE(player.queue()->tracks().first().title,"four");
        player.playRow(1);
        QTRY_COMPARE(player.currentKey(),tracks[1].key());
        QCOMPARE(player.manualCount(),2);
        QCOMPARE(player.queue()->count(),5);
        auto before=player.queue()->tracks();
        auto bytes=output.size();
        player.playQueued(4);
        QTRY_VERIFY(!player.resolving());
        QCOMPARE(player.currentKey(),tracks[1].key());
        QCOMPARE(player.queue()->tracks(),before);
        QTRY_VERIFY(output.size()>bytes);
        player.playQueued(0);
        player.moveQueued(0,1);
        QTRY_COMPARE(player.currentKey(),tracks[3].key());
        QCOMPARE(player.manualCount(),1);
        QCOMPARE(player.queue()->tracks().first().title,"three");
        player.previous();
        QTRY_COMPARE(player.currentKey(),tracks[1].key());
        QCOMPARE(player.queue()->tracks().first().title,"four");
        player.next();
        player.clearQueue();
        QTest::qWait(100);
        QVERIFY(!player.resolving());
        QVERIFY(player.playing());
        QCOMPARE(player.currentKey(),tracks[1].key());
        QCOMPARE(player.queue()->count(),0);
        QVERIFY(!player.canClearQueue());
    }

    void restorePlayback() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Track a,b;
        a.path=createWave(tmp.path(),8);
        a.title="a"; a.duration=8000;
        b.path=tmp.path()+"/second.wav";
        b.title="b"; b.duration=8000;
        QVERIFY(QFile::copy(a.path,b.path));
        {
            Player player(tmp.path(),{},nullptr,&output);
            player.start();
            player.library()->replace({a,b});
            player.playRow(0);
            QTRY_COMPARE(player.currentKey(),a.key());
            player.next();
            QTRY_COMPARE(player.currentKey(),b.key());
            player.toggle();
            player.seek(2300);
            player.fadePreset(0);
            player.setOption("crossfadeIntro",.25);
            player.enqueue(0);
            player.setOption("repeat",1);
        }
        Player restored(tmp.path(),{},nullptr,&output);
        restored.start();
        QCOMPARE(restored.options()["crossfade"].toDouble(),.5);
        QCOMPARE(restored.options()["crossfadeIntro"].toDouble(),.25);
        QCOMPARE(restored.currentKey(),b.key());
        QCOMPARE(restored.position(),2300);
        QVERIFY(!restored.playing());
        QCOMPARE(restored.manualCount(),1);
        restored.removeQueued(0);
        restored.next();
        QTRY_COMPARE(restored.currentKey(),a.key());
        QCOMPARE(restored.queue()->tracks().first().title,"b");
        restored.previous();
        QTRY_COMPARE(restored.currentKey(),b.key());
    }

    void historyTimeline() {
        QTemporaryDir tmp;
        Profile prefs(tmp.path());
        const qint64 now=QDateTime(QDate(2026,1,2),QTime(17,42)).toMSecsSinceEpoch();
        auto first=Track::fromCloud({{"id","42"},{"title","Song"}});
        auto second=Track::fromCloud({{"id","43"},{"title","Other"}});
        prefs.remember(first,now);
        prefs.remember(first,now);
        prefs.remember(second,now-90000);
        prefs.remember(first,now-86400000);
        QVERIFY(prefs.save());
        Player player(tmp.path(),{});
        player.selectSource("history");
        auto *rows=player.library();
        QCOMPARE(rows->count(),3);
        QCOMPARE(rows->recent().size(),2);
        QCOMPARE(rows->data(rows->index(0),TrackModel::PlayedTime).toString(),"17:42");
        QCOMPARE(rows->data(rows->index(2),TrackModel::Day).toString(),"2026-01-01");
        player.search("other");
        QCOMPARE(rows->count(),1);
        QCOMPARE(rows->recent().first().toMap().value("row").toInt(),0);
        QCOMPARE(rows->data(rows->index(0),TrackModel::PlayedTime).toString(),"17:40");
        player.clearHistory();
        QCOMPARE(rows->count(),0);
        QVERIFY(rows->recent().isEmpty());
    }

    void historyRecap() {
        const QDateTime now(QDate(2026,1,2),QTime(17,42));
        auto song=Track::fromCloud({{"id","42"},{"title","Song"}});
        song.artist="Low Avenue";
        auto remix=song;
        remix.id="43"; remix.artist=" LOW   avenue ";
        auto local=song;
        local.path="C:/Music/Song.flac"; local.artist.clear();
        const auto start=now.date().addDays(-6).startOfDay();
        TrackModel rows;
        rows.replace({song,local,remix,song,song,remix,local,song},
            {now.addSecs(1).toMSecsSinceEpoch(),now.toMSecsSinceEpoch(),now.addSecs(-60).toMSecsSinceEpoch(),
             now.addDays(-1).toMSecsSinceEpoch(),start.toMSecsSinceEpoch(),start.addMSecs(-1).toMSecsSinceEpoch(),
             now.addDays(-29).toMSecsSinceEpoch(),now.addDays(-30).toMSecsSinceEpoch()});
        const auto week=rows.historyStats(7,now,-1);
        QCOMPARE(week["daily"].toList(),QVariantList({1,0,0,0,0,1,2}));
        QCOMPARE(week["peak"].toInt(),2);
        QCOMPARE(week["plays"].toInt(),4);
        QCOMPARE(week["artistCount"].toInt(),1);
        QCOMPARE(week["artists"].toList().first().toMap()["plays"].toInt(),3);
        QCOMPARE(week["trackCount"].toInt(),3);
        const auto top=week["tracks"].toList();
        QCOMPARE(top.first().toMap()["row"].toInt(),3);
        QCOMPARE(top.first().toMap()["plays"].toInt(),2);
        QCOMPARE(top.at(1).toMap()["key"].toString(),local.key());
        const auto first=rows.historyStats(7,now,0);
        QCOMPARE(first["tracks"].toList().first().toMap()["row"].toInt(),4);
        QCOMPARE(first["daily"],week["daily"]);
        QCOMPARE(rows.historyStats(7,now,2)["plays"].toInt(),0);
        QCOMPARE(rows.historyStats(30,now,-1)["plays"].toInt(),6);
        QVERIFY(rows.historyStats(7,now,7).isEmpty());
        rows.replace({});
        const auto empty=rows.historyStats(30,now,-1);
        QCOMPARE(empty["daily"].toList().size(),30);
        QCOMPARE(empty["peak"].toInt(),0);
        QVERIFY(empty["tracks"].toList().isEmpty());
    }

    void rewindOnFinish_data() {
        QTest::addColumn<bool>("missingNext");
        QTest::newRow("last-track") << false;
        QTest::newRow("missing-next") << true;
    }

    void rewindOnFinish() {
        QFETCH(bool,missingNext);
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Track song,missing;
        song.path=createWave(tmp.path(),3);
        song.duration=3000;
        missing.path=tmp.filePath("missing.wav");
        QFile sidecar(tmp.filePath(QFileInfo(song.path).completeBaseName()+".lrc"));
        QVERIFY(sidecar.open(QIODevice::WriteOnly));
        sidecar.write("[00:00.00]Intro\n[00:01.00]Ending");
        sidecar.close();
        Player player(tmp.path(),{},nullptr,&output);
        player.library()->replace(missingNext ? Tracks{song,missing} : Tracks{song});
        player.playRow(0);
        QTRY_VERIFY(player.playing());
        player.requestLyrics(true);
        player.seek(2350);
        QCOMPARE(player.currentLine(),1);
        player.save();
        QVERIFY(Profile(tmp.path()).position>=2350);
        QTRY_VERIFY_WITH_TIMEOUT(!player.playing() && !player.resolving() && !player.queue()->count(),3000);
        if (missingNext) QCOMPARE(player.failedTrackKey(),missing.key());
        QCOMPARE(player.position(),0);
        QCOMPARE(player.currentLine(),0);
        player.save();
        QCOMPARE(Profile(tmp.path()).position,0);
        player.toggle();
        QTRY_VERIFY(player.playing());
        QVERIFY(player.position()<1000);
    }

    void shuffleDuringTrackSwitch() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        const auto wav=createWave(tmp.path(),5);
        Tracks tracks;
        for (int i=0;i<5;++i) {
            Track row;
            row.path=tmp.filePath(QString::number(i)+".wav");
            row.duration=5000;
            QVERIFY(QFile::copy(wav,row.path));
            tracks.append(row);
        }
        Player player(tmp.path(),{},nullptr,&output);
        player.library()->replace(tracks);
        player.playRow(0);
        QTRY_COMPARE(player.currentKey(),tracks[0].key());
        player.enqueue(1);
        player.playQueued(2);
        QCOMPARE(player.pendingTrackKey(),tracks[2].key());
        player.setOption("shuffle",true);
        QCOMPARE(player.pendingTrackKey(),tracks[2].key());
        player.setOption("shuffle",false);
        QTRY_COMPARE(player.currentKey(),tracks[2].key());
        QCOMPARE(player.manualCount(),1);
        QCOMPARE(player.queue()->tracks(),Tracks({tracks[1],tracks[3],tracks[4]}));
    }

    void manualSkipUnavailable() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Player player(tmp.path(),{},nullptr,&output);
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        Track a,b,missing;
        a.path=createWave(tmp.path(),5);
        b.path=tmp.filePath("b.wav");
        QVERIFY(QFile::copy(a.path,b.path));
        missing.path=tmp.filePath("missing.wav");
        missing.title="Missing song";
        const auto broken=Track::fromCloud({{"id",42},{"title","Private song"}});
        player.library()->replace({a,missing,broken,b});
        player.playRow(0);
        QTRY_VERIFY(player.playing());
        QSignalSpy skipped(&player,&Player::trackUnavailable);
        player.next();
        QTRY_VERIFY(net->pending("/tracks/42"));
        net->pending("/tracks/42")->complete({},403);
        QTRY_COMPARE(player.currentKey(),b.key());
        QVERIFY(player.playing());
        QCOMPARE(player.queue()->count(),0);
        QCOMPARE(skipped.count(),2);
        QCOMPARE(skipped.at(0).first().toString(),"Missing song");
        QCOMPARE(skipped.at(1).first().toString(),"Private song");
    }

    void protectedTrackFastSkip() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Player player(tmp.path(),{},nullptr,&output);
        auto *net=FixtureNetwork::attach(player);
        net->delay=true;
        Track a,b;
        a.path=createWave(tmp.path(),5);
        b.path=tmp.filePath("b.wav");
        QVERIFY(QFile::copy(a.path,b.path));
        const auto protectedTrack=Track::fromCloud({{"id",4902},{"title","Protected"}});
        player.library()->replace({a,protectedTrack,b});
        player.playRow(0);
        QTRY_VERIFY(player.playing());
        QSignalSpy unavailable(&player,&Player::trackUnavailable);
        player.next();
        QTRY_VERIFY(net->pending("/tracks/4902"));
        QVariantList variants{QVariantMap{{"format",QVariantMap{{"protocol","ctr-encrypted-hls"}}},
            {"url","https://api-v2.soundcloud.com/stream/protected"}}};
        net->pending("/tracks/4902")->complete(QJsonDocument::fromVariant(QVariantMap{
            {"policy","ALLOW"},{"streamable",true},{"media",QVariantMap{{"transcodings",variants}}}}).toJson());
        QTRY_COMPARE_WITH_TIMEOUT(player.currentKey(),b.key(),1500);
        QCOMPARE(unavailable.count(),1);
        QCOMPARE(unavailable.first().first().toString(),"Protected");
        QCOMPARE(net->hits("/stream/protected"),0);
        QVERIFY(player.playing());
    }

    void listensAndTransitions() {
        QTemporaryDir tmp;
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Player player(tmp.path(),{},nullptr,&output);
        Track a,b,missing;
        a.path=createWave(tmp.path(),2);
        a.title="a"; a.duration=2000;
        b.path=tmp.path()+"/b.wav";
        b.title="b"; b.duration=2000;
        missing.path=tmp.path()+"/missing.wav";
        QVERIFY(QFile::copy(a.path,b.path));
        player.start();
        player.library()->replace({a,missing,b});
        QSignalSpy skipped(&player,&Player::trackUnavailable);
        player.playRow(0);
        QTRY_VERIFY(player.playing());
        player.toggle();
        player.seek(1500);
        player.selectSource("history");
        QCOMPARE(player.library()->count(),0);
        player.seek(0);
        player.toggle();
        QTRY_COMPARE_WITH_TIMEOUT(player.library()->count(),1,3000);
        QTRY_COMPARE_WITH_TIMEOUT(player.currentKey(),b.key(),4000);
        QCOMPARE(skipped.count(),1);
        QCOMPARE(skipped.first().first().toString(),"missing");
        QCOMPARE(player.queue()->count(),0);
        QCOMPARE(player.library()->tracks().first().title,"a");
    }

    void protocol() {
        Track t=Track::fromCloud({{"id","42"},{"title","Song"},{"duration",20000}});
        auto shared=Party::shared(t);
        QCOMPARE(Party::fromShared(shared).duration,20000);
        QVERIFY(!shared.contains("path"));
        QVERIFY(!Party::fromShared(t.snapshot()).valid());
        QVariantMap data={{"track",shared},{"playback",QVariantMap{{"position",3.5},{"playing",true},{"updatedAt",1000}}}};
        QCOMPARE(Party::position(data,2000),4500);
        QCOMPARE(Party::position(data,99999),20000);
        t.path="C:/Private/my.mp3";
        QVERIFY(Party::shared(t).isEmpty());
        shared["path"]=t.path;
        QVERIFY(!Party::fromShared(shared).valid());
    }
    void endpoints() {
        QVERIFY(Cloud::validEndpoint(QUrl("https://api-v2.soundcloud.com/me")));
        QVERIFY(!Cloud::validEndpoint(QUrl("https://api-v2.soundcloud.com.example.org")));
        QVERIFY(!Cloud::validEndpoint(QUrl("https://user@api-v2.soundcloud.com/tracks")));
        QVERIFY(!Cloud::validEndpoint(QUrl("http://api-v2.soundcloud.com/tracks")));
        auto transcoding=[](QString url,QString type) {
            return QVariantMap{{"url",url},{"format",QVariantMap{{"protocol",type}}}};
        };
        QVariantList variants{transcoding("https://api-v2.soundcloud.com/hls","hls"),
                              transcoding("https://example.org","progressive"),
                              transcoding("https://api-v2.soundcloud.com/mp3","progressive"),
                              transcoding("https://api-v2.soundcloud.com/hls-fallback","hls")};
        auto streams=Cloud::streams({{"media",QVariantMap{{"transcodings",variants}}}});
        QCOMPARE(streams.size(),3);
        QCOMPARE(streams.first().path(),"/mp3");
        QCOMPARE(streams.last().path(),"/hls-fallback");
        auto aac=transcoding("https://api-v2.soundcloud.com/aac","hls");
        aac["preset"]="aac_160k";
        const auto ordered=Cloud::streams({{"media",QVariantMap{{"transcodings",variants+QVariantList{aac,aac}}}}});
        QCOMPARE(ordered.size(),4);
        QCOMPARE(ordered.first().path(),"/aac");
        const auto tracks=Cloud::mapTracks({QVariantMap{{"id",42},{"title","Song"},
                                           {"media",QVariantMap{{"transcodings",variants}}}}});
        QCOMPARE(tracks.size(),1);
        QCOMPARE(tracks.first().streamEndpoints,streams);
        QVERIFY(Track::fromMap(tracks.first().snapshot()).streamEndpoints.isEmpty());
        QVERIFY(Media::validPlaybackUrl(QUrl("https://playback.media-streaming.soundcloud.cloud/track/aac_160k/playlist.m3u8?token=test")));
        QVERIFY(Media::validPlaybackUrl(QUrl("https://cf-media.sndcdn.com/track.mp3")));
        QVERIFY(!Media::validPlaybackUrl(QUrl("https://playback.media-streaming.soundcloud.cloud.example.org/playlist.m3u8")));
        QVERIFY(!Media::validPlaybackUrl(QUrl("https://playback.media-streaming.soundcloud.cloud:8443/playlist.m3u8")));
        QVERIFY(!Media::validPlaybackUrl(QUrl("https://user@playback.media-streaming.soundcloud.cloud/playlist.m3u8")));
    }
    void crossfade() {
        Effects f;
        f.fade=12; f.speed=1.25; f.intro=10;
        QCOMPARE(f.introSeconds(8),2.);
        QCOMPARE(f.fadeSeconds(240,8),1.2);
        for (auto curve : {"smooth","power","linear"}) {
            f.curve=curve;
            auto [l,r]=f.envelope(.5);
            QVERIFY(std::abs(l-r)<.00001);
            QVERIFY(std::abs((f.curve=="linear" ? l+r : l*l+r*r)-1)<.00001);
            QCOMPARE(f.envelope(0).first,1.f);
            QCOMPARE(f.envelope(1).second,1.f);
        }
    }
    void smoothEffectChanges() {
        Processor processor;
        Effects settings;
        settings.volume=1;
        processor.configure(settings);
        std::array<float,1920> data{};
        data.fill(.125f);
        processor.process(data);

        settings.gains[0]=12;
        processor.configure(settings);
        data.fill(.125f);
        processor.process(data);
        QCOMPARE(data.front(),.125f);
        QVERIFY(data.back()>.3f);

        const auto before=data.back();
        settings.gains[0]=0;
        processor.configure(settings);
        data.fill(.125f);
        processor.process(data);
        QVERIFY(std::abs(data.front()-before)<.01f);
        QCOMPARE(data.back(),.125f);

        // A 10 ms width ramp must also finish across several short writes.
        settings.spatial=true;
        settings.width=0;
        settings.mix=1;
        settings.room=0;
        processor.configure(settings);
        for (int i=0;i<5;++i) {
            std::array<float,192> chunk{};
            for (size_t j=0;j<chunk.size();j+=2) {
                chunk[j]=.125f;
                chunk[j+1]=-.125f;
            }
            processor.process(chunk);
            if (!i) QVERIFY(chunk.front()>.12f);
            if (i==4) QVERIFY(std::abs(chunk.back())<.00001f);
        }
    }

    void stalledDeviceWrites() {
        class BlockedOutput final : public QIODevice {
        public:
            bool isSequential() const override { return true; }
            qint64 readData(char *,qint64) override { return -1; }
            qint64 writeData(const char *,qint64) override { return 0; }
        } output;
        QTemporaryDir tmp;
        QVERIFY(output.open(QIODevice::WriteOnly | QIODevice::Unbuffered));
        Audio audio(nullptr,&output);
        QSignalSpy failures(&audio,&Audio::failed);
        audio.play(QUrl::fromLocalFile(createWave(tmp.path(),3,48000)),0,3000);
        QTRY_COMPARE_WITH_TIMEOUT(failures.size(),1,3500);
        QCOMPARE(failures.first().at(0).toString(),"audio_device");
        QCOMPARE(failures.first().at(1).toLongLong(),0LL);
        QVERIFY(!audio.playing());
    }

    void partialDeviceWrites() {
        class ShortOutput final : public QIODevice {
        public:
            QByteArray bytes;
            int calls=0;
            bool isSequential() const override { return true; }
            qint64 readData(char *,qint64) override { return -1; }
            qint64 writeData(const char *data,qint64 size) override {
                if (!calls++) return 0;
                // Force the cut through a sample, even on a stereo boundary.
                const auto n=std::min<qint64>(size,2051);
                bytes.append(data,n);
                return n;
            }
        } output;
        QTemporaryDir tmp;
        const auto url=QUrl::fromLocalFile(createWave(tmp.path(),2,48000));
        Mixer reference;
        reference.start(url,0,2000);
        QTRY_VERIFY(reference.ready());
        std::array<float,1920> data{};
        QCOMPARE(reference.render(data),960);
        const QByteArray expected(reinterpret_cast<const char *>(data.data()),sizeof(data));
        QVERIFY(output.open(QIODevice::WriteOnly | QIODevice::Unbuffered));
        Audio audio(nullptr,&output);
        audio.play(url,0,2000);
        QTRY_VERIFY(output.bytes.size()>=expected.size());
        QCOMPARE(output.bytes.first(expected.size()),expected);
    }

    void seekAfterPitchReset() {
        QTemporaryDir tmp;
        const auto url=QUrl::fromLocalFile(createWave(tmp.path(),2,48000));
        Mixer mixer;
        Effects settings;
        settings.pitch=5;
        mixer.configure(settings);
        mixer.start(url,0,2000);
        QTRY_VERIFY(mixer.ready());
        std::array<float,1920> data{}, expected{};
        QVERIFY(mixer.render(data)>0);
        settings.pitch=0;
        mixer.configure(settings);
        QVERIFY(mixer.seek(0));
        Mixer reference;
        reference.start(url,0,2000);
        QTRY_VERIFY(mixer.ready() && reference.ready());
        QCOMPARE(mixer.render(data),960);
        QCOMPARE(reference.render(expected),960);
        QVERIFY(data==expected);
    }

    void retryStagedAudio() {
        QTemporaryDir tmp;
        const auto valid=QUrl::fromLocalFile(createWave(tmp.path()));
        const auto missing=QUrl::fromLocalFile(tmp.filePath("missing.wav"));
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Audio audio(nullptr,&output);
        audio.play(valid,0,2000);
        QTRY_VERIFY(output.size()>0);
        int attempts=0;
        bool preserved=false,started=false;
        audio.stage(missing,0,2000,false,[&](bool ok) {
            ++attempts;
            preserved=!ok && audio.playing() && audio.loaded();
            audio.stage(valid,0,2000,false,[&](bool retry) {
                ++attempts;
                started=retry;
            });
        });
        QTRY_COMPARE(attempts,2);
        QVERIFY(preserved && started && audio.playing());
        audio.stage(valid,0,2000,false,[&](bool){ ++attempts; });
        audio.cancelStage();
        QTest::qWait(50);
        QCOMPARE(attempts,2);
    }
    void hoverPreparedTransition() {
        QTemporaryDir first,second;
        const auto url=QUrl::fromLocalFile(createWave(first.path(),4,48000));
        const auto other=QUrl::fromLocalFile(createWave(second.path(),4,48000,0));
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Audio audio(nullptr,&output);
        audio.prime(other,4000);
        audio.prime(url,4000,Preparation::Hover);
        QTest::qWait(60);
        QCOMPARE(output.size(),0);
        QVERIFY(!audio.loaded());
        int completed=0;
        const auto done=[&](bool ok) {
            QVERIFY(ok);
            QVERIFY(output.size()>0);
            ++completed;
        };
        QVERIFY(!audio.stagePrepared(500,false,done,Preparation::Hover));
        QVERIFY(audio.stagePrepared(0,false,done,Preparation::Hover));
        QCOMPARE(completed,0);
        QTRY_COMPARE(completed,1);
        QCOMPARE(audio.currentSource(),url);
        QVERIFY(output.data().count(char(0))<output.size());
        audio.stop();
        audio.prime(url,4000,Preparation::Hover);
        QVERIFY(audio.stagePrepared(0,false,done,Preparation::Hover));
        audio.cancelStage();
        QTest::qWait(60);
        QCOMPARE(completed,1);
        QVERIFY(!audio.playing());
    }

    void manualPreparedTransition() {
        QTemporaryDir tmp;
        const auto url=QUrl::fromLocalFile(createWave(tmp.path(),4,48000));
        Mixer mixer;
        mixer.start(url,0,4000);
        mixer.prepare(url,4000);
        QTRY_VERIFY(mixer.prepared());
        QVERIFY(mixer.seek(2500));
        QVERIFY(mixer.prepared());
        QVERIFY(!mixer.takePrepared(1500));
        QVERIFY(mixer.takePrepared(0));
        QVERIFY(!mixer.prepared());
        QVERIFY(mixer.stageReady());
        mixer.activate();
        std::array<float,1920> data{};
        QCOMPARE(mixer.render(data),960);
        QCOMPARE(mixer.position(),20);
        QVERIFY(!mixer.takeTransition());
    }

    void seekWhilePlaying_data() {
        QTest::addColumn<bool>("device");
        QTest::newRow("memory") << false;
        if (qEnvironmentVariableIsSet("SEWER_TEST_AUDIO_DEVICE"))
            QTest::newRow("default-device") << true;
    }

    void seekWhilePlaying() {
        QFETCH(bool,device);
        QTemporaryDir tmp;
        const auto url=QUrl::fromLocalFile(createWave(tmp.path(),10,48000,0));
        QBuffer output;
        QVERIFY(output.open(QIODevice::WriteOnly));
        Audio audio(nullptr,device ? nullptr : &output);
        QSignalSpy failures(&audio,&Audio::failed);
        audio.play(url,0,10000);
        QTRY_VERIFY_WITH_TIMEOUT(audio.presentationPosition()>120 || !failures.empty(),3000);
        QVERIFY(failures.empty());
        for (int i=0;i<24;++i) {
            const auto target=(i%2 ? 1100 : 6500)+13*i;
            if (i%3==0) {
                audio.seek(4100);
                audio.seek(200);
            }
            audio.seek(target);
            QVERIFY(audio.playing());
            QVERIFY2(QTest::qWaitFor([&] { return audio.presentationPosition()>=target+160; },1500),
                     qPrintable(QString("seek %1 to %2, rendered %3, presented %4")
                        .arg(i).arg(target).arg(audio.position()).arg(audio.presentationPosition())));
            QVERIFY(failures.empty());
        }
        audio.pause(true);
        audio.seek(3000);
        QTest::qWait(160);
        QCOMPARE(audio.presentationPosition(),3000);
        QVERIFY(!audio.playing());
        audio.pause(false);
        QTRY_VERIFY_WITH_TIMEOUT(audio.presentationPosition()>=3160,1500);
        QVERIFY(failures.empty());
    }

    void repeatedSeek() {
        QTemporaryDir tmp;
        const auto url=QUrl::fromLocalFile(createWave(tmp.path(),4,48000));
        Mixer mixer;
        mixer.start(url,0,4000);
        QTRY_VERIFY(mixer.ready());
        QVERIFY(mixer.seek(200));
        QVERIFY(mixer.ready());
        QVERIFY(mixer.seek(25));
        QVERIFY(mixer.ready());
        QCOMPARE(mixer.position(),25);
        for (auto at : {2700,900,3100,750,3900}) QVERIFY(mixer.seek(at));
        QTRY_VERIFY(mixer.ready());
        QCOMPARE(mixer.position(),3900);
        std::array<float,1920> data{};
        QElapsedTimer timer;
        timer.start();
        while (!mixer.ended() && timer.elapsed()<2000) {
            if (!mixer.render(data)) QTest::qWait(1);
        }
        QVERIFY(mixer.ended());
        QVERIFY(std::abs(mixer.position()-4000)<2);
        QVERIFY(mixer.seek(1200));
        QTRY_VERIFY(mixer.ready());
        QCOMPARE(mixer.render(data),960);
        QCOMPARE(mixer.position(),1220);
        QVERIFY(mixer.error().isEmpty());
    }

    void replayCompressedPackets() {
        QTemporaryDir tmp;
        Media media(std::make_shared<std::atomic_bool>(false));
        QVERIFY(media.open(QUrl::fromLocalFile(createWave(tmp.path(),3,48000))));
        std::vector<float> samples;
        while (media.next(samples)) {}
        for (auto at : {1250,250,2500,0}) {
            QVERIFY(media.seek(at));
            int frames=0;
            while (media.next(samples)) frames+=int(samples.size()/2);
            QCOMPARE(frames,(3000-at)*48);
            QVERIFY(media.error().isEmpty());
        }
    }

    void mixer() {
        QTemporaryDir tmp;
        auto url=QUrl::fromLocalFile(createWave(tmp.path()));
        Mixer mixer;
        Effects f;
        f.fade=.5;
        mixer.configure(f);
        mixer.start(url,0,2000);
        mixer.prepare(url,2000);
        QTRY_VERIFY_WITH_TIMEOUT(mixer.ready() && mixer.prepared(),3000);
        std::array<float,1920> data{};
        int frames=0, changes=0;
        QElapsedTimer clock;
        clock.start();
        while (!mixer.ended() && clock.elapsed()<5000) {
            int n=mixer.render(data);
            if (!n) QThread::msleep(1);
            frames+=n;
            if (mixer.takeTransition()) ++changes;
        }
        QCOMPARE(changes,1);
        QVERIFY(frames>=168000 && frames<169000);
        QVERIFY(mixer.error().isEmpty());
    }
    void preserveReadableProfile() {
        QTemporaryDir tmp;
        const auto file=tmp.filePath("settings.json");
        const QJsonDocument previous(QJsonObject{{"volume",.42}});
        QVERIFY(Profile::write(file,previous));
        QVERIFY(!Profile::write(file,QJsonDocument{}));
        QCOMPARE(Profile::read(file),previous);
        // JSON escapes each NUL as six bytes. Check the actual encoded size.
        const QJsonDocument oversized(QJsonObject{{"title",QString(11*1024*1024,QChar(0))}});
        QVERIFY(!Profile::write(file,oversized));
        QCOMPARE(Profile::read(file),previous);
    }

    void applicationIcon() {
        QTemporaryDir tmp;
        Profile p(tmp.path());
        QCOMPARE(p.prefs["appIcon"].toString(),QString("icon"));
        p.prefs["appIcon"]="appicons/14-heart-light";
        QVERIFY(p.save());
        QCOMPARE(Profile(tmp.path()).prefs.value("appIcon").toString(),QString("appicons/14-heart-light"));
        p.prefs["appIcon"]="../missing";
        QVERIFY(p.save());
        QCOMPARE(Profile(tmp.path()).prefs.value("appIcon").toString(),QString("icon"));
    }

    void profile() {
        QTemporaryDir tmp;
        auto path=tmp.path()+"/legacy/settings.json";
        QVariantMap data={{"volume",.3},{"language","EN"},{"eqGains",QVariantList{1,2}},
                          {"soundcloudAuth",QVariantMap{{"token","test-only"}}}};
        QVERIFY(Profile::write(path,QJsonDocument::fromVariant(data)));
        Profile p(tmp.path()+"/qt",tmp.path()+"/legacy");
        QCOMPARE(p.prefs["volume"].toDouble(),.3);
        QCOMPARE(p.prefs["eqGains"].toList().size(),7);
        auto t=Track::fromCloud({{"id","42"},{"title","Song"}});
        for (int i=1;i<=203;++i) p.remember(t,i);
        p.queue<<t;
        p.lists["Tracks"]<<t;
        QVERIFY(p.save());
        Profile saved(p.base);
        QCOMPARE(saved.history.size(),200);
        QCOMPARE(saved.times.first(),203);
        QCOMPARE(saved.lists["Tracks"],p.queue);
        QVERIFY(!Profile::read(p.base+"/settings.json").toJson().contains("test-only"));
        QVERIFY(Profile::read(path).toJson().contains("test-only"));
    }
    void lyricWords() {
        const auto row=Lyrics::parse("[00:02.30]<00:02.30>Second <00:04.20>word").first().toMap();
        QCOMPARE(row.value("text").toString(),"Second word");
        auto words=Lyrics::words(row,7000);
        QCOMPARE(words.size(),2);
        QCOMPARE(words.first().first,2300);
        QCOMPARE(words.first().second,7);
        QCOMPARE(words.last().first,4200);
        QCOMPARE(words.last().second,11);
        auto estimate=Lyrics::words(Lyrics::parse("[00:00.00]раз два").first().toMap(),2000);
        QCOMPARE(estimate.size(),2);
        QCOMPARE(estimate.last().first,1000);
        QVERIFY(Lyrics::words({{"time",-1},{"text","unsynced"}},1000).isEmpty());
    }
    void lyrics() {
        auto lines=Lyrics::parse("[ar:Artist]\n[Verse]\n[00:02.30][01:00]Chorus\n[00:06.010]Line");
        QCOMPARE(lines.size(),4);
        QCOMPARE(Lyrics::lineAt(lines,2299),-1);
        QCOMPARE(Lyrics::lineAt(lines,2300),1);
        QCOMPARE(Lyrics::lineAt(lines,6020),3);
        QCOMPARE(Lyrics::lineAt(lines,62000),2);
        auto timed=Lyrics::parse("[00:01.00][01:05.00]A\n[00:30.00]B");
        QCOMPARE(timed.at(1).toMap().value("text"),"B");
    }
    void importLyrics() {
        QTemporaryDir tmp;
        const auto src=tmp.filePath("tauri");
        const auto dst=tmp.filePath("native");
        auto t=Track::fromCloud({{"id","42"},{"title","Song"},{"artist","band"},{"duration",120000}});
        t.artist="Some  Artist";
        const auto lookup=Lyrics::queryKey(t);
        QCOMPARE(lookup,QString("some artist")+QChar(1)+"song");
        auto pinned=t;
        pinned.artist="A"; pinned.title="B";
        const QString jsonKey=R"([2,"a\u0001b",120,false,false])";
        QVariantList rows{QVariantMap{{"text","Intro"}},QVariantMap{{"t",1.25},{"text","Words"}}};
        QVariantMap alt{{"lines",rows},{"source","lrclib"}};
        auto entry=QVariantMap{{"alts",QVariantList{alt}}};
        QVariantMap cache{{jsonKey,entry}};
        QCOMPARE(Lyrics::fromLegacy(cache,pinned).size(),2);
        auto wrongLength=pinned;
        wrongLength.duration=180000;
        QVERIFY(Lyrics::fromLegacy(cache,wrongLength).isEmpty());
        QVariantMap query{{"artist","A"},{"title","B"},{"ignore","do-not-save"}};
        QVariantMap data{{"lyricsCache",cache},{"lyricsQueries",QVariantMap{{lookup,query}}},
                         {"lyricsSources",QVariantList{}},{"queueAutoplay",false},
                         {"lyricsPresentation",QVariantMap{{"follow",false},{"align","center"}}}};
        QVERIFY(Profile::write(src+"/settings.json",QJsonDocument::fromVariant(data)));
        Profile imported(dst,src);
        imported.current=t;
        QVERIFY(!imported.prefs["lyricsOnline"].toBool());
        QVERIFY(!imported.prefs["lyricsFollow"].toBool());
        QVERIFY(imported.prefs["lyricsCentered"].toBool());
        QVERIFY(!imported.prefs["stationAutoplay"].toBool());
        QVERIFY(imported.save());
        QVERIFY(!Profile::read(dst+"/settings.json").toJson().contains("do-not-save"));
        Player player(dst,src);
        player.requestLyrics(true);
        QCOMPARE(player.lines().size(),2);
        QCOMPARE(player.lines().at(1).toMap().value("time").toInt(),1250);
        player.seek(1250);
        QCOMPARE(player.currentLine(),1);
        player.setLyricsQuery("C","D");
        QVERIFY(player.lines().isEmpty());
        player.setLyricsQuery("A","B");
        player.save();
        Player restored(dst,{});
        restored.requestLyrics(true);
        QCOMPARE(restored.lines().size(),2);
        QCOMPARE(restored.currentLine(),1);
    }
    void model() {
        TrackModel m;
        Track a,b;
        a.id="10"; b.id="20";
        m.append(a); m.append(b);
        m.move(0,1);
        m.move(-1,0);
        QCOMPARE(m.tracks().at(1).id, "10");
        m.remove(1);
        QCOMPARE(m.count(), 1);
        QCOMPARE(m.tracks().at(0).key(), "sc:20");
        QCOMPARE(timeLabel(3692000), "61:32");
    }
    void metadata() {
        QTemporaryDir tmp;
        auto path = createWave(tmp.path());
        auto cancel = std::make_shared<std::atomic_bool>(false);
        auto cache = tmp.path()+"/cache";
        auto all = Media::scan(tmp.path(), cache, 0, cancel);
        QCOMPARE(all.tracks.size(), 1);
        QCOMPARE(all.tracks.front().path, path);
        QCOMPARE(all.tracks.front().artist, "Исполнитель");
        QCOMPARE(all.tracks.front().title, "Музыка");
        QCOMPARE(all.tracks.front().duration, 2000);
        Tracks cached;
        auto preview=[&](Tracks items){cached=std::move(items);};
        Media::scan(tmp.path(),cache,0,cancel,{},preview);
        QVERIFY(cached==all.tracks);
        cached.clear();
        QCOMPARE(Media::scan(tmp.path(), cache, 30, cancel,{},preview).skipped,1);
        QVERIFY(cached.isEmpty());
        QCOMPARE(Media::scan(tmp.path(), cache, 30, cancel, {path}).tracks.size(),1);
        cancel->store(true);
        QVERIFY(Media::scan(tmp.path(),cache,0,cancel).tracks.isEmpty());
    }
    void decode() {
        QTemporaryDir tmp;
        auto wav=QUrl::fromLocalFile(createWave(tmp.path()));
        for (auto ms : {0, 500, 1400}) {
            Media input(std::make_shared<std::atomic_bool>(false));
            QVERIFY2(input.open(wav,ms), qPrintable(input.error()));
            std::vector<float> block;
            int samples=0;
            while (input.next(block)) {
                QVERIFY(!block.empty());
                for (size_t i=0; i<block.size(); i+=2) {
                    if (!std::isfinite(block[i]) || block[i]!=block[i+1]) QFAIL("mono conversion");
                }
                samples+=int(block.size()/2);
            }
            QVERIFY2(input.error().isEmpty(), qPrintable(input.error()));
            QCOMPARE(samples,(2000-ms)*48);
        }
    }
    void cover() {
        QImage img(100,100,QImage::Format_RGB32);
        img.fill(QColor("#aa6633"));
        const auto plain=Media::coverPalette(img);
        QCOMPARE(plain.accent,QColor("#aa6633"));
        QVERIFY(!plain.secondary.isValid());
        QVERIFY(!Media::coverPalette(QImage()).accent.isValid());
        for (int y=0;y<25;++y)
            for (int x=0;x<100;++x) img.setPixelColor(x,y,QColor("#3399bb"));
        const auto duo=Media::coverPalette(img);
        QCOMPARE(duo.accent,plain.accent);
        QCOMPARE(duo.secondary,QColor("#3399bb"));
        QCOMPARE(duo.lights.size(),9);
        QVERIFY(duo.lights.first().value<QColor>().blue()>duo.lights.last().value<QColor>().blue());
        QCOMPARE(duo.lights.last().value<QColor>(),plain.accent);
        img.fill(Qt::gray);
        QVERIFY(!Media::coverPalette(img).secondary.isValid());
    }
    void cloud() {
        QCOMPARE(cloudAsset("https://i1.sndcdn.com/test.jpg?a=b"),"https://i1.sndcdn.com/test.jpg");
        QVERIFY(cloudAsset("http://i1.sndcdn.com/a").isEmpty());
        QVERIFY(cloudAsset("https://bad-sndcdn.com/a").isEmpty());
        Track t=Track::fromCloud({{"id",12345678901LL},{"duration",75400},{"title","Alpha"}});
        QVERIFY(t.valid());
        QCOMPARE(t.key(),"sc:12345678901");
        QCOMPARE(Track::fromMap(t.snapshot()),t);
    }
};
QTEST_GUILESS_MAIN(CoreTests)
#include "core_tests.moc"
