#pragma once
#include "track.h"
#include <QJsonDocument>

struct PlaybackOrigin {
    QString source, key, query;
    int order=0;
    bool popular=false;
    bool playlist() const { return source=="list" || source=="cloudList"; }
    bool operator==(const PlaybackOrigin &) const = default;
};

struct Profile {
    explicit Profile(QString home, QString previous = {});
    QString base, legacy;
    QVariantMap prefs;
    QVariantMap lyricsQueries;
    Tracks history;
    QList<qint64> times;
    Tracks queue;
    Tracks parked,cycle,past;
    PlaybackOrigin origin;
    QString playlistCursor,originTitle;
    bool sidebarClosed=false;
    int manualCount=0;
    bool queueLocal=true, allowStation=false;
    Track current;
    qint64 position=0;
    QMap<QString,Tracks> lists;
    QMap<QString,QString> listArtwork;
    QVariantMap spotifyLists;
    QStringList files;
    bool writable=true;
    static const QStringList &appIcons();
    bool save() const;
    void remember(const Track &track, qint64 timestamp);
    void applyTitle(Track &track) const;
    static QVariantMap defaults();
    static QVariantMap appearance(const QVariantMap &raw);
    static QVariantMap theme(const QVariantMap &raw);
    static QVariantList builtInThemes();
    static QVariantList themes(const QVariantList &raw,const QVariantMap &settings);
    QVariantMap preset(const QString &id) const;
    void refreshTheme();
    static QJsonDocument read(const QString &path);
    static bool write(const QString &path, const QJsonDocument &doc);
};
