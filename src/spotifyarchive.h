#pragma once
#include <QList>
#include <QString>
#include <QUrl>

namespace SpotifyArchive {
struct Song {
    QString artist,title,uri;
    qint64 duration=0;
};
struct Playlist {
    QString name;
    QList<Song> tracks;
    bool likes=false;
};
struct Result {
    QList<Playlist> lists;
    int skipped=0;
    QString error;
};
Result read(const QList<QUrl> &paths);
QString playlistId(const QString &input);
Result publicPlaylist(const QByteArray &html,const QString &id);
}
