#include "player.h"
#include "soundcloudlogin.h"
#include <QDir>
#include <QFile>
#include <QGuiApplication>
#include <QJsonArray>
#include <QSaveFile>
#include <utility>
#include <windows.h>
#include <dpapi.h>

namespace {
QByteArray protectSession(const QByteArray &input,bool encrypt) {
    if (input.isEmpty()) return {};
    DATA_BLOB source{DWORD(input.size()),reinterpret_cast<BYTE *>(const_cast<char *>(input.data()))};
    DATA_BLOB result{};
    const auto flags=CRYPTPROTECT_UI_FORBIDDEN;
    const auto ok=encrypt
        ? CryptProtectData(&source,L"seWer SoundCloud",nullptr,nullptr,nullptr,flags,&result)
        : CryptUnprotectData(&source,nullptr,nullptr,nullptr,nullptr,flags,&result);
    if (!ok) return {};
    const QByteArray output(reinterpret_cast<const char *>(result.pbData),result.cbData);
    if (!encrypt) SecureZeroMemory(result.pbData,result.cbData);
    LocalFree(result.pbData);
    return output;
}

bool saveSession(const QString &path,const QString &token,const QString &client) {
    const auto payload=QJsonDocument(QJsonArray{token,client}).toJson(QJsonDocument::Compact);
    const auto encrypted=protectSession(payload,true);
    QSaveFile file(path);
    return !encrypted.isEmpty() && file.open(QIODevice::WriteOnly) &&
           file.write(encrypted)==encrypted.size() && file.commit();
}
}

void Player::signInSoundCloud() {
    if (online() || restoringAccount) return;
    if (loginWindow) {
        loginWindow->raise();
        loginWindow->requestActivate();
        return;
    }
    if (QGuiApplication::platformName()!="windows") { emit notice("webview_failed"); return; }
    const int attempt=++loginAttempt;
    loginWindow=new SoundCloudLogin(
        [this,attempt](QString token,QString client) {
            if (verifyingAccount || attempt!=loginAttempt) return;
            verifyingAccount=true;
            cloud.verifySession(token,client,[this,attempt,token,client](QVariant response,QString error) {
                if (attempt!=loginAttempt) return;
                verifyingAccount=false;
                if (!error.isEmpty()) { finishSoundCloudLogin(error); return; }
                const auto account=response.toMap();
                cloud.setSession(token,client,account.value("id").toString(),account.value("name").toString());
                const auto saved=state.writable && saveSession(state.base+"/soundcloud.session",token,client);
                finishSoundCloudLogin();
                emit accountChanged();
                selectSource("sc");
                if (!saved) emit notice("session_save_failed");
            });
        },
        [this](const QString &error) { finishSoundCloudLogin(error); });
    emit signingInChanged();
    loginWindow->start(state.base+"/soundcloud-webview");
}

void Player::finishSoundCloudLogin(const QString &error) {
    ++loginAttempt;
    verifyingAccount=false;
    deletingSoundCloud=false;
    auto *window=std::exchange(loginWindow,nullptr);
    window->dismiss();
    window->deleteLater();
    emit signingInChanged();
    if (!error.isEmpty()) emit notice(error);
}

void Player::restoreSoundCloud() {
    QFile file(state.base+"/soundcloud.session");
    if (!file.open(QIODevice::ReadOnly) || file.size()>32768) return;
    const auto saved=QJsonDocument::fromJson(protectSession(file.readAll(),false)).array();
    file.close();
    if (saved.size()!=2) return;
    const auto token=saved.at(0).toString();
    const auto client=saved.at(1).toString();
    if (token.isEmpty() || client.isEmpty()) return;
    restoringAccount=true;
    emit signingInChanged();
    cloud.verifySession(token,client,[this,token,client](QVariant response,QString error) {
        restoringAccount=false;
        if (error.isEmpty()) {
            const auto account=response.toMap();
            cloud.setSession(token,client,account.value("id").toString(),account.value("name").toString());
            emit accountChanged();
            if (view=="sc" || (view=="local" && state.prefs.value("sourceMode")=="sc")) selectSource("sc");
            if (state.current.valid() && !state.current.local() && !loading && !audio.loaded() &&
                state.prefs.value("autoplay").toBool())
                change(state.current,state.position,false,false);
        } else {
            if (error=="expired") QFile::remove(state.base+"/soundcloud.session");
            emit notice(error);
        }
        emit signingInChanged();
    });
}

void Player::signOutSoundCloud() {
    if (!online() || signingIn()) return;
    removeSoundCloudSession();
}

void Player::forgetSoundCloudSession() {
    if (signingIn()) return;
    const auto browserData=state.base+"/soundcloud-webview";
    if (!QDir(browserData).exists()) {
        if (removeSoundCloudSession()) emit notice("session_deleted");
        return;
    }
    if (QGuiApplication::platformName()!="windows") { emit notice("session_delete_failed"); return; }
    deletingSoundCloud=true;
    loginWindow=new SoundCloudLogin({},[this](const QString &error) {
        finishSoundCloudLogin(error.isEmpty() ? QString{} : QStringLiteral("session_delete_failed"));
        if (error.isEmpty() && removeSoundCloudSession()) emit notice("session_deleted");
    });
    emit signingInChanged();
    loginWindow->start(browserData,true);
}

bool Player::removeSoundCloudSession() {
    const auto path=state.base+"/soundcloud.session";
    if (QFile::exists(path) && !QFile::remove(path)) { emit notice("profile"); return false; }
    clearSoundCloud();
    return true;
}

void Player::clearSoundCloud() {
    if (!online()) return;
    cloud.setSession();
    QFile::remove(state.base+"/soundcloud.session");
    if (party.active()) party.leave();
    const bool cloudTrack=state.current.valid() && !state.current.local();
    if (cloudTrack || pendingKey.startsWith("sc:")) cancelChange();
    if (cloudTrack) {
        state.position=position();
        resetPrime();
        audio.stop();
        emit playbackChanged();
        updateDiscord();
    }
    ++listsSerial;
    remoteLists.clear();
    likes.clear();
    likeWrites.clear();
    cacheLikes();
    playlistEditor.detached();
    if (playlistEditor.active()) playlistEditor.find({},0);
    emit listsChanged();
    emit accountChanged();
    setOption("sourceMode","local");
    if (view=="sc" || view=="cloudList" || view=="artist" || view=="search" || view=="station")
        selectSource("local");
}
