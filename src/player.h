#pragma once
#include "audio.h"
#include "dotavictory.h"
#include "cloud.h"
#include "feed.h"
#include "discord.h"
#include "lyrics.h"
#include "media.h"
#include "party.h"
#include "profile.h"
#include "playlisteditor.h"
#include "spotifyimport.h"
#include <QFutureWatcher>
#include <QElapsedTimer>
#include <QCache>
#include <QNetworkAccessManager>
#include <QSet>
#include <QWindow>
#include <mutex>

class SoundCloudLogin;

class Player : public QObject {
    Q_OBJECT
    Q_PROPERTY(bool background READ background NOTIFY backgroundChanged)
    Q_PROPERTY(FeedModel *feed READ feed CONSTANT)
    Q_PROPERTY(DotaVictory *victory READ victory CONSTANT)
    Q_PROPERTY(TrackModel *library READ library CONSTANT)
    Q_PROPERTY(TrackModel *queue READ queue CONSTANT)
    Q_PROPERTY(int manualCount READ manualCount NOTIFY queueChanged)
    Q_PROPERTY(bool canClearQueue READ canClearQueue NOTIFY queueChanged)
    Q_PROPERTY(Party *room READ room CONSTANT)
    Q_PROPERTY(PlaylistEditor *editor READ editor CONSTANT)
    Q_PROPERTY(SpotifyImport *spotify READ spotify CONSTANT)
    Q_PROPERTY(QStringList appIcons READ appIcons CONSTANT)
    Q_PROPERTY(QVariantMap options READ options NOTIFY optionsChanged)
    Q_PROPERTY(QVariantList builtInThemes READ builtInThemes CONSTANT)
    Q_PROPERTY(QVariantMap track READ track NOTIFY trackChanged)
    Q_PROPERTY(QString currentKey READ currentKey NOTIFY trackChanged)
    Q_PROPERTY(bool pinCurrent READ pinCurrent NOTIFY pinChanged)
    Q_PROPERTY(QVariantMap collection READ collection NOTIFY libraryChanged)
    Q_PROPERTY(QString downloadFolder READ downloadFolder NOTIFY optionsChanged)
    Q_PROPERTY(qint64 position READ position NOTIFY progress)
    Q_PROPERTY(qint64 lyricPosition READ lyricPosition NOTIFY progress)
    Q_PROPERTY(qint64 duration READ duration NOTIFY progress)
    Q_PROPERTY(QVariantList levels READ levels NOTIFY progress)
    Q_PROPERTY(QVector4D visualCharacter READ visualCharacter NOTIFY progress)
    Q_PROPERTY(double orbitPhase READ orbitPhase NOTIFY progress)
    Q_PROPERTY(QVariantMap eqPresets READ eqPresets CONSTANT)
    Q_PROPERTY(QVariantList waveform READ waveform NOTIFY waveformChanged)
    Q_PROPERTY(bool waveformLoading READ waveformLoading NOTIFY waveformChanged)
    Q_PROPERTY(QString customFont READ customFont NOTIFY customFontChanged)
    Q_PROPERTY(bool playing READ playing NOTIFY playbackChanged)
    Q_PROPERTY(bool resolving READ resolving NOTIFY playbackChanged)
    Q_PROPERTY(QString pendingTrackKey READ pendingTrackKey NOTIFY playbackChanged)
    Q_PROPERTY(bool scanning READ scanning NOTIFY libraryChanged)
    Q_PROPERTY(bool fetching READ fetching NOTIFY libraryChanged)
    Q_PROPERTY(bool fetchFailed READ fetchFailed NOTIFY libraryChanged)
    Q_PROPERTY(QString failedTrackKey READ failedTrackKey NOTIFY playbackChanged)
    Q_PROPERTY(bool failedTrackProtected READ failedTrackProtected NOTIFY playbackChanged)
    Q_PROPERTY(bool hasMore READ hasMore NOTIFY libraryChanged)
    Q_PROPERTY(QVariantList localLists READ localLists NOTIFY listsChanged)
    Q_PROPERTY(QString source READ source NOTIFY libraryChanged)
    Q_PROPERTY(int libraryTotal READ libraryTotal NOTIFY libraryChanged)
    Q_PROPERTY(QString query READ query NOTIFY libraryChanged)
    Q_PROPERTY(QVariantList artists READ artists NOTIFY libraryChanged)
    Q_PROPERTY(QVariantList searchPlaylists READ searchPlaylists NOTIFY libraryChanged)
    Q_PROPERTY(QVariantMap searchPlaylist READ searchPlaylist NOTIFY libraryChanged)
    Q_PROPERTY(bool morePlaylists READ morePlaylists NOTIFY libraryChanged)
    Q_PROPERTY(bool playlistsFailed READ playlistsFailed NOTIFY libraryChanged)
    Q_PROPERTY(bool artistsFailed READ artistsFailed NOTIFY libraryChanged)
    Q_PROPERTY(QVariantMap artist READ artist NOTIFY libraryChanged)
    Q_PROPERTY(QStringList recentSearches READ recentSearches NOTIFY recentSearchesChanged)
    Q_PROPERTY(QString listName READ listName NOTIFY libraryChanged)
    Q_PROPERTY(int order READ order NOTIFY libraryChanged)
    Q_PROPERTY(bool liked READ liked NOTIFY likesChanged)
    Q_PROPERTY(QString happStatus READ happStatus NOTIFY proxyStatusChanged)
    Q_PROPERTY(bool online READ online NOTIFY accountChanged)
    Q_PROPERTY(QString accountAvatar READ accountAvatar NOTIFY accountAvatarChanged)
    Q_PROPERTY(QString username READ username NOTIFY accountChanged)
    Q_PROPERTY(QString soundCloudAccount READ soundCloudAccount NOTIFY accountChanged)
    Q_PROPERTY(bool signingIn READ signingIn NOTIFY signingInChanged)
    Q_PROPERTY(QString sessionState READ sessionState NOTIFY signingInChanged)
    Q_PROPERTY(int pendingLikes READ pendingLikes NOTIFY likesChanged)
    Q_PROPERTY(QStringList playlists READ playlists NOTIFY listsChanged)
    Q_PROPERTY(QVariantList cloudLists READ cloudLists NOTIFY listsChanged)
    Q_PROPERTY(QStringList pendingPlaylistLikes READ pendingPlaylistLikes NOTIFY playlistLikesChanged)
    Q_PROPERTY(QVariantMap openedPlaylist READ openedPlaylist NOTIFY libraryChanged)
    Q_PROPERTY(QString listsStatus READ listsStatus NOTIFY listsStatusChanged)
    Q_PROPERTY(QString playingList READ playingList NOTIFY queueChanged)
    Q_PROPERTY(QString playingSource READ playingSource NOTIFY queueChanged)
    Q_PROPERTY(QColor coverColor READ coverColor NOTIFY colorChanged)
    Q_PROPERTY(QColor coverSecondary READ coverSecondary NOTIFY colorChanged)
    Q_PROPERTY(QVariantList coverLights READ coverLights NOTIFY colorChanged)
    Q_PROPERTY(bool hasColor READ hasColor NOTIFY colorChanged)
    Q_PROPERTY(QVariantList lines READ lines NOTIFY lyricsChanged)
    Q_PROPERTY(QVariantMap lyricsQuery READ lyricsQuery NOTIFY lyricQueryChanged)
    Q_PROPERTY(QVariantList lyricSources READ lyricSources NOTIFY lyricSourcesChanged)
    Q_PROPERTY(QString lyricsState READ lyricsState NOTIFY lyricsChanged)
    Q_PROPERTY(int currentLine READ currentLine NOTIFY lineChanged)
    Q_PROPERTY(int wordEnd READ wordEnd NOTIFY wordChanged)
    Q_PROPERTY(QVariantMap lyricWord READ lyricWord NOTIFY wordChanged)
    Q_PROPERTY(bool discordConnected READ discordConnected NOTIFY discordChanged)
    Q_PROPERTY(QVariantList releases READ releases CONSTANT)
    Q_PROPERTY(QString version READ version CONSTANT)
public:
    explicit Player(const QString &dir,const QString &legacy,QObject *parent=nullptr,QIODevice *pcmOut=nullptr);
    ~Player() override;
    bool background() const { return inBackground; }
    QUrl currentArtwork() const { return QUrl(state.current.art); }
    void setBackground(bool hidden);
    Q_INVOKABLE void setOverlayMeter(bool enabled) { audio.setOverlayMeter(enabled); }
    Q_INVOKABLE void setLevelsEnabled(bool enabled) { audio.setLevelsEnabled(enabled); }
    void trimVisuals();
    Q_INVOKABLE void showVerification(QWindow *host);
    Q_INVOKABLE void cancelVerification();
    using CoverCallback=std::function<void(const QImage &,Media::CoverPalette)>;
    void requestCover(const QUrl &url,int pixels,QObject *owner,CoverCallback callback,bool overlay=false);
    using ArtworkCallback=std::function<void(QByteArray)>;
    void loadArtwork(const QUrl &url,QObject *owner,ArtworkCallback callback);
    FeedModel *feed() { return &feedModel; }
    TrackModel *library() { return &visible; }
    TrackModel *queue() { return &upcoming; }
    int manualCount() const { return state.manualCount; }
    bool canClearQueue() const { return upcoming.count() || !state.cycle.isEmpty() || state.allowStation; }
    Party *room() { return &party; }
    PlaylistEditor *editor() { return &playlistEditor; }
    SpotifyImport *spotify() { return &spotifyImport; }
    QStringList appIcons() const { return Profile::appIcons(); }
    QVariantMap options() const { return state.prefs; }
    QVariantList builtInThemes() const { return Profile::builtInThemes(); }
    QVariantMap track() const { return state.current.snapshot(); }
    QString currentKey() const { return state.current.valid() ? state.current.key() : QString(); }
    bool pinCurrent() const;
    QVariantMap collection() const;
    QString downloadFolder() const;
    qint64 position() const { return audio.loaded() ? audio.position() : state.position; }
    qint64 lyricPosition() const { return audio.loaded() ? audio.presentationPosition() : state.position; }
    qint64 duration() const { return audio.duration()>0 ? audio.duration() : state.current.duration; }
    QVariantList levels() const { return audio.levels(); }
    Q_INVOKABLE QVariantList islandLevels() const { return audio.islandLevels(); }
    QVector4D visualCharacter() const { return audio.visualCharacter(); }
    double orbitPhase() const { return audio.orbitPhase(); }
    QVariantMap eqPresets() const;
    QVariantList waveform() const { return peaks; }
    bool waveformLoading() const { return loadingPeaks; }
    QString customFont() const { return fontFamily; }
    bool playing() const { return audio.playing(); }
    bool resolving() const { return loading; }
    QString pendingTrackKey() const { return pendingKey; }
    bool scanning() const { return indexing; }
    bool fetching() const { return busy || searchDelay.isActive() || artistsPending || listsPending || (view=="sc" && readingLikes); }
    bool fetchFailed() const { return pageFailed; }
    QString failedTrackKey() const { return failedKey; }
    bool failedTrackProtected() const { return protectedFailure; }
    Q_INVOKABLE bool isLiked(const QString &key) const { return likedKeys.contains(key); }
    bool hasMore() const { return (view=="search" && nextOffset>=0) || (view=="artist" && !artistNext.isEmpty()); }
    QString source() const { return view; }
    QString query() const { return filter; }
    int libraryTotal() const {
        if (view=="local") return int(local.size());
        if (view=="sc") return int(likes.size());
        return int(state.lists.value(favorites).size());
    }
    QVariantList artists() const { return view=="search" ? matches : QVariantList{}; }
    QVariantList searchPlaylists() const { return view=="search" ? playlistHits : QVariantList{}; }
    QVariantMap searchPlaylist() const { return view=="cloudList" ? openedHit : QVariantMap{}; }
    bool morePlaylists() const { return view=="search" && playlistOffset>=0; }
    bool playlistsFailed() const { return view=="search" && listSearchError; }
    bool artistsFailed() const { return view=="search" && artistSearchError; }
    QVariantMap artist() const { return artistInfo; }
    QStringList recentSearches() const { return searches; }
    QString listName() const { return selected; }
    int order() const { return sorting; }
    Q_INVOKABLE void findHapp();
    QString happStatus() const { return proxyStatus; }
    bool online() const { return cloud.connected(); }
    QString accountAvatar() const { return cloud.accountAvatar(); }
    QString username() const { return cloud.username(); }
    QString soundCloudAccount() const { return cloud.accountId(); }
    bool signingIn() const { return loginWindow || restoringAccount; }
    QString sessionState() const { return cloud.sessionState(); }
    int pendingLikes() const { return int(likeWrites.size()); }
    QStringList playlists() const { auto names=state.lists.keys(); names.removeAll(favorites); return names; }
    QVariantList cloudLists() const { return remoteLists; }
    QStringList pendingPlaylistLikes() const { return playlistLikeWrites.values(); }
    QVariantMap openedPlaylist() const { return view=="cloudList" && openedList.value("id")==selected ? openedList : QVariantMap{}; }
    QString listsStatus() const { return online() ? listStatus : QString{}; }
    QString playingList() const { return state.origin.playlist() ? state.origin.key : QString{}; }
    QString playingSource() const { return state.origin.source; }
    QVariantList localLists() const;
    QColor coverColor() const { return artworkPalette.accent; }
    QColor coverSecondary() const { return artworkPalette.secondary; }
    QVariantList coverLights() const { return artworkPalette.lights; }
    bool hasColor() const { return artworkPalette.accent.isValid(); }
    QVariantList lines() const { return text; }
    QVariantMap lyricsQuery() const;
    QVariantList lyricSources() const { return lyrics.sources(); }
    Q_INVOKABLE void pickLyrics(const QString &source) { lyrics.select(source); }
    QString lyricsState() const { return lyricState; }
    int currentLine() const { return line; }
    int wordEnd() const { return litCharacters; }
    QVariantMap lyricWord() const;
    bool liked() const;
    bool discordConnected() const { return discord.connected(); }
    QVariantList releases() const;
    QString version() const;
    void start(bool manageDota=false);
    DotaVictory *victory() { return &dota; }
    void save();
    void addPaths(const QStringList &paths, bool playFirst);
    Q_INVOKABLE void setOption(const QString &name,const QVariant &value);
    Q_INVOKABLE void setThemeField(const QString &field,const QVariant &value);
    Q_INVOKABLE void customizeTheme(const QVariantMap &fields);
    Q_INVOKABLE void restoreAppearance(const QVariantMap &snapshot);
    Q_INVOKABLE void applyTheme(const QString &id);
    Q_INVOKABLE bool saveTheme(const QString &name);
    Q_INVOKABLE bool updateTheme(const QString &id,const QString &name);
    Q_INVOKABLE void deleteTheme(const QString &id);
    Q_INVOKABLE void importFont(const QUrl &file);
    Q_INVOKABLE void setSpatial(const QString &name,const QVariant &value);
    Q_INVOKABLE void preset(const QString &name);
    Q_INVOKABLE void setBand(int band,double gain);
    Q_INVOKABLE void fadePreset(int index);
    Q_INVOKABLE void setFolder(const QUrl &path);
    Q_INVOKABLE void setDownloads(const QUrl &path);
    Q_INVOKABLE void addFiles(const QList<QUrl> &paths);
    Q_INVOKABLE void scan();
    Q_INVOKABLE void signInSoundCloud(bool reconnect=false);
    Q_INVOKABLE void requestAccountAvatar() { cloud.requestAccountAvatar(); }
    Q_INVOKABLE void signOutSoundCloud();
    Q_INVOKABLE void forgetSoundCloudSession();
    Q_INVOKABLE void selectSource(const QString &name,const QString &list={},bool play=false);
    Q_INVOKABLE void exitPlaylist();
    Q_INVOKABLE void search(const QString &term);
    Q_INVOKABLE void loadMorePlaylists();
    Q_INVOKABLE void openSearchPlaylist(int index);
    Q_INVOKABLE void backFromPlaylist();
    Q_INVOKABLE void forgetSearch(const QString &term={});
    Q_INVOKABLE void openArtist(int index);
    Q_INVOKABLE void trackArtist(int index=-1);
    Q_INVOKABLE void artistTab(bool popular);
    Q_INVOKABLE void backFromArtist();
    Q_INVOKABLE void toggleFollow();
    Q_INVOKABLE void sortBy(int mode);
    Q_INVOKABLE void refresh();
    Q_INVOKABLE void loadMore();
    Q_INVOKABLE QVariantMap rowInfo(int index) const;
    Q_INVOKABLE void moveInList(int from,int to);
    Q_INVOKABLE void loadPlaylists();
    Q_INVOKABLE void togglePlaylistLike(const QString &id);
    Q_INVOKABLE void requestPlaylistMembers(const QString &id);
    Q_INVOKABLE int playlistMembership(bool remote,const QString &id,const QString &key) const;
    Q_INVOKABLE void setPlaylistMembership(bool remote,const QString &id,int index,const QString &key,bool include);
    Q_INVOKABLE void saveList(const QString &name,const QString &oldName={});
    Q_INVOKABLE void deleteList(const QString &name);
    Q_INVOKABLE void addToList(const QString &name,int index);
    Q_INVOKABLE void removeFromList(int index);
    Q_INVOKABLE void publishList(const QString &name);
    Q_INVOKABLE void renameTrack(int index,const QString &title);
    Q_INVOKABLE void station(int index);
    Q_INVOKABLE void prepareDownload(const QString &id);
    Q_INVOKABLE QString fileStem(QString name) const;
    Q_INVOKABLE void download(const QString &id,const QString &name,const QString &mode);
    Q_INVOKABLE void cancelDownload();
    Q_INVOKABLE void playRow(int index);
    Q_INVOKABLE void warmTrack(const QString &key);
    Q_INVOKABLE void openRow(int index,bool feed);
    Q_INVOKABLE bool restorePlayerSource();
    Q_INVOKABLE void closePlayerSource();
    Q_INVOKABLE void expandPlayerSource();
    Q_INVOKABLE int findQuickTracks(const QString &query,const QString &alternative);
    Q_INVOKABLE bool useQuickTrack(const QString &key,bool next);
    Q_INVOKABLE void playFirst();
    Q_INVOKABLE void enqueue(int index,bool next=false);
    Q_INVOKABLE void moveQueued(int from,int to);
    Q_INVOKABLE void removeQueued(int index);
    Q_INVOKABLE void playQueued(int index);
    Q_INVOKABLE void clearQueue();
    Q_INVOKABLE void clearHistory();
    Q_INVOKABLE int requestRecap(int days,QDateTime now,int selected);
    Q_INVOKABLE void playRecap(const QString &key);
    Q_INVOKABLE void toggle();
    Q_INVOKABLE void previous();
    Q_INVOKABLE void next();
    Q_INVOKABLE void seek(qint64 at);
    Q_INVOKABLE void toggleLike(int index=-1);
    Q_INVOKABLE void refreshLikes();
    Q_INVOKABLE void openSoundCloudTrack(const QString &permalink);
    Q_INVOKABLE void requestLyrics(bool enabled,bool refresh=false);
    Q_INVOKABLE void setLyricsQuery(const QString &artist,const QString &title);
    Q_INVOKABLE void joinRoom(const QString &name,const QString &code);
    Q_INVOKABLE void suggest(int index);
    Q_INVOKABLE void reveal(int index);
    Q_INVOKABLE void copyLink(int index);
    Q_INVOKABLE int locate() const;
    Q_INVOKABLE void monitorBass(bool enabled,bool visual) { audio.monitorBass(enabled,visual); }
signals:
    void recapReady(int revision,QVariantMap stats);
    void quickTracksReady(int request,QVariantList rows);
    void backgroundChanged();
    void releaseCovers();
    void bassHit(double strength);
    void drumHit(double impact,double snap);
    void dropApproaching(int milliseconds);
    void dropHit();
    void pinChanged();
    void stationOpened();
    void playbackSourceReady();
    void downloadReady(QVariantMap options,QString error);
    void downloadProgress(qint64 received,qint64 total);
    void downloadFinished(QString error);
    void recentSearchesChanged();
    void waveformChanged();
    void customFontChanged();
    void queueChanged();
    void optionsChanged();
    void trackChanged();
    void progress();
    void playbackChanged();
    void proxyStatusChanged();
    void libraryChanged();
    void listsChanged();
    void playlistMembershipChanged();
    void listsStatusChanged();
    void playlistLikesChanged();
    void accountChanged();
    void accountAvatarChanged();
    void signingInChanged();
    void likesChanged();
    void colorChanged();
    void lyricSourcesChanged();
    void lyricsChanged();
    void lyricQueryChanged();
    void lineChanged();
    void wordChanged();
    void discordChanged();
    void notice(QString key);
    void trackUnavailable(QString title);
    void likePageAvailable(QString permalink);
    void verificationChanged(bool active);
    void showPlayer();
private:
    void recordRecap(bool seed,bool clear=false);
    int recapRevision=0;
    Tracks recapSongs;
    bool canQueueNext(bool localSource) const;
    void enqueueTrack(const Track &track,bool next);
    void toggleTrackLike(const Track &track);
    void restoreSoundCloud();
    void startSoundCloudLogin(bool recover,bool reconnect=false);
    void verifyCandidate(QString token,QString client,int attempt,int retries=0);
    void sessionChanged();
    void configureBrowserProxy() const;
    void finishSoundCloudLogin(const QString &error={});
    bool removeSoundCloudSession();
    void clearSoundCloud();
    void prepareSearch(Tracks &tracks) const;
    void fetchSearchPlaylists(int offset);
    void clearSearchResults();
    void rememberSearch();
    void saveSearches();
    void showArtist(QVariantMap profile);
    void fetchArtistTracks(bool append);
    void checkFollow();
    void leaveArtist();
    void restoreFont();
    bool storeTheme(const QString &id,const QString &name);
    void updateWaveform();
    void readPeaks(QUrl url,int generation,bool fallback);
    void refreshPeakUrl(int generation);
    void finishPeaks(QVariantList result = {});
    void reindex(QString request={});
    bool largeProfile() const;
    Profile profileSnapshot();
    void saveInBackground(std::function<void(bool)> done={});
    void finishWrite();
    bool persistNow();
    void applyFilter(bool interactive=false);
    PlaybackOrigin visibleOrigin;
    bool filterRunning=false,filterQueued=false;
    int filterRevision=0;
    int quickRevision=0;
    Media::Cancel quickCancel;
    void refreshView(bool play);
    PlaybackOrigin currentOrigin() const;
    void appendPlayingPage(const Tracks &page);
    void extendPlayingSource(const Tracks &page);
    void playlistChanged(const QString &source,const QString &key,const QString &newKey,const Tracks &rows);
    void detachPlaylist();
    void scheduleSave();
    void effects();
    void change(Track t,qint64 at=0,bool paused=false,bool remember=true,
                std::function<void()> commit={},std::function<void()> failed={},bool resuming=false);
    void cancelChange();
    bool playbackLoaded() const { return audio.loaded(); }
    void finishPlayback();
    void playFrom(const Tracks &tracks,int index,PlaybackOrigin origin={},qint64 at=0);
    QString sourceTitle(const PlaybackOrigin &origin) const;
    void adoptSource(const Tracks &tracks,int index,const PlaybackOrigin &origin,const QString &title);
    int restoredSerial=-1;
    int dismissedRequest=-1;
    void fetchArtistDetails();
    void requestQueued(int index,bool skipUnavailable);
    void consumeQueued(int index);
    void setTail(Tracks tracks);
    void previewLoop();
    void accept(const Track &track,bool remember);
    void resetPrime();
    void resetHover();
    void reconnectCloudProxy();
    void detectHapp(std::function<void(bool)> done={});
    void finishHapp(const QString &status,quint16 port=0);
    void advance(bool automatic);
    void prime();
    void resolvePrime(const Track &track,int id,int retries);
    void sync();
    void updateLine(bool newText=false);
    void updateArt();
    void updateDiscord();
    bool likesSynced=false,readingLikes=false;
    void restoreLikes();
    void cacheLikes(bool save=true);
    void flushLikes();
    void invalidateLikeBrowser();
    void closeLikeBrowser();
    void setLiked(const Track &track,bool add,int position=0);
    Track item(int index) const;
    Track nextTrack() const;
    friend class FeedModel;
    friend class PlaylistEditor;
    friend class SpotifyImport;
    friend class FixtureNetwork;
    Profile state;
    int listsSerial=0;
    QHash<QString,QSet<QString>> playlistMembers;
    QSet<QString> memberReads,memberErrors,memberWrites;
    int memberGeneration=0;
    PlaylistEditor playlistEditor{this};
    const QString favorites=QStringLiteral("@favorites");
    QString listStatus,proxyStatus;
    std::function<void(bool)> afterHapp;
    bool manualHapp=false;
    PlaybackOrigin pendingOrigin;
    FeedModel feedModel{this};
    TrackModel visible,upcoming;
    Audio audio;
    Cloud cloud;
    DotaVictory dota;
    void configureDota();
    bool manageDotaSettings=false;
    SpotifyImport spotifyImport{this};
    SoundCloudLogin *loginWindow=nullptr;
    SoundCloudLogin *likeWindow=nullptr;
    QTimer likeIdle;
    bool retireAfterLike=false;
    SoundCloudLogin *trackPageWindow=nullptr;
    int loginAttempt=0;
    bool verifyingAccount=false,restoringAccount=false,deletingSoundCloud=false,recoveringAccount=false;
    QString nextToken,nextClient;
    QTimer accountRetry,likeRetry;
    int accountBackoff=5000,likeBackoff=5000;
    Lyrics lyrics;
    Party party;
    Discord discord;
    bool inBackground=false,lyricsDeferred=false;
    int artGeneration=0;
    struct CoverImage { QImage image; Media::CoverPalette palette; };
    QThreadPool artPool;
    QSet<QFutureWatcher<CoverImage> *> artJobs;
    QCache<QString,CoverImage> covers{32*1024};
    QCache<QUrl,Media::CoverPalette> coverColors{512};
    QHash<QString,QList<std::pair<QPointer<QObject>,CoverCallback>>> coverRequests;
    struct PendingCover { QString key; QUrl url; int pixels; };
    QList<PendingCover> pendingCovers;
    int activeThumbnails=0;
    void pumpCovers();
    void startCover(const PendingCover &job,bool thumbnail);
    void finishCover(const QString &key,bool thumbnail,const CoverImage &result);
    QNetworkAccessManager artwork;
    QHash<QUrl,QList<std::pair<QPointer<QObject>,ArtworkCallback>>> artRequests;
    QCache<QString,QVariantList> waveforms{24};
    QPointer<QNetworkReply> peakRequest;
    QVariantList peaks;
    bool loadingPeaks=false;
    QString peakKey,fontFamily,fontFile;
    int peakSerial=0,fontId=-1;
    QThreadPool scanner, diskWrites;
    QFutureWatcher<bool> *writing=nullptr;
    bool writeAgain=false;
    std::function<void(bool)> writeDone,nextWriteDone;
    std::mutex likesCommit;
    Media::Cancel cancelLikesWrite;
    QTimer saveTimer,checkpoint,searchDelay,playbackDeadline;
    QTimer hoverExpiry;
    QElapsedTimer lastHover;
    QString hoverKey;
    int hoverSerial=0;
    std::function<void()> playbackRetry;
    int streamAttempt=0;
    Media::Cancel cancellation;
    Tracks local,likes,results,loopPreview;
    Track stationSeed;
    QString downloadId;
    QVariantMap downloadOptions;
    int downloadSerial=0;
    bool downloading=false;
    QPersistentModelIndex pendingRow;
    QVariantList remoteLists,text;
    QVariantList matches;
    QVariantList playlistHits;
    QVariantMap openedHit;
    QVariantMap openedList;
    QSet<QString> playlistLikeWrites;
    QSet<QString> deletedPlaylists;
    int playlistOffset=-1;
    bool listsPending=false,listSearchError=false,artistSearchError=false;
    QStringList searches;
    QVariantMap artistInfo;
    QUrl artistNext;
    QUrl prefetchedArtist;
    int artistSerial=0;
    QHash<QString,bool> followWrites;
    int followRevision=0;
    bool artistsPending=false,pageFailed=false;
    QString failedKey;
    bool protectedFailure=false;
    struct ArtistPage { Tracks rows; QUrl next; };
    QMap<bool,ArtistPage> artistPages;
    struct BrowsePage {
        QString view,selected,filter;
        Tracks rows;
        int nextOffset=-1,sorting=0;
        bool pending=false,failed=false;
    } artistBack,playlistBack;
    BrowsePage savePage() const;
    void restorePage(BrowsePage page);
    QString view="local",selected,filter,lyricState,primed,pendingKey;
    struct LikeWrite {
        Track track;
        int position=0;
        bool confirmed=false,desired=false,uncertain=false;
    };
    QHash<QString,LikeWrite> likeWrites;
    QStringList likeOrder;
    QString writingLike;
    QSet<QString> likedKeys,changedDuringRead;
    Media::CoverPalette artworkPalette;
    int serial=0,primeSerial=0,viewSerial=0,likeSerial=0;
    int titleRevision=0;
    int line=-1,sorting=0;
    int nextOffset=-1,prefetchedOffset=-1;
    bool loading=false,indexing=false,busy=false,
         wantsLyrics=false,logged=false,started=false,wasInRoom=false;
    double listened=0;
    qint64 previousPosition=0;
    QElapsedTimer listenClock,lastRecovery;
    QVector<QPair<qint64,int>> stamps;
    QList<QPair<qint64,int>> wordTimes;
    qint64 lastWordFinish=0;
    int currentWord=-1;
    int litCharacters=0;
};
