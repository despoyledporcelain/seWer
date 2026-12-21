#include "mediakeys.h"
#include "player.h"
#include <QAbstractNativeEventFilter>
#include <QCoreApplication>
#include <QKeyEvent>
#include <QQuickWindow>
#include <windows.h>
#include <roapi.h>
#include <winstring.h>
#include <systemmediatransportcontrolsinterop.h>
#include <wrl/client.h>
#include <atomic>

// These COM interfaces are implemented by Windows, outside this translation unit.
// Internal linkage lets GCC -O3 devirtualize their calls to unreachable targets.
namespace SewerMedia {
using Microsoft::WRL::ComPtr;
enum Button : int { Play,Pause,Stop,Record,Forward,Rewind,Next,Previous,Toggle };
enum Status : int { Closed,Changing,Stopped,Playing,Paused };

// The MinGW 13 kit supplies the HWND interop factory but omits these Windows.Media
// interfaces. Keep the ABI order from Windows.winmd, including unused accessors.
struct Music : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE title(HSTRING*)=0;
    virtual HRESULT STDMETHODCALLTYPE setTitle(HSTRING)=0;
    virtual HRESULT STDMETHODCALLTYPE albumArtist(HSTRING*)=0;
    virtual HRESULT STDMETHODCALLTYPE setAlbumArtist(HSTRING)=0;
    virtual HRESULT STDMETHODCALLTYPE artist(HSTRING*)=0;
    virtual HRESULT STDMETHODCALLTYPE setArtist(HSTRING)=0;
};
struct Display : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE type(int*)=0;
    virtual HRESULT STDMETHODCALLTYPE setType(int)=0;
    virtual HRESULT STDMETHODCALLTYPE mediaId(HSTRING*)=0;
    virtual HRESULT STDMETHODCALLTYPE setMediaId(HSTRING)=0;
    virtual HRESULT STDMETHODCALLTYPE thumbnail(IInspectable**)=0;
    virtual HRESULT STDMETHODCALLTYPE setThumbnail(IInspectable*)=0;
    virtual HRESULT STDMETHODCALLTYPE music(Music**)=0;
    virtual HRESULT STDMETHODCALLTYPE video(IInspectable**)=0;
    virtual HRESULT STDMETHODCALLTYPE image(IInspectable**)=0;
    virtual HRESULT STDMETHODCALLTYPE copyFromFile(int,IInspectable*,IInspectable**)=0;
    virtual HRESULT STDMETHODCALLTYPE clear()=0;
    virtual HRESULT STDMETHODCALLTYPE update()=0;
};
struct ButtonArgs : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE button(Button*)=0;
};
struct Handler : IUnknown {
    virtual HRESULT STDMETHODCALLTYPE Invoke(IInspectable*,ButtonArgs*)=0;
};
struct Controls : IInspectable {
    virtual HRESULT STDMETHODCALLTYPE status(Status*)=0;
    virtual HRESULT STDMETHODCALLTYPE setStatus(Status)=0;
    virtual HRESULT STDMETHODCALLTYPE display(Display**)=0;
    virtual HRESULT STDMETHODCALLTYPE soundLevel(int*)=0;
#define ENABLE_PROPERTY(name) virtual HRESULT STDMETHODCALLTYPE get##name(boolean*)=0; \
    virtual HRESULT STDMETHODCALLTYPE set##name(boolean)=0;
    ENABLE_PROPERTY(Enabled)
    ENABLE_PROPERTY(Play)
    ENABLE_PROPERTY(Stop)
    ENABLE_PROPERTY(Pause)
    ENABLE_PROPERTY(Record)
    ENABLE_PROPERTY(Forward)
    ENABLE_PROPERTY(Rewind)
    ENABLE_PROPERTY(Previous)
    ENABLE_PROPERTY(Next)
    ENABLE_PROPERTY(ChannelUp)
    ENABLE_PROPERTY(ChannelDown)
#undef ENABLE_PROPERTY
    virtual HRESULT STDMETHODCALLTYPE addButton(Handler*,INT64*)=0;
    virtual HRESULT STDMETHODCALLTYPE removeButton(INT64)=0;
};
constexpr GUID controlsId{0x99fa3ff4,0x1742,0x42a6,{0x90,0x2e,0x08,0x7d,0x41,0xf9,0x65,0xec}};
// TypedEventHandler<SystemMediaTransportControls, SystemMediaTransportControlsButtonPressedEventArgs>
constexpr GUID handlerId{0x0557e996,0x7b23,0x5bae,{0xaa,0x81,0xea,0x0d,0x67,0x11,0x43,0xa4}};

struct StringHandle {
    HSTRING value=nullptr;
    explicit StringHandle(const QString &s) {
        WindowsCreateString(reinterpret_cast<const wchar_t*>(s.utf16()),UINT32(s.size()),&value);
    }
    ~StringHandle() { WindowsDeleteString(value); }
};

class ButtonHandler final : public Handler {
    std::atomic<ULONG> refs{1};
    const HWND hwnd;
    const UINT message;
public:
    ButtonHandler(HWND hwnd,UINT message):hwnd(hwnd),message(message) {}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id,void **out) override {
        if (!out) return E_POINTER;
        *out=nullptr;
        if (id!=IID_IUnknown && id!=handlerId && id!=__uuidof(IAgileObject)) return E_NOINTERFACE;
        *out=static_cast<Handler*>(this);
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return ++refs; }
    ULONG STDMETHODCALLTYPE Release() override {
        const auto count=--refs;
        if (!count) delete this;
        return count;
    }
    HRESULT STDMETHODCALLTYPE Invoke(IInspectable*,ButtonArgs *args) override {
        Button action;
        if (args && SUCCEEDED(args->button(&action))) PostMessageW(hwnd,message,action,0);
        return S_OK;
    }
};

class MediaKeys final : public QObject,public QAbstractNativeEventFilter {
    Player &player;
    HWND hwnd;
    const UINT message=RegisterWindowMessageW(L"seWer.Qt.MediaButton");
    const HRESULT runtime=RoInitialize(RO_INIT_SINGLETHREADED);
    ComPtr<Controls> controls;
    INT64 token=0;
    QSet<int> registered;
    static constexpr int base=0x5e00;
    QElapsedTimer lastPress;
    Button previous=Stop;
    bool previousNative=false;

    bool attach() {
        if (!message || (FAILED(runtime) && runtime!=RPC_E_CHANGED_MODE)) return false;
        StringHandle name(QStringLiteral("Windows.Media.SystemMediaTransportControls"));
        ComPtr<ISystemMediaTransportControlsInterop> factory;
        if (FAILED(RoGetActivationFactory(name.value,IID_PPV_ARGS(&factory))) || !factory) return false;
        ComPtr<Controls> session;
        if (FAILED(factory->GetForWindow(hwnd,controlsId,reinterpret_cast<void**>(session.GetAddressOf()))) || !session) return false;
        ComPtr<Handler> handler;
        handler.Attach(new ButtonHandler(hwnd,message));
        if (FAILED(session->setPlay(true)) || FAILED(session->setPause(true)) ||
            FAILED(session->setNext(true)) || FAILED(session->setPrevious(true)) ||
            FAILED(session->addButton(handler.Get(),&token))) return false;
        session->setStop(true);
        controls=std::move(session);
        return true;
    }
    void metadata() {
        if (!controls) return;
        ComPtr<Display> display;
        if (FAILED(controls->display(&display)) || !display) return;
        display->clear();
        if (!player.currentKey().isEmpty()) {
            display->setType(1); // MediaPlaybackType.Music
            ComPtr<Music> music;
            if (SUCCEEDED(display->music(&music)) && music) {
                const auto track=player.track();
                music->setTitle(StringHandle(track.value("title").toString()).value);
                music->setArtist(StringHandle(track.value("artist").toString()).value);
            }
        }
        display->update();
    }
    void sync() {
        const bool active=controls && !player.currentKey().isEmpty();
        if (controls) {
            controls->setEnabled(active);
            controls->setStatus(!active ? Closed : player.playing() ? Playing : Paused);
        }
        for (int key : {VK_MEDIA_PLAY_PAUSE,VK_MEDIA_NEXT_TRACK,VK_MEDIA_PREV_TRACK}) {
            if (active) {
                if (registered.remove(key)) UnregisterHotKey(hwnd,base+key);
            } else if (!registered.contains(key) && RegisterHotKey(hwnd,base+key,MOD_NOREPEAT,key))
                registered.insert(key);
        }
    }
    void dispatch(Button action,bool native) {
        const auto group=(action==Play || action==Pause || action==Stop) ? Toggle : action;
        if (lastPress.isValid() && previousNative!=native && group==previous && lastPress.elapsed()<180) return;
        previousNative=native;
        previous=group;
        lastPress.restart();
        switch (action) {
        case Next: player.next(); break;
        case Previous: player.previous(); break;
        case Play: if (!player.playing() && !player.resolving()) player.toggle(); break;
        case Pause: case Stop: if (player.victory()->active() || player.playing() || player.resolving()) player.toggle(); break;
        case Toggle: player.toggle(); break;
        default: break;
        }
    }
public:
    MediaKeys(Player &player,QQuickWindow &window):player(player),hwnd(reinterpret_cast<HWND>(window.winId())) {
        QCoreApplication::instance()->installNativeEventFilter(this);
        QCoreApplication::instance()->installEventFilter(this);
        attach();
        connect(&player,&Player::trackChanged,this,[this]{metadata();sync();});
        connect(&player,&Player::playbackChanged,this,[this]{sync();});
        metadata();
        sync();
    }
    ~MediaKeys() override {
        QCoreApplication::instance()->removeNativeEventFilter(this);
        QCoreApplication::instance()->removeEventFilter(this);
        for (int key : std::as_const(registered)) UnregisterHotKey(hwnd,base+key);
        if (controls) {
            controls->removeButton(token);
            controls->setStatus(Closed);
            controls->setEnabled(false);
            controls.Reset();
        }
        if (SUCCEEDED(runtime)) RoUninitialize();
    }
    bool nativeEventFilter(const QByteArray &type,void *data,qintptr *result) override {
        if (type!="windows_generic_MSG" && type!="windows_dispatcher_MSG") return false;
        auto event=static_cast<MSG*>(data);
        if (event->hwnd!=hwnd) return false;
        if (message && event->message==message && event->wParam<=Previous)
            dispatch(Button(event->wParam),true);
        else if (event->message==WM_HOTKEY) {
            const int key=HIWORD(event->lParam);
            if (!registered.contains(key) || event->wParam!=WPARAM(base+key)) return false;
            dispatch(key==VK_MEDIA_PLAY_PAUSE ? Toggle : key==VK_MEDIA_NEXT_TRACK ? Next : Previous,true);
        } else return false;
        if (result) *result=0;
        return true;
    }
    bool eventFilter(QObject*,QEvent *event) override {
        if (event->type()!=QEvent::KeyPress) return false;
        auto *key=static_cast<QKeyEvent*>(event);
        Button action;
        switch (key->key()) {
        case Qt::Key_MediaTogglePlayPause: action=Toggle; break;
        case Qt::Key_MediaPlay: action=Play; break;
        case Qt::Key_MediaPause: action=Pause; break;
        case Qt::Key_MediaNext: action=Next; break;
        case Qt::Key_MediaPrevious: action=Previous; break;
        case Qt::Key_MediaStop: action=Stop; break;
        default: return false;
        }
        if (!key->isAutoRepeat()) dispatch(action,false);
        return true;
    }
};
}
std::unique_ptr<QObject> installMediaKeys(Player &player,QQuickWindow &window) {
    return std::make_unique<SewerMedia::MediaKeys>(player,window);
}
