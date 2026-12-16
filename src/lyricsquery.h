#pragma once
#include "track.h"
#include <QSet>

class LyricsQuery {
public:
    using Pair=QPair<QString,QString>;
    LyricsQuery()=default;
    LyricsQuery(const Track &track,bool manual);
    QList<Pair> searches;
    int match(const QString &title,const QString &artist,bool *sameVersion=nullptr) const;
private:
    struct Candidate {
        QSet<QString> titles;
        QSet<QString> artists;
        QString version;
        bool uploader;
    };
    QList<Candidate> candidates;
};
