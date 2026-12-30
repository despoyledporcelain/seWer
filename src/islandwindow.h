#pragma once
#include <QGuiApplication>
#include <QPainterPath>
#include <QPointer>
#include <QQmlEngine>
#include <QQuickWindow>
#include <QScreen>
#include <QTimer>
#ifdef Q_OS_WIN
#include <qt_windows.h>
#endif

class IslandWindow : public QQuickWindow {
    Q_OBJECT
    QML_ELEMENT
    Q_PROPERTY(bool watchFullscreen MEMBER watching NOTIFY watchFullscreenChanged)
    Q_PROPERTY(bool fullscreenApp READ fullscreenApp NOTIFY fullscreenAppChanged)
public:
    IslandWindow() {
        setColor(Qt::transparent);
        setFlags(Qt::Tool | Qt::FramelessWindowHint | Qt::WindowStaysOnTopHint |
                 Qt::WindowDoesNotAcceptFocus | Qt::NoDropShadowWindowHint);
        poll.setInterval(300);
        connect(&poll,&QTimer::timeout,this,&IslandWindow::refreshFullscreen);
        connect(this,&IslandWindow::watchFullscreenChanged,this,[this] {
            if (watching && QGuiApplication::platformName()=="windows") poll.start();
            else poll.stop();
            refreshFullscreen();
        });
    }

    bool fullscreenApp() const { return covered; }

    Q_INVOKABLE void follow(QWindow *host) {
        connect(host,&QWindow::screenChanged,this,&IslandWindow::place);
        place(host->screen());
    }

    // Keep the swap chain fixed while the input region follows the animation.
    Q_INVOKABLE void clipCapsule(const QRectF &bounds,qreal radius) {
        if (bounds.isEmpty() || QGuiApplication::platformName()!="windows") return;
        QPainterPath outline;
        outline.addRoundedRect(bounds.adjusted(-1,-1,1,1),radius+1,radius+1);
        const QRegion region(outline.toFillPolygon().toPolygon());
        if (mask()!=region) setMask(region);
    }

signals:
    void watchFullscreenChanged();
    void fullscreenAppChanged();

protected:
    bool nativeEvent(const QByteArray &type,void *message,qintptr *result) override {
#ifdef Q_OS_WIN
        if (static_cast<MSG *>(message)->message==WM_MOUSEACTIVATE) {
            *result=MA_NOACTIVATE;
            return true;
        }
#endif
        return QQuickWindow::nativeEvent(type,message,result);
    }

private:
    QTimer poll;
    QPointer<QScreen> hostScreen;
    bool watching=false,covered=false;

    bool foregroundCoversScreen() const {
#ifdef Q_OS_WIN
        const auto active=GetForegroundWindow();
        if (!hostScreen || !active || active==GetShellWindow() || active==GetDesktopWindow() ||
            IsIconic(active) || !IsWindowVisible(active)) return false;
        wchar_t name[64]{};
        GetClassNameW(active,name,64);
        if (wcscmp(name,L"WorkerW")==0 || wcscmp(name,L"Progman")==0) return false;

        MONITORINFOEXW info{};
        info.cbSize=sizeof(info);
        const auto monitor=MonitorFromWindow(active,MONITOR_DEFAULTTONULL);
        if (!monitor || !GetMonitorInfoW(monitor,&info) ||
            hostScreen->name()!=QString::fromWCharArray(info.szDevice)) return false;

        // Compare client pixels to the whole display, excluding the frame and taskbar work area.
        RECT client{};
        POINT origin{};
        if (!GetClientRect(active,&client) || !ClientToScreen(active,&origin)) return false;
        const auto &screenRect=info.rcMonitor;
        return origin.x<=screenRect.left && origin.y<=screenRect.top &&
               origin.x+client.right>=screenRect.right && origin.y+client.bottom>=screenRect.bottom;
#else
        return false;
#endif
    }

    void refreshFullscreen() {
        const bool next=poll.isActive() && foregroundCoversScreen();
        if (next==covered) return;
        covered=next;
        emit fullscreenAppChanged();
    }

    QMetaObject::Connection geometryChange;
    void place(QScreen *display) {
        disconnect(geometryChange);
        hostScreen=display;
        refreshFullscreen();
        if (!display) return;
        const auto align=[this](const QRect &area) {
            setPosition(area.left()+(area.width()-width())/2,area.top()+8);
        };
        geometryChange=connect(display,&QScreen::availableGeometryChanged,this,align);
        align(display->availableGeometry());
    }
};
