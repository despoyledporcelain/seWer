#include "soundcloudlogin.h"
#include "cloud.h"
#include <QCoreApplication>
#include <QEvent>
#include <QLibrary>
#include <QPointer>
#include <QRegularExpression>
#include <QTimer>
#include <QUrlQuery>
#include <WebView2.h>
#include <wrl/client.h>

// The Microsoft SDK's MIDL UUID attributes are unavailable in MinGW.
__CRT_UUID_DECL(ICoreWebView2_2,0x9e8f0cf8,0xe670,0x4b5e,0xb2,0xbc,0x73,0xe0,0x61,0xe3,0x18,0x4c)
__CRT_UUID_DECL(ICoreWebView2_13,0xf75f09a8,0x667e,0x4983,0x88,0xd6,0xc8,0x77,0x3f,0x31,0x5e,0x84)
__CRT_UUID_DECL(ICoreWebView2Profile2,0xfa740d4b,0x5eae,0x4344,0xa8,0xad,0x74,0xbe,0x31,0x92,0x53,0x97)
__CRT_UUID_DECL(ICoreWebView2ClearBrowsingDataCompletedHandler,0xe9710a06,0x1d1d,0x49b2,0x82,0x34,0x22,0x6f,0x35,0x84,0x6a,0xe5)
__CRT_UUID_DECL(ICoreWebView2SourceChangedEventHandler,0x3c067f9f,0x5388,0x4772,0x8b,0x48,0x79,0xf7,0xef,0x1a,0xb3,0x7c)
__CRT_UUID_DECL(ICoreWebView2WebResourceResponseReceivedEventHandler,0x7de9898a,0x24f5,0x40c3,0xa2,0xde,0xd4,0xf4,0x58,0xe6,0x98,0x28)
__CRT_UUID_DECL(ICoreWebView2GetCookiesCompletedHandler,0x5a4f5069,0x5c15,0x47c3,0x86,0x46,0xf4,0xde,0x1c,0x11,0x66,0x70)
__CRT_UUID_DECL(ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,0x4e8a3389,0xc9d8,0x4bd2,0xb6,0xb5,0x12,0x4f,0xee,0x6c,0xc1,0x4d)
__CRT_UUID_DECL(ICoreWebView2CreateCoreWebView2ControllerCompletedHandler,0x6c4819f3,0xc9b7,0x4260,0x81,0x27,0xc9,0xf5,0xbd,0xe7,0xf6,0x8c)

namespace {
using Microsoft::WRL::ComPtr;

template<typename Interface,typename... Args>
class Handler final : public Interface {
public:
    explicit Handler(std::function<void(Args...)> callback) : callback(std::move(callback)) {}
    HRESULT STDMETHODCALLTYPE QueryInterface(REFIID id,void **result) override {
        *result=nullptr;
        if (id!=__uuidof(Interface) && id!=__uuidof(IUnknown)) return E_NOINTERFACE;
        *result=static_cast<Interface *>(this);
        AddRef();
        return S_OK;
    }
    ULONG STDMETHODCALLTYPE AddRef() override { return InterlockedIncrement(&references); }
    ULONG STDMETHODCALLTYPE Release() override {
        const auto remaining=InterlockedDecrement(&references);
        if (!remaining) delete this;
        return remaining;
    }
    HRESULT STDMETHODCALLTYPE Invoke(Args... args) override {
        callback(args...);
        return S_OK;
    }
private:
    LONG references=1;
    std::function<void(Args...)> callback;
};

template<typename Interface,typename... Args,typename F>
ComPtr<Interface> handler(F &&callback) {
    ComPtr<Interface> result;
    result.Attach(new Handler<Interface,Args...>(std::forward<F>(callback)));
    return result;
}

QString takeString(LPWSTR value) {
    auto text=value ? QString::fromWCharArray(value) : QString{};
    CoTaskMemFree(value);
    return text;
}
}

struct SoundCloudLogin::Browser {
    Browser(SoundCloudLogin *window,Candidate candidate,Ended ended)
        : window(window),candidate(std::move(candidate)),ended(std::move(ended)) {
        poll.setInterval(850);
        QObject::connect(&poll,&QTimer::timeout,window,[this] { readSession(); });
    }

    void start(const QString &data) {
        static QLibrary loader(QCoreApplication::applicationDirPath()+"/WebView2Loader.dll");
        loader.setLoadHints(QLibrary::PreventUnloadHint);
        const auto create=reinterpret_cast<decltype(&CreateCoreWebView2EnvironmentWithOptions)>(
            loader.resolve("CreateCoreWebView2EnvironmentWithOptions"));
        if (!create) { finish("webview_failed"); return; }
        auto ready=handler<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,HRESULT,ICoreWebView2Environment *>(
            [guard=QPointer(window)](HRESULT status,ICoreWebView2Environment *env) {
                if (!guard || !guard->browser->active) return;
                if (FAILED(status) || !env) { guard->browser->finish("webview_failed"); return; }
                guard->browser->createController(env);
            });
        const auto folder=data.toStdWString();
        if (FAILED(create(nullptr,folder.c_str(),nullptr,ready.Get()))) finish("webview_failed");
    }

    void createController(ICoreWebView2Environment *env) {
        auto ready=handler<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler,HRESULT,ICoreWebView2Controller *>(
            [guard=QPointer(window)](HRESULT status,ICoreWebView2Controller *controller) {
                if (!guard || !guard->browser->active) {
                    if (controller) controller->Close();
                    return;
                }
                if (FAILED(status) || !controller) { guard->browser->finish("webview_failed"); return; }
                guard->browser->navigate(controller);
            });
        const auto host=reinterpret_cast<HWND>(window->winId());
        if (FAILED(env->CreateCoreWebView2Controller(host,ready.Get())))
            finish("webview_failed");
    }

    void navigate(ICoreWebView2Controller *value) {
        controller=value;
        ComPtr<ICoreWebView2> core;
        if (FAILED(controller->get_CoreWebView2(core.GetAddressOf()))) {
            finish("webview_failed");
            return;
        }
        if (clearing) {
            clearSiteData(core);
            return;
        }
        ComPtr<ICoreWebView2_2> view;
        if (FAILED(core.As(&view)) || FAILED(view->get_CookieManager(cookies.GetAddressOf()))) {
            finish("webview_failed");
            return;
        }
        ComPtr<ICoreWebView2Settings> settings;
        if (SUCCEEDED(view->get_Settings(settings.GetAddressOf()))) settings->put_IsWebMessageEnabled(FALSE);
        auto source=handler<ICoreWebView2SourceChangedEventHandler,ICoreWebView2 *,ICoreWebView2SourceChangedEventArgs *>(
            [guard=QPointer(window)](ICoreWebView2 *sender,ICoreWebView2SourceChangedEventArgs *) {
                if (!guard || !guard->browser->active) return;
                LPWSTR address=nullptr;
                sender->get_Source(&address);
                const QUrl url(takeString(address));
                guard->setTitle("seWer — "+url.host());
            });
        auto resource=handler<ICoreWebView2WebResourceResponseReceivedEventHandler,
            ICoreWebView2 *,ICoreWebView2WebResourceResponseReceivedEventArgs *>(
            [guard=QPointer(window)](ICoreWebView2 *,ICoreWebView2WebResourceResponseReceivedEventArgs *args) {
                if (!guard || !guard->browser->active) return;
                ComPtr<ICoreWebView2WebResourceRequest> request;
                if (FAILED(args->get_Request(request.GetAddressOf()))) return;
                LPWSTR address=nullptr;
                request->get_Uri(&address);
                const QUrl url(takeString(address));
                if (!Cloud::validEndpoint(url)) return;
                const auto id=QUrlQuery(url).queryItemValue("client_id",QUrl::FullyDecoded);
                static const QRegularExpression allowed("\\A[A-Za-z0-9]{32}\\z");
                if (allowed.match(id).hasMatch()) guard->browser->client=id;
            });
        EventRegistrationToken sourceChange{},resourceResponse{};
        view->add_SourceChanged(source.Get(),&sourceChange);
        resize();
        if (FAILED(view->add_WebResourceResponseReceived(resource.Get(),&resourceResponse)) ||
            FAILED(view->Navigate(L"https://soundcloud.com/signin"))) {
            finish("webview_failed");
            return;
        }
        poll.start();
    }

    void clearSiteData(const ComPtr<ICoreWebView2> &core) {
        ComPtr<ICoreWebView2_13> view;
        ComPtr<ICoreWebView2Profile> profile;
        ComPtr<ICoreWebView2Profile2> data;
        if (FAILED(core.As(&view)) || FAILED(view->get_Profile(profile.GetAddressOf())) || FAILED(profile.As(&data))) {
            finish("session_delete_failed");
            return;
        }
        auto cleared=handler<ICoreWebView2ClearBrowsingDataCompletedHandler,HRESULT>(
            [guard=QPointer(window)](HRESULT status) {
                if (guard && guard->browser->active)
                    guard->browser->finish(FAILED(status) ? QStringLiteral("session_delete_failed") : QString{});
            });
        if (FAILED(data->ClearBrowsingData(COREWEBVIEW2_BROWSING_DATA_KINDS_ALL_SITE,cleared.Get())))
            finish("session_delete_failed");
    }

    void readSession() {
        if (!active || reading || client.isEmpty()) return;
        auto ready=handler<ICoreWebView2GetCookiesCompletedHandler,HRESULT,ICoreWebView2CookieList *>(
            [guard=QPointer(window)](HRESULT status,ICoreWebView2CookieList *list) {
                if (!guard || !guard->browser->active) return;
                auto &browser=*guard->browser;
                browser.reading=false;
                if (FAILED(status) || !list) return;
                UINT count=0;
                list->get_Count(&count);
                for (UINT index=0;index<count;++index) {
                    ComPtr<ICoreWebView2Cookie> cookie;
                    if (FAILED(list->GetValueAtIndex(index,cookie.GetAddressOf()))) continue;
                    LPWSTR raw=nullptr;
                    cookie->get_Name(&raw);
                    if (takeString(raw)!="oauth_token") continue;
                    raw=nullptr;
                    cookie->get_Value(&raw);
                    const auto value=QUrl::fromPercentEncoding(takeString(raw).toUtf8()).trimmed();
                    static const QRegularExpression pattern(
                        R"token(\A"?([0-9]{1,3}-[0-9]{4,}-[0-9]{6,}-[A-Za-z0-9]{8,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"?\z)token");
                    const auto token=pattern.match(value).captured(1);
                    if (token.isEmpty() || token.size()>4096 || token==browser.lastToken) continue;
                    browser.lastToken=token;
                    browser.candidate(token,browser.client);
                    break;
                }
            });
        reading=SUCCEEDED(cookies->GetCookies(L"https://soundcloud.com/",ready.Get()));
    }

    void resize() {
        if (!controller) return;
        RECT area{};
        if (GetClientRect(reinterpret_cast<HWND>(window->winId()),&area)) controller->put_Bounds(area);
    }

    void finish(QString error) {
        QTimer::singleShot(0,window,[this,error=std::move(error)] { if (active) ended(error); });
    }

    void stop() {
        active=false;
        poll.stop();
        cookies.Reset();
        if (controller) controller->Close();
        controller.Reset();
    }

    SoundCloudLogin *window;
    Candidate candidate;
    Ended ended;
    ComPtr<ICoreWebView2Controller> controller;
    ComPtr<ICoreWebView2CookieManager> cookies;
    QTimer poll;
    QString client,lastToken;
    bool active=true,reading=false,clearing=false;
};

SoundCloudLogin::SoundCloudLogin(Candidate candidate,Ended ended)
    : browser(std::make_unique<Browser>(this,std::move(candidate),std::move(ended))) {
    setTitle("seWer — soundcloud.com");
    resize(900,700);
    setMinimumSize({460,420});
}

SoundCloudLogin::~SoundCloudLogin() { browser->stop(); }

void SoundCloudLogin::start(const QString &browserData,bool clearSession) {
    browser->clearing=clearSession;
    if (!clearSession) {
        show();
        requestActivate();
    }
    browser->start(browserData);
    const auto timeout=clearSession ? std::chrono::seconds(20) : std::chrono::minutes(5);
    QTimer::singleShot(timeout,this,[this,clearSession] {
        browser->finish(clearSession ? QStringLiteral("session_delete_failed") : QStringLiteral("login_timeout"));
    });
}

void SoundCloudLogin::dismiss() {
    browser->stop();
    hide();
}

bool SoundCloudLogin::event(QEvent *event) {
    if (event->type()==QEvent::Close && browser->active) {
        if (!browser->clearing) browser->finish({});
        event->ignore();
        return true;
    }
    return QWindow::event(event);
}

void SoundCloudLogin::resizeEvent(QResizeEvent *) { browser->resize(); }
