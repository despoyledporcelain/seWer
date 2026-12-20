#include "spotifyaccount.h"
#include <QApplication>
#include <QJsonArray>
#include <QJsonDocument>
#include <QJsonObject>
#include <QLabel>
#include <QLibrary>
#include <QPointer>
#include <QPushButton>
#include <QTimer>
#include <QVBoxLayout>
#include <QUrl>
#include "webviewhandler.h"

__CRT_UUID_DECL(ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,0x4e8a3389,0xc9d8,0x4bd2,0xb6,0xb5,0x12,0x4f,0xee,0x6c,0xc1,0x4d)
__CRT_UUID_DECL(ICoreWebView2CreateCoreWebView2ControllerCompletedHandler,0x6c4819f3,0xc9b7,0x4260,0x81,0x27,0xc9,0xf5,0xbd,0xe7,0xf6,0x8c)
__CRT_UUID_DECL(ICoreWebView2ExecuteScriptCompletedHandler,0x49511172,0xcc67,0x4bca,0x99,0x23,0x13,0x71,0x12,0xf4,0xc4,0xcc)
__CRT_UUID_DECL(ICoreWebView2SourceChangedEventHandler,0x3c067f9f,0x5388,0x4772,0x8b,0x48,0x79,0xf7,0xef,0x1a,0xb3,0x7c)

namespace {
using WebViewCallbacks::handler;
using Microsoft::WRL::ComPtr;

// Read the rendered list only after the user clicks Import. Spotify recycles
// off-screen rows. Advance with overlap and keep the original row numbers.
constexpr auto scanRows=LR"JS((first => {
    if (location.origin !== 'https://open.spotify.com') return null;
    const path = location.pathname.replace(/^\/intl-[a-z-]+/i, '').replace(/\/$/, '');
    if (!/^\/(playlist\/[a-zA-Z0-9]{22}|collection\/tracks)$/.test(path)) return null;
    const main = document.querySelector('main') || document;
    const grid = main.querySelector('[data-testid="playlist-tracklist"], [role="grid"]');
    if (!grid) return null;
    let box = grid;
    while (box && !(box.scrollHeight > box.clientHeight + 4 &&
           /auto|scroll/.test(getComputedStyle(box).overflowY))) box = box.parentElement;
    if (first && box && box.scrollTop > 0) { box.scrollTop = 0; return {reset:true}; }
    const rows = [];
    for (const row of grid.querySelectorAll('[data-testid="tracklist-row"]')) {
        const link = row.querySelector('a[href*="/track/"]');
        const id = link?.pathname.match(/\/track\/([a-zA-Z0-9]{22})/)?.[1];
        const title = (row.querySelector('[data-testid="internal-track-link"]')?.innerText || link?.innerText || '').trim();
        const artist = [...row.querySelectorAll('a[href*="/artist/"]')].map(a=>a.innerText.trim()).filter(Boolean).join(', ');
        const index = Number(row.closest('[aria-rowindex]')?.getAttribute('aria-rowindex') ||
                             row.firstElementChild?.innerText?.trim());
        const time = row.innerText.match(/(?:^|\s)(\d{1,3}):(\d\d)(?:\s|$)/);
        if (!Number.isInteger(index) || index < 1) continue;
        rows.push({index,id,title,artist,ms:time ? (Number(time[1])*60+Number(time[2]))*1000 : 0});
    }
    const bottom = !box || box.scrollTop + box.clientHeight >= box.scrollHeight - 3;
    if (box && !bottom && rows.length) box.scrollTop += Math.max(50, Math.floor(box.clientHeight * 0.7));
    return {path,title:main.querySelector('h1')?.innerText || 'Spotify',rows,bottom,
            total:Number(grid.getAttribute('aria-rowcount'))};
}))JS";

class SpotifyWindow final : public QWidget {
public:
    using Done=std::function<void(SpotifyArchive::Result)>;
    SpotifyWindow(bool russian,Done callback) : ru(russian),done(std::move(callback)) {
        setAttribute(Qt::WA_DeleteOnClose);
        setWindowTitle("seWer · Spotify");
        resize(1060,730);
        setMinimumSize(780,480);
        setStyleSheet("QWidget{background:#121212;color:#eeeeee;font:14px 'Segoe UI'}"
                      "QPushButton{padding:9px 16px;border-radius:16px;background:#303030}"
                      "QPushButton:hover{background:#404040} QPushButton:disabled{color:#999999}"
                      "QPushButton#save:enabled{background:#ededed;color:#111111}");
        auto *layout=new QVBoxLayout(this);
        layout->setContentsMargins(0,0,0,0);
        auto *bar=new QHBoxLayout;
        bar->setContentsMargins(14,8,14,4);
        status=new QLabel(ru ? "Войди и открой плейлист или лайки" : "Sign in and open your playlist or liked songs");
        status->setTextFormat(Qt::PlainText);
        bar->addWidget(status,1);
        auto *login=new QPushButton(ru ? "Войти" : "Sign in");
        auto *likes=new QPushButton(ru ? "Лайки" : "Liked songs");
        button=new QPushButton(ru ? "Импортировать" : "Import");
        button->setObjectName("save");
        button->setEnabled(false);
        for (auto *b : {login,likes,button}) bar->addWidget(b);
        layout->addLayout(bar);
        host=new QWidget;
        host->setAttribute(Qt::WA_NativeWindow);
        layout->addWidget(host,1);
        host->installEventFilter(this);
        connect(login,&QPushButton::clicked,this,[this]{navigate(L"https://accounts.spotify.com/login?continue=https%3A%2F%2Fopen.spotify.com%2F");});
        connect(likes,&QPushButton::clicked,this,[this]{navigate(L"https://open.spotify.com/collection/tracks");});
        connect(button,&QPushButton::clicked,this,[this] {
            songs.clear();
            path.clear();
            button->setEnabled(false);
            stable=stalled=0;
            scan(true);
        });
    }

    ~SpotifyWindow() override {
        if (controller) controller->Close();
    }

    void start(const QString &folder,const QString &playlist) {
        auto url="https://open.spotify.com/"+(playlist.isEmpty() ? QString("collection/tracks") : "playlist/"+playlist);
        static QLibrary loader(QCoreApplication::applicationDirPath()+"/WebView2Loader.dll");
        loader.setLoadHints(QLibrary::PreventUnloadHint);
        auto create=reinterpret_cast<decltype(&CreateCoreWebView2EnvironmentWithOptions)>(
            loader.resolve("CreateCoreWebView2EnvironmentWithOptions"));
        auto ready=handler<ICoreWebView2CreateCoreWebView2EnvironmentCompletedHandler,HRESULT,ICoreWebView2Environment *>(
            [self=QPointer(this),url](HRESULT result,ICoreWebView2Environment *env) {
                if (!self) return;
                if (FAILED(result) || !env) { self->fail(); return; }
                auto created=handler<ICoreWebView2CreateCoreWebView2ControllerCompletedHandler,HRESULT,ICoreWebView2Controller *>(
                    [self,url](HRESULT hr,ICoreWebView2Controller *control) {
                        if (!self) { if (control) control->Close(); return; }
                        if (FAILED(hr) || !control) { self->fail(); return; }
                        self->controller=control;
                        if (FAILED(control->get_CoreWebView2(self->view.GetAddressOf()))) { self->fail(); return; }
                        ComPtr<ICoreWebView2Settings> settings;
                        if (SUCCEEDED(self->view->get_Settings(settings.GetAddressOf()))) settings->put_IsWebMessageEnabled(FALSE);
                        // Keep the real site origin visible during authentication.
                        auto changed=handler<ICoreWebView2SourceChangedEventHandler,ICoreWebView2 *,ICoreWebView2SourceChangedEventArgs *>(
                            [self](auto *sender,auto *) {
                                LPWSTR address=nullptr;
                                if (!self || FAILED(sender->get_Source(&address))) return;
                                const QUrl url(QString::fromWCharArray(address));
                                CoTaskMemFree(address);
                                self->setWindowTitle("seWer · "+url.scheme()+"://"+url.host());
                            });
                        EventRegistrationToken token{};
                        if (FAILED(self->view->add_SourceChanged(changed.Get(),&token))) { self->fail(); return; }
                        self->resizeBrowser();
                        self->navigate(url.toStdWString().c_str());
                        self->button->setEnabled(true);
                    });
                if (FAILED(env->CreateCoreWebView2Controller(reinterpret_cast<HWND>(self->host->winId()),created.Get())))
                    self->fail();
            });
        if (!create || FAILED(create(nullptr,folder.toStdWString().c_str(),nullptr,ready.Get()))) fail();
    }
private:
    bool eventFilter(QObject *watched,QEvent *event) override {
        if (watched==host && event->type()==QEvent::Resize) resizeBrowser();
        return false;
    }
    void resizeBrowser() {
        RECT bounds{};
        if (controller && GetClientRect(reinterpret_cast<HWND>(host->winId()),&bounds))
            controller->put_Bounds(bounds);
    }
    void navigate(LPCWSTR url) {
        if (view && FAILED(view->Navigate(url))) fail();
    }
    void fail() {
        status->setText(ru ? "Не удалось открыть Spotify. Проверь WebView2." : "Could not open Spotify. Check WebView2.");
    }
    void stop(bool incomplete=false) {
        status->setText(incomplete
            ? (ru ? "Список неполный. Повтори или выбери архив." : "Incomplete list. Retry or use an archive.")
            : (ru ? "Открой плейлист или лайки и дождись списка" : "Wait for a playlist or liked songs to load"));
        button->setEnabled(true);
    }
    void scan(bool first=false) {
        if (!view) return;
        LPWSTR address=nullptr;
        if (FAILED(view->get_Source(&address))) { stop(); return; }
        const QUrl url(QString::fromWCharArray(address));
        CoTaskMemFree(address);
        if (url.scheme()!="https" || url.host()!="open.spotify.com" || url.port()!=-1) { stop(); return; }
        auto reply=handler<ICoreWebView2ExecuteScriptCompletedHandler,HRESULT,LPCWSTR>(
            [self=QPointer(this)](HRESULT hr,LPCWSTR value) {
                if (!self || !self->done) return;
                if (FAILED(hr) || !value) { self->stop(); return; }
                self->collect(QJsonDocument::fromJson(QString::fromWCharArray(value).toUtf8()).object());
            });
        const auto script=std::wstring(scanRows)+(first ? L"(true)" : L"(false)");
        if (FAILED(view->ExecuteScript(script.c_str(),reply.Get()))) stop();
    }
    void collect(const QJsonObject &data) {
        if (data.value("reset").toBool()) {
            QTimer::singleShot(240,this,[this]{scan();});
            return;
        }
        const auto current=data.value("path").toString();
        if (current.isEmpty() || (!path.isEmpty() && path!=current)) { stop(); return; }
        path=current;
        const auto before=songs.size();
        const auto rows=data.value("rows").toArray();
        for (const auto &row : rows) {
            const auto o=row.toObject();
            const auto index=o.value("index").toInt();
            if (index<=0 || index>100002) { stop(true); return; }
            auto &song=songs[index];
            song.artist=o.value("artist").toString().simplified().left(512);
            song.title=o.value("title").toString().simplified().left(512);
            song.uri="spotify:track:"+o.value("id").toString();
            song.duration=o.value("ms").toInteger();
        }
        if (songs.size()>before) stable=stalled=0;
        else ++stalled;
        if (stalled>30) { stop(true); return; }
        status->setText((ru ? "Читаю список · " : "Reading tracks · ")+QString::number(songs.size()));
        if (!data.value("bottom").toBool() || songs.isEmpty() || ++stable<5) {
            QTimer::singleShot(180,this,[this]{scan();});
            return;
        }
        if (songs.firstKey()>2 || songs.lastKey()-songs.firstKey()+1!=songs.size() ||
            data.value("total").toInt()>songs.size()+1) { stop(true); return; }
        SpotifyArchive::Playlist playlist;
        playlist.likes=path=="/collection/tracks";
        playlist.name=data.value("title").toString().simplified().left(96);
        if (playlist.name.isEmpty()) playlist.name="Spotify";
        int skipped=0;
        for (const auto &song : std::as_const(songs)) {
            if (song.artist.isEmpty() || song.title.isEmpty() || song.uri.size()!=36) ++skipped;
            else playlist.tracks.append(song);
        }
        if (playlist.tracks.isEmpty()) { stop(); return; }
        QTimer::singleShot(0,this,[this,playlist,skipped] {
            if (auto callback=std::exchange(done,{})) callback({{playlist},skipped,{}});
            close();
        });
    }
    bool ru;
    Done done;
    QWidget *host;
    QLabel *status;
    QPushButton *button;
    ComPtr<ICoreWebView2Controller> controller;
    ComPtr<ICoreWebView2> view;
    QString path;
    int stable=0,stalled=0;
    QMap<int,SpotifyArchive::Song> songs;
};
}

QWidget *openSpotifyBrowser(const QString &folder,const QString &playlist,bool ru,
                            std::function<void(SpotifyArchive::Result)> done) {
    auto *window=new SpotifyWindow(ru,std::move(done));
    window->show();
    window->start(folder,playlist);
    return window;
}
