#pragma once
#include "player.h"
#include "updater.h"
#include <QKeyEvent>
#include <QPointer>
#include <QQmlEngine>
#include <QWindow>
#ifdef Q_OS_WIN
#include <qt_windows.h>
#endif

// Listen only on the owning window. The first letter is the Windows virtual
// key, the others are localized aliases for the same action.
class WindowLetterShortcut : public QObject {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(QWindow *target READ target WRITE setTarget NOTIFY targetChanged)
    Q_PROPERTY(QString letters MEMBER letters REQUIRED)
    Q_PROPERTY(bool control MEMBER control)
    Q_PROPERTY(bool enabled MEMBER enabled)
public:
    QWindow *target() const { return window.data(); }
    void setTarget(QWindow *next) {
        if (window==next) return;
        if (window) window->removeEventFilter(this);
        window=next;
        if (window) window->installEventFilter(this);
        emit targetChanged();
    }
signals:
    void targetChanged();
    void activated();
private:
    QPointer<QWindow> window;
    QString letters;
    bool control=false,enabled=true;

    bool matches(const QKeyEvent &key) const {
        if (key.modifiers()!=(control ? Qt::ControlModifier : Qt::NoModifier)) return false;
        if (key.key()>0 && key.key()<=0xffff && letters.contains(QChar(char16_t(key.key())).toUpper())) return true;
#ifdef Q_OS_WIN
        const auto vk=key.nativeVirtualKey();
        if (vk>='A' && vk<='Z') {
            if (vk==letters.front().unicode()) return true;
            // With Ctrl held the event text can be a control character.
            const auto mapped=MapVirtualKeyW(vk,MAPVK_VK_TO_CHAR);
            return mapped && mapped<=0xffff && letters.contains(QChar(char16_t(mapped)).toUpper());
        }
#endif
        return false;
    }
    bool eventFilter(QObject *,QEvent *event) override {
        if (!enabled || letters.isEmpty() || (event->type()!=QEvent::ShortcutOverride &&
            event->type()!=QEvent::KeyPress)) return false;
        const auto *key=static_cast<QKeyEvent *>(event);
        if (!matches(*key)) return false;
        event->accept();
        if (event->type()==QEvent::KeyPress && !key->isAutoRepeat()) emit activated();
        return true;
    }
};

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
struct StudioVictory {
    Q_GADGET
    QML_FOREIGN(DotaVictory)
    QML_NAMED_ELEMENT(DotaVictory)
    QML_UNCREATABLE("Owned by Player")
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
