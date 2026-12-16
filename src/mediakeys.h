#pragma once
#include <QObject>
#include <memory>

class Player;
class QQuickWindow;
std::unique_ptr<QObject> installMediaKeys(Player &player,QQuickWindow &window);
