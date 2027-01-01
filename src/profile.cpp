#include "profile.h"
#include "lyrics.h"
#include <QDir>
#include <QFile>
#include <QJsonArray>
#include <QJsonObject>
#include <QSaveFile>
#include <QColor>
#include <QUuid>

namespace {
QString fontKey(const QVariant &value) {
    const auto key=value.toString();
    if (key=="legacy") return key;
    if (key.size()!=64) return {};
    for (const auto c : key)
        if (!(c>='0' && c<='9') && !(c>='a' && c<='f')) return {};
    return key;
}
}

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
    // The complete allowlist for a preset. Never merge arbitrary preference
    // keys from a saved theme (or an undo snapshot) into the live profile.
    const auto choice=[&](const QString &key,const QStringList &allowed) {
        const auto value=raw.value(key).toString();
        return allowed.contains(value) ? value : allowed.first();
    };
    const auto number=[&](const QString &key,int fallback,int low,int high) {
        bool ok=false;
        const auto n=raw.value(key).toInt(&ok);
        return ok ? qBound(low,n,high) : fallback;
    };
    const auto color=[&](const QString &key,const QString &fallback) {
        const auto value=QColor::fromString(raw.value(key).toString());
        return value.isValid() ? value.name() : fallback;
    };
    auto font=raw.value("interfaceFont").toString().trimmed().left(128);
    if (font.isEmpty()) font="Nunito";
    QVariantMap hidden;
    const auto controls=raw.value("uiHidden").toMap();
    for (const auto &name : {"miniPlayer","history","playlists"})
        if (controls.value(name).toBool()) hidden[name]=true;
    QVariantMap result{
        {"windowEffect",choice("windowEffect",{"off","mica","acrylic","hyperglass"})},
        {"accentMode",choice("accentMode",{"cover","off","windows","color"})},
        {"coverEffect",choice("coverEffect",{"off","acrylic"})},
        {"coverTintMode",choice("coverTintMode",{"off","accent","color"})},
        {"coverTint",qBound(0.,raw.value("coverTint",.45).toDouble(),1.)},
        {"coverTintColor",color("coverTintColor","#000000")},
        {"coverTransparency",number("coverTransparency",35,0,60)},
        {"acrylicTransparency",number("acrylicTransparency",45,0,60)},
        {"hyperglassFrost",number("hyperglassFrost",0,0,100)},
        {"hyperglassTint",number("hyperglassTint",0,0,100)},
        {"playerCoverMode",choice("playerCoverMode",{"square","full"})},
        {"playerLibrarySide",choice("playerLibrarySide",{"right","left"})},
        {"sideWidth",number("sideWidth",252,184,420)},
        {"progressBarStyle",choice("progressBarStyle",{"classic","waveform","live"})},
        {"interfaceFont",font},{"interfaceFontFile",fontKey(raw.value("interfaceFontFile"))},
        {"interfaceFontSize",number("interfaceFontSize",100,90,110)},
        {"uiHidden",hidden},
        {"liquidStrength",number("liquidStrength",40,10,200)},
        {"liquidReturnSpeed",number("liquidReturnSpeed",200,50,200)},
        {"visualPalette",choice("visualPalette",{"theme","cover","color","original"})},
        {"visualColor",color("visualColor","#9382ff")},
        {"visualPreset",number("visualPreset",0,0,4)},
        {"lyricsSize",number("lyricsSize",22,15,36)},
        {"lyricsEffect",choice("lyricsEffect",{"glow","plain","lift"})},
        {"lyricsSync",choice("lyricsSync",{"word","line"})}
    };
    for (const auto &key : {"fxPlacement","partyPlacement","lyricsPlacement"})
        result[key]=choice(key,{"sidebar","window"});
    for (const auto &key : {"hyperglassBlur","autoHideTopbar","lyricsCentered","bottomDock","visualCover"})
        result[key]=raw.value(key).toBool();
    for (const auto &key : {"glassPanels","ambientGlow","liquidScroll"})
        result[key]=raw.value(key,true).toBool();
    return result;
}

QVariantList Profile::builtInThemes() {
    static const auto presets=[] {
        QVariantList result;
        auto add=[&](const QString &id,QVariantMap values,const QVariantMap &settings) {
            values["preset"]=id;
            result.append(QVariantMap{{"id",id},{"v",theme(values)},{"appearance",appearance(settings)}});
        };
        add("cover",{{"bgMode","cover"},{"accent","#7cf7ff"},{"radius",20}},{});
        add("aurora",{{"bgMode","gradient"},{"bgColor","#08132b"},{"bgColor2","#133e40"},{"bgAngle",140},
                      {"accent","#77eed2"},{"accent2","#95afff"},{"accentGrad",true},{"radius",22}},
                     {{"accentMode","color"},{"progressBarStyle","live"}});
        add("sunset",{{"bgMode","gradient"},{"bgColor","#381b36"},{"bgColor2","#251416"},{"bgAngle",35},
                      {"accent","#ffae79"},{"accent2","#ff84ae"},{"accentGrad",true},{"radius",16}},
                     {{"accentMode","color"},{"progressBarStyle","waveform"},{"interfaceFont","Rubik"},{"playerCoverMode","full"}});
        add("vinyl",{{"bgMode","color"},{"bgColor","#121110"},{"accent","#f1d7ad"},{"radius",6},{"surfaceStyle","flat"}},
                    {{"accentMode","color"},{"glassPanels",false},{"interfaceFont","IBM Plex Sans"},
                     {"coverTintMode","color"},{"coverTint",1.}});
        add("nocturne",{{"bgMode","gradient"},{"bgColor","#251b43"},{"bgColor2","#0b0e1e"},{"bgAngle",122},
                        {"accent","#cfb0ff"},{"accent2","#859cfc"},{"accentGrad",true},{"radius",24}},
                       {{"accentMode","color"},{"interfaceFont","Inter"},{"progressBarStyle","live"},
                        {"lyricsCentered",true},{"lyricsEffect","lift"}});
        add("grove",{{"bgMode","gradient"},{"bgColor","#1c302c"},{"bgColor2","#101912"},{"bgAngle",162},
                     {"accent","#c3e89e"},{"accent2","#88d3bd"},{"accentGrad",true},{"radius",14},{"surfaceStyle","flat"}},
                    {{"accentMode","color"},{"glassPanels",false},{"ambientGlow",false},{"progressBarStyle","waveform"},
                     {"interfaceFont","Rubik"},{"lyricsEffect","plain"}});
        add("radio",{{"bgMode","gradient"},{"bgColor","#341d17"},{"bgColor2","#141112"},{"bgAngle",90},
                     {"accent","#ff955a"},{"accent2","#ffd484"},{"accentGrad",true},{"radius",9},{"surfaceStyle","flat"}},
                    {{"accentMode","color"},{"interfaceFont","IBM Plex Sans"},{"progressBarStyle","waveform"},
                     {"bottomDock",true},{"glassPanels",false},{"lyricsEffect","plain"}});
        add("orbit",{{"bgMode","gradient"},{"bgColor","#08121f"},{"bgColor2","#171731"},{"bgAngle",42},
                     {"accent","#86e4ff"},{"accent2","#cf98ff"},{"accentGrad",true},{"radius",20}},
                    {{"accentMode","color"},{"progressBarStyle","live"},{"visualCover",true},{"visualPreset",2},
                     {"playerCoverMode","full"},{"interfaceFont","Inter"}});
        const QVariantMap flat{{"surfaceStyle","flat"}};
        add("default",flat,{{"accentMode","off"}});
        add("mica",flat,{{"accentMode","off"},{"windowEffect","mica"}});
        add("acrylic",flat,{{"accentMode","off"},{"windowEffect","acrylic"},{"coverEffect","acrylic"},{"coverTransparency",40}});
        add("hyperglass",{{"surfaceStyle","flat"},{"radius",20}},
                         {{"accentMode","off"},{"windowEffect","hyperglass"},{"hyperglassFrost",38},{"hyperglassTint",55}});
        return result;
    }();
    return presets;
}

QVariantList Profile::themes(const QVariantList &raw,const QVariantMap &settings) {
    QVariantList list;
    QSet<QString> seen;
    for (const auto &entry : builtInThemes()) seen.insert(entry.toMap().value("id").toString());
    const auto current=appearance(settings);
    for (const auto &entry : raw) {
        const auto data=entry.toMap();
        if (!data.value("v").canConvert<QVariantMap>()) continue;
        auto id=data.value("id").toString().left(64);
        if (id.isEmpty() || seen.contains(id)) id=QUuid::createUuid().toString(QUuid::Id128);
        seen.insert(id);
        auto values=theme(data.value("v").toMap());
        values["preset"]=id;
        // Fill fields absent in old presets once, while loading the profile.
        // Before the material block existed, themes used a plain window.
        auto options=current;
        const auto stored=data.value("appearance").toMap();
        if (stored.isEmpty()) {
            options["windowEffect"]="off";
            options["coverEffect"]="off";
            options["coverTintMode"]="off";
            options["accentMode"]=values.value("bgMode")=="cover" ? "cover" : "color";
        }
        options.insert(stored);
        list.append(QVariantMap{{"id",id},{"name",data.value("name").toString().trimmed().left(24)},
            {"v",values},{"appearance",appearance(options)}});
        if (list.size()>=24) break;
    }
    return list;
}

QVariantMap Profile::preset(const QString &id) const {
    if (id.isEmpty()) return {};
    for (const auto &list : {builtInThemes(),prefs.value("userThemes").toList()})
        for (const auto &item : list)
            if (item.toMap().value("id")==id) return item.toMap();
    return {};
}

void Profile::refreshTheme() {
    const auto source=preset(prefs.value("themeSource").toString());
    auto values=prefs.value("theme").toMap();
    if (source.isEmpty()) prefs["themeSource"]=QString();
    values["preset"]=prefs.value("themeSource");
    const auto settings=source.value("appearance").toMap();
    bool matches=!source.isEmpty() && source.value("v").toMap()==values;
    for (auto it=settings.cbegin();matches && it!=settings.cend();++it)
        matches=prefs.value(it.key())==it.value();
    if (!matches) values["preset"]=QString();
    prefs["theme"]=values;
}

const QStringList &Profile::appIcons() {
    static const QStringList icons{
        "appicons/04-wave-dark", "appicons/05-flash-dark", "appicons/06-flow-dark", "appicons/07-play-dark",
        "appicons/08-w-dark", "appicons/09-disc-dark", "appicons/10-echo-dark", "appicons/11-note-dark",
        "appicons/12-phase-dark", "appicons/13-spark-dark", "icon", "appicons/15-listen-dark",
        "appicons/04-wave-light", "appicons/05-flash-light", "appicons/06-flow-light", "appicons/07-play-light",
        "appicons/08-w-light", "appicons/09-disc-light", "appicons/10-echo-light", "appicons/11-note-light",
        "appicons/12-phase-light", "appicons/13-spark-light", "appicons/14-heart-light", "appicons/15-listen-light"
    };
    return icons;
}

QVariantMap Profile::defaults() {
    QVariantMap result{
        {"language","RU"},{"volume",.7},{"crossfade",0.0},{"crossfadeCurve","power"},
        {"crossfadeSmart",true},{"crossfadeIntro",0.0},{"defaultRepeat",false},{"repeat",0},
        {"autoplay",false},{"minimizeToTray",false},{"appIcon","icon"},
        {"desktopIsland",1},{"islandHideFullscreen",true},
        {"dotaVictory",true},{"dotaTrackFile",""},{"dotaOverlay",true},
        {"dotaCelebration",true},{"dotaGradient",true},{"dotaTransparency",25},
        {"musicFolder",""},{"downloadsFolder",""},{"minDuration",30},{"sourceMode","local"},
        {"customTitles",QVariantMap{}},{"scTitles",QVariantMap{}},{"playerLayout","v2"},
        {"windowPreset","legacy"},{"lastInterfaceFont",QString()},
        {"userThemes",QVariantList{}},
        {"cleanCoverDefaults",true},
        {"reduceMotion",false},{"showTooltips",true},{"discordRpc",false},{"discordCover",true},
        {"discordTimestamp","progress"},{"discordPause","show"},
        {"speed",1.},{"shiftPitch",true},{"pitch",0},{"eqOn",false},
        {"eqGains",QVariantList{0,0,0,0,0,0,0}},{"spatial",QVariantMap{}},
        {"familiarity",50},{"excluded",QStringList{}},{"pinned",QStringList{}},
        {"muted",false},{"shuffle",false},
        {"lyricOffset",0},{"lyricsOnline",true},{"lyricsSources",QStringList{"lrclib","genius"}},{"stationAutoplay",true},{"scLocalProxy",false},{"scLocalProxyPort",10809},
        {"lyricsFollow",true},{"lyricsShortcut",true},
        {"startWithWindows",false},{"autoUpdates",true}
    };
    const auto initial=builtInThemes().first().toMap();
    result["themeSource"]=initial.value("id");
    result["theme"]=initial.value("v");
    result.insert(initial.value("appearance").toMap());
    return result;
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
    if (prefs.value("appIcon")=="appicons/04-wave") prefs["appIcon"]="appicons/04-wave-dark";
    if (!appIcons().contains(prefs.value("appIcon").toString())) prefs["appIcon"]="icon";
    prefs["language"]=prefs["language"].toString().compare("EN",Qt::CaseInsensitive)==0 ? "EN" : "RU";
    prefs["theme"]=theme(prefs.value("theme").toMap());
    if (!data.contains("themeSource")) {
        prefs["themeSource"]=prefs.value("theme").toMap().value("preset");
        if (prefs.value("interfaceFont")=="Proxima Soft") prefs["interfaceFont"]="Nunito";
        if (prefs.value("accentMode")=="off" && prefs.value("theme").toMap().value("accent")!="#b2b2b2")
            prefs["accentMode"]="color";
    }
    const int port=prefs["scLocalProxyPort"].toInt();
    if (port<1 || port>65535) prefs["scLocalProxyPort"]=10809;
    prefs["dotaTransparency"]=qBound(0,prefs["dotaTransparency"].toInt(),100);
    prefs["desktopIsland"]=qBound(0,prefs["desktopIsland"].toInt(),2);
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
    prefs["lastInterfaceFont"]=fontKey(prefs.value("lastInterfaceFont"));
    prefs.insert(appearance(prefs));
    prefs["userThemes"]=themes(prefs.value("userThemes").toList(),prefs);
    refreshTheme();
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
    const auto artwork=data.value("listArtwork").toMap();
    for (auto it=artwork.cbegin();it!=artwork.cend();++it) {
        const QUrl url(it.value().toString());
        if (lists.contains(it.key()) && url.isLocalFile() && url.host().isEmpty())
            listArtwork.insert(it.key(),url.toString());
    }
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
    QVariantMap artwork;
    for (auto it=listArtwork.cbegin();it!=listArtwork.cend();++it) artwork.insert(it.key(),it.value());
    data["listArtwork"]=artwork;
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
