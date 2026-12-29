#include "player.h"
#include <QCoreApplication>
#include <QCryptographicHash>
#include <QDir>
#include <QFile>
#include <QFontDatabase>
#include <QGuiApplication>
#include <QSaveFile>
#include <QUuid>
#include <algorithm>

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
    auto &m=state.prefs;
    const auto active=m.value("interfaceFontFile").toString();
    auto key=active.isEmpty() ? m.value("lastInterfaceFont").toString() : active;
    if (key.isEmpty()) key="legacy";
    if (key==fontFile) return;
    const auto bytes=readFont(key=="legacy" ? state.base+"/interface.ttf" : state.base+"/fonts/"+key+".ttf");
    const int id=bytes.isEmpty() ? -1 : QFontDatabase::addApplicationFontFromData(bytes);
    const auto family=id<0 ? QString() : QFontDatabase::applicationFontFamilies(id).value(0);
    if (family.isEmpty() || (!active.isEmpty() && family!=m.value("interfaceFont"))) {
        if (id>=0) QFontDatabase::removeApplicationFont(id);
        if (!active.isEmpty()) {
            m["interfaceFont"]="Nunito";
            m["interfaceFontFile"]=QString();
            state.refreshTheme();
            emit notice("font_error");
        }
        return;
    }
    if (fontId>=0) QFontDatabase::removeApplicationFont(fontId);
    fontId=id;
    fontFamily=family;
    fontFile=key;
    if (key=="legacy" && m.value("lastInterfaceFont").toString().isEmpty()) {
        // Keep interface.ttf intact for presets created before per-file imports.
        m["lastInterfaceFont"]=key;
        if (m.value("interfaceFont")==family) m["interfaceFontFile"]=key;
        auto list=m.value("userThemes").toList();
        for (auto &entry : list) {
            auto item=entry.toMap();
            auto settings=item.value("appearance").toMap();
            if (settings.value("interfaceFont")!=family) continue;
            settings["interfaceFontFile"]=key;
            item["appearance"]=settings;
            entry=item;
        }
        m["userThemes"]=list;
        state.refreshTheme();
    }
    emit customFontChanged();
}

void Player::importFont(const QUrl &file) {
    if (!file.isLocalFile() || !qobject_cast<QGuiApplication *>(QCoreApplication::instance())) return;
    auto bytes=readFont(file.toLocalFile());
    if (bytes.isEmpty()) { emit notice("font_error"); return; }
    int id=QFontDatabase::addApplicationFontFromData(bytes);
    const auto family=id<0 ? QString() : QFontDatabase::applicationFontFamilies(id).value(0);
    // Two TTF files may have the same family. Keep the actual file a preset
    // used, even after another font has been imported.
    const auto key=QString::fromLatin1(QCryptographicHash::hash(bytes,QCryptographicHash::Sha256).toHex());
    QSaveFile saved(state.base+"/fonts/"+key+".ttf");
    if (!state.writable || family.isEmpty() || !QDir().mkpath(state.base+"/fonts") || !saved.open(QIODevice::WriteOnly) ||
        saved.write(bytes)!=bytes.size() || !saved.commit()) {
        if (id>=0) QFontDatabase::removeApplicationFont(id);
        emit notice("font_error");
        return;
    }
    if (fontId>=0) QFontDatabase::removeApplicationFont(fontId);
    fontId=id;
    fontFamily=family;
    fontFile=key;
    state.prefs["interfaceFont"]=family;
    state.prefs["interfaceFontFile"]=key;
    state.prefs["lastInterfaceFont"]=key;
    state.refreshTheme();
    emit customFontChanged();
    emit optionsChanged();
    scheduleSave();
}

void Player::setThemeField(const QString &field,const QVariant &value) {
    auto t=state.prefs.value("theme").toMap();
    if (!t.contains(field) || field=="preset") return;
    t[field]=value;
    setOption("theme",t);
}

void Player::customizeTheme(const QVariantMap &fields) {
    auto &prefs=state.prefs;
    auto values=prefs.value("theme").toMap();
    bool recognized=false;
    for (auto it=fields.cbegin();it!=fields.cend();++it) {
        if (it.key()=="preset" || !values.contains(it.key())) continue;
        values[it.key()]=it.value();
        recognized=true;
    }
    if (!recognized) return;
    prefs["theme"]=Profile::theme(values);
    prefs["accentMode"]="color";
    prefs["windowEffect"]="off";
    state.refreshTheme();
    emit optionsChanged();
    scheduleSave();
}

void Player::restoreAppearance(const QVariantMap &snapshot) {
    const auto values=snapshot.value("theme").toMap();
    if (values.isEmpty()) return;
    auto &prefs=state.prefs;
    const auto previousStyle=prefs.value("progressBarStyle");
    prefs.insert(Profile::appearance(snapshot));
    prefs["theme"]=Profile::theme(values);
    prefs["themeSource"]=snapshot.value("themeSource",values.value("preset")).toString();
    if (!prefs.value("interfaceFontFile").toString().isEmpty()) restoreFont();
    state.refreshTheme();
    if (previousStyle!=prefs.value("progressBarStyle")) updateWaveform();
    emit optionsChanged();
    scheduleSave();
}

void Player::applyTheme(const QString &id) {
    const auto preset=state.preset(id);
    if (preset.isEmpty()) return;
    auto snapshot=preset.value("appearance").toMap();
    snapshot["theme"]=preset.value("v");
    snapshot["themeSource"]=id;
    restoreAppearance(snapshot);
}

bool Player::saveTheme(const QString &name) {
    return storeTheme({},name);
}

bool Player::updateTheme(const QString &id,const QString &name) {
    return !id.isEmpty() && storeTheme(id,name);
}

bool Player::storeTheme(const QString &target,const QString &name) {
    if (!state.writable) { emit notice("profile"); return false; }
    auto &prefs=state.prefs;
    auto list=prefs.value("userThemes").toList();
    const bool create=target.isEmpty();
    if (create && list.size()>=24) { emit notice("theme_limit"); return false; }
    const auto id=create ? QUuid::createUuid().toString(QUuid::Id128) : target;
    auto values=prefs.value("theme").toMap();
    values["preset"]=id;
    auto label=name.trimmed().left(24);
    auto row=std::find_if(list.begin(),list.end(),[&](const auto &item){return item.toMap().value("id")==id;});
    if (!create && row==list.end()) return false;
    if (!create && label.isEmpty()) label=row->toMap().value("name").toString();
    if (label.isEmpty()) label=values.value("accent").toString().toUpper();
    const QVariantMap entry{{"id",id},{"name",label},{"v",values},{"appearance",Profile::appearance(prefs)}};
    if (create) list.append(entry);
    else *row=entry;
    const auto previous=prefs;
    prefs["userThemes"]=list;
    prefs["theme"]=values;
    prefs["themeSource"]=id;
    if (largeProfile()) saveInBackground();
    else if (!persistNow()) {
        prefs=previous;
        emit notice("profile");
        return false;
    }
    emit optionsChanged();
    return true;
}

void Player::deleteTheme(const QString &id) {
    if (!state.writable) { emit notice("profile"); return; }
    auto list=state.prefs.value("userThemes").toList();
    if (!list.removeIf([&](const auto &item){return item.toMap().value("id")==id;})) return;
    setOption("userThemes",list);
}
