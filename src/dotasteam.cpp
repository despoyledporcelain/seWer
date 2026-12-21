#include "dotasteam.h"
#include "dotalaunch.h"

#include <QFile>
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
    // Steam clears ActiveUser on exit. Use only the unique most recent login.
    const auto text=QString::fromUtf8(readFile(root+"/config/loginusers.vdf"));
    const QRegularExpression users(R"re("([0-9]{17})"\s*\{([^{}]*)\})re");
    const QRegularExpression recent(R"re("MostRecent"\s*"1")re",QRegularExpression::CaseInsensitiveOption);
    auto matches=users.globalMatch(text);
    QString selected;
    while (matches.hasNext()) {
        const auto m=matches.next();
        if (!recent.match(m.captured(2)).hasMatch()) continue;
        if (!selected.isEmpty()) return {};
        const auto steamId=m.captured(1).toULongLong();
        if ((steamId>>32)!=0x01100001ULL) return {};
        selected=QString::number(quint32(steamId));
    }
    return selected;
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

void DotaSteam::setup(const QString &steamRoot) {
    root=steamRoot;
    waiting=false;
    account.clear();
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
    if (waiting) {
        const auto busy=busyStatus();
        if (!busy.isEmpty()) return busy;
    }
    if (root.isEmpty()) return "steamConfig";
    if (account.isEmpty()) account=selectedAccount(root);
    if (!account.toUInt() || QString::number(account.toUInt())!=account) return "steamAccount";
    const auto path=root+"/userdata/"+account+"/config/localconfig.vdf";
    const auto original=readFile(path);
    auto edited=original;
    const auto change=DotaLaunch::ensureFlag(edited);
    if (change==DotaLaunch::Result::Unchanged) return "waiting";
    if (const auto busy=busyStatus(); !busy.isEmpty()) return busy;
    if (change==DotaLaunch::Result::Invalid) return "steamConfig";
    if (selectedAccount(root)!=account) return "steamAccount";
    QSaveFile file(path);
    if (!file.open(QIODevice::WriteOnly) || file.write(edited)!=edited.size() ||
        readFile(path)!=original) return "steamConfig";
    if (const auto busy=busyStatus(); !busy.isEmpty()) return busy;
    return file.commit() ? "waiting" : "steamConfig";
}
