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

bool saveSession(const QString &path,const QString &token,const QString &client,
                 const QString &id,const QString &name) {
    const auto payload=QJsonDocument(QJsonArray{token,client,id,name}).toJson(QJsonDocument::Compact);
    const auto encrypted=protectSession(payload,true);
    QSaveFile file(path);
    return !encrypted.isEmpty() && file.open(QIODevice::WriteOnly) &&
           file.write(encrypted)==encrypted.size() && file.commit();
}
}

void Player::configureBrowserProxy() const {
    static const auto original=qgetenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS");
    if (original.contains("--proxy-")) return;
    const auto port=state.prefs.value("scLocalProxy").toBool() ? state.prefs.value("scLocalProxyPort").toInt() : 0;
    qputenv("WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS",port
        ? original+" --proxy-server=http://127.0.0.1:"+QByteArray::number(port) : original);
}

void Player::signInSoundCloud(bool reconnect) {
    if (restoringAccount || deletingSoundCloud || recoveringAccount) return;
    if (loginWindow) {
        loginWindow->raise();
        loginWindow->requestActivate();
        return;
    }
    if (online() && !reconnect) {
        if (sessionState().isEmpty() || sessionState()=="checking") return;
        if (sessionState()!="expired" && sessionState()!="denied") { cloud.checkSession(); return; }
    }
    startSoundCloudLogin(false,reconnect);
}

void Player::openSoundCloudTrack(const QString &permalink) {
    openSoundCloudPage(QUrl(soundCloudTrackPermalink(permalink)),false);
}

void Player::openChatOnSoundCloud(const QString &peer,const QString &handle,bool newChat) {
    openSoundCloudPage(cloud.chatSiteUrl(peer,handle,newChat),true);
}

void Player::openSoundCloudPage(const QUrl &address,bool chat) {
    if (!online() || address.isEmpty()) return;
    if (QGuiApplication::platformName()!="windows") { emit notice("webview_failed"); return; }
    if (trackPageWindow) {
        trackPageWindow->dismiss();
        trackPageWindow->deleteLater();
    }
    configureBrowserProxy();
    trackPageWindow=new SoundCloudLogin({},[this,chat](const QString &error) {
        auto *window=std::exchange(trackPageWindow,nullptr);
        window->dismiss();
        window->deleteLater();
        if (!error.isEmpty()) emit notice(error);
        else if (chat) emit chatSiteClosed();
        else refreshLikes();
    });
    trackPageWindow->startTrackPage(state.base+"/soundcloud-webview",address);
}

void Player::startSoundCloudLogin(bool recover,bool reconnect) {
    invalidateLikeBrowser();
    const auto folder=state.base+"/soundcloud-webview";
    if (loginWindow || QGuiApplication::platformName()!="windows" || (recover && !QDir(folder).exists())) {
        if (recover) cloud.recoveryFailed("expired");
        else emit notice("webview_failed");
        return;
    }
    accountRetry.stop();
    const int attempt=++loginAttempt;
    recoveringAccount=recover;
    configureBrowserProxy();
    loginWindow=new SoundCloudLogin(
        [this,attempt,reconnect](QString token,QString client) {
            if (attempt!=loginAttempt || (reconnect && cloud.usesToken(token))) return;
            if (verifyingAccount) {
                nextToken=std::move(token);
                nextClient=std::move(client);
            } else verifyCandidate(std::move(token),std::move(client),attempt);
        },
        [this,attempt](const QString &error) {
            if (attempt==loginAttempt) finishSoundCloudLogin(error);
        });
    emit signingInChanged();
    loginWindow->start(folder,recover ? SoundCloudLogin::Mode::Recover : SoundCloudLogin::Mode::Login);
}

void Player::verifyCandidate(QString token,QString client,int attempt,int retries) {
    if (attempt!=loginAttempt || !loginWindow) return;
    verifyingAccount=true;
    cloud.verifySession(token,client,[this,attempt,token,client,retries](QVariant response,QString error) {
        if (attempt!=loginAttempt) return;
        verifyingAccount=false;
        if (!nextToken.isEmpty()) {
            verifyCandidate(std::exchange(nextToken,{}),std::exchange(nextClient,{}),attempt);
            return;
        }
        // The site can still be rotating a stale cookie while the form opens.
        if (error=="expired") return;
        if (error=="network" && retries<2 && !recoveringAccount) {
            verifyingAccount=true;
            QTimer::singleShot(1000*(retries+1),loginWindow,[this,attempt,token,client,retries] {
                if (attempt!=loginAttempt) return;
                if (nextToken.isEmpty()) verifyCandidate(token,client,attempt,retries+1);
                else verifyCandidate(std::exchange(nextToken,{}),std::exchange(nextClient,{}),attempt);
            });
            return;
        }
        if (!error.isEmpty()) { finishSoundCloudLogin(error); return; }
        const auto account=response.toMap();
        const auto id=account.value("id").toString();
        const auto name=account.value("name").toString();
        const bool restoring=online();
        if (restoring) {
            if (cloud.accountId()!=id) { finishSoundCloudLogin("account_mismatch"); return; }
            if (!cloud.renewSession(token,client,id,account.value("avatar").toString())) return;
        } else cloud.setSession(token,client,id,name,account.value("avatar").toString());
        const auto saved=state.writable && saveSession(state.base+"/soundcloud.session",token,client,id,name);
        recoveringAccount=false;
        finishSoundCloudLogin();
        if (!restoring) {
            emit accountChanged();
            selectSource("sc");
        }
        if (!saved) emit notice("session_save_failed");
    });
}

void Player::finishSoundCloudLogin(const QString &error) {
    ++loginAttempt;
    verifyingAccount=false;
    deletingSoundCloud=false;
    nextToken.clear();
    nextClient.clear();
    const bool recovered=std::exchange(recoveringAccount,false);
    auto *window=std::exchange(loginWindow,nullptr);
    if (window) {
        window->dismiss();
        window->deleteLater();
    }
    if (recovered)
        cloud.recoveryFailed(error=="network" || error=="limited" ? error : QStringLiteral("expired"));
    emit signingInChanged();
    if (!recovered && !error.isEmpty()) emit notice(error);
}

void Player::sessionChanged() {
    if (!sessionState().isEmpty()) invalidateLikeBrowser();
    emit signingInChanged();
    accountRetry.stop();
    if (!online()) { accountBackoff=5000; return; }
    const auto status=sessionState();
    if (status=="network" || status=="limited") {
        accountRetry.start(status=="limited" ? 60000 : accountBackoff);
        accountBackoff=(std::min)(accountBackoff*2,120000);
    } else if (status.isEmpty()) {
        accountBackoff=5000;
        // Let suspended requests finish first. A renewal must not emit
        // accountChanged, which resets downloads and reloads the disk cache.
        QTimer::singleShot(0,this,[this,account=cloud.accountId()] {
            if (!online() || !sessionState().isEmpty() || account!=cloud.accountId()) return;
            if (!likesSynced && !readingLikes) refreshLikes();
            if (!listStatus.isEmpty() && listStatus!="loading") loadPlaylists();
            flushLikes();
        });
    }
}

void Player::restoreSoundCloud() {
    if (online() || signingIn()) return;
    QFile file(state.base+"/soundcloud.session");
    if (!file.open(QIODevice::ReadOnly) || file.size()>32768) return;
    const auto saved=QJsonDocument::fromJson(protectSession(file.readAll(),false)).array();
    file.close();
    if (saved.size()!=2 && saved.size()!=4) return;
    const auto token=saved.at(0).toString();
    const auto client=saved.at(1).toString();
    if (token.isEmpty() || client.isEmpty()) return;
    if (saved.size()==4 && !saved.at(2).toString().isEmpty()) {
        // DPAPI binds the last verified account to this Windows user. Show its
        // cache immediately, but hold network operations until /me agrees.
        cloud.setSession(token,client,saved.at(2).toString(),saved.at(3).toString());
        cloud.checkSession();
        emit accountChanged();
        if (view=="sc" || (view=="local" && state.prefs.value("sourceMode")=="sc")) selectSource("sc");
        return;
    }
    // Older builds stored no owner. Never infer identity from a plain JSON cache.
    restoringAccount=true;
    emit signingInChanged();
    cloud.verifySession(token,client,[this,token,client](QVariant response,QString error) {
        restoringAccount=false;
        if (error.isEmpty()) {
            const auto account=response.toMap();
            const auto id=account.value("id").toString();
            const auto name=account.value("name").toString();
            cloud.setSession(token,client,id,name,account.value("avatar").toString());
            if (!state.writable || !saveSession(state.base+"/soundcloud.session",token,client,id,name))
                emit notice("session_save_failed");
            emit accountChanged();
            if (view=="sc" || (view=="local" && state.prefs.value("sourceMode")=="sc")) selectSource("sc");
            else refreshLikes();
            if (state.current.valid() && !state.current.local() && !loading && !audio.loaded() &&
                state.prefs.value("autoplay").toBool())
                change(state.current,state.position,false,false);
        } else if (error=="network" || error=="limited") {
            accountRetry.start(error=="limited" ? 60000 : accountBackoff);
            accountBackoff=(std::min)(accountBackoff*2,120000);
        } else emit notice(error);
        emit signingInChanged();
    });
}

void Player::loadChatPage(int request,const QString &peer,int offset) {
    cloud.chatPage(peer,offset,[this,request](QVariantList rows,int next,QString error) {
        emit chatPageLoaded(request,rows,next,error);
    });
}

void Player::findChatPeople(int request,const QString &query) {
    cloud.chatPeople(query,[this,request](QVariant rows,QString error) {
        emit chatPeopleFound(request,rows.toList(),error);
    });
}

void Player::sendChatMessage(int request,const QString &peer,const QString &text) {
    cloud.sendChatMessage(peer,text,[this,request,peer](QVariant message,QString error) {
        emit chatMessageSent(request,peer,message.toMap(),error);
    });
}

void Player::markChatRead(int request,const QString &peer) {
    cloud.markChatRead(peer,[this,request,peer](QVariant,QString error) {
        emit chatRead(request,peer,error);
    });
}

void Player::signOutSoundCloud() {
    if (!online() || (signingIn() && !recoveringAccount)) return;
    if (recoveringAccount) finishSoundCloudLogin();
    removeSoundCloudSession();
}

void Player::forgetSoundCloudSession() {
    if (signingIn()) return;
    invalidateLikeBrowser();
    accountRetry.stop();
    const auto browserData=state.base+"/soundcloud-webview";
    if (!QDir(browserData).exists()) {
        if (removeSoundCloudSession()) emit notice("session_deleted");
        return;
    }
    if (QGuiApplication::platformName()!="windows") { emit notice("session_delete_failed"); return; }
    deletingSoundCloud=true;
    configureBrowserProxy();
    loginWindow=new SoundCloudLogin({},[this](const QString &error) {
        finishSoundCloudLogin(error.isEmpty() ? QString{} : QStringLiteral("session_delete_failed"));
        if (error.isEmpty() && removeSoundCloudSession()) emit notice("session_deleted");
        else flushLikes();
    });
    emit signingInChanged();
    loginWindow->start(browserData,SoundCloudLogin::Mode::Clear);
}

bool Player::removeSoundCloudSession() {
    const auto path=state.base+"/soundcloud.session";
    if (QFile::exists(path) && !QFile::remove(path)) { emit notice("profile"); return false; }
    accountRetry.stop();
    if (!online()) cacheLikes();
    else clearSoundCloud();
    return true;
}

void Player::clearSoundCloud() {
    if (!online()) return;
    likeIdle.stop();
    delete std::exchange(likeWindow,nullptr);
    delete std::exchange(trackPageWindow,nullptr);
    cloud.setSession();
    QFile::remove(state.base+"/soundcloud.session");
    if (party.active()) party.leave();
    const bool cloudTrack=state.current.valid() && !state.current.local();
    if (cloudTrack || pendingKey.startsWith("sc:")) cancelChange();
    if (cloudTrack || primed.startsWith("sc:")) resetPrime();
    if (cloudTrack) {
        state.position=position();
        audio.stop();
        emit playbackChanged();
        updateDiscord();
    }
    ++listsSerial;
    ++viewSerial;
    ++likeSerial;
    busy=artistsPending=readingLikes=likesSynced=false;
    followWrites.clear();
    likeRetry.stop();
    likeBackoff=5000;
    likeOrder.clear();
    writingLike.clear();
    changedDuringRead.clear();
    remoteLists.clear();
    openedList.clear();
    playlistLikeWrites.clear();
    deletedPlaylists.clear();
    emit playlistLikesChanged();
    ++memberGeneration;
    playlistMembers.clear();
    memberReads.clear();
    memberErrors.clear();
    memberWrites.clear();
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
    else emit libraryChanged();
}
