#pragma once
#include "spotifyarchive.h"
#include <functional>

class QWidget;
QWidget *openSpotifyBrowser(const QString &folder,const QString &playlist,bool ru,
                            std::function<void(SpotifyArchive::Result)> done);
