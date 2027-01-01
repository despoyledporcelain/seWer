#pragma once
#include "player.h"
#include <QApplication>
#include <QSystemTrayIcon>
#include <QWindow>

void syncShellIcon(const QString &key);

inline void bindAppIcon(Player &player,QSystemTrayIcon *tray=nullptr) {
    auto apply=[&player,tray,current=QString()]() mutable {
        const auto key=player.options().value("appIcon").toString();
        if (key==current) return;
        const QIcon icon(":/sewer/assets/"+key+".png");
        QApplication::setWindowIcon(icon);
        for (auto *window : QApplication::topLevelWindows())
            window->setIcon(icon);
        if (tray) tray->setIcon(icon);
        if (QApplication::platformName()=="windows") syncShellIcon(key);
        current=key;
    };
    apply();
    QObject::connect(&player,&Player::optionsChanged,tray ? static_cast<QObject *>(tray) : &player,apply);
}
