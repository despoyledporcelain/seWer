#include "soundcloudlogin.h"
#include "soundcloudloginstyle.h"
#include "cloud.h"
#include <QCoreApplication>
#include <QDebug>
#include <QDir>
#include <QEvent>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLibrary>
#include <QPointer>
#include <QRegularExpression>
#include <QSet>
#include <QTimer>
#include <QUrlQuery>
#include "webviewhandler.h"
#include <algorithm>
#include <string>
#include <utility>
#include <wrl/client.h>

// The Microsoft SDK's MIDL UUID attributes are unavailable in MinGW.
__CRT_UUID_DECL(ICoreWebView2_2,0x9e8f0cf8,0xe670,0x4b5e,0xb2,0xbc,0x73,0xe0,0x61,0xe3,0x18,0x4c)
__CRT_UUID_DECL(ICoreWebView2_13,0xf75f09a8,0x667e,0x4983,0x88,0xd6,0xc8,0x77,0x3f,0x31,0x5e,0x84)
__CRT_UUID_DECL(ICoreWebView2_18,0x7a626017,0x28be,0x49b2,0xb8,0x65,0x3b,0xa2,0xb3,0x52,0x2d,0x90)
__CRT_UUID_DECL(ICoreWebView2Controller2,0xc979903e,0xd4ca,0x4228,0x92,0xeb,0x47,0xee,0x3f,0xa9,0x6e,0xab)
__CRT_UUID_DECL(ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler,0xb99369f3,0x9b11,0x47b5,0xbc,0x6f,0x8e,0x78,0x95,0xfc,0xea,0x17)
__CRT_UUID_DECL(ICoreWebView2NewWindowRequestedEventHandler,0xd4c185fe,0xc81c,0x4989,0x97,0xaf,0x2d,0x3f,0xa7,0xab,0x56,0x51)
__CRT_UUID_DECL(ICoreWebView2BasicAuthenticationRequestedEventHandler,0x58b4d6c2,0x18d4,0x497e,0xb3,0x9b,0x9a,0x96,0x53,0x3f,0xa2,0x78)
__CRT_UUID_DECL(ICoreWebView2ClientCertificateRequestedEventHandler,0xd7175ba2,0xbcc3,0x11eb,0x85,0x29,0x02,0x42,0xac,0x13,0x00,0x03)
__CRT_UUID_DECL(ICoreWebView2PermissionRequestedEventHandler,0x15e1c6a3,0xc72a,0x4df3,0x91,0xd7,0xd0,0x97,0xfb,0xec,0x6b,0xfd)
__CRT_UUID_DECL(ICoreWebView2PermissionRequestedEventArgs3,0xe61670bc,0x3dce,0x4177,0x86,0xd2,0xc6,0x29,0xae,0x3c,0xb6,0xac)
__CRT_UUID_DECL(ICoreWebView2DownloadStartingEventHandler,0xefedc989,0xc396,0x41ca,0x83,0xf7,0x07,0xf8,0x45,0xa5,0x57,0x24)
__CRT_UUID_DECL(ICoreWebView2LaunchingExternalUriSchemeEventHandler,0x74f712e0,0x8165,0x43a9,0xa1,0x3f,0x0c,0xce,0x59,0x7e,0x75,0xdf)
__CRT_UUID_DECL(ICoreWebView2Profile2,0xfa740d4b,0x5eae,0x4344,0xa8,0xad,0x74,0xbe,0x31,0x92,0x53,0x97)
__CRT_UUID_DECL(ICoreWebView2ClearBrowsingDataCompletedHandler,0xe9710a06,0x1d1d,0x49b2,0x82,0x34,0x22,0x6f,0x35,0x84,0x6a,0xe5)
__CRT_UUID_DECL(ICoreWebView2SourceChangedEventHandler,0x3c067f9f,0x5388,0x4772,0x8b,0x48,0x79,0xf7,0xef,0x1a,0xb3,0x7c)
__CRT_UUID_DECL(ICoreWebView2NavigationCompletedEventHandler,0xd33a35bf,0x1c49,0x4f98,0x93,0xab,0x00,0x6e,0x05,0x33,0xfe,0x1c)
__CRT_UUID_DECL(ICoreWebView2ExecuteScriptCompletedHandler,0x49511172,0xcc67,0x4bca,0x99,0x23,0x13,0x71,0x12,0xf4,0xc4,0xcc)
__CRT_UUID_DECL(ICoreWebView2WebResourceResponseReceivedEventHandler,0x7de9898a,0x24f5,0x40c3,0xa2,0xde,0xd4,0xf4,0x58,0xe6,0x98,0x28)
__CRT_UUID_DECL(ICoreWebView2GetCookiesCompletedHandler,0x5a4f5069,0x5c15,0x47c3,0x86,0x46,0xf4,0xde,0x1c,0x11,0x66,0x70)
__CRT_UUID_DECL(ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,0x4e8a3389,0xc9d8,0x4bd2,0xb6,0xb5,0x12,0x4f,0xee,0x6c,0xc1,0x4d)
__CRT_UUID_DECL(ICoreWebView2CreateCoreWebView2ControllerCompletedHandler,0x6c4819f3,0xc9b7,0x4260,0x81,0x27,0xc9,0xf5,0xbd,0xe7,0xf6,0x8c)

__CRT_UUID_DECL(ICoreWebView2AcceleratorKeyPressedEventHandler,0xb29c7e28,0xfa79,0x41a8,0x8e,0x44,0x65,0x81,0x1c,0x76,0xdc,0xb2)

namespace {
using Microsoft::WRL::ComPtr;

using WebViewCallbacks::handler;

QString takeString(LPWSTR value) {
    auto text=value ? QString::fromWCharArray(value) : QString{};
    CoTaskMemFree(value);
    return text;
}

// Hiding the host alone does not suppress browser dialogs or window.open().
// Fail closed on old runtimes that cannot guarantee a silent recovery.
bool quietRecovery(const ComPtr<ICoreWebView2_2> &view,const ComPtr<ICoreWebView2Settings> &settings) {
    ComPtr<ICoreWebView2_18> quiet;
    if (!settings || FAILED(settings->put_AreDefaultScriptDialogsEnabled(FALSE)) || FAILED(view.As(&quiet)))
        return false;
    auto popup=handler<ICoreWebView2NewWindowRequestedEventHandler,ICoreWebView2 *,ICoreWebView2NewWindowRequestedEventArgs *>(
        [](auto *,auto *args) { args->put_Handled(TRUE); });
    auto auth=handler<ICoreWebView2BasicAuthenticationRequestedEventHandler,ICoreWebView2 *,ICoreWebView2BasicAuthenticationRequestedEventArgs *>(
        [](auto *,auto *args) { args->put_Cancel(TRUE); });
    auto certificate=handler<ICoreWebView2ClientCertificateRequestedEventHandler,ICoreWebView2 *,ICoreWebView2ClientCertificateRequestedEventArgs *>(
        [](auto *,auto *args) { args->put_Cancel(TRUE); args->put_Handled(TRUE); });
    auto download=handler<ICoreWebView2DownloadStartingEventHandler,ICoreWebView2 *,ICoreWebView2DownloadStartingEventArgs *>(
        [](auto *,auto *args) { args->put_Cancel(TRUE); args->put_Handled(TRUE); });
    auto external=handler<ICoreWebView2LaunchingExternalUriSchemeEventHandler,ICoreWebView2 *,ICoreWebView2LaunchingExternalUriSchemeEventArgs *>(
        [](auto *,auto *args) { args->put_Cancel(TRUE); });
    auto permission=handler<ICoreWebView2PermissionRequestedEventHandler,ICoreWebView2 *,ICoreWebView2PermissionRequestedEventArgs *>(
        [](auto *,ICoreWebView2PermissionRequestedEventArgs *args) {
            ComPtr<ICoreWebView2PermissionRequestedEventArgs3> request;
            if (SUCCEEDED(args->QueryInterface(IID_PPV_ARGS(request.GetAddressOf()))))
                request->put_SavesInProfile(FALSE);
            args->put_State(COREWEBVIEW2_PERMISSION_STATE_DENY);
        });
    EventRegistrationToken token{};
    return SUCCEEDED(quiet->put_IsMuted(TRUE)) &&
           SUCCEEDED(quiet->add_NewWindowRequested(popup.Get(),&token)) &&
           SUCCEEDED(quiet->add_BasicAuthenticationRequested(auth.Get(),&token)) &&
           SUCCEEDED(quiet->add_ClientCertificateRequested(certificate.Get(),&token)) &&
           SUCCEEDED(quiet->add_DownloadStarting(download.Get(),&token)) &&
           SUCCEEDED(quiet->add_LaunchingExternalUriScheme(external.Get(),&token)) &&
           SUCCEEDED(quiet->add_PermissionRequested(permission.Get(),&token));
}
}

struct SoundCloudLogin::Browser {
    enum class Verification { None, Visible, WaitingForSite, Retried };
    bool verifying() const { return verification==Verification::Visible; }
    bool awaitingSite() const { return verification==Verification::WaitingForSite; }

    Browser(SoundCloudLogin *window,Candidate candidate,Ended ended)
        : window(window),candidate(std::move(candidate)),ended(std::move(ended)) {
        poll.setInterval(850);
        QObject::connect(&poll,&QTimer::timeout,window,[this] {
            if (mode==Mode::Like && likeFailure<0) readLikeReply();
            else readSession();
        });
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
        if (mode==Mode::Clear) {
            clearSiteData(core);
            return;
        }
        ComPtr<ICoreWebView2_2> view;
        if (FAILED(core.As(&view))) {
            finish("webview_failed");
            return;
        }
        ComPtr<ICoreWebView2Settings> settings;
        if (SUCCEEDED(view->get_Settings(settings.GetAddressOf()))) settings->put_IsWebMessageEnabled(FALSE);
        if (mode!=Mode::TrackPage && FAILED(view->get_CookieManager(cookies.GetAddressOf()))) {
            finish("webview_failed");
            return;
        }
        auto resource=handler<ICoreWebView2WebResourceResponseReceivedEventHandler,
            ICoreWebView2 *,ICoreWebView2WebResourceResponseReceivedEventArgs *>(
            [guard=QPointer(window)](ICoreWebView2 *,ICoreWebView2WebResourceResponseReceivedEventArgs *args) {
                if (!guard || !guard->browser->active) return;
                ComPtr<ICoreWebView2WebResourceRequest> request;
                if (FAILED(args->get_Request(request.GetAddressOf()))) return;
                LPWSTR address=nullptr;
                request->get_Uri(&address);
                const QUrl url(takeString(address));
                auto &browser=*guard->browser;
                if (browser.mode==Mode::TrackPage || browser.mode==Mode::Like)
                    browser.traceLikeResponse(url,request.Get(),args);
                if (browser.mode==Mode::TrackPage) return;
                const QUrlQuery query(url);
                const auto id=query.queryItemValue("client_id",QUrl::FullyDecoded);
                static const QRegularExpression allowed("\\A[A-Za-z0-9]{32}\\z");
                if (!allowed.match(id).hasMatch()) return;
                if (browser.mode==Mode::Like) {
                    if (!Cloud::validLikeEndpoint(url)) return;
                    // A CORS preflight or a rejected request does not mean that
                    // SoundCloud has finished loading the signed-in session.
                    LPWSTR verb=nullptr;
                    request->get_Method(&verb);
                    const auto method=takeString(verb);
                    ComPtr<ICoreWebView2WebResourceResponseView> response;
                    int status=0;
                    if ((method!="GET" && method!="POST") || FAILED(args->get_Response(response.GetAddressOf())) ||
                        FAILED(response->get_StatusCode(&status)) || status<200 || status>=300) return;
                    ComPtr<ICoreWebView2HttpRequestHeaders> headers;
                    if (FAILED(request->get_Headers(headers.GetAddressOf()))) return;
                    const auto header=[&](LPCWSTR name) {
                        LPWSTR value=nullptr;
                        headers->GetHeader(name,&value);
                        return takeString(value);
                    };
                    static const QRegularExpression oauth("\\AOAuth ([A-Za-z0-9._-]{16,4096})\\z",
                        QRegularExpression::CaseInsensitiveOption);
                    const auto liveToken=oauth.match(header(L"Authorization")).captured(1);
                    if (liveToken.isEmpty()) return;
                    browser.likeClient=id;
                    for (const auto name : {L"apollographql-client-name",L"apollographql-client-version",L"app-locale"}) {
                        const auto value=header(name);
                        static const QRegularExpression plain("\\A[A-Za-z0-9._-]{1,64}\\z");
                        if (plain.match(value).hasMatch())
                            browser.likeClientHeaders.insert(QString::fromWCharArray(name),value);
                    }
                    browser.likePageToken=liveToken==browser.likeToken ? QString{} : liveToken;
                    if (browser.likePageLoaded && !browser.likeStarted) browser.startLikeMutation();
                    return;
                }
                if (!Cloud::validEndpoint(url)) return;
                if (id!=browser.client) {
                    browser.client=id;
                    browser.readSession();
                }
            });
        EventRegistrationToken resourceResponse{};
        if (FAILED(view->add_WebResourceResponseReceived(resource.Get(),&resourceResponse))) {
            finish("webview_failed");
            return;
        }
        resize();
        if (mode==Mode::Like) {
            if (FAILED(controller->put_IsVisible(FALSE)) || !quietRecovery(view,settings)) {
                finishLike(0);
                return;
            }
            auto escape=handler<ICoreWebView2AcceleratorKeyPressedEventHandler,
                ICoreWebView2Controller *,ICoreWebView2AcceleratorKeyPressedEventArgs *>(
                [guard=QPointer(window)](auto *,auto *args) {
                    if (!guard || !guard->browser->verifying()) return;
                    UINT key=0;
                    COREWEBVIEW2_KEY_EVENT_KIND kind = {};
                    args->get_VirtualKey(&key);
                    args->get_KeyEventKind(&kind);
                    if (key!=VK_ESCAPE || kind!=COREWEBVIEW2_KEY_EVENT_KIND_KEY_DOWN) return;
                    args->put_Handled(TRUE);
                    QTimer::singleShot(0,guard.data(),&SoundCloudLogin::cancelVerification);
                });
            EventRegistrationToken keyToken = {};
            controller->add_AcceleratorKeyPressed(escape.Get(),&keyToken);
            auto loaded=handler<ICoreWebView2NavigationCompletedEventHandler,
                ICoreWebView2 *,ICoreWebView2NavigationCompletedEventArgs *>(
                [guard=QPointer(window)](auto *sender,auto *args) {
                    if (!guard) return;
                    auto &browser=*guard->browser;
                    if (browser.verifying() || browser.awaitingSite()) {
                        // Some checks reload the SoundCloud document on completion.
                        BOOL ok=FALSE;
                        args->get_IsSuccess(&ok);
                        if (ok && browser.onLikeOrigin(sender)) browser.resumeVerification();
                        else browser.failVerification();
                        return;
                    }
                    if (!browser.active || browser.likeStarted) {
                        // The document was replaced. Do not lend it to another write.
                        browser.likePageLoaded=false;
                        return;
                    }
                    BOOL loaded=FALSE;
                    args->get_IsSuccess(&loaded);
                    if (!loaded) { browser.finishLike(0); return; }
                    browser.likePageLoaded=true;
                    if (!browser.likeClient.isEmpty()) browser.startLikeMutation();
                    else QTimer::singleShot(4000,guard.data(),[guard,operation=browser.likeOperation] {
                        if (guard && guard->browser->likeOperation==operation) guard->browser->startLikeMutation();
                    });
                });
            EventRegistrationToken navigation{};
            if (FAILED(view->add_NavigationCompleted(loaded.Get(),&navigation))) finishLike(0);
            else openSite();
            return;
        }
        if (mode==Mode::Recover) {
            if (FAILED(controller->put_IsVisible(FALSE)) || !quietRecovery(view,settings)) {
                finish("expired");
                return;
            }
            openSite();
            return;
        }
        ComPtr<ICoreWebView2Controller2> themed;
        if (SUCCEEDED(controller.As(&themed))) themed->put_DefaultBackgroundColor({255,7,7,10});
        auto source=handler<ICoreWebView2SourceChangedEventHandler,ICoreWebView2 *,ICoreWebView2SourceChangedEventArgs *>(
            [guard=QPointer(window)](ICoreWebView2 *sender,ICoreWebView2SourceChangedEventArgs *) {
                if (!guard || !guard->browser->active) return;
                LPWSTR address=nullptr;
                sender->get_Source(&address);
                const QUrl url(takeString(address));
                guard->setTitle("seWer — "+url.host());
            });
        EventRegistrationToken sourceChange{};
        view->add_SourceChanged(source.Get(),&sourceChange);
        if (mode==Mode::TrackPage) { openSite(); return; }
        // Wait for registration before the initial navigation. Styling is optional.
        auto ready=handler<ICoreWebView2AddScriptToExecuteOnDocumentCreatedCompletedHandler,HRESULT,LPCWSTR>(
            [guard=QPointer(window)](HRESULT,LPCWSTR) {
                if (guard && guard->browser->active) guard->browser->openSite();
            });
        if (FAILED(view->AddScriptToExecuteOnDocumentCreated(soundCloudLoginStyle,ready.Get()))) openSite();
    }

    void openSite() {
        ComPtr<ICoreWebView2> view;
        const auto address=mode==Mode::TrackPage ? trackPage.toString(QUrl::FullyEncoded).toStdWString() :
            mode==Mode::Login ? std::wstring(L"https://soundcloud.com/signin") : std::wstring(L"https://soundcloud.com/");
        if (FAILED(controller->get_CoreWebView2(view.GetAddressOf())) || FAILED(view->Navigate(address.c_str()))) {
            finish("webview_failed");
            return;
        }
        if (mode==Mode::Login || mode==Mode::Recover) poll.start();
    }

    void traceLikeResponse(const QUrl &url,ICoreWebView2WebResourceRequest *request,
                           ICoreWebView2WebResourceResponseReceivedEventArgs *args) {
        if (QCoreApplication::applicationName()!="seWer Dev") return;
        const bool siteGraph=mode==Mode::TrackPage && Cloud::validLikeEndpoint(url);
        if (!siteGraph && (url.scheme()!="https" || (url.host()!="api-v2.soundcloud.com" && url.host()!="api.soundcloud.com")))
            return;
        const auto path=url.path();
        const auto route=siteGraph ? "graphql" : path.contains("/track_likes/") ? "users/track_likes" :
            path.startsWith("/likes/tracks/") ? "likes/tracks" :
            (path.contains("/likes") || path.contains("/favorites")) ? "likes" : nullptr;
        if (!route && (mode!=Mode::Like || !likeRetried || path!="/me")) return;
        LPWSTR verb=nullptr;
        request->get_Method(&verb);
        const auto method=takeString(verb);
        if (mode==Mode::Like && method=="GET" && path.contains("/track_likes/")) ++likePageReads;
        if (mode==Mode::TrackPage && method!="POST" && method!="PUT" && method!="DELETE") return;
        ComPtr<ICoreWebView2WebResourceResponseView> response;
        int status=0;
        if (SUCCEEDED(args->get_Response(response.GetAddressOf()))) response->get_StatusCode(&status);
        if (status>=200 && status<400) return;
        qInfo().noquote()<<"[sc-like]"<<(mode==Mode::TrackPage ? "site" : "webview")
                         <<method<<url.host()<<(route ? route : "me")<<status;
    }

    void sendLike(ICoreWebView2 *view);

    void startLikeMutation() {
        if (!active || likeStarted) return;
        ComPtr<ICoreWebView2> view;
        if (FAILED(controller->get_CoreWebView2(view.GetAddressOf()))) { finishLike(0); return; }
        // The website may have refreshed its session since the player started.
        // Check /me against the active account before using that session.
        if (!likePageToken.isEmpty() && likePageToken!=likeToken) {
            likeToken=likePageToken;
            verifyAccount=true;
        }
        sendLike(view.Get());
    }

    QUrl currentLikeUrl() const {
        auto url=likeUrl;
        if (likeClient.isEmpty()) return url;
        QUrlQuery query(url);
        query.removeAllQueryItems("client_id");
        query.addQueryItem("client_id",likeClient);
        url.setQuery(query);
        return url;
    }

    void retryLike(const QString &token) {
        if (likeFailure<0) return;
        if (token==likeToken && currentLikeUrl()==sentLikeUrl && likeClientHeaders==sentLikeHeaders) return;
        ComPtr<ICoreWebView2> view;
        if (FAILED(controller->get_CoreWebView2(view.GetAddressOf()))) return;
        likeRetried=true;
        likeToken=token;
        poll.stop();
        sendLike(view.Get());
    }

    bool onLikeOrigin(ICoreWebView2 *view) const {
        LPWSTR address=nullptr;
        const auto result=view->get_Source(&address);
        const QUrl source(takeString(address));
        return SUCCEEDED(result) && source.scheme()=="https" && source.userInfo().isEmpty() &&
            source.port()==-1 && (source.host()=="soundcloud.com" || source.host()=="www.soundcloud.com");
    }

    void failVerification() {
        finishLike(403,{},"verification_required");
    }

    void hideVerification() {
        if (!verifying()) return;
        verification=Verification::None;
        controller->put_IsVisible(FALSE);
        if (verificationHost) {
            QObject::disconnect(verificationHost,nullptr,window,nullptr);
            controller->put_ParentWindow(reinterpret_cast<HWND>(window->winId()));
            verificationHost.clear();
            resize();
        }
        emit window->verificationChanged(false);
    }

    void resumeVerification() {
        // Never replay an outstanding fetch. The site may already be retrying it.
        if ((!verifying() && !awaitingSite()) || !canResume) {
            failVerification();
            return;
        }
        hideVerification();
        verification=Verification::Retried;
        ++likeOperation;
        reading=false;
        poll.stop();
        likeDeadline.start(25000);
        likeStarted=false;
        verifyAccount=true;
        startLikeMutation();
    }

    void readLikeReply() {
        if (!active || reading) return;
        ComPtr<ICoreWebView2> view;
        if (FAILED(controller->get_CoreWebView2(view.GetAddressOf()))) {
            finishLike(0);
            return;
        }
        auto ready=handler<ICoreWebView2ExecuteScriptCompletedHandler,HRESULT,LPCWSTR>(
            [guard=QPointer(window),operation=likeOperation](HRESULT error,LPCWSTR result) {
                if (!guard || !guard->browser->active || guard->browser->likeOperation!=operation) return;
                auto &browser=*guard->browser;
                browser.reading=false;
                if (FAILED(error) || !result) {
                    if (!browser.verifying() && !browser.awaitingSite()) browser.finishLike(0);
                    return;
                }
                const auto document=QJsonDocument::fromJson(QString::fromWCharArray(result).toUtf8());
                if (!document.isArray()) return;
                const auto reply=document.array();
                if (reply.size()!=3) return;
                if (reply.at(0)=="challenge") {
                    if (browser.verification==Verification::Retried) { browser.failVerification(); return; }
                    browser.canResume=reply.at(1).toBool();
                    if (!browser.verifying()) {
                        browser.verification=Verification::Visible;
                        browser.likeDeadline.start(300000);
                        QTimer::singleShot(0,guard.data(),[guard] {
                            if (guard && guard->browser->verifying()) emit guard->verificationChanged(true);
                        });
                    }
                    return;
                }
                if (reply.at(0)=="resume") {
                    browser.canResume=true;
                    browser.resumeVerification();
                    return;
                }
                if (reply.at(0)=="pending") {
                    if (browser.verifying()) {
                        browser.hideVerification();
                        browser.verification=Verification::WaitingForSite;
                        browser.likeDeadline.start(25000);
                    }
                    return;
                }
                const auto status=reply.at(0).toInt();
                if ((browser.verifying() || browser.awaitingSite()) && !status) { browser.failVerification(); return; }
                if ((status==401 || (status==0 && !browser.creatingPlaylist())) && !browser.likeRetried) {
                    browser.likeFailure=status;
                    browser.readSession();
                    QTimer::singleShot(4000,guard.data(),[guard,status,operation=browser.likeOperation] {
                        if (guard && guard->browser->likeOperation==operation && guard->browser->likeFailure>=0)
                            guard->browser->finishLike(status);
                    });
                    return;
                }
                browser.finishLike(status,reply.at(1).toString().toUtf8(),reply.at(2).toString().toUtf8());
            });
        reading=true;
        constexpr auto replyScript=LR"JS(
            (location.origin === "https://soundcloud.com" || location.origin === "https://www.soundcloud.com")
                ? (window.seWerReadLike?.() ?? null) : [0, "", ""]
        )JS";
        if (FAILED(view->ExecuteScript(replyScript,ready.Get()))) finishLike(0);
    }

    void finishLike(int status,QByteArray retryAfter={},QByteArray body={}) {
        if (!active) return;
        active=false;
        poll.stop();
        likeDeadline.stop();
        hideVerification();
        likeToken.clear();
        likePageToken.clear();
        likeBody.clear();
        likeUrl.clear();
        sentLikeUrl.clear();
        sentLikeHeaders=QJsonObject{};
        if (QCoreApplication::applicationName()=="seWer Dev" && qEnvironmentVariableIntValue("SEWER_TRACE_LIKES")==1)
            qInfo()<<"[sc-like]"<<(likeOperation==1 ? "new page" : "reused page")
                   <<"track_likes GETs during write:"<<likePageReads<<"status:"<<status;
        if ((status<200 || status>=300) && QCoreApplication::applicationName()=="seWer Dev")
            qInfo().noquote()<<"[sc-write] webview"<<writeMethod<<status;
        QTimer::singleShot(0,window,[this,status,retryAfter=std::move(retryAfter),body=std::move(body)] {
            if (auto callback=std::exchange(likeReply,{})) callback(status,retryAfter,body);
        });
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
        if (!active || reading || (mode!=Mode::Like && client.isEmpty())) return;
        if (mode==Mode::Like && !likePageToken.isEmpty()) {
            retryLike(likePageToken);
            return;
        }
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
                    if (browser.mode==Mode::Like) {
                        static const QRegularExpression webToken(R"token(\A"?([A-Za-z0-9._-]{16,4096})"?\z)token");
                        const auto token=webToken.match(value).captured(1);
                        if (token.isEmpty()) continue;
                        browser.retryLike(token);
                        return;
                    }
                    static const QRegularExpression pattern(
                        R"token(\A"?([0-9]{1,3}-[0-9]{4,}-[0-9]{6,}-[A-Za-z0-9]{8,}|eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+)"?\z)token");
                    const auto token=pattern.match(value).captured(1);
                    if (token.isEmpty() || token.size()>4096) continue;
                    const auto identity=qMakePair(token,browser.client);
                    if (browser.submitted.contains(identity)) continue;
                    browser.submitted.insert(identity);
                    if (browser.candidate) browser.candidate(token,browser.client);
                    break;
                }
            });
        reading=SUCCEEDED(cookies->GetCookies(L"https://soundcloud.com/",ready.Get()));
    }

    void resize() {
        if (!controller) return;
        RECT area{};
        const auto id=verificationHost ? verificationHost->winId() : window->winId();
        if (GetClientRect(reinterpret_cast<HWND>(id),&area)) controller->put_Bounds(area);
    }

    void finish(QString error) {
        if (mode==Mode::Like) { finishLike(qMax(0,likeFailure)); return; }
        if (!active) return;
        active=false;
        poll.stop();
        if (mode==Mode::Recover) error="expired";
        // The owner can close the controller. Leave the COM callback first.
        QTimer::singleShot(0,window,[this,error=std::move(error)] {
            if (auto callback=std::exchange(ended,{})) callback(error);
        });
    }

    void stop() {
        active=false;
        hideVerification();
        poll.stop();
        likeDeadline.stop();
        ended={};
        likeReply={};
        submitted.clear();
        cookies.Reset();
        if (controller) controller->Close();
        controller.Reset();
    }

    SoundCloudLogin *window;
    Candidate candidate;
    Ended ended;
    LikeReply likeReply;
    QUrl likeUrl,sentLikeUrl,trackPage;
    QVariantMap likeBody;
    QByteArray writeMethod;
    bool creatingPlaylist() const { return writeMethod=="POST" && likeUrl.path()=="/playlists"; }
    QJsonObject likeClientHeaders,sentLikeHeaders;
    QString likeToken,likePageToken,likeClient,likeAccount;
    QTimer likeDeadline;
    quint64 likeOperation=0;
    int likePageReads=0;
    int likeFailure=-1;
    bool likeStarted=false,likeRetried=false,likePageLoaded=false,verifyAccount=false;
    Verification verification=Verification::None;
    bool canResume=false;
    QPointer<QWindow> verificationHost;
    ComPtr<ICoreWebView2Controller> controller;
    ComPtr<ICoreWebView2CookieManager> cookies;
    QTimer poll;
    QString client;
    QSet<QPair<QString,QString>> submitted;
    Mode mode=Mode::Login;
    bool active=true,reading=false;
};

SoundCloudLogin::SoundCloudLogin(Candidate candidate,Ended ended)
    : browser(std::make_unique<Browser>(this,std::move(candidate),std::move(ended))) {
    setTitle("seWer — soundcloud.com");
    resize(506,630);
    setMinimumSize({460,420});
}

SoundCloudLogin::~SoundCloudLogin() { browser->stop(); }

void SoundCloudLogin::start(const QString &browserData,Mode mode) {
    browser->mode=mode;
    if (mode==Mode::Recover && (browserData.isEmpty() || !QDir(browserData).exists())) {
        browser->finish("expired");
        return;
    }
    if (mode==Mode::Login || mode==Mode::TrackPage) {
        show();
        requestActivate();
    }
    browser->start(browserData);
    if (mode==Mode::TrackPage || mode==Mode::Like) return;
    const auto timeout=mode==Mode::Recover ? std::chrono::seconds(9) :
                       mode==Mode::Clear ? std::chrono::seconds(20) : std::chrono::minutes(5);
    QTimer::singleShot(timeout,this,[this,mode] {
        browser->finish(mode==Mode::Clear ? QStringLiteral("session_delete_failed") : QStringLiteral("login_timeout"));
    });
}

void SoundCloudLogin::Browser::sendLike(ICoreWebView2 *view) {
    if (!onLikeOrigin(view)) { finishLike(qMax(0,likeFailure)); return; }
    likeStarted=true;
    likeFailure=-1;
    sentLikeUrl=currentLikeUrl();
    sentLikeHeaders=likeClientHeaders;
    QUrl profile("https://api-v2.soundcloud.com/me");
    profile.setQuery(QUrlQuery(sentLikeUrl));
    const auto args=QJsonDocument(QJsonArray{sentLikeUrl.toString(QUrl::FullyEncoded),profile.toString(QUrl::FullyEncoded),
        QJsonObject::fromVariantMap(likeBody),sentLikeHeaders,likeToken,likeAccount,likeRetried || verifyAccount,
        QString::fromLatin1(writeMethod),Cloud::validLikeEndpoint(sentLikeUrl)})
        .toJson(QJsonDocument::Compact);
    const auto script=QStringLiteral(R"JS(
        (([url, profile, body, clientHeaders, token, account, verify, method, graph]) => {
            if (location.origin !== "https://soundcloud.com" &&
                location.origin !== "https://www.soundcloud.com") return false;
            // Only present challenges rendered by the site. Keep challenge URLs in the page.
            const challengeVisible = () => Array.from(document.querySelectorAll("iframe")).some(frame => {
                let url;
                try { url = new URL(frame.src); } catch { return false; }
                if (url.protocol !== "https:") return false;
                const host = url.hostname;
                const matches = (host.endsWith(".captcha-delivery.com") && url.pathname.startsWith("/captcha/")) ||
                    (host.endsWith(".hcaptcha.com") && /frame=challenge/.test(url.hash)) ||
                    (["www.google.com", "www.recaptcha.net"].includes(host) && url.pathname.endsWith("/bframe")) ||
                    ((host === "soundcloud.com" || host.endsWith(".soundcloud.com")) && /\/captcha\//.test(url.pathname));
                if (!matches) return false;
                const rect = frame.getBoundingClientRect();
                return rect.width >= 200 && rect.height >= 100 && rect.bottom > 0 && rect.right > 0 &&
                    rect.left < innerWidth && rect.top < innerHeight &&
                    (frame.checkVisibility?.({checkOpacity:true, checkVisibilityCSS:true}) ?? true);
            });
            let reply = null, shown = false, missingSince = 0, rejectedAt = 0;
            const beforeWrite = challengeVisible();
            window.seWerReadLike = () => {
                if (reply && reply[0] !== 403 && reply[0] !== 0) return reply;
                if ((beforeWrite && !shown) || challengeVisible()) {
                    shown = true;
                    missingSince = 0;
                    return ["challenge", beforeWrite || reply?.[0] === 403, ""];
                }
                if (shown) {
                    // Allow a frame replacement or the site's own replay to finish.
                    missingSince ||= Date.now();
                    if (Date.now() - missingSince < 750) return null;
                    if (beforeWrite || reply?.[0] === 403) return ["resume", true, ""];
                    if (!reply) return ["pending", false, ""];
                }
                if (rejectedAt && Date.now() - rejectedAt < 1500) return null;
                return reply;
            };
            if (beforeWrite) return true;
            const rejected = async response => {
                const message = (await response.text()).slice(0, 8192);
                const challenge = /captcha|verify (?:that )?you are (?:a )?human/i.test(message);
                rejectedAt = Date.now();
                reply = [403, "", challenge ? "verification_required" : ""];
                // Sites using the opt-in DataDome display API may return a URL
                // without automatically mounting the verification iframe.
                if (!shown && challenge && typeof window.displayDataDomeResponsePage === "function" && !challengeVisible()) {
                    try {
                        const url = new URL(JSON.parse(message).url);
                        if (url.origin === "https://geo.captcha-delivery.com" && url.pathname === "/captcha/" &&
                            !url.username && !url.password && !url.hash)
                            window.displayDataDomeResponsePage(url.href, document.body, "block");
                    } catch {}
                }
            };
            (async () => {
                try {
                    const auth = { "Authorization": "OAuth " + token };
                    if (verify) {
                        const session = await fetch(profile, { headers: auth, redirect: "error" });
                        if (!session.ok) {
                            if (session.status === 403) await rejected(session);
                            else reply = [session.status, session.headers.get("Retry-After") || "", ""];
                            return;
                        }
                        const user = await session.json();
                        const id = String(user.urn ?? user.id).replace(/^soundcloud:users:/, "");
                        if (id !== account) {
                            reply = [401, "", ""];
                            return;
                        }
                    }
                    const headers = graph ? { ...clientHeaders, ...auth,
                        "Accept": "application/graphql-response+json, application/json" } :
                        { ...auth, "Accept": "application/json" };
                    const options = { method, credentials: "include", redirect: "error", headers };
                    if (Object.keys(body).length) {
                        headers["Content-Type"] = "application/json";
                        options.body = JSON.stringify(body);
                    }
                    const response = await fetch(url, options);
                    if (response.status === 403) {
                        await rejected(response);
                        return;
                    }
                    let text = response.ok ? await response.text() : "";
                    let status = response.status;
                    if (text) {
                        try {
                            const reply = JSON.parse(text);
                            const errors = reply.errors;
                            // Playlist replies can contain hundreds of tracks. The native
                            // client reads the saved list again and only needs its ID here.
                            if (!graph && reply.id && !reply.error && !errors)
                                text = JSON.stringify({ id: reply.id });
                            if (Array.isArray(errors) && errors.some(error =>
                                ["UNAUTHENTICATED", "UNAUTHORIZED"].includes(error?.extensions?.code))) status = 401;
                        } catch {}
                    }
                    reply = [status, response.headers.get("Retry-After") || "", text.slice(0, 8000)];
                } catch {
                    reply = [0, "", ""];
                }
            })();
            return true;
        })(%1)
    )JS").arg(QString::fromUtf8(args)).toStdWString();
    auto started=handler<ICoreWebView2ExecuteScriptCompletedHandler,HRESULT,LPCWSTR>(
        [guard=QPointer(window)](HRESULT error,LPCWSTR result) {
            if (!guard || !guard->browser->active) return;
            if (FAILED(error) || !result || QString::fromWCharArray(result)!="true")
                guard->browser->finishLike(0);
            else guard->browser->poll.start(250);
        });
    if (FAILED(view->ExecuteScript(script.c_str(),started.Get()))) finishLike(0);
}

bool SoundCloudLogin::canReuseForLike(const QString &account) const {
    if (browser->mode!=Mode::Like || browser->active || browser->likeReply || !browser->likePageLoaded ||
        !browser->controller || account.isEmpty() || browser->likeAccount!=account) return false;
    ComPtr<ICoreWebView2> view;
    return SUCCEEDED(browser->controller->get_CoreWebView2(view.GetAddressOf())) && view && browser->onLikeOrigin(view.Get());
}

void SoundCloudLogin::startWrite(const QString &browserData,const QUrl &url,const QByteArray &method,const QVariantMap &body,
                                const QString &token,const QString &account,LikeReply done) {
    if (!(Cloud::validLikeEndpoint(url) && method=="POST") &&
        !(Cloud::validEndpoint(url) && (method=="PUT" || method=="POST" || method=="DELETE"))) {
        done(403,{},{});
        return;
    }
    const bool reuse=browser->mode==Mode::Like;
    if (!reuse) {
        browser->likeDeadline.setSingleShot(true);
        connect(&browser->likeDeadline,&QTimer::timeout,this,[this] {
            if (browser->verifying() || browser->awaitingSite()) browser->failVerification();
            else browser->finishLike((std::max)(0,browser->likeFailure));
        });
    }
    ++browser->likeOperation;
    browser->likePageReads=0;
    browser->active=true;
    browser->reading=false;
    browser->likeStarted=false;
    browser->likeRetried=false;
    browser->verification=Browser::Verification::None;
    browser->canResume=false;
    browser->verifyAccount=false;
    browser->likeFailure=-1;
    browser->likeReply=std::move(done);
    browser->likeUrl=url;
    browser->likeBody=body;
    browser->writeMethod=method;
    browser->likeToken=token;
    browser->likeAccount=account;
    browser->likeDeadline.start(25000);
    if (reuse) browser->startLikeMutation();
    else start(browserData,Mode::Like);
}

void SoundCloudLogin::showVerification(QWindow *host) {
    if (!browser->verifying() || !host || browser->verificationHost) return;
    auto &controller=browser->controller;
    if (FAILED(controller->put_ParentWindow(reinterpret_cast<HWND>(host->winId())))) {
        browser->failVerification();
        return;
    }
    browser->verificationHost=host;
    connect(host,&QWindow::widthChanged,this,[this] { browser->resize(); });
    connect(host,&QWindow::heightChanged,this,[this] { browser->resize(); });
    connect(host,&QObject::destroyed,this,&SoundCloudLogin::cancelVerification);
    browser->resize();
    if (FAILED(controller->put_IsVisible(TRUE))) browser->failVerification();
    else controller->MoveFocus(COREWEBVIEW2_MOVE_FOCUS_REASON_PROGRAMMATIC);
}

void SoundCloudLogin::cancelVerification() {
    if (browser->verifying()) browser->finishLike(403,{},"verification_cancelled");
}

void SoundCloudLogin::startTrackPage(const QString &browserData,const QUrl &url) {
    browser->trackPage=url;
    setTitle("seWer — SoundCloud");
    resize(960,720);
    start(browserData,Mode::TrackPage);
}

void SoundCloudLogin::dismiss() {
    browser->stop();
    hide();
}

bool SoundCloudLogin::event(QEvent *event) {
    if (event->type()==QEvent::Close && browser->active) {
        if (browser->mode!=Mode::Clear) browser->finish({});
        event->ignore();
        return true;
    }
    return QWindow::event(event);
}

void SoundCloudLogin::resizeEvent(QResizeEvent *) { browser->resize(); }
