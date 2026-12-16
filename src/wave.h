#pragma once
#include "track.h"
#include <QSet>

namespace Wave {
QString group(const Track &t);
QStringList groups(const Tracks &likes, const Tracks &local, const QStringList &pinned);
Tracks select(const Tracks &likes,const QStringList &groups,const QSet<QString> &skip);
Tracks seeds(const Tracks &known,const QStringList &groups,const Track &current);
Tracks filterRelated(const Tracks &feed,const Tracks &known,const Tracks &likes,const QStringList &groups);
Tracks mix(const Tracks &known, const Tracks &related, const QSet<QString> &exclude, int novelty);
}
