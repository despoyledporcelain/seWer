#pragma once
#include <QByteArray>

namespace DotaLaunch {
enum class Result { Invalid, Unchanged, Changed };
Result ensureFlag(QByteArray &document);
}
