#include "recapexport.h"
#include <QClipboard>
#include <QGuiApplication>
#include <QQuickItemGrabResult>
#include <QSaveFile>

void RecapExport::save(QQuickItem *card,const QUrl &file) {
    if (!file.isLocalFile() || !file.toLocalFile().endsWith(".png",Qt::CaseInsensitive)) {
        emit finished(false,false);
        return;
    }
    render(card,file.toLocalFile(),false);
}

void RecapExport::copy(QQuickItem *card) {
    render(card,{},true);
}

void RecapExport::render(QQuickItem *card,const QString &path,bool copyImage) {
    const QSize target(1080,1350);
    if (!card || !card->isVisible()) { emit finished(false,copyImage); return; }
    auto result=card->grabToImage(target);
    if (!result) { emit finished(false,copyImage); return; }
    connect(result.data(),&QQuickItemGrabResult::ready,this,[this,result,path,target,copyImage] {
        auto image=result->image();
        if (image.isNull()) { emit finished(false,copyImage); return; }
        if (image.size()!=target)
            image=image.scaled(target,Qt::IgnoreAspectRatio,Qt::SmoothTransformation);
        image.setDevicePixelRatio(1);
        if (copyImage) {
            auto *clipboard=QGuiApplication::clipboard();
            if (clipboard) clipboard->setImage(image);
            emit finished(clipboard!=nullptr,true);
        } else {
            QSaveFile file(path);
            emit finished(file.open(QIODevice::WriteOnly) && image.save(&file,"PNG") && file.commit(),false);
        }
    },Qt::SingleShotConnection);
}
