#include "spotifyarchive.h"
#include <QFile>
#include <QFileInfo>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QRegularExpression>
#include <QtEndian>
#include <zlib.h>

namespace SpotifyArchive {
namespace {
constexpr qint64 maxBytes=64*1024*1024;
constexpr int maxTracks=100000;
constexpr int maxLists=5000;

struct Reader {
    Result result;
    qint64 remaining=maxBytes;
    int count=0;

    bool append(Playlist &list,const QJsonObject &obj) {
        if (++count>maxTracks) return false;
        Song song;
        song.title=obj.value("trackName").toString(obj.value("track").toString()).simplified();
        song.artist=obj.value("artistName").toString(obj.value("artist").toString()).simplified();
        song.uri=obj.value("trackUri").toString(obj.value("uri").toString());
        if (!song.uri.startsWith("spotify:track:") || song.uri.size()>100) song.uri.clear();
        song.duration=obj.value("durationMs").toInteger(obj.value("duration_ms").toInteger());
        if (song.duration<0 || song.duration>86400000) song.duration=0;
        if (song.artist.isEmpty() || song.title.isEmpty() || song.artist.size()>512 || song.title.size()>512)
            ++result.skipped;
        else list.tracks.append(std::move(song));
        return true;
    }

    bool parse(const QByteArray &bytes) {
        remaining-=bytes.size();
        const auto root=QJsonDocument::fromJson(bytes).object();
        if (root.value("tracks").isArray()) {
            if (result.lists.isEmpty() || !result.lists.first().likes)
                result.lists.prepend(Playlist{{},{},true});
            const auto rows=root.value("tracks").toArray();
            for (const auto &row : rows)
                if (!append(result.lists.first(),row.toObject())) return false;
        }
        if (root.value("playlists").isArray()) {
            const auto groups=root.value("playlists").toArray();
            for (const auto &group : groups) {
                const auto data=group.toObject();
                if (!data.value("items").isArray() || result.lists.size()>=maxLists) return false;
                Playlist list;
                list.name=data.value("name").toString().simplified().left(96);
                if (list.name.isEmpty()) list.name="Spotify";
                const auto items=data.value("items").toArray();
                for (const auto &item : items)
                    if (!append(list,item.toObject().value("track").toObject())) return false;
                if (!list.tracks.isEmpty()) result.lists.append(std::move(list));
            }
        }
        return root.value("tracks").isArray() || root.value("playlists").isArray();
    }

    // Read only the account data JSON entries, never extract paths. Accept
    // standard single-disk ZIP (stored or deflated), with bounded output.
    static quint16 word(const QByteArray &b,int i) { return qFromLittleEndian<quint16>(b.constData()+i); }
    static quint32 dword(const QByteArray &b,int i) { return qFromLittleEndian<quint32>(b.constData()+i); }
    bool entry(QFile &file,const QByteArray &header,const QByteArray &name) {
        const qint64 packed=dword(header,20),size=dword(header,24);
        if (!size || size>remaining || !packed || packed>maxBytes || (word(header,8)&1) ||
            !file.seek(dword(header,42))) return false;
        const auto local=file.read(30);
        if (local.size()!=30 || dword(local,0)!=0x04034b50 || word(local,8)!=word(header,10) ||
            word(local,26)!=name.size() || file.read(name.size())!=name || file.skip(word(local,28))!=word(local,28))
            return false;
        auto bytes=file.read(packed);
        if (bytes.size()!=packed) return false;
        if (word(header,10)==8) {
            QByteArray raw(size,Qt::Uninitialized);
            z_stream stream{};
            stream.next_in=reinterpret_cast<Bytef *>(bytes.data());
            stream.avail_in=uInt(packed);
            stream.next_out=reinterpret_cast<Bytef *>(raw.data());
            stream.avail_out=uInt(size);
            if (inflateInit2(&stream,-MAX_WBITS)!=Z_OK) return false;
            const auto status=inflate(&stream,Z_FINISH);
            inflateEnd(&stream);
            if (status!=Z_STREAM_END || stream.total_out!=size || stream.total_in!=packed) return false;
            bytes=std::move(raw);
        } else if (word(header,10)!=0 || packed!=size) return false;
        return crc32(0,reinterpret_cast<const Bytef *>(bytes.constData()),uInt(size))==dword(header,16)
            && parse(bytes);
    }
    bool zip(QFile &file) {
        if (!file.seek(qMax<qint64>(0,file.size()-65557))) return false;
        const auto tail=file.read(65557);
        const int end=tail.lastIndexOf("PK\x05\x06");
        if (end<0 || end+22>tail.size() || end+22+word(tail,end+20)!=tail.size() ||
            dword(tail,end+4)!=0 || word(tail,end+8)!=word(tail,end+10)) return false;
        qint64 offset=dword(tail,end+16);
        const int entries=word(tail,end+10);
        if (entries>10000) return false;
        static const QRegularExpression wanted(R"(^(YourLibrary|Playlists?)[_ -]?\d*\.json$)",
                                                QRegularExpression::CaseInsensitiveOption);
        for (int i=0;i<entries;++i) {
            if (!file.seek(offset)) return false;
            const auto header=file.read(46);
            if (header.size()!=46 || dword(header,0)!=0x02014b50 || word(header,28)>4096) return false;
            const auto name=file.read(word(header,28));
            if (name.size()!=word(header,28)) return false;
            offset+=46+name.size()+word(header,30)+word(header,32);
            const auto base=QString::fromUtf8(name).replace('\\','/').section('/',-1);
            if (wanted.match(base).hasMatch() && !entry(file,header,name)) return false;
        }
        return true;
    }
};
}

QString playlistId(const QString &input) {
    static const QRegularExpression link(
        R"(\A(?:https://open\.spotify\.com/(?:(?:intl-[a-zA-Z-]+|embed)/)?playlist/|spotify:playlist:)([a-zA-Z0-9]{22})/?(?:[?#][^\s]*)?\z)");
    return link.match(input.trimmed()).captured(1);
}

Result publicPlaylist(const QByteArray &html,const QString &id) {
    // The public player exposes a finite list. Ignore all playback URLs
    // and unrelated state, and never evaluate scripts from the page.
    const auto tag=html.indexOf("id=\"__NEXT_DATA__\"");
    const auto start=tag>=0 ? html.indexOf('>',tag) : -1;
    const auto end=start>=0 ? html.indexOf("</script>",start) : -1;
    if (end<=start) return {{},0,"unavailable"};
    const auto props=QJsonDocument::fromJson(html.mid(start+1,end-start-1)).object()
                         .value("props").toObject().value("pageProps").toObject();
    if (props.value("description").toString().contains("not available in your country",Qt::CaseInsensitive))
        return {{},0,"region"};
    const auto entity=props.value("state").toObject().value("data").toObject().value("entity").toObject();
    if (entity.value("uri").toString()!="spotify:playlist:"+id || !entity.value("trackList").isArray())
        return {{},0,"unavailable"};
    Playlist list;
    list.name=entity.value("name").toString().simplified().left(96);
    if (list.name.isEmpty()) list.name="Spotify";
    Reader reader;
    const auto rows=entity.value("trackList").toArray();
    for (const auto &row : rows) {
        const auto track=row.toObject();
        if (!track.value("uri").toString().startsWith("spotify:track:")) { ++reader.result.skipped; continue; }
        if (!reader.append(list,{{"track",track.value("title")},{"artist",track.value("subtitle")},
                                 {"uri",track.value("uri")},{"durationMs",track.value("duration")}}))
            return {{},0,"format"};
    }
    if (list.tracks.isEmpty()) return {{},0,"empty"};
    reader.result.lists.append(std::move(list));
    return std::move(reader.result);
}

Result read(const QList<QUrl> &paths) {
    Reader reader;
    if (paths.size()>512) return {{},0,"format"};
    for (const auto &url : paths) {
        QFile file(url.toLocalFile());
        if (!url.isLocalFile() || !file.open(QIODevice::ReadOnly)) return {{},0,"file"};
        if (QFileInfo(file).suffix().compare("zip",Qt::CaseInsensitive)==0) {
            if (!reader.zip(file)) return {{},0,"format"};
        } else if (file.size()>reader.remaining || !reader.parse(file.read(reader.remaining)))
            return {{},0,"format"};
    }
    reader.result.lists.removeIf([](const Playlist &list){return list.tracks.isEmpty();});
    if (reader.result.lists.isEmpty()) reader.result.error="empty";
    return std::move(reader.result);
}
}
