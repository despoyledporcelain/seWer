#include "profile.h"
#include "lyrics.h"
#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonObject>
#include <QSaveFile>
#include <QColor>
#include <QUuid>

QVariantMap Profile::theme(const QVariantMap &raw) {
    auto color=[&](const QString &field,const QString &fallback) {
        const auto text=raw.value(field).toString();
        const auto parsed=QColor::fromString(text);
        return text.startsWith('#') && (text.size()==4 || text.size()==7) && parsed.isValid()
            ? parsed.name() : fallback;
    };
    auto mode=raw.value("bgMode").toString();
    if (!QStringList{"default","color","gradient","cover"}.contains(mode)) mode="default";
    return {{"bgMode",mode},{"bgColor",color("bgColor","#07070a")},{"bgColor2",color("bgColor2","#1b1030")},
            {"bgShade",qBound(0,raw.value("bgShade",0).toInt(),90)},
            {"bgGlow",qBound(0,raw.value("bgGlow",100).toInt(),200)},
            {"bgAngle",qBound(0,raw.value("bgAngle",145).toInt(),360)},
            {"accent",color("accent","#b2b2b2")},{"accent2",color("accent2","#9b7dff")},
            {"accentGrad",raw.value("accentGrad").toBool()},
            {"radius",qBound(0,raw.value("radius",12).toInt(),28)},
            {"surfaceStyle",raw.value("surfaceStyle")=="flat" ? "flat" : "cards"},
            {"preset",raw.value("preset").toString().left(64)}};
}

QVariantMap Profile::appearance(const QVariantMap &raw) {
    QVariantMap result;
    auto choice=[&](const QString &key,const QStringList &allowed) {
        const auto value=raw.value(key).toString();
        if (allowed.contains(value)) result[key]=value;
    };
    choice("windowEffect",{"off","mica","acrylic","hyperglass"});
    choice("accentMode",{"off","cover","windows","color"});
    choice("coverEffect",{"off","acrylic"});
    choice("coverTintMode",{"off","accent","color"});
    if (raw.value("coverTintMode")=="cover") result["coverTintMode"]="off";
    for (const auto &key : {"hyperglassFrost","hyperglassTint"})
        if (raw.contains(key)) result[key]=qBound(0,raw.value(key).toInt(),100);
    for (const auto &key : {"coverTransparency","acrylicTransparency"})
        if (raw.contains(key)) result[key]=qBound(0,raw.value(key).toInt(),60);
    if (raw.contains("coverTint")) result["coverTint"]=qBound(0.,raw.value("coverTint").toDouble(),1.);
    const auto color=QColor::fromString(raw.value("coverTintColor").toString());
    if (color.isValid()) result["coverTintColor"]=color.name();
    if (raw.contains("ambientGlow")) result["ambientGlow"]=raw.value("ambientGlow").toBool();
    result["hyperglassBlur"]=raw.value("hyperglassBlur",false).toBool();
    return result;
}

QVariantList Profile::themes(const QVariantList &raw) {
    QVariantList list;
    QSet<QString> seen{"cover","default","mica","acrylic","hyperglass"};
    for (const auto &entry : raw) {
        const auto data=entry.toMap();
        if (!data.value("v").canConvert<QVariantMap>()) continue;
        auto id=data.value("id").toString().left(64);
        if (id.isEmpty() || seen.contains(id)) id=QUuid::createUuid().toString(QUuid::Id128);
        seen.insert(id);
        list.append(QVariantMap{{"id",id},{"name",data.value("name").toString().trimmed().left(24)},
            {"v",theme(data.value("v").toMap())},{"appearance",appearance(data.value("appearance").toMap())}});
        if (list.size()>=24) break;
    }
    return list;
}

QVariantMap Profile::defaults() {
    return {
        {"language","RU"},{"volume",.7},{"crossfade",0.0},{"crossfadeCurve","power"},
        {"crossfadeSmart",true},{"crossfadeIntro",0.0},{"defaultRepeat",false},{"repeat",0},
        {"autoplay",false},{"autoHideTopbar",false},{"minimizeToTray",false},
        {"dotaVictory",true},{"dotaTrackFile",""},{"dotaOverlay",true},
        {"dotaCelebration",true},{"dotaGradient",true},{"dotaTransparency",25},
        {"musicFolder",""},{"downloadsFolder",""},{"minDuration",30},{"sourceMode","local"},
        {"customTitles",QVariantMap{}},{"scTitles",QVariantMap{}},{"playerLayout","v2"},
        {"playerLibrarySide","right"},{"playerCoverMode","square"},{"lyricsPlacement","sidebar"},
        {"interfaceFont","Nunito"},{"interfaceFontSize",100},{"uiHidden",QVariantMap{}},
        {"windowPreset","legacy"},
        {"playerOrnaments",false},{"glassPanels",true},{"liquidScroll",true},{"liquidStrength",40},{"liquidReturnSpeed",200},
        {"visualPalette","theme"},{"visualColor","#9382ff"},
        {"fxPlacement","sidebar"},{"partyPlacement","sidebar"},{"userThemes",QVariantList{}},
        {"accentMode","cover"},{"theme",theme({{"bgMode","cover"},{"radius",20},
            {"preset","cover"},{"accent","#7cf7ff"}})},
        {"coverTint",.45},{"coverTintMode","off"},{"coverTransparency",35},{"coverEffect","off"},
        {"cleanCoverDefaults",true},
        {"coverTintColor","#000000"},{"windowEffect","off"},{"acrylicTransparency",45},{"hyperglassFrost",0},{"hyperglassTint",0},{"hyperglassBlur",false},
        {"reduceMotion",false},{"ambientGlow",true},{"discordRpc",false},{"discordCover",true},
        {"discordTimestamp","progress"},{"discordPause","show"},
        {"speed",1.},{"shiftPitch",true},{"pitch",0},{"eqOn",false},
        {"eqGains",QVariantList{0,0,0,0,0,0,0}},{"spatial",QVariantMap{}},
        {"familiarity",50},{"excluded",QStringList{}},{"pinned",QStringList{}},
        {"muted",false},{"shuffle",false},{"sideWidth",252},{"progressBarStyle","classic"},
        {"lyricOffset",0},{"lyricsSize",22},{"lyricsOnline",true},{"lyricsSources",QStringList{"lrclib","genius"}},{"stationAutoplay",true},{"scLocalProxy",false},{"scLocalProxyPort",10809},
        {"lyricsCentered",false},{"lyricsFollow",true},{"lyricsShortcut",true},{"lyricsEffect","glow"},{"lyricsSync","word"},
        {"startWithWindows",false},{"autoUpdates",true}
    };
}

static constexpr qint64 maxDocumentBytes=64*1024*1024;

QJsonDocument Profile::read(const QString &path) {
    QFile f(path);
    if (!f.open(QIODevice::ReadOnly) || f.size()>maxDocumentBytes) return {};
    return QJsonDocument::fromJson(f.readAll());
}

bool Profile::write(const QString &path, const QJsonDocument &doc) {
    // Never replace a readable checkpoint with one we cannot reopen.
    const auto bytes=doc.toJson(QJsonDocument::Compact);
    if (bytes.isEmpty() || bytes.size()>maxDocumentBytes) return false;
    if (!QDir().mkpath(QFileInfo(path).absolutePath())) return false;
    QSaveFile f(path);
    return f.open(QIODevice::WriteOnly) && f.write(bytes)==bytes.size() && f.commit();
}

Profile::Profile(QString home,QString previous) : base(std::move(home)),legacy(std::move(previous)),prefs(defaults()) {
    const auto path=base+"/settings.json";
    const bool native=QFile::exists(path);
    auto doc=native ? read(path) : legacy.isEmpty() ? QJsonDocument{} : read(legacy+"/settings.json");
    // Never overwrite a damaged native file or serialize an account token.
    writable=!native || doc.isObject();
    auto data=doc.object().toVariantMap();
    for (auto it=prefs.begin(); it!=prefs.end(); ++it) {
        auto v=data.value(it.key());
        if (!v.isValid() || v.isNull()) continue;
        if (!native && (it.key()=="discordRpc" || it.key()=="startWithWindows" || it.key()=="sourceMode")) continue;
        if (v.metaType()==it.value().metaType() || v.convert(it.value().metaType())) it.value()=v;
    }
    if (native && !data.contains("lyricsSources")) prefs["lyricsSources"]=QStringList{"lrclib"};
    prefs["lyricsSources"]=Lyrics::cleanSources(prefs["lyricsSources"].toStringList());
    prefs["language"]=prefs["language"].toString().compare("EN",Qt::CaseInsensitive)==0 ? "EN" : "RU";
    prefs["theme"]=theme(prefs.value("theme").toMap());
    prefs["userThemes"]=themes(prefs.value("userThemes").toList());
    if (prefs.value("accentMode")=="off" && prefs.value("theme").toMap().value("accent")!="#b2b2b2")
        prefs["accentMode"]="color";
    for (const auto &key : {"fxPlacement","partyPlacement","lyricsPlacement"})
        if (prefs.value(key)!="window")
            prefs[key]="sidebar";
    if (!QStringList{"live","waveform","classic"}.contains(prefs.value("progressBarStyle").toString()))
        prefs["progressBarStyle"]="classic";
    const int port=prefs["scLocalProxyPort"].toInt();
    if (port<1 || port>65535) prefs["scLocalProxyPort"]=10809;
    prefs["sideWidth"]=qBound(184,prefs["sideWidth"].toInt(),420);
    prefs["dotaTransparency"]=qBound(0,prefs["dotaTransparency"].toInt(),100);
    if (!QStringList{"theme","cover","color","original"}.contains(prefs["visualPalette"].toString()))
        prefs["visualPalette"]="theme";
    if (!QColor::fromString(prefs["visualColor"].toString()).isValid()) prefs["visualColor"]="#9382ff";
    prefs["playerLayout"]="v2";
    prefs["discordCover"]=true;
    prefs["lyricOffset"]=qBound(-500,prefs["lyricOffset"].toInt(),500);
    // Migrate the original Acrylic-backed preset once, retaining custom levels.
    if (!data.contains("clearGlassDefaults") && prefs["hyperglassFrost"].toInt()==35 &&
        prefs["hyperglassTint"].toInt()==54) {
        prefs["hyperglassFrost"]=0;
        prefs["hyperglassTint"]=0;
    }
    prefs["clearGlassDefaults"]=true;
    prefs.insert(appearance(prefs));
    // The first native checkpoint did not store lyric overrides.
    auto lyricData=data;
    if (native && !data.contains("lyricsQueries") && !legacy.isEmpty())
        lyricData=read(legacy+"/settings.json").object().toVariantMap();
    const auto queries=lyricData.value("lyricsQueries").toMap();
    for (auto it=queries.cbegin();it!=queries.cend();++it) {
        const auto item=it.value().toMap();
        const auto title=item.value("title").toString().trimmed().left(240);
        if (title.isEmpty() || it.key().size()>1024) continue;
        lyricsQueries.insert(it.key(),QVariantMap{{"title",title},
            {"artist",item.value("artist").toString().trimmed().left(240)}});
    }
    if (!native) {
        if (data.contains("queueAutoplay")) prefs["stationAutoplay"]=data.value("queueAutoplay").toBool();
        if (data.contains("lyricsSources"))
            prefs["lyricsOnline"]=!prefs["lyricsSources"].toStringList().isEmpty();
        const auto presentation=data.value("lyricsPresentation").toMap();
        prefs["lyricsCentered"]=presentation.value("align")=="center";
        prefs["lyricsFollow"]=presentation.value("follow",true).toBool();
        prefs["lyricsShortcut"]=presentation.value("shortcut",true).toBool();
        prefs["lyricsEffect"]=presentation.value("effect","glow").toString();
        prefs["lyricsSync"]=presentation.value("sync")=="line" ? "line" : "word";
        prefs["lyricsSize"]=qRound(22*qBound(85,presentation.value("size",100).toInt(),130)/100.);
    }
    if (!data.contains("repeat") && prefs["defaultRepeat"].toBool()) prefs["repeat"]=2;
    prefs["repeat"]=qBound(0,prefs["repeat"].toInt(),2);
    prefs["volume"]=qBound(0.,prefs["volume"].toDouble(),1.);
    prefs["minDuration"]=qBound(0,prefs["minDuration"].toInt(),3600);
    if (prefs["interfaceFont"].toString() == "Proxima Soft") prefs["interfaceFont"] = "Nunito";
    prefs["interfaceFontSize"]=qBound(90,prefs["interfaceFontSize"].toInt(),110);
    prefs["liquidStrength"]=qBound(10,prefs["liquidStrength"].toInt(),200);
    prefs["liquidReturnSpeed"]=qBound(50,prefs["liquidReturnSpeed"].toInt(),200);
    if (prefs["eqGains"].toList().size()!=7) prefs["eqGains"]=defaults()["eqGains"];
    auto entries=data.value("listeningHistory").toList().mid(0,800);
    std::stable_sort(entries.begin(),entries.end(),[](const auto &a,const auto &b) {
        return a.toMap().value("playedAt").toLongLong()>b.toMap().value("playedAt").toLongLong();
    });
    QSet<QString> seen;
    for (const auto &entry : std::as_const(entries)) {
        const auto row=entry.toMap();
        auto track=Track::fromMap(row.value("track").toMap());
        auto timestamp=row.value("playedAt").toLongLong();
        if (!track.valid() || timestamp<=0 || timestamp>8640000000000000LL) continue;
        const auto id=QString::number(timestamp)+":"+track.key();
        if (seen.contains(id)) continue;
        seen.insert(id);
        applyTitle(track);
        history << track;
        times << timestamp;
        if (history.size()>=200) break;
    }
    if (!native) return;
    current=Track::fromMap(data.value("current").toMap());
    position=std::max<qint64>(0,data.value("position").toLongLong());
    files=data.value("files").toStringList();
    queue=readTracks(data.value("queue").toList());
    // Older builds stored a flat queue. Preserve its order on upgrade.
    manualCount=qBound(0,data.value("manualCount",int(queue.size())).toInt(),int(queue.size()));
    queueLocal=data.value("queueLocal",current.valid() ? current.local() :
        queue.isEmpty() ? prefs["sourceMode"]!="sc" : queue.first().local()).toBool();
    parked=readTracks(data.value("parked").toList());
    cycle=readTracks(data.value("cycle").toList());
    past=readTracks(data.value("past").toList()).mid(0,200);
    allowStation=data.value("allowStation",current.valid() && !current.local()).toBool();
    if (current.duration>0 && position>=current.duration) position=0;
    const auto groups=data.value("lists").toMap();
    for (auto it=groups.cbegin();it!=groups.cend();++it) lists[it.key()]=readTracks(it.value().toList());
    const auto imports=data.value("spotifyLists").toMap();
    for (auto it=imports.cbegin();it!=imports.cend();++it)
        if (lists.contains(it.key()) && it.value().typeId()==QMetaType::QVariantList)
            spotifyLists.insert(it.key(),it.value());
    const auto playing=data.value("playingSource",data.value("playingList")).toMap();
    const auto source=playing.value("source").toString();
    auto key=playing.value("key").toString();
    const bool simple=QStringList{"local","sc","history","favorites","search"}.contains(source);
    const bool keyed=QStringList{"cloudList","artist","station","feed"}.contains(source) && !key.isEmpty();
    const bool list=source=="list" && key!="@favorites" && lists.contains(key);
    if (current.valid() && (simple || keyed || list)) {
        // Feed revisions are local to one process. Never attach a saved queue
        // to an unrelated fresh feed with the same revision number.
        if (source=="feed") key="saved:"+key.section(':',-1);
        origin={source,key,playing.value("query").toString(),qBound(0,playing.value("order").toInt(),3),
                playing.value("popular").toBool()};
        originTitle=playing.value("title").toString();
        sidebarClosed=playing.value("closed").toBool();
        if (origin.playlist()) playlistCursor=playing.value("cursor").toString();
    }
}

void Profile::applyTitle(Track &track) const {
    const auto names=prefs.value(track.local() ? "customTitles" : "scTitles").toMap();
    const auto title=names.value(track.local() ? QDir::toNativeSeparators(track.path) : track.id).toString().trimmed();
    if (!title.isEmpty()) track.title=title;
}

void Profile::remember(const Track &track, qint64 timestamp) {
    if (!track.valid() || timestamp<=0) return;
    history.prepend(track);
    times.prepend(timestamp);
    if (history.size()>200) { history.removeLast(); times.removeLast(); }
}

bool Profile::save() const {
    if (!writable) return false;
    QVariantMap data=prefs;
    data.remove("soundcloudAuth");
    data["lyricsQueries"]=lyricsQueries;
    data["spotifyLists"]=spotifyLists;
    data["manualCount"]=manualCount;
    data["queueLocal"]=queueLocal;
    if (!origin.source.isEmpty()) {
        data["playingSource"]=QVariantMap{{"source",origin.source},{"key",origin.key},
            {"cursor",playlistCursor},{"query",origin.query},{"order",origin.order},
            {"popular",origin.popular},{"title",originTitle},{"closed",sidebarClosed}};
    }
    data["allowStation"]=allowStation;
    data["current"]=current.snapshot();
    data["position"]=position;
    data["files"]=files;
    // Convert one track at a time instead of retaining a second library
    // of QVariantMaps alongside the complete JSON document.
    auto encode=[](const Tracks &tracks) {
        QJsonArray rows;
        for (const auto &track : tracks) rows.append(QJsonObject::fromVariantMap(track.snapshot()));
        return rows;
    };
    auto root=QJsonObject::fromVariantMap(data);
    root["queue"]=encode(queue);
    root["parked"]=encode(parked);
    root["cycle"]=encode(cycle);
    root["past"]=encode(past);
    QJsonObject groups;
    for (auto it=lists.cbegin();it!=lists.cend();++it) groups[it.key()]=encode(it.value());
    root["lists"]=groups;
    QJsonArray entries;
    for (qsizetype i=0;i<history.size() && i<times.size();++i)
        entries.append(QJsonObject{{"playedAt",times[i]},{"track",QJsonObject::fromVariantMap(history[i].snapshot())},
                                   {"key",history[i].key()},{"source",history[i].local() ? "local" : "sc"}});
    root["listeningHistory"]=entries;
    return write(base+"/settings.json",QJsonDocument(root));
}
