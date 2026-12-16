#pragma once
#include "track.h"

namespace SearchText {
QString query(const QString &raw);
QString artist(const QString &raw);
void clean(Track &track);
}
