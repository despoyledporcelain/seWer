#include "wave.h"
#include <QRegularExpression>
#include <QRandomGenerator>
#include <algorithm>

namespace {
QString artist(const Track &track) {
    auto name=track.artist.simplified().toLower();
    if (QStringList{"unknown","unknown artist","неизвестно","неизвестный исполнитель","—"}.contains(name)) return {};
    return name;
}
QHash<QString,QString> dominant(const Tracks &tracks) {
    QHash<QString,QHash<QString,int>> byArtist;
    QHash<QString,QString> best;
    for (const auto &t : tracks) {
        const auto key=artist(t),genre=Wave::group(t);
        if (key.isEmpty() || genre.isEmpty()) continue;
        auto &counts=byArtist[key];
        const int n=++counts[genre];
        if (n>counts.value(best.value(key))) best.insert(key,genre);
    }
    return best;
}
QString bucket(const Track &t,const QHash<QString,QString> &defaults) {
    const auto genre=Wave::group(t);
    if (!genre.isEmpty()) return genre;
    return defaults.value(artist(t),artist(t).isEmpty() ? QString() : t.artist.trimmed());
}
}

QString Wave::group(const Track &t) {
    static const QList<QPair<QString,QRegularExpression>> patterns{
        {"Breakcore",QRegularExpression("break[ -]?core|брейккор")},
        {"Jungle",QRegularExpression("\\bjungle\\b|джангл")},
        {"DnB",QRegularExpression("drum *(?:and|&|n) *bass|\\bdnb\\b|\\bd&b\\b")},
        {"Lo-fi",QRegularExpression("lo[- ]?fi")},
        {"Hyperpop",QRegularExpression("hyper[- ]?pop|хайперпоп")},
        {"Scenecore",QRegularExpression("scene[- ]?core|сценкор")},
        {"Phonk",QRegularExpression("phonk|фонк")},
        {"Hardstyle",QRegularExpression("hardstyle")},
        {"Techno",QRegularExpression("techno")},
        {"House",QRegularExpression("\\bhouse\\b")},
        {"Ambient",QRegularExpression("ambient")},
        {"Shoegaze",QRegularExpression("shoegaze")},
        {"Metal",QRegularExpression("metal")},
        {"Indie",QRegularExpression("\\bindie\\b")},
        {"Rock",QRegularExpression("\\brock\\b|рок")},
        {"Hip-hop",QRegularExpression("hip[- ]?hop|\\brap\\b|\\btrap\\b|рэп|реп(?![а-яё])|хип[- ]?хоп")},
        {"Pop",QRegularExpression("\\bpop\\b")},
        {"Electronic",QRegularExpression("electronic|edm")}
    };
    static const QRegularExpression russian("[а-яё]|russian|ru[- ]?rap");
    static const QRegularExpression ignored("^(all music genres|other|music|audio|unknown|none|new|remix|beats?|\\d+)$");
    const auto tags=(t.tags.isEmpty() ? t.genre : t.tags).trimmed().toLower();
    for (const auto &[label,regex]:patterns) {
        if (!regex.match(tags).hasMatch()) continue;
        if (label=="Hip-hop" && russian.match(tags+" "+artist(t)+" "+t.title.toLower()).hasMatch())
            return "ru-rap";
        return label;
    }
    auto tag=t.genre.trimmed().toLower();
    if (tag.isEmpty() || tag=="all music genres") {
        auto extra=tags;
        if (extra.startsWith("all music genres")) extra=extra.mid(16).trimmed();
        tag=extra.startsWith('"') ? extra.section('"',1,1) : extra.section(' ',0,0);
    }
    if (tag.isEmpty() || ignored.match(tag).hasMatch()) return {};
    return tag.left(1).toUpper()+tag.mid(1,36);
}

QStringList Wave::groups(const Tracks &likes,const Tracks &local,const QStringList &pinned) {
    const auto rows=likes+local;
    const auto defaults=dominant(likes.isEmpty() ? local : likes);
    QHash<QString,int> score;
    QStringList keys;
    for (const auto &t : rows) {
        const auto group=bucket(t,defaults);
        if (group.isEmpty() || (t.local() && !likes.isEmpty() && !score.contains(group))) continue;
        if (++score[group]==1) keys.append(group);
    }
    std::stable_sort(keys.begin(),keys.end(),[&](const auto &a,const auto &b) {
        if (pinned.contains(a)!=pinned.contains(b)) return pinned.contains(a);
        return score.value(a)>score.value(b);
    });
    return keys.mid(0,3);
}

Tracks Wave::select(const Tracks &likes,const QStringList &groups,const QSet<QString> &skip) {
    Tracks pool;
    const auto defaults=dominant(likes);
    QSet<QString> seen=skip;
    for (const auto &t : likes) {
        if (seen.contains(t.key()) || (!groups.isEmpty() && !groups.contains(bucket(t,defaults)))) continue;
        pool << t;
        seen.insert(t.key());
    }
    std::shuffle(pool.begin(),pool.end(),*QRandomGenerator::global());
    return pool;
}

Tracks Wave::seeds(const Tracks &known,const QStringList &groups,const Track &current) {
    Tracks picked;
    QSet<QString> artists,ids;
    const auto defaults=dominant(known);
    auto add=[&](const Track &t) {
        picked.append(t);
        ids.insert(t.key());
        artists.insert(artist(t));
    };
    auto pick=[&](const QString &group) {
        const Track *fallback=nullptr;
        for (const auto &t : known) {
            if (t.local() || ids.contains(t.key()) || (!group.isEmpty() && bucket(t,defaults)!=group)) continue;
            if (!artists.contains(artist(t))) { add(t); return; }
            if (!fallback) fallback=&t;
        }
        if (fallback) add(*fallback);
    };
    if (groups.isEmpty() && current.valid() && !current.local()) add(current);
    for (const auto &group : groups) pick(group);
    if (picked.isEmpty()) pick({});
    if (picked.size()==1) pick(groups.value(0));
    return picked;
}

Tracks Wave::filterRelated(const Tracks &feed,const Tracks &known,const Tracks &likes,const QStringList &groups) {
    if (groups.isEmpty()) return feed;
    QSet<QString> artists,familiar,selected;
    for (const auto &t : known) {
        const auto name=artist(t);
        if (!name.isEmpty()) artists.insert(name);
        selected.insert(t.key());
    }
    for (const auto &t : likes) familiar.insert(t.key());
    Tracks result,other;
    bool novel=false;
    for (const auto &t : feed) {
        const auto genre=group(t);
        if (familiar.contains(t.key()) && !selected.contains(t.key())) continue;
        if (groups.contains(genre) || artists.contains(artist(t)) || selected.contains(t.key())) {
            result.append(t);
            novel|=!familiar.contains(t.key());
        } else if (genre.isEmpty()) other.append(t);
    }
    if (!novel) result.append(other);
    return result;
}

Tracks Wave::mix(const Tracks &known,const Tracks &related,const QSet<QString> &exclude,int novelty) {
    QSet<QString> seen=exclude, familiarKeys;
    Tracks familiar, fresh, result;
    for (const auto &t : known) {
        familiarKeys.insert(t.key());
        if (!seen.contains(t.key())) familiar << t;
        seen.insert(t.key());
    }
    for (const auto &t : related) {
        if (!seen.contains(t.key()) && !familiarKeys.contains(t.key())) fresh << t;
        seen.insert(t.key());
    }
    const double ratio=qBound(0,novelty,100)/100.;
    if (ratio==0 && !familiar.isEmpty()) return familiar.mid(0,24);
    if (ratio==1 && !fresh.isEmpty()) return fresh.mid(0,24);
    int f=0,n=0;
    while (result.size()<24 && (f<familiar.size() || n<fresh.size())) {
        bool preferNew=(result.isEmpty() && ratio>0) || qRound((result.size()+1)*ratio)>n;
        if ((preferNew && n<fresh.size()) || f==familiar.size()) result << fresh[n++];
        else result << familiar[f++];
    }
    return result;
}
