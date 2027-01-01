#include <QBuffer>
#include <QCoreApplication>
#include <QCryptographicHash>
#include <QDataStream>
#include <QDirIterator>
#include <QImage>
#include <QSaveFile>
#include <QSettings>
#include <QStandardPaths>
#include <QThreadPool>
#include <windows.h>
#include <shlobj.h>
#include <wrl/client.h>

namespace {
using Microsoft::WRL::ComPtr;

QString iconFile(const QImage &image, const QString &folder) {
    if (image.isNull() || !QDir().mkpath(folder)) return {};
    // PNG frames keep alpha at every Windows display scale.
    constexpr int sizes[]={16,20,24,32,40,48,64,96,128,256};
    QByteArray header,frames;
    QDataStream out(&header,QIODevice::WriteOnly);
    out.setByteOrder(QDataStream::LittleEndian);
    out << quint16(0) << quint16(1) << quint16(std::size(sizes));
    for (int size : sizes) {
        QBuffer frame;
        frame.open(QIODevice::WriteOnly);
        if (!image.scaled(size,size,Qt::IgnoreAspectRatio,Qt::SmoothTransformation).save(&frame,"PNG")) return {};
        out << quint8(size) << quint8(size) << quint16(0) << quint16(1) << quint16(32)
            << quint32(frame.size()) << quint32(6+16*std::size(sizes)+frames.size());
        frames.append(frame.data());
    }
    const auto bytes=header+frames;
    const auto hash=QCryptographicHash::hash(bytes,QCryptographicHash::Sha256).toHex().left(24);
    const auto path=QDir::toNativeSeparators(folder+"/"+hash+".ico");
    QFile existing(path);
    if (existing.open(QIODevice::ReadOnly) && existing.size()==bytes.size() && existing.readAll()==bytes) return path;
    existing.close();
    QSaveFile file(path);
    if (!file.open(QIODevice::WriteOnly) || file.write(bytes)!=bytes.size() || !file.commit()) return {};
    return path;
}

void updateLinks(const QString &folder,const QString &exe,const QString &icon,bool recursive) {
    if (folder.isEmpty()) return;
    // Qt treats Windows .lnk shortcuts as symlinks. Keep them in the file filter.
    QDirIterator entries(folder,{"*.lnk"},QDir::Files,
                         recursive ? QDirIterator::Subdirectories : QDirIterator::NoIteratorFlags);
    while (entries.hasNext()) {
        const auto path=QDir::toNativeSeparators(entries.next()).toStdWString();
        ComPtr<IShellLinkW> link;
        ComPtr<IPersistFile> file;
        if (FAILED(CoCreateInstance(CLSID_ShellLink,nullptr,CLSCTX_INPROC_SERVER,IID_PPV_ARGS(&link))) ||
            FAILED(link.As(&file)) || FAILED(file->Load(path.c_str(),STGM_READ))) continue;
        wchar_t value[MAX_PATH]={};
        if (link->GetPath(value,MAX_PATH,nullptr,SLGP_RAWPATH)!=S_OK ||
            exe.compare(QString::fromWCharArray(value),Qt::CaseInsensitive)!=0) continue;
        int index=0;
        if (link->GetIconLocation(value,MAX_PATH,&index)==S_OK && !index &&
            icon.compare(QString::fromWCharArray(value),Qt::CaseInsensitive)==0) continue;
        if (FAILED(link->SetIconLocation(icon.toStdWString().c_str(),0)) || FAILED(file->Save(nullptr,TRUE))) {
            qWarning()<<"Cannot update shortcut icon"<<QString::fromStdWString(path);
            continue;
        }
        SHChangeNotify(SHCNE_UPDATEITEM,SHCNF_PATHW,path.c_str(),nullptr);
    }
}
}

void syncShellIcon(const QString &key) {
    static QThreadPool queue;
    queue.setMaxThreadCount(1);
    const auto exe=QDir::toNativeSeparators(QCoreApplication::applicationFilePath());
    const auto folder=QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation)+"/seWer/icons";
    const auto pinned=qEnvironmentVariable("APPDATA")+"/Microsoft/Internet Explorer/Quick Launch/User Pinned";
    const auto desktop=QStandardPaths::writableLocation(QStandardPaths::DesktopLocation);
    const auto programs=QStandardPaths::writableLocation(QStandardPaths::ApplicationsLocation);
    queue.clear();
    queue.start([=] {
        const auto icon=iconFile(QImage(":/sewer/assets/"+key+".png"),folder);
        if (icon.isEmpty()) {
            qWarning()<<"Cannot export application icon"<<key;
            return;
        }
        if (FAILED(CoInitializeEx(nullptr,COINIT_APARTMENTTHREADED))) return;
        updateLinks(desktop,exe,icon,false);
        updateLinks(programs,exe,icon,true);
        updateLinks(pinned,exe,icon,true);
        CoUninitialize();

        if (!exe.endsWith("\\app\\seWer.exe",Qt::CaseInsensitive)) return;
        QSettings entry("HKEY_CURRENT_USER\\Software\\Microsoft\\Windows\\CurrentVersion\\Uninstall\\seWer-Qt",QSettings::NativeFormat);
        const auto root=QFileInfo(exe).absoluteDir().absoluteFilePath("..");
        const auto remover=QDir::toNativeSeparators(QDir::cleanPath(root+"/Remove.exe"));
        if (entry.value("UninstallString").toString().compare("\""+remover+"\"",Qt::CaseInsensitive)==0 &&
            entry.value("DisplayIcon").toString()!=icon)
            entry.setValue("DisplayIcon",icon);
    });
}
