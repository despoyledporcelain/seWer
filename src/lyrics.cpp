#include "lyrics.h"
#include <QTimer>
#include <QDateTime>
#include "profile.h"
#include <QCryptographicHash>
#include <QDir>
#include <QFile>
#include <QFileInfo>
#include <QJsonObject>
#include <QJsonArray>
#include <QNetworkReply>
#include <QRegularExpression>
#include <QUrlQuery>
#include <limits>
#include <cmath>

namespace {
const QRegularExpression wordStamp(R"(<(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?>)");
QVariantMap lyricRow(QString raw,qint64 ms,int offset=0) {
    raw=raw.trimmed();
    auto label=raw;
    label.remove(wordStamp);
    QVariantMap row{{"time",ms},{"text",label.trimmed()},
        {"section",ms<0 && label.startsWith('[') && label.endsWith(']')}};
    if (label!=raw && ms>=0) {
        row["raw"]=raw;
        row["offset"]=offset;
    }
    return row;
}

QString cleanGeniusLine(QString text) {
    static const QRegularExpression labels(R"(\[[^\[\]]*\])");
    static const QRegularExpression aside(R"(^(?:\([^()]*\)\s*)+$)");
    static const QRegularExpression footer(R"(^You might also like$|^\d*Embed$|\d+Embed$)",
                                           QRegularExpression::CaseInsensitiveOption);
    text.replace(labels," ");
    text=text.simplified();
    text.remove(footer);
    text=text.trimmed();
    return aside.match(text).hasMatch() ? QString{} : text;
}

QString cleanGeniusText(const QString &text) {
    QStringList lines;
    for (const auto &part : text.split('\n')) {
        const auto line=cleanGeniusLine(part);
        if (!line.isEmpty()) lines.append(line);
    }
    return lines.join('\n');
}

QVariantList cleanGeniusRows(const QVariantList &rows) {
    QVariantList result;
    for (const auto &item : rows) {
        auto row=item.toMap();
        const auto text=cleanGeniusLine(row.value("text").toString());
        if (text.isEmpty()) continue;
        row["text"]=text;
        row["section"]=false;
        result.append(row);
    }
    return result;
}
}

QList<QPair<qint64,int>> Lyrics::words(const QVariantMap &line,qint64 end,qint64 *finishAt) {
    if (finishAt) *finishAt=0;
    const auto start=line.value("time",-1).toLongLong();
    if (start<0 || line.value("section").toBool()) return {};
    if (end<=start) end=start+6000;
    const auto raw=line.value("raw",line.value("text")).toString();
    const auto adjust=line.value("offset").toInt();
    QString clean;
    QList<QPair<int,qint64>> marks;
    int from=0;
    auto tags=wordStamp.globalMatch(raw);
    while (tags.hasNext()) {
        auto match=tags.next();
        clean+=raw.mid(from,match.capturedStart()-from);
        auto time=(match.captured(1).toLongLong()*60+match.captured(2).toInt())*1000
            +match.captured(3).leftJustified(3,'0').toInt()-adjust;
        marks.append({int(clean.size()),time});
        from=match.capturedEnd();
    }
    clean+=raw.mid(from);
    static const QRegularExpression token(R"([\p{L}\p{M}\p{N}]+(?:['’][\p{L}\p{M}\p{N}]+)*)");
    auto matches=token.globalMatch(clean);
    QList<int> starts;
    QList<double> weights;
    while (matches.hasNext()) {
        const auto m=matches.next();
        starts.append(m.capturedStart());
        weights.append(std::sqrt(double(m.capturedLength())));
    }
    if (starts.isEmpty()) return {};
    const int count=starts.size();
    const int leading=clean.indexOf(clean.trimmed());
    const qint64 shift=!marks.isEmpty() && marks.first().second<start-200 ? start-marks.first().second : 0;
    QList<QPair<int,qint64>> anchors{{0,start}};
    int index=0;
    for (auto [position,ms] : std::as_const(marks)) {
        while (index<count && starts.at(index)<position) ++index;
        ms+=shift;
        if (ms<anchors.last().second || ms>end) continue;
        if (anchors.last().first==index) anchors.last().second=ms;
        else anchors.append({index,ms});
    }
    const auto limit=start+std::max(6000LL,count*1400LL);
    if (anchors.last().first<count)
        anchors.append({count,std::min(end,std::max(limit,anchors.last().second+240))});
    if (finishAt) *finishAt=anchors.last().second;
    QList<QPair<qint64,int>> result;
    for (int j=1;j<anchors.size();++j) {
        const auto [first,begin]=anchors.at(j-1);
        const auto [last,finish]=anchors.at(j);
        double weight=0;
        for (int i=first;i<last;++i) weight+=weights.at(i);
        double at=begin;
        for (int i=first;i<last;++i) {
            const int boundary=i+1<count ? starts.at(i+1)-leading : int(clean.trimmed().size());
            result.append({qRound64(at),boundary});
            at+=weights.at(i)*(finish-begin)/weight;
        }
    }
    return result;
}

QVariantList Lyrics::parse(const QString &text) {
    static const QRegularExpression stamp(R"(^\s*\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\])");
    static const QRegularExpression offset(R"(\[offset:\s*([+-]?\d+)\])",QRegularExpression::CaseInsensitiveOption);
    static const QRegularExpression meta(R"(^\[(ar|ti|al|au|by|length|offset|re|ve|tool|id|encoding):)",
                                         QRegularExpression::CaseInsensitiveOption);
    const auto adjust=qBound(-86400000,offset.match(text).captured(1).toInt(),86400000);
    QVariantList list;
    for (QString line : text.split('\n')) {
        QList<int> times;
        line=line.trimmed();
        while (true) {
            auto m=stamp.match(line);
            if (!m.hasMatch()) break;
            auto frac=m.captured(3).leftJustified(3,'0').toInt();
            times << qMax(0,(m.captured(1).toInt()*60+m.captured(2).toInt())*1000+frac-adjust);
            line.remove(0,m.capturedLength());
        }
        line=line.trimmed();
        if (line.isEmpty() || meta.match(line).hasMatch()) continue;
        if (times.isEmpty()) times << -1;
        for (auto ms : times) {
            auto row=lyricRow(line,ms,adjust);
            if (!row.value("text").toString().isEmpty()) list.append(row);
        }
        if (list.size()>8000) break;
    }
    // Repeated LRC time tags often place later choruses above earlier verses.
    if (std::all_of(list.cbegin(),list.cend(),[](const auto &row) {
        return row.toMap().value("time").toInt()>=0;
    })) {
        std::stable_sort(list.begin(),list.end(),[](const auto &a,const auto &b) {
            return a.toMap().value("time").toInt()<b.toMap().value("time").toInt();
        });
    }
    return list;
}

int Lyrics::lineAt(const QVariantList &lines, qint64 ms) {
    int index=-1, best=-1;
    for (int i=0;i<lines.size();++i) {
        int at=lines.at(i).toMap().value("time").toInt();
        if (at>=0 && at<=ms && at>=best) { best=at; index=i; }
    }
    return index;
}

void Lyrics::cancel() {
    stopSync();
    syncSource.clear();
    ++serial;
    for (auto reply : std::exchange(requests,{}))
        if (reply && !reply->isFinished()) reply->abort();
    order.clear();
    active.clear();
    states.clear();
    variants.clear();
    geniusId.clear();
    geniusPath.clear();
    geniusScore=bestScore=0;
    bestLrc.clear();
    lrcError=false;
    geniusQueries.clear();
    lrcUrls.clear();
    emit sourcesChanged();
}

QString Lyrics::queryKey(const Track &t) {
    return t.artist.simplified().toLower()+QChar(1)+t.title.simplified().toLower();
}

QVariantList Lyrics::fromLegacy(const QVariantMap &cache,const Track &t,const QString &source) {
    const auto key=queryKey(t);
    const int duration=qRound(t.duration/1000.);
    auto entry=cache.value(key).toMap();
    for (auto it=cache.cbegin();it!=cache.cend();++it) {
        if (!it.key().startsWith('[')) continue;
        const auto id=QJsonDocument::fromJson(it.key().toUtf8()).array();
        if (id.size()<3 || id.at(0).toInt()!=2 || id.at(1).toString()!=key ||
            id.at(2).toInt()!=duration) continue;
        entry=it.value().toMap();
        break;
    }
    auto alternatives=entry.value("alts").toList();
    if (alternatives.isEmpty()) alternatives.append(entry);
    QVariantList plain;
    for (const auto &variant : std::as_const(alternatives)) {
        if (!source.isNull() && variant.toMap().value("source").toString()!=source) continue;
        const auto lines=variant.toMap().value("lines").toList();
        QVariantList result;
        bool timed=false;
        for (const auto &raw : lines) {
            auto row=raw.toMap();
            const auto text=row.value("text").toString().trimmed().left(4096);
            if (text.isEmpty()) continue;
            bool valid=false;
            double seconds=row.value("t").toDouble(&valid);
            const auto ms=valid && seconds>=0 && seconds<=86400 ? qRound64(seconds*1000) : -1;
            timed|=ms>=0;
            result.append(lyricRow(text,ms));
            if (result.size()>=8000) break;
        }
        if (timed) return result;
        if (plain.isEmpty()) plain=std::move(result);
    }
    return plain;
}

void Lyrics::fetch(const Track &t, const QString &dir, bool online, bool refresh,
                   const QString &legacyDir,bool manual,QStringList sources,const QUrl &stream) {
    cancel();
    if (!t.valid()) { emit result({},"no_track"); return; }
    if (t.local() && !manual) {
        auto info=QFileInfo(t.path);
        for (const auto &ext : {".lrc",".txt"}) {
            QFile f(info.dir().filePath(info.completeBaseName()+ext));
            if (f.open(QIODevice::ReadOnly) && f.size()<=1024*1024) {
                auto list=parse(QString::fromUtf8(f.readAll()));
                if (!list.isEmpty()) { emit result(list,{}); return; }
            }
        }
    }
    const auto key=QCryptographicHash::hash((t.artist+'\n'+t.title+'\n'+QString::number(t.duration)).toUtf8(),
                                           QCryptographicHash::Sha256).toHex();
    cachePath=dir+"/"+key;
    duration=t.duration;
    refreshSync=refresh;
    recordingKey=t.key();
    syncSource=t.local() ? QUrl::fromLocalFile(t.path) : stream;
    if (t.local()) {
        const QFileInfo file(t.path);
        recordingKey+=":"+QString::number(file.size())+":"+QString::number(file.lastModified().toMSecsSinceEpoch());
    }
    order=cleanSources(sources);
    online=online && !order.isEmpty();
    const auto file=cachePath+".json";
    if (!refresh || !online) {
        if (order.isEmpty()) order={"lrclib","genius"};
        QVariantList list;
        for (const auto &name : std::as_const(order)) {
            const auto stored=Profile::read(name=="genius" ? cachePath+".genius.json" : file).object();
            auto rows=parse(stored.value("lyrics").toString());
            if (rows.isEmpty()) rows=stored.value("lines").toArray().toVariantList();
            if (name=="genius") rows=cleanGeniusRows(rows);
            if (rows.isEmpty()) continue;
            if (stored.value("legacy").toBool()) { list=rows; continue; }
            variants[name]=rows;
            states[name]="cached";
        }
        if (variants.isEmpty() && list.isEmpty() && !legacyDir.isEmpty()) {
            if (!cacheRead) {
                legacyCache=Profile::read(legacyDir+"/settings.json").object()
                    .value("lyricsCache").toObject().toVariantMap();
                cacheRead=true;
            }
            for (const auto &name : std::as_const(order)) {
                auto rows=fromLegacy(legacyCache,t,name);
                if (name=="genius") rows=cleanGeniusRows(rows);
                if (rows.isEmpty()) continue;
                variants[name]=rows;
                states[name]="cached";
                const auto path=name=="genius" ? cachePath+".genius.json" : file;
                Profile::write(path,QJsonDocument(QJsonObject{{"lines",QJsonArray::fromVariantList(rows)}}));
            }
            if (variants.isEmpty()) list=fromLegacy(legacyCache,t,QStringLiteral(""));
            if (!list.isEmpty()) Profile::write(file,QJsonDocument(QJsonObject{{"legacy",true},{"lines",QJsonArray::fromVariantList(list)}}));
        }
        if (!variants.isEmpty()) {
            publish();
            if (!online || variants.size()==order.size()) return;
        } else if (!list.isEmpty()) { emit result(list,{}); return; }
    }
    if (!online) { emit result({},"no_lyrics"); return; }
    query=LyricsQuery(t,manual);
    if (query.searches.isEmpty()) {
        if (variants.isEmpty()) emit result({},"no_lyrics");
        return;
    }
    for (const auto &[artist,title] : std::as_const(query.searches)) {
        const auto term=(artist+" "+title).simplified();
        if (!geniusQueries.contains(term)) geniusQueries.append(term);
        if (lrcUrls.size()>=7) continue;
        QUrlQuery q;
        q.addQueryItem("track_name",QString::fromLatin1(QUrl::toPercentEncoding(title)));
        if (!artist.isEmpty()) q.addQueryItem("artist_name",QString::fromLatin1(QUrl::toPercentEncoding(artist)));
        QUrl url("https://lrclib.net/api/search");
        url.setQuery(q);
        lrcUrls.append(url);
    }
    if (!query.searches.first().first.isEmpty() && duration>=1000 && duration<=3600000) {
        QUrl direct=lrcUrls.first();
        direct.setPath("/api/get");
        QUrlQuery q(direct);
        q.addQueryItem("duration",QString::number(qRound(duration/1000.)));
        direct.setQuery(q);
        lrcUrls.prepend(direct);
    }
    deadline=QDeadlineTimer(9000);
    for (const auto &name : std::as_const(order))
        if (!variants.contains(name)) states[name]="searching";
    if (variants.isEmpty()) emit result({},"loading");
    emit sourcesChanged();
    if (states.value("lrclib")=="searching") lookupLrc(0);
    if (states.value("genius")=="searching") lookupGenius(0);
}

QStringList Lyrics::cleanSources(const QStringList &sources) {
    QStringList order;
    for (const auto &name : sources)
        if ((name=="lrclib" || name=="genius") && !order.contains(name)) order.append(name);
    return order;
}

QVariantList Lyrics::sources() const {
    QVariantList rows;
    for (const auto &name : order) {
        if (!states.contains(name)) continue;
        const auto it=variants.constFind(name);
        const bool synced=it!=variants.cend() && std::any_of(it->cbegin(),it->cend(),[](const QVariant &row){
            return row.toMap().value("time",-1).toLongLong()>=0;
        });
        const bool partial=name=="genius" && synced && std::any_of(it->cbegin(),it->cend(),[](const QVariant &row){
            return row.toMap().value("time",-1).toLongLong()<0;
        });
        rows.append(QVariantMap{{"id",name},{"state",states.value(name)},{"active",active==name},{"partial",partial},
                                {"available",it!=variants.cend()},{"synced",synced}});
    }
    return rows;
}

void Lyrics::select(const QString &name) {
    if (!variants.contains(name)) return;
    if (active==name) {
        if (name=="genius" && states.value(name).startsWith("sync_")) syncGenius();
        return;
    }
    stopSync();
    active=name;
    emit result(variants.value(name),{});
    if (name=="genius") syncGenius();
    emit sourcesChanged();
}

void Lyrics::publish() {
    // A faster fallback must not override a preferred source or a manual selection.
    if (active.isEmpty()) {
        bool error=true;
        for (const auto &name : std::as_const(order)) {
            if (states.value(name)=="searching") { emit sourcesChanged(); return; }
            if (variants.contains(name)) { select(name); return; }
            if (states.value(name)=="miss") error=false;
        }
        emit result({},error ? "network" : "no_lyrics");
    }
    emit sourcesChanged();
}

void Lyrics::complete(const QString &name,const QVariantList &lines,bool failed) {
    if (!lines.isEmpty()) {
        const auto file=cachePath+(name=="genius" ? ".genius.json" : ".json");
        Profile::write(file,QJsonDocument(QJsonObject{{"lines",QJsonArray::fromVariantList(lines)}}));
        variants[name]=lines;
        states[name]="found";
    } else states[name]=failed ? "error" : "miss";
    publish();
}

void Lyrics::get(const QUrl &url,std::function<void(QByteArray,bool)> done) {
    if (deadline.hasExpired()) { done({},true); return; }
    QNetworkRequest req(url);
    req.setAttribute(QNetworkRequest::RedirectPolicyAttribute,QNetworkRequest::SameOriginRedirectPolicy);
    req.setRawHeader("User-Agent","seWer Qt (https://github.com/despoyledporcelain/seWer)");
    const bool lrc=url.host()=="lrclib.net";
    if (lrc) req.setRawHeader("Lrclib-Client",req.rawHeader("User-Agent"));
    auto *reply=net->get(req);
    requests.append(reply);
    QTimer::singleShot(int(qMin<qint64>(deadline.remainingTime(),lrc ? 2200 : 4000)),
                       reply,[reply] { if (!reply->isFinished()) reply->abort(); });
    connect(reply,&QNetworkReply::readyRead,reply,[reply] {
        if (reply->bytesAvailable()>4*1024*1024) reply->abort();
    });
    connect(reply,&QNetworkReply::finished,this,[this,reply,id=serial,done=std::move(done)] {
        reply->deleteLater();
        if (id!=serial) return;
        requests.removeAll(reply);
        const auto code=reply->attribute(QNetworkRequest::HttpStatusCodeAttribute).toInt();
        if (code==404) done({},false);
        else if (reply->error()!=QNetworkReply::NoError || code!=200) done({},true);
        else done(reply->readAll(),false);
    });
}

void Lyrics::lookupLrc(int index) {
    if (index>=lrcUrls.size() || deadline.hasExpired()) {
        complete("lrclib",bestLrc,lrcError || deadline.hasExpired());
        return;
    }
    get(lrcUrls.at(index),[this,index](QByteArray bytes,bool failed) {
        const auto doc=QJsonDocument::fromJson(bytes);
        auto rows=doc.toVariant().toList();
        if (doc.isObject()) rows.append(doc.toVariant());
        lrcError|=failed || (!bytes.isEmpty() && doc.isNull());
        for (const auto &row : rows) {
            const auto record=row.toMap();
            if (record.value("instrumental").toBool()) continue;
            bool same=false;
            const auto title=record.value("trackName",record.value("name")).toString();
            int score=query.match(title,record.value("artistName").toString(),&same);
            if (!score) continue;
            const double seconds=record.value("duration").toDouble();
            const auto delta=duration>0 && seconds>0 ? std::abs(seconds-duration/1000.) : 1e6;
            if (score<60 && !query.searches.first().first.isEmpty() && delta>qMax(8.,duration*0.00008)) continue;
            auto lines=parse(record.value("syncedLyrics").toString());
            const bool timed=same && delta<=2.5 && std::any_of(lines.cbegin(),lines.cend(),[](const QVariant &v) {
                return v.toMap().value("time",-1).toInt()>=0;
            });
            if (!timed) {
                auto plain=parse(record.value("plainLyrics").toString());
                if (!plain.isEmpty()) lines=plain;
                for (auto &line : lines) line=lyricRow(line.toMap().value("text").toString(),-1);
            }
            score+=(timed ? 18 : 0)+qRound(qMax(0.,5-delta));
            if (!lines.isEmpty() && score>bestScore) { bestScore=score; bestLrc=lines; }
        }
        const bool direct=lrcUrls.at(index).path()=="/api/get";
        if (bestScore>=107 || (failed && !direct)) complete("lrclib",bestLrc,lrcError);
        else lookupLrc(index+1);
    });
}

namespace {
QString entities(const QString &raw) {
    static const QRegularExpression entity(R"(&#(x[0-9a-f]+|\d+);)",QRegularExpression::CaseInsensitiveOption);
    QString text;
    qsizetype start=0;
    for (const auto &match : entity.globalMatch(raw)) {
        auto number=match.captured(1);
        const bool hex=number.startsWith('x',Qt::CaseInsensitive);
        const char32_t cp=number.mid(hex?1:0).toUInt(nullptr,hex?16:10);
        text+=raw.mid(start,match.capturedStart()-start);
        if (cp && cp<=0x10ffff && !(cp>=0xd800 && cp<=0xdfff)) text+=QString::fromUcs4(&cp,1);
        start=match.capturedEnd();
    }
    text+=raw.mid(start);
    return text.replace("&lt;","<").replace("&gt;",">").replace("&quot;","\"")
        .replace("&apos;","'").replace("&nbsp;"," ").replace("&amp;","&");
}
}

QString Lyrics::geniusText(const QString &html) {
    static const QRegularExpression tag(R"(<(/?)([a-z0-9]+)\b[^>]*>)",QRegularExpression::CaseInsensitiveOption);
    static const QRegularExpression container(R"(data-lyrics-container\s*=\s*['"]true['"])",QRegularExpression::CaseInsensitiveOption);
    static const QRegularExpression exclude(R"(data-exclude-from-selection\s*=\s*['"]true['"])",QRegularExpression::CaseInsensitiveOption);
    int depth=0,skip=0;
    qsizetype start=0;
    QString part;
    QStringList chunks;
    for (const auto &match : tag.globalMatch(html)) {
        if (depth && !skip) part+=html.mid(start,match.capturedStart()-start);
        start=match.capturedEnd();
        const auto name=match.captured(2).toLower();
        if (name=="br" && depth && !skip) part+='\n';
        if (name!="div") continue;
        if (match.captured(1).isEmpty()) {
            if (!depth && !match.captured().contains(container)) continue;
            ++depth;
            if (!skip && match.captured().contains(exclude)) skip=depth;
        } else if (depth) {
            if (skip==depth) skip=0;
            if (!--depth) {
                const auto decoded=entities(part).trimmed();
                if (!decoded.isEmpty()) chunks.append(decoded);
                part.clear();
            }
        }
    }
    return cleanGeniusText(chunks.join('\n'));
}

void Lyrics::lookupGenius(int index) {
    if (index>=geniusQueries.size() || deadline.remainingTime()<=2000) {
        if (geniusId.isEmpty()) complete("genius",{},deadline.remainingTime()<=2000);
        else readSong(geniusId);
        return;
    }
    const auto term=QUrl::toPercentEncoding(geniusQueries.at(index));
    get(QUrl::fromEncoded("https://genius.com/api/search/song?q="+term),[this,index](QByteArray data,bool failed) {
        const auto doc=QJsonDocument::fromJson(data);
        const auto response=doc.object().value("response");
        failed|=!response["sections"].isArray();
        const auto sections=response["sections"].toArray();
        for (const auto &raw : sections) {
            const auto section=raw.toObject();
            if (section["type"].toString()!="song") continue;
            const auto hits=section["hits"].toArray();
            for (const auto &hit : hits) {
                const auto song=hit.toObject()["result"].toObject();
                const auto id=song["id"].toInteger();
                if (id<=0 || song["lyrics_state"].toString()=="instrumental" ||
                    song["lyrics_state"].toString()=="unreleased") continue;
                auto artist=song["primary_artist_names"].toString();
                if (artist.isEmpty()) artist=song["primary_artist"]["name"].toString();
                int score=query.matchGenius(song["title"].toString(),artist);
                const auto primary=song["primary_artist"]["name"].toString();
                if (!primary.isEmpty() && primary!=artist)
                    score=qMax(score,query.matchGenius(song["title"].toString(),primary));
                if (score>geniusScore) {
                    geniusScore=score;
                    geniusId=QString::number(id);
                    const auto path=song["path"].toString();
                    static const QRegularExpression slug(R"(^/[a-zA-Z0-9_-]+-lyrics$)");
                    geniusPath=slug.match(path).hasMatch() ? path : "/songs/"+geniusId;
                }
            }
        }
        if (geniusScore>=90 || (failed && !geniusId.isEmpty()) ||
            (geniusScore>0 && query.searches.first().first.isEmpty())) readSong(geniusId);
        else if (failed) complete("genius",{},true);
        else lookupGenius(index+1);
    });
}

void Lyrics::readSong(const QString &id) {
    auto plain=[](const QString &text) {
        QVariantList lines;
        for (const auto &line : text.split('\n',Qt::SkipEmptyParts)) {
            lines.append(lyricRow(line,-1));
            if (lines.size()>=8000) break;
        }
        return lines;
    };
    get(QUrl("https://genius.com"+geniusPath),[this,id,plain](QByteArray html,bool error) {
        const auto text=geniusText(QString::fromUtf8(html));
        if (!text.isEmpty()) { complete("genius",plain(text),false); return; }
        get(QUrl("https://genius.com/api/songs/"+id),[this,error,plain](QByteArray bytes,bool failed) {
            const auto doc=QJsonDocument::fromJson(bytes);
            const auto lyrics=doc.object().value("response")["song"]["lyrics"];
            complete("genius",plain(cleanGeniusText(lyrics.toString())),error || failed || !lyrics.isString());
        });
    });
}
