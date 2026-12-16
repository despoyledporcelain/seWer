#include "searchtext.h"
#include <QRegularExpression>

namespace {
using Re=QRegularExpression;

QString squeeze(QString text) {
    static const Re ornaments(R"([0-9#*]\x{FE0F}?\x{20E3}|[\p{Extended_Pictographic}\x{1F1E6}-\x{1F1FF}\x{1F3FB}-\x{1F3FF}\x{FE0F}\x{FE0E}\x{200D}\x{13000}-\x{1345F}†‡✝✞☨☦☧♰♱✟✠★☆✦✧✩✪✫✬✭✮✯✰⋆⁂⁎❖◈◆◇■□▲△▼▽●○▪▫▸▹►◄❦❧☙✿❀☬⸸⛧⛥]+|<+\s*3|[(（\[【{「『][^)）\]】}」』]*[)）\]】}」』])");
    static const Re tail(R"(\s+(?:w/|prod\b\.?|pr\.)\s*\S.*$)",Re::CaseInsensitiveOption);
    static const Re marks(R"((?:^|[\s_+])(?:[#@][\p{L}\p{N}_-]+)+)");
    static const Re noise(R"(\bofficial\s*(?:music\s*)?video\b|\bhq\b)",Re::CaseInsensitiveOption);
    static const Re separators(R"((?:\s*[+\-–—|,·*]\s*){2,}|^[\s+\-–—|,·*]+|[\s+\-–—|,·*]+$)");
    return text.replace(ornaments," ").remove(tail).replace(marks," ").replace(noise," ")
               .replace(separators," ").simplified();
}
}

QString SearchText::query(const QString &raw) {
    auto cleaned=squeeze(raw);
    if (!cleaned.isEmpty()) return cleaned;
    cleaned=QString(raw).replace('#',' ').replace('@',' ').simplified();
    return cleaned.isEmpty() ? raw.trimmed() : cleaned;
}

QString SearchText::artist(const QString &raw) {
    static const Re excluded(R"([^\-\p{Latin}\p{Cyrillic}\p{Greek}\p{M}0-9\x{1D400}-\x{1D7FF}\x{2100}-\x{214F}\x{FF21}-\x{FF3A}\x{FF41}-\x{FF5A}\x{FF10}-\x{FF19}\s.,'’"“”«»!?&+_–—*÷()\[\]/|·×:;%$]+)");
    static const Re debris(R"((?:^|\s)(?:\p{M}+|[_^~*=+|<>\\/·]+(?=\s|$)))");
    static const Re commas(R"((?:\s*,\s*)+)");
    static const Re edges(R"(^[\s,;:.|+·*/\\\-–—]+|[\s,;:.|+·*/\\\-–—]+$)");
    static const Re letters(R"([\p{L}0-9])");
    auto name=squeeze(raw);
    name.replace(excluded," ").replace(debris," ").replace(commas,", ").remove(edges);
    return name.contains(letters) ? name.simplified() : raw.trimmed();
}

void SearchText::clean(Track &track) {
    static const Re feat(R"(\s*[(\[]?\s*\b(?:feat|ft|featuring)[\s.].*$)",Re::CaseInsensitiveOption);
    static const Re dash(R"(\s+[-–—]\s+)");
    static const Re punctuation(R"([^\p{L}\p{N}])");
    auto title=track.title.simplified().remove(feat);
    auto name=track.artist.simplified().remove(feat);
    auto parts=title.split(dash);
    if (parts.size()>1) {
        const auto prefix=parts.takeFirst().trimmed();
        const auto rest=parts.join(' ').trimmed();
        if (!rest.isEmpty() && !track.publisherArtist && prefix.size()<=60) {
            name=prefix;
            title=rest;
        } else if (!rest.isEmpty() && prefix.toCaseFolded().remove(punctuation)==name.toCaseFolded().remove(punctuation)) {
            title=rest;
        }
    }
    const auto display=squeeze(title);
    if (!display.isEmpty()) track.title=display;
    const auto by=artist(name);
    if (!by.isEmpty()) track.artist=by;
}
