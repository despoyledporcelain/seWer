#pragma once
#include "track.h"
#include <QImage>
#include <atomic>
#include <memory>
#include <functional>
#include <vector>

struct ScanResult {
    Tracks tracks;
    int skipped = 0;
    bool readable = true;
};

class HlsNetwork;
class Media {
public:
    using Cancel = std::shared_ptr<std::atomic_bool>;
    static constexpr int rate = 48000;
    static constexpr int channels = 2;
    static void setCloudProxyPort(quint16 port);
    static quint16 currentCloudProxyPort();
    static bool supported(const QString &path);
    static bool validPlaybackUrl(const QUrl &url);
    static Track probe(const QString &path, const QString &cache);
    static ScanResult scan(const QString &folder, const QString &cache, int minimum,
                           const Cancel &cancel, const QStringList &extra = {},
                           std::function<void(Tracks)> preview = {});
    struct CoverPalette {
        QColor accent, secondary;
        // Nine local averages, in row order, for the light around the artwork.
        QVariantList lights;
    };
    static CoverPalette coverPalette(const QImage &image);

    explicit Media(Cancel cancel,HlsNetwork *network=nullptr,const std::atomic_bool *seeking=nullptr);
    ~Media();
    void setReadAhead(bool enabled);
    bool open(const QUrl &source, qint64 startMs = 0);
    bool cached(qint64 startMs) const;
    bool seek(qint64 startMs);
    qint64 duration() const;
    QString error() const;
    bool next(std::vector<float> &samples);
private:
    struct Private;
    std::unique_ptr<Private> d;
};
