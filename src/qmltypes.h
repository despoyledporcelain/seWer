#pragma once
#include "player.h"
#include "updater.h"
#include <QQmlEngine>

struct StudioUpdates {
    Q_GADGET
    QML_FOREIGN(Updater)
    QML_NAMED_ELEMENT(Updates)
    QML_SINGLETON
};

struct StudioPlayer {
    Q_GADGET
    QML_FOREIGN(Player)
    QML_NAMED_ELEMENT(Player)
    QML_SINGLETON
public:
    static inline Player *instance=nullptr;
    static Player *create(QQmlEngine *engine,QJSEngine *) {
        Q_ASSERT(instance && instance->thread()==engine->thread());
        engine->setObjectOwnership(instance,QJSEngine::CppOwnership);
        return instance;
    }
};
struct StudioFeed {
    Q_GADGET
    QML_FOREIGN(FeedModel)
    QML_NAMED_ELEMENT(FeedModel)
    QML_UNCREATABLE("Owned by Player")
};
struct StudioTracks {
    Q_GADGET
    QML_FOREIGN(TrackModel)
    QML_NAMED_ELEMENT(TrackModel)
    QML_UNCREATABLE("Owned by Player")
};
struct StudioSpotifyImport {
    Q_GADGET
    QML_FOREIGN(SpotifyImport)
    QML_NAMED_ELEMENT(SpotifyImport)
    QML_UNCREATABLE("Owned by Player")
};
struct StudioEditor {
    Q_GADGET
    QML_FOREIGN(PlaylistEditor)
    QML_NAMED_ELEMENT(PlaylistEditor)
    QML_UNCREATABLE("Owned by Player")
};
struct StudioParty {
    Q_GADGET
    QML_FOREIGN(Party)
    QML_NAMED_ELEMENT(Party)
    QML_UNCREATABLE("Owned by Player")
};
