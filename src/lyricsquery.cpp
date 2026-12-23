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
// Genius often appends an English gloss or a romanized artist name.
QString withoutGloss(const QString &s,QString *alias=nullptr) {
    static const Re gloss(R"(^(.+?)\s*[\(\[]([^\[\](),]+)[\)\]]$)");
    static const Re cyrillic(R"(\p{Cyrillic})"),latinLetter(R"(\p{Latin})");
    const auto m=gloss.match(s);
    if (!m.hasMatch()) return s;
    const auto main=m.captured(1).trimmed(),note=m.captured(2);
    if ((main.contains(cyrillic) && note.contains(latinLetter) && !note.contains(cyrillic)) ||
        (main.contains(latinLetter) && note.contains(cyrillic) && !note.contains(latinLetter))) {
        if (alias) *alias=note.trimmed();
        return main;
    }
    return s;
}
QStringList artists(QString s) {
    static const Re archive(R"((?:\s+|\s*[\(\[])(?:unofficial(?: \d+)?|archive|архив)[\)\]]?$)",Re::CaseInsensitiveOption);
    static const Re split(R"(\s+(?:[&+×x]|feat\.?|ft\.?|with)\s+|\s*,\s*)",Re::CaseInsensitiveOption);
    s=clean(s);
    if (s.startsWith('@')) s.remove(0,1);
    const auto main=QString(s).remove(archive).trimmed();
    QStringList names{main};
    names.append(main.split(split,Qt::SkipEmptyParts));
    names.append(s);
    const auto originals=names;
    for (const auto &name : originals) {
        QString alias;
        const auto plain=withoutGloss(name,&alias);
        if (!alias.isEmpty()) {
            names.append(plain);
            names.append(alias);
        }
    }
    names.removeAll("");
    names.removeDuplicates();
    return names;
}
const Re credit(R"(\s+(?:[(\[]\s*@|[(\[]?\s*(?:feat(?:uring)?|ft|prod(?:uced)?(?:\s+by)?|prodby|pr)[.\s]+|w/\s*|\+\s*@?|\*\s+))",Re::CaseInsensitiveOption);
QString baseTitle(QString title,QString *version=nullptr) {
    static const Re open(R"([(\[][^)\]]*$)");
    static const Re tail(R"((?:\s*[(\[]([^)\]]*)[)\]]|\s+[-–—]\s+([^-–—]+))$)");
    static const Re variant(R"(\b(?:remix|rmx|rework|edit|vip|bootleg|mash[\s-]?up|nightcore|cover|mix|ремикс|кавер)\s*$|^(?:sped[\s-]*up|slowed|nightcore|live|acoustic|instrumental|karaoke|demo|radio edit|extended|remaster(?:ed)?)\b)",Re::CaseInsensitiveOption|Re::UseUnicodePropertiesOption);
    for (const auto &m : credit.globalMatch(title)) {
        auto prefix=title.left(m.capturedStart()).trimmed();
        if (!prefix.contains(open)) { title=prefix; break; }
    }
    auto suffix=tail.match(title);
    if (suffix.hasMatch() && (suffix.captured(1)+suffix.captured(2)).trimmed().contains(variant)) {
        if (version) *version=norm(suffix.captured());
        title.truncate(suffix.capturedStart());
    }
    return withoutGloss(title.trimmed());
}
}

LyricsQuery::LyricsQuery(const Track &track,bool manual) {
    static const Re dash(R"(\s+[-–—]\s+)");
    const bool embedded=!track.local() && !manual;
    const auto title=clean(track.title);
    auto names=artists(track.artist);
    QStringList broad;
    QList<Pair> alternatives;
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
        if (!name.isEmpty() && !raw.isEmpty()) searches.append({name,raw});
        const QList<Pair> pairs{{a,t},{latin(name,true),alt},{a,raw},{name,t}};
        for (const auto &pair : pairs)
            if (!pair.first.isEmpty() && !pair.second.isEmpty() && !alternatives.contains(pair)) alternatives.append(pair);
        if (!broad.contains(raw)) broad.append(raw);
    };
    auto addSong=[&](const QString &name,const QString &raw,bool uploader=false) {
        QString version;
        const auto base=baseTitle(raw,&version);
        // Keep explicit versions first, but search without production credits first.
        if (version.isEmpty()) add(name,base,uploader);
        add(name,raw,uploader);
        if (!version.isEmpty()) add(name,base,uploader);
        if (embedded && version.isEmpty()) {
            static const Re note(R"(\s+[\(\[][^\[\]()]+[\)\]]$)");
            const auto shortTitle=QString(base).remove(note);
            if (shortTitle!=base && !name.isEmpty()) add(name,shortTitle);
        }
    };
    auto parts=title.split(dash);
    const auto prefix=parts.takeFirst(),suffix=parts.join(" - ");
    if (embedded && !suffix.isEmpty() && baseTitle(title)!=prefix && prefix.size()<=60 &&
        credit.match(" "+suffix).capturedStart()!=0) {
        const bool reversed=std::any_of(names.cbegin(),names.cend(),[&](const QString &name){return norm(name)==norm(suffix);});
        const auto song=reversed ? prefix : suffix;
        for (const auto &name : artists(reversed ? suffix : prefix)) {
            addSong(name,song);
        }
    }
    if (names.isEmpty()) names.append("");
    for (const auto &name : names) {
        addSong(name,title,embedded && !track.publisherArtist);
        if (embedded && !suffix.isEmpty() && norm(name)==norm(prefix)+" archive") add(name,prefix);
    }
    int at=qMin(2,int(searches.size()));
    if (!broad.isEmpty()) searches.insert(at++,Pair{{},broad.first()});
    for (const auto &pair : std::as_const(alternatives)) {
        if (!searches.contains(pair)) searches.insert(at++,pair);
        if (at>=4) break;
    }
    if (broad.size()>1) searches.insert(at,Pair{{},broad.at(1)});
    searches=searches.mid(0,7);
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
        const bool by=c.artists.intersects(credits);
        const bool exact=c.titles.intersects(full) ||
            ((by || c.artists.contains("")) && version.isEmpty() && c.titles.intersects(shortNames));
        if (!exact && !(by && c.titles.intersects(shortNames))) continue;
        if (!by && !c.artists.contains("") && !(c.uploader && exact && norm(name).contains(' '))) continue;
        const int score=(by ? 60 : 0)+(exact ? 35 : 20)-qMin(i,14);
        if (score<=best) continue;
        best=score;
        if (sameVersion) *sameVersion=version==c.version && version==candidates.first().version && (by || c.artists.contains(""));
    }
    return best;
}

int LyricsQuery::matchGenius(const QString &title,const QString &artist) const {
    // Unlike LRCLIB, Genius cannot verify an uploader-only match by duration.
    const auto score=match(title,artist);
    if (score<60 && !searches.isEmpty() && !searches.first().first.isEmpty()) return 0;
    return score;
}
