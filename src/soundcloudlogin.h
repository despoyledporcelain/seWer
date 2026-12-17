#pragma once

#include <QWindow>
#include <functional>
#include <memory>

class SoundCloudLogin final : public QWindow {
public:
    using Candidate = std::function<void(QString token,QString client)>;
    using Ended = std::function<void(QString error)>;
    SoundCloudLogin(Candidate candidate,Ended ended);
    ~SoundCloudLogin() override;
    void start(const QString &browserData,bool clearSession=false);
    void dismiss();

private:
    bool event(QEvent *event) override;
    void resizeEvent(QResizeEvent *event) override;
    struct Browser;
    std::unique_ptr<Browser> browser;
};
