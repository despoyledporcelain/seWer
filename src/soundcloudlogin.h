#pragma once

#include <QWindow>
#include <QUrl>
#include <QVariantMap>
#include <functional>
#include <memory>

class SoundCloudLogin final : public QWindow {
    Q_OBJECT
public:
    enum class Mode { Login, Recover, Clear, Like, TrackPage };
    using Candidate = std::function<void(QString token,QString client)>;
    using Ended = std::function<void(QString error)>;
    using LikeReply = std::function<void(int,QByteArray,QByteArray)>;
    SoundCloudLogin(Candidate candidate,Ended ended);
    ~SoundCloudLogin() override;
    void start(const QString &browserData,Mode mode=Mode::Login);
    void startWrite(const QString &browserData,const QUrl &url,const QByteArray &method,const QVariantMap &body,
                   const QString &token,const QString &account,LikeReply done);
    bool canReuseForLike(const QString &account) const;
    void showVerification(QWindow *host);
    void cancelVerification();
    void startTrackPage(const QString &browserData,const QUrl &url);
    void dismiss();

signals:
    void verificationChanged(bool active);

private:
    bool event(QEvent *event) override;
    void resizeEvent(QResizeEvent *event) override;
    struct Browser;
    std::unique_ptr<Browser> browser;
};
