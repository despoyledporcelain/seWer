#pragma once
#include "player.h"
#include <QGuiApplication>
#include <QQuickWindow>
#include <QQmlEngine>
#include <QPixmapCache>

// Keep the QML objects (including scroll and editor state). The render tree
// and decoded images are disposable once the window has stayed hidden.
inline void manageWindowResources(QQuickWindow *window,Player &player,QQmlEngine &engine) {
    auto *idle=new QTimer(window);
    idle->setSingleShot(true);
    idle->setInterval(1600);
    QObject::connect(idle,&QTimer::timeout,window,[window,&player,&engine] {
        if (!player.background()) return;
        player.trimVisuals();
        for (auto *surface : QGuiApplication::allWindows()) {
            auto *quick=qobject_cast<QQuickWindow *>(surface);
            if (!quick || quick->isExposed()) continue;
            if (quick!=window && quick->transientParent()!=window) continue;
            const bool keepScene=quick->isPersistentSceneGraph();
            const bool keepGraphics=quick->isPersistentGraphics();
            QObject::connect(window,&QWindow::visibilityChanged,quick,[quick,keepScene,keepGraphics] {
                quick->setPersistentSceneGraph(keepScene);
                quick->setPersistentGraphics(keepGraphics);
            },Qt::SingleShotConnection);
            quick->setPersistentSceneGraph(false);
            quick->setPersistentGraphics(false);
            quick->releaseResources();
        }
        QPixmapCache::clear();
        engine.collectGarbage();
    });
    auto activity=[window,idle,&player] {
        const bool hidden=!window->isVisible() || window->visibility()==QWindow::Minimized;
        player.setBackground(hidden);
        if (hidden) idle->start();
        else idle->stop();
    };
    QObject::connect(window,&QWindow::visibilityChanged,window,activity);
    activity();
}

#ifdef Q_OS_WIN
#include <QAbstractNativeEventFilter>
#include <QRegion>
#include <QPointer>
#include <windows.h>
#include <dwmapi.h>
class WindowMaterials final : public QObject, public QAbstractNativeEventFilter {
public:
    explicit WindowMaterials(Player &player) {
        if (QGuiApplication::platformName()!="windows") return;
        qGuiApp->installEventFilter(this);
        qGuiApp->installNativeEventFilter(this);
        auto refresh=[this,&player] {
            const auto prefs=player.options();
            const auto effect=prefs.value("windowEffect").toString();
            // Only the backing surface changes. HyperGlass keeps its own optics and artwork.
            const bool blur=effect=="hyperglass" && prefs.value("hyperglassBlur").toBool();
            select(blur ? QStringLiteral("acrylic") : effect,prefs.value("theme").toMap().value("radius").toInt());
        };
        connect(&player,&Player::optionsChanged,this,refresh);
        refresh();
    }
private:
    static bool isMaterialWindow(const QWindow *surface) {
        return surface->objectName()=="mainWindow" || surface->objectName().startsWith("attachedPanel-");
    }

    bool nativeEventFilter(const QByteArray &eventType,void *message,qintptr *result) override {
        if (eventType!="windows_generic_MSG") return false;
        const auto *msg=static_cast<const MSG *>(message);
        if (msg->message!=WM_NCCALCSIZE && msg->message!=WM_NCPAINT &&
            msg->message!=WM_NCACTIVATE) return false;
        for (auto *surface : QGuiApplication::allWindows()) {
            if (!isMaterialWindow(surface) || !surface->handle() ||
                !surface->flags().testFlag(Qt::FramelessWindowHint) ||
                reinterpret_cast<HWND>(surface->winId())!=msg->hwnd) continue;

            // Deactivation during minimize can paint a classic caption directly,
            // bypassing WM_NCPAINT. Keep activation handling but skip that paint.
            if (msg->message==WM_NCACTIVATE) {
                *result=DefWindowProcW(msg->hwnd,WM_NCACTIVATE,msg->wParam,-1);
                return true;
            }
            // The extended DWM frame supplies the backdrop. QML draws the entire window.
            *result=0;
            return true;
        }
        return false;
    }

    void select(const QString &material,int radius) {
        const int next=material=="mica" ? 2 : material=="acrylic" ? 3 : 1;
        if (next==type && corner==radius) return;
        corner=radius;
        type=next;
        for (auto *surface : QGuiApplication::allWindows())
            if (surface->isVisible()) apply(surface,false);
    }
    bool eventFilter(QObject *target,QEvent *event) override {
        if (event->type()!=QEvent::Show && event->type()!=QEvent::Resize &&
            event->type()!=QEvent::WindowStateChange && event->type()!=QEvent::Expose) return false;
        auto *surface=qobject_cast<QQuickWindow *>(target);
        if (!surface || !isMaterialWindow(surface)) return false;
        if (event->type()==QEvent::Show) {
            surface->setProperty("_materialExposed",false);
            apply(surface,true);
        } else if (event->type()==QEvent::Expose && surface->isExposed() &&
                   !surface->property("_materialExposed").toBool()) {
            // Qt finishes creating the native surface after Show on first launch.
            surface->setProperty("_materialExposed",true);
            QTimer::singleShot(0,this,[this,window=QPointer<QWindow>(surface)] {
                if (window && window->isVisible() && type!=1) apply(window,true);
            });
        } else if (event->type()!=QEvent::Expose && surface->handle()) {
            clipCorners(surface);
        }
        return false;
    }
    int type=1,corner=0;
    void clipCorners(QWindow *surface) const {
        // Keep the existing region until restore. Removing it mid-minimize
        // triggers a frame refresh while Windows is capturing the window.
        if (surface->windowState()==Qt::WindowMinimized) return;
        const int radius=surface->property("materialId").toInt()>1 &&
            surface->windowState()==Qt::WindowNoState ? corner : 0;
        const QSize size=surface->size();
        if (size.isEmpty()) return;
        QRegion mask;
        if (radius>0) {
            const int d=2*radius;
            mask=QRegion(radius,0,size.width()-d,size.height()) |
                 QRegion(0,radius,size.width(),size.height()-d);
            for (int x : {0,size.width()-d})
                for (int y : {0,size.height()-d}) mask|=QRegion(x,y,d,d,QRegion::Ellipse);
        }
        if (mask!=surface->mask()) surface->setMask(mask);
    }
    void apply(QWindow *surface,bool force) const {
        if (!isMaterialWindow(surface)) return;
        const int previous=surface->property("materialId").toInt();
        if (!force && previous==type) { clipCorners(surface); return; }
        HWND hwnd=reinterpret_cast<HWND>(surface->winId());
        BOOL dark=TRUE;
        DwmSetWindowAttribute(hwnd,20,&dark,sizeof(dark));
        const DWORD border=type==1 ? 0xffffffffu : 0xfffffffeu;
        DwmSetWindowAttribute(hwnd,34,&border,sizeof(border));
        const MARGINS margins=type==1 ? MARGINS{} : MARGINS{-1,-1,-1,-1};
        const auto frame=DwmExtendFrameIntoClientArea(hwnd,&margins);
        const auto backdrop=DwmSetWindowAttribute(hwnd,38,&type,sizeof(type));
        const bool ok=SUCCEEDED(frame) && SUCCEEDED(backdrop);
        if (!ok && type!=1) {
            const MARGINS reset{};
            const int none=1;
            DwmSetWindowAttribute(hwnd,38,&none,sizeof(none));
            DwmExtendFrameIntoClientArea(hwnd,&reset);
            qWarning() << "Window material unavailable" << type << Qt::hex << frame << backdrop;
        }
        if (previous!=1 || type!=1)
            SetWindowPos(hwnd,nullptr,0,0,0,0,
                         SWP_NOMOVE | SWP_NOSIZE | SWP_NOZORDER | SWP_NOACTIVATE | SWP_FRAMECHANGED);
        surface->setProperty("materialId",ok ? type : 1);
        clipCorners(surface);
    }
};
#endif
