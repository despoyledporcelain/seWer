#include "lyricsquery.h"
#include <QRegularExpression>

namespace {
using Re=QRegularExpression;
QString clean(QString s) {
    static const Re noise(R"([\p{Extended_Pictographic}\p{Cf}\x{FE0F}\x{1F3FB}-\x{1F3FF}]|\s+(?:#[\p{L}\p{N}_]+)+(?=\s|$))");
    static const Re edges(R"(^[^\p{L}\p{N}@(\[]+|[^\p{L}\p{N}\p{M})\]!?'’]+$)");
    return s.normalized(QString::NormalizationForm_KC).remove(noise).replace('_',' ').remove(edges).simplified();
}
QString norm(QString s) {
    static const Re accents(R"([\x{0300}-\x{036f}'’])");
    static const Re spaces(R"([^\p{L}\p{N}\p{M}]+)");
    return s.normalized(QString::NormalizationForm_KD).toCaseFolded().replace("ё","е")
        .remove(accents).replace(spaces," ").simplified();
}
QString latin(const QString &s,bool shortH) {
    static const QStringList alphabet={"a","b","v","g","d","e","zh","z","i","i","k","l","m","n","o","p",
        "r","s","t","u","f","kh","ts","ch","sh","shch","","y","","e","yu","ya"};
    QString result;
    for (auto ch : s) {
        const auto code=ch.toLower().unicode();
        if (code==u'ё') result+='e';
        else if (shortH && code==u'х') result+='h';
        else if (code>=u'а' && code<=u'я') result+=alphabet.at(code-u'а');
        else result+=ch;
    }
    return result;
}
QSet<QString> forms(const QString &s) {
    return {norm(s),norm(latin(s,false)),norm(latin(s,true))};
}
QStringList artists(QString s) {
    static const Re archive(R"(\s*\((?:unofficial(?: \d+)?|archive)\)$)",Re::CaseInsensitiveOption);
    static const Re split(R"(\s+(?:[&+×x]|feat\.?|ft\.?|with)\s+|\s*,\s*)",Re::CaseInsensitiveOption);
    s=clean(s);
    QStringList names{s,QString(s).remove(archive)};
    names.append(s.split(split,Qt::SkipEmptyParts));
    names.removeAll("");
    names.removeDuplicates();
    return names;
}
const Re credit(R"(\s+(?:[(\[]\s*@|[(\[]?\s*(?:feat(?:uring)?|ft|prod(?:uced)?(?:\s+by)?|prodby|pr)[.\s]+|w/\s*|\+\s*@?|\*\s+))",Re::CaseInsensitiveOption);
QString baseTitle(QString title,QString *version=nullptr) {
    static const Re open(R"([(\[][^)\]]*$)");
    static const Re tail(R"((?:\s*[(\[]([^)\]]*)[)\]]|\s+[-–—]\s+([^-–—]+))$)");
    static const Re variant(R"(\b(?:remix|rmx|rework|edit|vip|bootleg|mash[\s-]?up|nightcore|cover|mix)\s*$|^(?:sped[\s-]*up|slowed|nightcore|live|acoustic|instrumental|karaoke|demo|radio edit|extended|remaster(?:ed)?)\b)",Re::CaseInsensitiveOption);
    for (const auto &m : credit.globalMatch(title)) {
        auto prefix=title.left(m.capturedStart()).trimmed();
        if (!prefix.contains(open)) { title=prefix; break; }
    }
    auto suffix=tail.match(title);
    if (suffix.hasMatch() && (suffix.captured(1)+suffix.captured(2)).trimmed().contains(variant)) {
        if (version) *version=norm(suffix.captured());
        title.truncate(suffix.capturedStart());
    }
    return title.trimmed();
}
}

LyricsQuery::LyricsQuery(const Track &track,bool manual) {
    static const Re dash(R"(\s+[-–—]\s+)");
    const bool embedded=!track.local() && !manual;
    const auto title=clean(track.title);
    auto names=artists(track.artist);
    const auto base=baseTitle(title);
    QStringList broad;
    QSet<QString> seen;
    auto add=[&](const QString &name,const QString &raw,bool uploader=false) {
        const auto key=norm(name)+QChar(1)+norm(raw);
        if (norm(raw).isEmpty() || seen.contains(key) || candidates.size()>=24) return;
        seen.insert(key);
        QString version;
        baseTitle(raw,&version);
        candidates.append(Candidate{forms(raw),forms(name),version,uploader});
        const auto a=latin(name,false),t=latin(raw,false);
        const auto alt=latin(raw,true);
        const QList<Pair> pairs{{name,raw},{a,t},{latin(name,true),alt},{a,raw},{name,t}};
        for (const auto &pair : pairs)
            if (!pair.first.isEmpty() && !pair.second.isEmpty() && !searches.contains(pair)) searches.append(pair);
        for (const auto &v : {raw,t,alt}) if (!v.isEmpty() && !broad.contains(v)) broad.append(v);
    };
    auto parts=title.split(dash);
    const auto prefix=parts.takeFirst(),suffix=parts.join(" - ");
    if (embedded && !suffix.isEmpty() && base!=prefix && prefix.size()<=60 &&
        credit.match(" "+suffix).capturedStart()!=0) {
        const bool reversed=std::any_of(names.cbegin(),names.cend(),[&](const QString &name){return norm(name)==norm(suffix);});
        const auto song=reversed ? prefix : suffix;
        for (const auto &name : artists(reversed ? suffix : prefix)) {
            add(name,song);
            add(name,baseTitle(song));
        }
    }
    if (names.isEmpty()) names.append("");
    for (const auto &name : names) {
        add(name,title,embedded && !track.publisherArtist);
        add(name,base,embedded && !track.publisherArtist);
        if (embedded && !suffix.isEmpty() && norm(name)==norm(prefix)+" archive") add(name,prefix);
    }
    int at=qMin(3,int(searches.size()));
    for (const auto &song : broad.mid(0,2)) searches.insert(at++,Pair{{},song});
    searches=searches.mid(0,9);
}

int LyricsQuery::match(const QString &title,const QString &artist,bool *sameVersion) const {
    QString version;
    const auto name=clean(title),base=baseTitle(name,&version);
    const auto full=forms(name),shortNames=forms(base);
    QSet<QString> credits;
    for (const auto &by : artists(artist)) credits.unite(forms(by));
    int best=0;
    for (int i=0;i<candidates.size();++i) {
        const auto &c=candidates.at(i);
        const bool exact=c.titles.intersects(full);
        const bool by=c.artists.intersects(credits);
        if (!exact && !(by && c.titles.intersects(shortNames))) continue;
        if (!by && !c.artists.contains("") && !(c.uploader && exact && norm(name).contains(' '))) continue;
        const int score=(by ? 60 : 0)+(exact ? 35 : 20)-qMin(i,14);
        if (score<=best) continue;
        best=score;
        if (sameVersion) *sameVersion=version==c.version && version==candidates.first().version && (by || c.artists.contains(""));
    }
    return best;
}
