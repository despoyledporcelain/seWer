#include "player.h"
#include <QCoreApplication>
#include <QFile>
#include <QFileInfo>
#include <QFontDatabase>
#include <QGuiApplication>
#include <QSaveFile>
#include <QUuid>

namespace {
QByteArray readFont(const QString &path) {
    QFile f(path);
    if (!path.endsWith(".ttf",Qt::CaseInsensitive) || !f.open(QIODevice::ReadOnly) ||
        f.size()<12 || f.size()>8*1024*1024) return {};
    auto bytes=f.readAll();
    if (!bytes.startsWith(QByteArray::fromHex("00010000")) && !bytes.startsWith("true")) return {};
    return bytes;
}
}

void Player::restoreFont() {
    if (!qobject_cast<QGuiApplication *>(QCoreApplication::instance())) return;
    auto bytes=readFont(state.base+"/interface.ttf");
    if (bytes.isEmpty()) return;
    fontId=QFontDatabase::addApplicationFontFromData(bytes);
    if (fontId>=0) fontFamily=QFontDatabase::applicationFontFamilies(fontId).value(0);
}

void Player::importFont(const QUrl &file) {
    if (!file.isLocalFile() || !qobject_cast<QGuiApplication *>(QCoreApplication::instance())) return;
    auto bytes=readFont(file.toLocalFile());
    if (bytes.isEmpty()) { emit notice("font_error"); return; }
    int id=QFontDatabase::addApplicationFontFromData(bytes);
    const auto family=id<0 ? QString() : QFontDatabase::applicationFontFamilies(id).value(0);
    QSaveFile saved(state.base+"/interface.ttf");
    if (family.isEmpty() || !saved.open(QIODevice::WriteOnly) ||
        saved.write(bytes)!=bytes.size() || !saved.commit()) {
        if (id>=0) QFontDatabase::removeApplicationFont(id);
        emit notice("font_error");
        return;
    }
    if (fontId>=0) QFontDatabase::removeApplicationFont(fontId);
    fontId=id;
    fontFamily=family;
    emit customFontChanged();
    setOption("interfaceFont",family);
}

void Player::setThemeField(const QString &field,const QVariant &value) {
    auto t=state.prefs.value("theme").toMap();
    if (!t.contains(field) || field=="preset") return;
    t[field]=value;
    t["preset"]="";
    setOption("theme",t);
}

void Player::applyTheme(const QString &id) {
    auto &m=state.prefs;
    QVariantMap v;
    QVariantMap saved;
    QString effect="off",accent="color";
    if (id=="default") {
        v["surfaceStyle"]="flat";
        accent="off";
    } else if (id=="cover") {
        v={{"bgMode","cover"},{"accent","#7cf7ff"},{"radius",20}};
        accent="cover";
    } else if (id=="hyperglass") {
        effect=id;
        m["hyperglassFrost"]=0;
        m["hyperglassTint"]=0;
        accent="cover";
        v={{"radius",18},{"surfaceStyle","flat"}};
    } else if (id=="mica" || id=="acrylic") {
        effect=id;
        accent="off";
    } else {
        const auto all=m.value("userThemes").toList();
        for (const auto &item : all) if (item.toMap().value("id")==id) {
            v=item.toMap().value("v").toMap();
            saved=item.toMap().value("appearance").toMap();
            break;
        }
        if (v.isEmpty()) return;
        if (v.value("bgMode")=="cover") accent="cover";
    }
    v["preset"]=id;
    m["theme"]=Profile::theme(v);
    m["accentMode"]=accent;
    m["windowEffect"]=effect;
    m["coverEffect"]=effect=="acrylic" ? "acrylic" : "off";
    m["coverTintMode"]="off";
    if (effect=="acrylic") {
        m["coverTransparency"]=40;
        m["acrylicTransparency"]=45;
    }
    m.insert(saved);
    emit optionsChanged();
    scheduleSave();
}

void Player::saveTheme(const QString &name) {
    auto list=state.prefs.value("userThemes").toList();
    if (list.size()>=24) { emit notice("theme_limit"); return; }
    auto v=state.prefs.value("theme").toMap();
    const auto id=QUuid::createUuid().toString(QUuid::Id128);
    auto label=name.trimmed().left(24);
    if (label.isEmpty()) label=v.value("accent").toString().toUpper();
    v["preset"]=id;
    list.append(QVariantMap{{"id",id},{"name",label},{"v",v},{"appearance",Profile::appearance(state.prefs)}});
    state.prefs["userThemes"]=list;
    state.prefs["theme"]=v;
    emit optionsChanged();
    scheduleSave();
}

void Player::deleteTheme(const QString &id) {
    auto list=state.prefs.value("userThemes").toList();
    if (!list.removeIf([&](const auto &item){return item.toMap().value("id")==id;})) return;
    auto v=state.prefs.value("theme").toMap();
    if (v.value("preset")==id) { v["preset"]=""; state.prefs["theme"]=v; }
    setOption("userThemes",list);
}
