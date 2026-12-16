#pragma once
#include <QVariantList>
#include <QUrl>

namespace Waveform {
bool validUrl(const QUrl &url);
QVariantList decode(const QByteArray &bytes,bool png);
}
