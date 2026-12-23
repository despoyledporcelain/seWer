#include "dotasteam.h"
#include "dotalaunch.h"

#include <QFile>
#include <QCryptographicHash>
#include <QFileInfo>
#include <QDateTime>
#include <QProcess>
#include <QSaveFile>
#include <QSettings>
#include <QRegularExpression>
#include <qt_windows.h>
#include <tlhelp32.h>

namespace {
const QByteArray flag="-gamestateintegration";

}

DotaSteam::Running DotaSteam::running() {
    const auto snapshot=CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS,0);
    if (snapshot==INVALID_HANDLE_VALUE) return Running::Unknown;
    PROCESSENTRY32W entry{};
    entry.dwSize=sizeof(entry);
    auto result=Running::Neither;
    BOOL ok=Process32FirstW(snapshot,&entry);
    if (!ok) result=Running::Unknown;
    for (;ok;ok=Process32NextW(snapshot,&entry)) {
        if (!_wcsicmp(entry.szExeFile,L"dota2.exe")) { result=Running::Dota; break; }
        if (!_wcsicmp(entry.szExeFile,L"steam.exe")) result=Running::Steam;
    }
    if (!ok && GetLastError()!=ERROR_NO_MORE_FILES) result=Running::Unknown;
    CloseHandle(snapshot);
    return result;
}

namespace {
QByteArray readFile(const QString &path) {
    QFile file(path);
    if (!file.open(QIODevice::ReadOnly) || file.size()>32*1024*1024) return {};
    auto bytes=file.readAll();
    return bytes.size()==file.size() ? bytes : QByteArray{};
}

QString activeAccount(const QString &root) {
    const auto active=QSettings("HKEY_CURRENT_USER\\Software\\Valve\\Steam\\ActiveProcess",
                                QSettings::NativeFormat).value("ActiveUser").toUInt();
    if (active) return QString::number(active);
    // Steam clears ActiveUser on exit. Some clients store AutoLogin instead
    // of MostRecent. Never guess from folder order or a timestamp.
    const auto text=QString::fromUtf8(readFile(root+"/config/loginusers.vdf"));
    const QRegularExpression users(R"re("([0-9]{17})"\s*\{([^{}]*)\})re");
    const QRegularExpression recent(R"re("MostRecent"\s*"1")re",QRegularExpression::CaseInsensitiveOption);
    const QRegularExpression automatic(R"re("AutoLogin"\s*"1")re",QRegularExpression::CaseInsensitiveOption);
    auto matches=users.globalMatch(text);
    QStringList recentIds,automaticIds;
    while (matches.hasNext()) {
        const auto m=matches.next();
        const auto block=m.captured(2);
        const bool last=recent.match(block).hasMatch();
        const bool login=automatic.match(block).hasMatch();
        if (!last && !login) continue;
        const auto steamId=m.captured(1).toULongLong();
        if ((steamId>>32)!=0x01100001ULL) return {};
        const auto id=QString::number(quint32(steamId));
        if (last) recentIds.append(id);
        if (login) automaticIds.append(id);
    }
    const auto &ids=recentIds.isEmpty() ? automaticIds : recentIds;
    return ids.size()==1 ? ids.first() : QString{};
}

// Locate byte offsets, retaining all other bytes including comments, escaping,
// whitespace, and unrelated keys. Refuse ambiguous or incomplete documents.
struct Options {
    qsizetype start=-1,end=-1,apps=-1,game=-1;
    bool parse(const QByteArray &vdf) {
        const QList<QByteArray> route{"userlocalconfigstore","software","valve","steam","apps","570"};
        qsizetype pos=vdf.startsWith("\xef\xbb\xbf") ? 3 : 0;
        auto skip=[&] {
            while (pos<vdf.size()) {
                if (vdf[pos]==' ' || vdf[pos]=='\t' || vdf[pos]=='\r' || vdf[pos]=='\n') ++pos;
                else if (vdf[pos]=='/' && pos+1<vdf.size() && vdf[pos+1]=='/') {
                    while (pos<vdf.size() && vdf[pos]!='\n') ++pos;
                } else break;
            }
        };
        auto quoted=[&] {
            if (pos>=vdf.size() || vdf[pos++]!='"') return false;
            while (pos<vdf.size()) {
                const auto c=vdf[pos++];
                if (c=='"') return true;
                if (c=='\\') ++pos;
            }
            return false;
        };
        int depth=0,matched=0,seen=0;
        while (true) {
            skip();
            if (pos==vdf.size()) return depth==0 && apps>=0;
            if (vdf[pos]=='}') {
                if (depth==0) return false;
                if (matched==depth) {
                    if (depth==5) apps=pos;
                    if (depth==6) game=pos;
                    --matched;
                }
                --depth;
                ++pos;
                continue;
            }
            const auto keyStart=pos+1;
            if (!quoted()) return false;
            const auto key=vdf.mid(keyStart,pos-keyStart-1).toLower();
            skip();
            if (pos>=vdf.size()) return false;
            const bool next=depth==matched && depth<route.size() && key==route[depth];
            const bool options=depth==matched && depth==6 && key=="launchoptions";
            if (vdf[pos]=='{') {
                if (options || ++depth>128) return false;
                if (next) {
                    if (++matched<=seen) return false;
                    seen=matched;
                }
                ++pos;
            } else {
                const auto first=pos+1;
                if (next || !quoted()) return false;
                if (options) {
                    if (start>=0) return false;
                    start=first;
                    end=pos-1;
                }
            }
        }
    }
};

}

DotaLaunch::Result DotaLaunch::ensureFlag(QByteArray &edited) {
    Options loc;
    if (!loc.parse(edited)) return Result::Invalid;
    const auto options=loc.start<0 ? QByteArray{} : edited.mid(loc.start,loc.end-loc.start);
    // The value is VDF-escaped. Match a standalone argument, never a substring.
    const auto plain=QString::fromUtf8(options).replace("\\\"","\"");
    const bool present=QProcess::splitCommand(plain).contains(QString::fromLatin1(flag),Qt::CaseInsensitive);
    if (present) return Result::Unchanged;
    if (loc.start>=0) {
        const bool space=!options.isEmpty() && !options.endsWith(' ') && !options.endsWith('\t');
        edited.insert(loc.end,(space ? QByteArray(" ") : QByteArray{})+flag);
    } else {
        const QByteArray nl=edited.contains("\r\n") ? "\r\n" : "\n";
        const QByteArray line="\"LaunchOptions\"\t\t\""+flag+"\"";
        if (loc.game>=0) edited.insert(loc.game,"\t"+line+nl+"\t\t\t\t\t\t");
        else edited.insert(loc.apps,"\t\"570\""+nl+"\t\t\t\t\t\t{"+nl+
                           "\t\t\t\t\t\t\t"+line+nl+"\t\t\t\t\t\t}"+nl+"\t\t\t\t\t");
    }
    return Result::Changed;
}

DotaSteam::DotaSteam() : processes(running),selectedAccount(activeAccount),
    launch([](const QString &exe,const QStringList &args,const QString &dir) {
        return QProcess::startDetached(exe,args,dir);
    }) {}

void DotaSteam::setup(const QString &steamRoot,const QString &endpointKey) {
    root=steamRoot;
    endpoint=endpointKey.isEmpty() ? QString{} : QString::fromLatin1(
        QCryptographicHash::hash((root.toCaseFolded()+'\n'+endpointKey).toUtf8(),QCryptographicHash::Sha256).toHex());
    waiting=false;
    lastModified=-1;
    account.clear();
}

void DotaSteam::confirmConnection() {
    if (endpoint.isEmpty()) return;
    const auto id=selectedAccount(root);
    if (!id.toUInt()) return;
    QSettings settings("seWer","Dota2");
    const auto key="confirmed/"+id;
    if (settings.value(key).toString()!=endpoint) settings.setValue(key,endpoint);
}

bool DotaSteam::requestExit() const {
    return waiting && !root.isEmpty() && processes()==Running::Steam &&
           launch(root+"/steam.exe",QStringList{"-shutdown"},root);
}

QString DotaSteam::update() {
    const auto busyStatus=[this]() -> QString {
        const auto state=processes();
        waiting=state!=Running::Neither;
        if (state==Running::Dota) return "closeDota";
        if (state==Running::Steam) return "steamExit";
        return state==Running::Unknown ? "steamConfig" : "";
    };
    if (root.isEmpty()) return "steamConfig";
    const auto selected=selectedAccount(root);
    if (selected!=account) {
        // A running client may have signed in or switched users since setup.
        // Never redirect a pending write to another user as Steam exits.
        if (!account.isEmpty() && processes()==Running::Neither) {
            waiting=false;
            return "steamAccount";
        }
        account=selected;
        lastModified=-1;
        waiting=false;
    }
    if (!account.toUInt() || QString::number(account.toUInt())!=account) return "steamAccount";
    // A verified game packet proves that this account can use this endpoint
    // even if Steam did not persist the optional launch argument in the VDF.
    if (!endpoint.isEmpty() && QSettings("seWer","Dota2").value("confirmed/"+account).toString()==endpoint) {
        waiting=false;
        return "waiting";
    }
    const auto path=root+"/userdata/"+account+"/config/localconfig.vdf";
    // Steam can persist new options while running, or restart between polls.
    // Only skip unchanged files while busy. Writes still require a full exit.
    const auto modified=QFileInfo(path).lastModified().toMSecsSinceEpoch();
    if (waiting && modified==lastModified) {
        const auto busy=busyStatus();
        if (!busy.isEmpty()) return busy;
    }
    const auto original=readFile(path);
    auto edited=original;
    const auto change=DotaLaunch::ensureFlag(edited);
    lastModified=change==DotaLaunch::Result::Invalid ? -1 : modified;
    if (change==DotaLaunch::Result::Unchanged) {
        waiting=false;
        return "waiting";
    }
    if (const auto busy=busyStatus(); !busy.isEmpty()) return busy;
    if (change==DotaLaunch::Result::Invalid) return "steamConfig";
    if (selectedAccount(root)!=account) return "steamAccount";
    QSaveFile file(path);
    if (!file.open(QIODevice::WriteOnly) || file.write(edited)!=edited.size() ||
        readFile(path)!=original) return "steamConfig";
    if (const auto busy=busyStatus(); !busy.isEmpty()) return busy;
    return file.commit() ? "waiting" : "steamConfig";
}
