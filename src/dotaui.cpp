#include "dotaui.h"
#include <QGuiApplication>
#include <QScreen>
#include <QtMath>
#include <algorithm>
#ifdef Q_OS_WIN
#include <qt_windows.h>
#endif

DotaHud::DotaHud() {
    setColor(Qt::transparent);
    setFlags(Qt::Tool | Qt::FramelessWindowHint | Qt::WindowStaysOnTopHint |
             Qt::WindowDoesNotAcceptFocus | Qt::NoDropShadowWindowHint | Qt::WindowTransparentForInput);
    setTransientParent(nullptr);
    connect(&poll,&QTimer::timeout,this,&DotaHud::refresh);
    connect(this,&DotaHud::inGameChanged,this,&DotaHud::updatePlacement);
}

void DotaHud::setArmed(bool enabled) {
    if (enabled==armed() || QGuiApplication::platformName()!="windows") return;
    if (enabled) {
        poll.start(50);
        refresh();
    } else {
        poll.stop();
        present({},false);
        foreground=0;
        game=false;
    }
    emit armedChanged();
}

QRect DotaHud::placement(const QRect &client,bool inGame,bool expanded) {
    const auto scale=std::min({client.height()/(inGame ? 1150. : 950.),client.width()/1260.,1.16});
    const QSize size(qRound((expanded ? 322 : 190)*scale),qRound((expanded ? 64 : 53)*scale));
    if (inGame)
        return {client.x()+(client.width()-size.width())/2,client.y()+qRound(client.height()*(expanded ? .128 : .062)),
                size.width(),size.height()};
    const auto inset=std::max(16,qRound(client.height()*.026));
    return {client.x()+client.width()-size.width()-inset,client.y()+qRound(client.height()*.115),
            size.width(),size.height()};
}

bool DotaHud::nativeEvent(const QByteArray &type,void *message,qintptr *result) {
#ifdef Q_OS_WIN
    const auto *msg=static_cast<MSG *>(message);
    if (msg->message==WM_MOUSEACTIVATE) {
        *result=MA_NOACTIVATE;
        return true;
    }
    // Handle wheel input before Qt redirects it to a focused window or control.
    if (held && msg->message==WM_MOUSEWHEEL) {
        RECT bounds{};
        const POINT point{short(LOWORD(msg->lParam)),short(HIWORD(msg->lParam))};
        if (GetWindowRect(msg->hwnd,&bounds) && PtInRect(&bounds,point)) {
            wheelDelta+=GET_WHEEL_DELTA_WPARAM(msg->wParam);
            const int steps=wheelDelta/WHEEL_DELTA;
            wheelDelta%=WHEEL_DELTA;
            if (steps) emit volumeStep(steps);
            *result=0;
            return true;
        }
    }
#endif
    return QQuickWindow::nativeEvent(type,message,result);
}

void DotaHud::refresh() {
#ifdef Q_OS_WIN
    const auto active=GetForegroundWindow();
    // A click can briefly put our own tool window in front of the game.
    const bool ownHud=active && game && isVisible() && active==reinterpret_cast<HWND>(winId());
    const auto hwnd=ownHud ? reinterpret_cast<HWND>(foreground) : active;
    if (foreground!=reinterpret_cast<quintptr>(hwnd)) {
        foreground=reinterpret_cast<quintptr>(hwnd);
        game=false;
        DWORD pid=0;
        if (hwnd && GetWindowThreadProcessId(hwnd,&pid) && pid!=GetCurrentProcessId()) {
            if (const auto process=OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION,FALSE,pid)) {
                wchar_t name[2048];
                DWORD count=DWORD(std::size(name));
                game=QueryFullProcessImageNameW(process,0,name,&count) &&
                     QString::fromWCharArray(name,count).endsWith("\\dota2.exe",Qt::CaseInsensitive);
                CloseHandle(process);
            }
        }
        poll.setInterval(game ? 20 : 100);
    }
    if (!game || !hwnd || !IsWindowVisible(hwnd) || IsIconic(hwnd)) {
        present({},false);
        return;
    }
    const bool alt=(GetAsyncKeyState(VK_MENU)&0x8000)!=0;
    RECT rect{};
    POINT pt{};
    MONITORINFOEXW monitor{};
    monitor.cbSize=sizeof(monitor);
    if (!GetClientRect(hwnd,&rect) || rect.right<640 || rect.bottom<400 ||
        !ClientToScreen(hwnd,&pt) || !GetMonitorInfoW(MonitorFromWindow(hwnd,MONITOR_DEFAULTTONEAREST),&monitor)) {
        hide();
        return;
    }
    // Win32 supplies physical pixels. Qt uses screen-relative logical pixels
    // and a different scale per monitor. Don't assume the primary screen.
    QScreen *display=nullptr;
    for (auto *s:QGuiApplication::screens())
        if (s->name()==QString::fromWCharArray(monitor.szDevice)) { display=s; break; }
    if (!display) display=QGuiApplication::screenAt({monitor.rcMonitor.left,monitor.rcMonitor.top});
    if (!display) { hide(); return; }
    const auto dpr=display->devicePixelRatio();
    const auto origin=display->geometry().topLeft()+QPoint(qRound((pt.x-monitor.rcMonitor.left)/dpr),
                                                           qRound((pt.y-monitor.rcMonitor.top)/dpr));
    if (screen()!=display) setScreen(display);
    const auto current=GetForegroundWindow();
    if (current==hwnd || (isVisible() && current==reinterpret_cast<HWND>(winId())))
        present({origin,QSize(qRound(rect.right/dpr),qRound(rect.bottom/dpr))},alt);
    else present({},false);
#endif
}

void DotaHud::setExpansion(qreal value) {
    if (progress==value) return;
    progress=value;
    updatePlacement();
    emit expansionChanged();
}

void DotaHud::updatePlacement() {
    if (gameClient.isEmpty()) return;
    const auto compact=placement(gameClient,inGame,false);
    const auto open=placement(gameClient,inGame,true);
    const auto mix=[this](int a,int b) { return qRound(a+(b-a)*progress); };
    const int width=mix(compact.width(),open.width());
    const int left=inGame ? gameClient.x()+(gameClient.width()-width)/2 : open.right()+1-width;
    const QRect area(left,mix(compact.y(),open.y()),width,mix(compact.height(),open.height()));
    if (geometry()!=area) setGeometry(area);
}

void DotaHud::present(const QRect &client,bool alt) {
    const bool moved=gameClient!=client;
    gameClient=client;
    if (client.isEmpty()) {
        if (isVisible()) hide();
        alt=false;
    }
    const bool inputChanged=alt!=held;
    if (inputChanged) {
        held=alt;
        wheelDelta=0;
        setFlag(Qt::WindowTransparentForInput,!held);
        emit interactiveChanged();
    }
    if (client.isEmpty()) return;
    const bool opening=!isVisible();
    if (opening || moved) updatePlacement();
    if (opening) show();
#ifdef Q_OS_WIN
    if ((!opening && !inputChanged) || QGuiApplication::platformName()!="windows") return;
    // Preserve no-activation across Qt's input flag changes.
    const auto window=reinterpret_cast<HWND>(winId());
    const auto style=GetWindowLongPtrW(window,GWL_EXSTYLE);
    const auto desired=(style | WS_EX_NOACTIVATE) & ~LONG_PTR(WS_EX_TRANSPARENT);
    const auto next=held ? desired : desired | WS_EX_TRANSPARENT;
    if (next!=style) SetWindowLongPtrW(window,GWL_EXSTYLE,next);
#endif
}
