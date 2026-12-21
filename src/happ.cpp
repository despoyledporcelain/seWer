#include <winsock2.h>
#include <windows.h>
#include <tlhelp32.h>
#include <iphlpapi.h>
#include "player.h"
#include <QNetworkProxy>
#include <QNetworkReply>
#include <QtConcurrentRun>

namespace {
QList<quint16> happPorts() {
    const auto snapshot=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
    if (snapshot==INVALID_HANDLE_VALUE) return {};
    QSet<DWORD> owners;
    QMultiHash<DWORD,DWORD> children;
    const QStringList names{"happ.exe","happd.exe","happ_windows.exe","happ-desktop.exe","happ_desktop.exe"};
    PROCESSENTRY32W entry{};
    entry.dwSize=sizeof(entry);
    for (BOOL ok=Process32FirstW(snapshot,&entry);ok;ok=Process32NextW(snapshot,&entry)) {
        children.insert(entry.th32ParentProcessID,entry.th32ProcessID);
        if (names.contains(QString::fromWCharArray(entry.szExeFile),Qt::CaseInsensitive))
            owners.insert(entry.th32ProcessID);
    }
    CloseHandle(snapshot);
    // Happ can delegate its listeners to a child core such as xray.
    auto pending=owners.values();
    while (!pending.isEmpty()) {
        const auto descendants=children.values(pending.takeLast());
        for (auto pid : descendants) {
            if (owners.contains(pid)) continue;
            owners.insert(pid);
            pending.append(pid);
        }
    }
    if (owners.isEmpty()) return {};

    DWORD size=0;
    QVector<DWORD> storage;
    for (int attempt=0;attempt<3;++attempt) {
        const auto status=GetExtendedTcpTable(storage.isEmpty()?nullptr:storage.data(),&size,FALSE,
                                             AF_INET,TCP_TABLE_OWNER_PID_LISTENER,0);
        if (status==ERROR_INSUFFICIENT_BUFFER && size<16*1024*1024) {
            storage.resize((size+3)/4);
            continue;
        }
        if (status!=NO_ERROR || storage.isEmpty()) break;
        const auto *table=reinterpret_cast<const MIB_TCPTABLE_OWNER_PID *>(storage.constData());
        const auto bytes=storage.size()*sizeof(DWORD)-offsetof(MIB_TCPTABLE_OWNER_PID,table);
        if (table->dwNumEntries>bytes/sizeof(MIB_TCPROW_OWNER_PID)) break;
        QSet<quint16> ports;
        for (DWORD i=0;i<table->dwNumEntries;++i) {
            const auto &row=table->table[i];
            if (!owners.contains(row.dwOwningPid)) continue;
            if (row.dwLocalAddr!=0 && row.dwLocalAddr!=htonl(INADDR_LOOPBACK)) continue;
            if (auto port=ntohs(quint16(row.dwLocalPort))) ports.insert(port);
        }
        auto result=ports.values();
        std::sort(result.begin(),result.end());
        return result;
    }
    return {};
}
}

void Player::reconnectCloudProxy() {
    invalidateLikeBrowser();
    resetHover();
    resetPrime();
    cloud.reconnectProxy();
    artwork.clearConnectionCache();
    audio.reconnectNetwork();
}

void Player::findHapp() {
    manualHapp=true;
    detectHapp();
}

void Player::finishHapp(const QString &status,quint16 port) {
    auto done=std::exchange(afterHapp,{});
    const bool wanted=std::exchange(manualHapp,false) || bool(done);
    if (wanted && port) {
        setOption("scLocalProxyPort",int(port));
        setOption("scLocalProxy",true);
        reconnectCloudProxy();
    }
    proxyStatus=wanted ? status : QString{};
    emit proxyStatusChanged();
    if (done) done(port!=0);
}

void Player::detectHapp(std::function<void(bool)> done) {
    if (done) afterHapp=std::move(done);
    if (proxyStatus=="checking") return;
    proxyStatus="checking";
    emit proxyStatusChanged();
    auto *watch=new QFutureWatcher<QList<quint16>>(this);
    connect(watch,&QFutureWatcherBase::finished,this,[this,watch] {
        watch->deleteLater();
        const auto ports=watch->result();
        if (ports.isEmpty()) {
            finishHapp("missing");
            return;
        }
        auto remaining=std::make_shared<int>(ports.size());
        for (auto port : ports) {
            auto *manager=new QNetworkAccessManager(this);
            manager->setProxy(QNetworkProxy(QNetworkProxy::HttpProxy,"127.0.0.1",port));
            auto successes=std::make_shared<int>(0);
            auto count=std::make_shared<int>(3);
            // No session headers or account cookies are used for connectivity checks.
            for (auto url : {"https://soundcloud.com/","https://api-v2.soundcloud.com/me",
                             "https://playback.media-streaming.soundcloud.cloud/"}) {
                QNetworkRequest req{QUrl(url)};
                req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::ManualRedirectPolicy);
                auto *reply=manager->get(req);
                QTimer::singleShot(7000,reply,[reply] { if (!reply->isFinished()) reply->abort(); });
                connect(reply,&QNetworkReply::readyRead,reply,[reply]{reply->readAll();});
                connect(reply,&QNetworkReply::finished,this,[this,manager,reply,successes,count,remaining,port] {
                    const auto status=reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
                    if ((status>=200 && status<=400) || status==401 || status==403 || status==404) ++*successes;
                    reply->deleteLater();
                    if (--*count) return;
                    manager->deleteLater();
                    if (*remaining<=0) return;
                    if (*successes==3) {
                        *remaining=0;
                        finishHapp("ready",port);
                    } else if (--*remaining==0) finishHapp("failed");
                });
            }
        }
    });
    watch->setFuture(QtConcurrent::run(happPorts));
}
