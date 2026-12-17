#include "updater.h"
#include "updatekey.h"
#include <QCoreApplication>
#include <QNetworkReply>
#include <QCryptographicHash>
#include <QJsonDocument>
#include <QProcess>
#include <QDir>
#include <QStandardPaths>
#include <QRegularExpression>
#include <QVersionNumber>
#include <windows.h>
#include <bcrypt.h>

namespace {
const QString base="https://github.com/despoyledporcelain/seWer/releases/";
constexpr qint64 maxInstaller=256LL*1024*1024;

bool authentic(const QByteArray &data,QByteArray signature) {
    auto keyData=QByteArray::fromBase64(updateKey);
    auto hash=QCryptographicHash::hash(data,QCryptographicHash::Sha256);
    BCRYPT_ALG_HANDLE alg=nullptr;
    BCRYPT_KEY_HANDLE key=nullptr;
    if (BCryptOpenAlgorithmProvider(&alg,BCRYPT_RSA_ALGORITHM,nullptr,0)!=0) return false;
    bool ok=false;
    if (BCryptImportKeyPair(alg,nullptr,BCRYPT_RSAPUBLIC_BLOB,&key,
            reinterpret_cast<PUCHAR>(keyData.data()),keyData.size(),0)==0) {
        BCRYPT_PSS_PADDING_INFO padding{BCRYPT_SHA256_ALGORITHM,32};
        ok=BCryptVerifySignature(key,&padding,reinterpret_cast<PUCHAR>(hash.data()),hash.size(),
            reinterpret_cast<PUCHAR>(signature.data()),signature.size(),BCRYPT_PAD_PSS)==0;
        BCryptDestroyKey(key);
    }
    BCryptCloseAlgorithmProvider(alg,0);
    return ok;
}
}

Updater::Updater(QObject *parent):QObject(parent) {
    net.setTransferTimeout(30000);
}

bool Updater::installed() const {
    const auto root=QStandardPaths::writableLocation(QStandardPaths::GenericDataLocation)+"/Programs/seWer-Qt";
    return QFileInfo(root+"/app/seWer.exe")==QFileInfo(QCoreApplication::applicationFilePath())
        && QFileInfo::exists(root+"/Remove.exe");
}

QString Updater::path() const {
    return QStandardPaths::writableLocation(QStandardPaths::CacheLocation)
        +"/updates/seWer-"+version()+".exe";
}

bool Updater::matches(const QString &file,const QString &expected) {
    QFile input(file);
    QCryptographicHash hash(QCryptographicHash::Sha256);
    return input.open(QIODevice::ReadOnly) && input.size()>0 && input.size()<=maxInstaller
        && hash.addData(&input) && hash.result().toHex()==expected.toLatin1();
}

bool Updater::newer(const QString &candidate,const QString &current) {
    static const QRegularExpression stable(R"(\A(?:0|[1-9]\d{0,4})(?:\.(?:0|[1-9]\d{0,4})){2}\z)");
    return stable.match(candidate).hasMatch() && stable.match(current).hasMatch()
        && QVersionNumber::fromString(candidate)>QVersionNumber::fromString(current);
}

QJsonObject Updater::verify(const QByteArray &envelope) {
    const auto wrapper=QJsonDocument::fromJson(envelope).object();
    const auto bytes=QByteArray::fromBase64(wrapper["payload"].toString().toLatin1());
    const auto signature=QByteArray::fromBase64(wrapper["signature"].toString().toLatin1());
    if (signature.size()!=384 || !authentic(bytes,signature)) return {};
    const auto info=QJsonDocument::fromJson(bytes).object();
    static const QRegularExpression sha(R"(\A[a-f0-9]{64}\z)");
    if (!sha.match(info["sha256"].toString()).hasMatch() ||
        !newer(info["version"].toString(),"0.0.0")) return {};
    return info;
}

void Updater::setPhase(const QString &next) {
    state=next;
    emit changed();
}

void Updater::check(bool automatic) {
    if (active || (automatic && (state=="ready" || state=="available"))) return;
    release={};
    auto *reply=net.get(QNetworkRequest(QUrl(base+"latest/download/latest.json")));
    active=reply;
    setPhase("checking");
    reply->setReadBufferSize(65537);
    connect(reply,&QIODevice::readyRead,this,[reply] {
        if (reply->bytesAvailable()>65536) reply->abort();
    });
    connect(reply,&QNetworkReply::finished,this,[this,reply,automatic] {
        reply->deleteLater();
        if (active!=reply) return;
        active.clear();
        if (reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt()==404)
            return setPhase("empty");
        if (reply->error()!=QNetworkReply::NoError) return setPhase("network");
        auto info=verify(reply->readAll());
        if (info.isEmpty()) return setPhase("invalid");
        if (!newer(info["version"].toString(),QCoreApplication::applicationVersion()))
            return setPhase("current");
        release=info;
        if (matches(path(),release["sha256"].toString())) return setPhase("ready");
        setPhase("available");
        if (automatic && installed()) download();
    });
}

void Updater::download() {
    if (active || release.isEmpty() || state=="ready") return;
    if (!QDir().mkpath(QFileInfo(path()).absolutePath())) return setPhase("disk");
    output=std::make_unique<QSaveFile>(path());
    if (!output->open(QIODevice::WriteOnly)) {
        output.reset();
        return setPhase("disk");
    }
    percent=0;
    auto *reply=net.get(QNetworkRequest(QUrl(base+"download/v"+version()+"/seWer-Setup.exe")));
    reply->setReadBufferSize(1024*1024);
    active=reply;
    setPhase("downloading");
    auto digest=std::make_shared<QCryptographicHash>(QCryptographicHash::Sha256);
    auto drain=[this,reply,digest] {
        if (active!=reply || !reply->bytesAvailable()) return;
        const auto data=reply->readAll();
        digest->addData(data);
        if (output->pos()+data.size()>maxInstaller || output->write(data)!=data.size()) {
            cancel();
            setPhase("disk");
        }
    };
    connect(reply,&QIODevice::readyRead,this,drain);
    connect(reply,&QNetworkReply::downloadProgress,this,[this,reply](qint64 n,qint64 total) {
        if (active!=reply || total<=0) return;
        percent=int(100.0*n/total);
        emit changed();
    });
    connect(reply,&QNetworkReply::finished,this,[this,reply,drain,digest] {
        reply->deleteLater();
        drain();
        if (active!=reply) return;
        active.clear();
        auto file=std::move(output);
        if (reply->error()!=QNetworkReply::NoError) return setPhase("network");
        if (digest->result().toHex()!=release["sha256"].toString().toLatin1())
            return setPhase("invalid");
        if (!file->commit()) return setPhase("disk");
        setPhase("ready");
    });
}

void Updater::cancel() {
    if (!active) return;
    auto *reply=active.data();
    active.clear();
    output.reset();
    reply->abort();
    setPhase(release.isEmpty() ? "idle" : "available");
}

void Updater::install() {
    if (state!="ready") return;
    if (!matches(path(),release["sha256"].toString())) return setPhase("invalid");
    const bool restart=installed();
    QStringList args;
    if (restart) args << "--update" << QString::number(QCoreApplication::applicationPid());
    if (!QProcess::startDetached(path(),args,QFileInfo(path()).absolutePath()))
        return setPhase("launch");
    setPhase("started");
    if (restart) QCoreApplication::quit();
}
