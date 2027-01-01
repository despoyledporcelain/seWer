pragma Singleton
import QtQuick
import SeWer

QtObject {
    id: root
    // Keep both layouts active independently of the interface language.
    readonly property var shortcuts: ({
        search: "FА",
        commands: ["Ctrl+K", "Ctrl+Л"],
        files: ["Ctrl+O", "Ctrl+Щ"],
        folder: ["Ctrl+Shift+O", "Ctrl+Shift+Щ"],
        mute: ["Ctrl+M", "Ctrl+Ь"],
        saveOrCollapse: ["Ctrl+S", "Ctrl+Ы", "Ctrl+І"],
        lyricsSidebar: "TЕТ",
        fullscreenLyrics: "FАФ"
    })
    // Hot reload can pick up a newer shader than the one in the running EXE.
    function waveFade(t: real): real {
        const f = Math.min(1, t * 1.65)
        return f * f * (3 - 2 * f)
    }
    function waveLift(t: real): real {
        const eased = t * t * (3 - 2 * t)
        return (1 - eased) * (15 - 27 * eased)
    }
    function motionShader(name: string): url {
        if (Qt.application.name === "seWer Dev") {
            const exe = Qt.application.arguments[0].replace(/\\/g, "/")
            if (/^[A-Za-z]:\//.test(exe)) {
                const folder = exe.slice(0, exe.lastIndexOf("/") + 1)
                return "file:///" + encodeURI(folder).replace(/#/g, "%23") + ".qsb/assets/" + name
            }
        }
        return "qrc:/sewer/assets/" + name
    }
    readonly property var prefs: Player.options
    readonly property string appIcon: "qrc:/sewer/assets/" + (prefs.appIcon || "icon") + ".png"
    readonly property ThemeLibrary themes: ThemeLibrary {}
    readonly property bool ru: prefs.language === "RU"
    readonly property bool reduced: prefs.reduceMotion
    readonly property bool showTooltips: prefs.showTooltips !== false
    readonly property bool classic: prefs.playerLayout === "v1"
    readonly property real scale: prefs.interfaceFontSize / 100
    readonly property string fontPath: {
        const exe = Qt.application.arguments[0].replace(/\\/g, "/")
        if (Qt.application.name === "seWer Dev" && /^[A-Za-z]:\//.test(exe))
            return "file:///" + encodeURI(exe.slice(0, exe.lastIndexOf("/") + 1)) + "../../assets/fonts/"
        return "qrc:/sewer/assets/fonts/"
    }
    readonly property FontLoader nunitoBlack: FontLoader { source: root.fontPath + "nunito-black.ttf" }
    readonly property string family: prefs.interfaceFont || "Nunito"
    readonly property bool monochrome: (clearGlass || acrylic || (!mica && prefs.theme.bgMode === "default")) &&
                                       prefs.accentMode === "off"
    // Keep a neutral starting color before applying the accent to the window material.
    readonly property bool neutralGlass: monochrome || clearGlass || acrylic
    readonly property color ink: clearGlass ? "#fafafa" : monochrome ? "#efefef" : coverTheme ? "#faf9ff" : "#ededf4"
    readonly property color muted: clearGlass ? "#d8d8d8" : monochrome ? "#adadad" : coverTheme ? "#c5c6d4" : "#a7adb9"
    readonly property color subtle: monochrome ? "#858585" : coverTheme ? "#a4a6b6" : "#828592"
    readonly property bool clearGlass: prefs.windowEffect === "hyperglass"
    readonly property bool acrylic: prefs.windowEffect === "acrylic"
    readonly property bool mica: prefs.windowEffect === "mica"
    readonly property bool translucentSettings: clearGlass || acrylic || mica
    // Workspace already paints the material. Limit extra shading to the controls.
    readonly property real settingsFrost: clearGlass ? prefs.hyperglassFrost / 100 : 0
    readonly property real panelBodyOpacity: clearGlass ? Math.min(1, (settingsFrost + prefs.hyperglassTint / 100) * 4) : 1
    readonly property color settingsHint: clearGlass ? "#f1f1f1" : acrylic ? "#d7d7d7" : muted
    readonly property color settingsWell: alpha(neutralGlass ? "#080808" : "#080812", clearGlass ? .23 : .16)
    readonly property bool coverTheme: !translucentSettings && prefs.theme.bgMode === "cover"
    readonly property var fallbackPalette: ({ main: "#8773ec", edge: "#50bdce", lights: [] })
    readonly property var trackPalette: {
        // Keep saturation for the light, then lift the same hues for small controls.
        if (!Player.hasColor) return null
        const c = Player.coverColor
        if (c.hsvSaturation < .10) return { main: "#949ab2", edge: "#73728e", lights: Player.coverLights }
        const second = Player.coverSecondary
        const hue = c.hsvHue
        const saturation = Math.min(.89, .32 + .65 * c.hsvSaturation)
        const hasSecond = second.hsvHue >= 0 && second.hsvSaturation > .1
        return {
            lights: Player.coverLights,
            main: Qt.hsva(hue, saturation, .91, 1),
            edge: hasSecond ? Qt.hsva(second.hsvHue, Math.min(.86, .32 + .64 * second.hsvSaturation), .86, 1) :
                  Qt.hsva((hue + (hue < .28 ? .91 : .10)) % 1, saturation * .94, .88, 1)
        }
    }
    // Don't flash the fallback while the next local sleeve is decoding.
    property var coverPalette: trackPalette ?? fallbackPalette
    readonly property Timer paletteDelay: Timer {
        interval: 220
        onTriggered: root.coverPalette = root.trackPalette ?? root.fallbackPalette
    }
    onTrackPaletteChanged: {
        if (!trackPalette && !reduced && Player.track.coverUrl) {
            paletteDelay.restart()
        } else {
            paletteDelay.stop()
            coverPalette = trackPalette ?? fallbackPalette
        }
    }
    // Use the two ends of the sleeve for reflections. Keep custom accents intact.
    readonly property bool sleeveLight: coverTheme && fromCover &&
                                        hasTrack && prefs.ambientGlow && prefs.theme.bgGlow > 0
    property color glassLight: monochrome ? "#e1e1e1" : sleeveLight ? tint(coverPalette.main, "#f5f4ff", .73) :
                               prefs.accentMode === "off" ? "#d6deff" : tint(accent, "#f4f4ff", .64)
    property color glassReflection: monochrome ? "#c6c6c6" : sleeveLight ? tint(coverPalette.edge, "#f6eaff", .59) :
                                    prefs.accentMode === "off" ? "#d3bdf9" : tint(endAccent, "#ecdeff", .52)
    Behavior on glassLight { enabled: !root.monochrome; ColorAnimation { duration: root.reduced ? 0 : 480; easing.type: Easing.InOutCubic } }
    Behavior on glassReflection { enabled: !root.monochrome; ColorAnimation { duration: root.reduced ? 0 : 480; easing.type: Easing.InOutCubic } }
    readonly property color glassEdge: alpha(glassLight, clearGlass ? .22 : .14)
    readonly property color controlTone: tint(ink, glassLight, .45)
    readonly property bool tintedPanels: prefs.accentMode !== "off"
    property color panelAccent: tint(accent, endAccent, .35)
    Behavior on panelAccent {
        enabled: root.tintedPanels && !root.reduced
        ColorAnimation { duration: 360; easing.type: Easing.InOutCubic }
    }
    readonly property color panelTone: tintedPanels ? tint(controlTone, panelAccent, .65) : controlTone
    readonly property color panel: coverTheme || translucentSettings ?
        alpha(tint(monochrome ? "#141414" : "#10111c", panelTone, tintedPanels ? .27 : .07), .34) :
        alpha(panelTone, prefs.theme.surfaceStyle === "flat" ? .078 : .095)
    readonly property color fill: alpha(controlTone, clearGlass ? .09 : coverTheme ? .078 : .065)
    readonly property color highlightSurface: alpha(glassLight, clearGlass ? .25 : .20)
    readonly property color highlightEdge: alpha(glassLight, .24)
    readonly property color hover: alpha(bright, .11)
    readonly property bool manualBackground: !translucentSettings &&
                                             (prefs.theme.bgMode === "color" || prefs.theme.bgMode === "gradient")
    function coverBase(colors: var): color {
        return tint("#07070a", tint(colors.main, colors.edge, .5), .055)
    }
    readonly property color base: neutralGlass ? "#080808" : coverTheme ? coverBase(coverPalette) :
                                  manualBackground ? prefs.theme.bgColor : "#07070a"
    readonly property bool fromCover: prefs.accentMode === "cover"
    readonly property SystemPalette palette: SystemPalette {}
    readonly property bool adaptiveAccent: coverTheme && fromCover
    readonly property color accent: adaptiveAccent ? tint(coverPalette.main, "#ffffff", .48) :
                                    fromCover && Player.hasColor ? Player.coverColor :
                                    (prefs.accentMode === "windows" ? palette.highlight : prefs.accentMode === "color" ? prefs.theme.accent : "#b2b2b2")
    readonly property color endAccent: tintedPanels && prefs.theme.accentGrad ? prefs.theme.accent2 :
                                       adaptiveAccent ? tint(coverPalette.edge, "#ffffff", .45) : accent
    readonly property VisualizerState visual: VisualizerState {
        reduced: root.reduced
        mode: root.prefs.visualPalette ?? "theme"
        readonly property bool neutral: root.acrylic || root.prefs.coverEffect === "acrylic"
        readonly property bool tinted: root.prefs.coverTintMode !== "off" && root.prefs.coverTint > 0
        dualTone: root.coverTheme && (mode === "cover" || (mode === "theme" && root.fromCover && !neutral && !tinted))
        backdrop: root.coverTheme ? (root.prefs.playerCoverMode === "full" ? .38 : .84) : 0
        secondary: mode === "theme" && root.tintedPanels && root.prefs.theme.accentGrad ? root.prefs.theme.accent2 : root.coverPalette.edge
        tint: {
            if (dualTone) return root.coverPalette.main
            if (mode === "color") return root.prefs.visualColor ?? "#9382ff"
            if (mode === "cover") return Player.hasColor ? Player.coverColor : root.accent
            if (neutral) return "#c0c0c0"
            return tinted ? root.artworkTone : root.accent
        }
        amount: mode === "original" ? 0 : mode !== "theme" || neutral ? 1 :
                tinted ? root.artworkStrength : root.prefs.accentMode === "off" ? 0 : 1
        presented: staging || (root.page === "player" && root.hasTrack && !root.fullText &&
                                  (choosing || (cover && !root.inlineText)))
    }
    readonly property color bright: tint(ink, accent, 0.26)
    readonly property color selected: alpha(accent, 0.19)
    readonly property color foreground: monochrome ? "#111111" :
                                        accent.r * 0.30 + accent.g * 0.59 + accent.b * 0.11 > 0.55 ? "#111116" : "#ffffff"
    readonly property color orange: "#ff9452"
    readonly property real radius: Math.max(0, Math.min(28, prefs.theme.radius ?? 12))
    readonly property real coverOpacity: prefs.coverEffect === "acrylic" ? 1 - prefs.coverTransparency / 100 : 1
    property color artworkTone: {
        if (prefs.coverTintMode === "color") return prefs.coverTintColor
        if (prefs.coverTintMode === "accent") return palette.highlight
        if (!Player.hasColor) return "#b2b2b2"
        const c = Player.coverColor
        return Qt.hsva(Math.max(0, c.hsvHue), c.hsvSaturation < 0.1 ? c.hsvSaturation : 0.82, 0.55, 1)
    }
    Behavior on artworkTone {
        ColorAnimation { duration: root.reduced ? 0 : 500; easing.type: Easing.BezierSpline; easing.bezierCurve: [0.25,0.1,0.25,1,1,1] }
    }
    property real artworkStrength: prefs.coverTintMode === "off" ? 0 : prefs.coverTint
    Behavior on artworkStrength {
        NumberAnimation { duration: root.reduced ? 0 : 300; easing.type: Easing.BezierSpline; easing.bezierCurve: [0.25,0.1,0.25,1,1,1] }
    }
    readonly property color coverTint: artworkStrength > 0 ? alpha(artworkTone, artworkStrength) : "transparent"
    readonly property color popup: tint(monochrome ? "#2a2a2a" : "#282a34", accent, .07)
    readonly property bool hasTrack: Player.currentKey.length > 0
    readonly property bool emptyLibrary: Player.source === "local" && !Player.online &&
        !prefs.musicFolder && !Player.libraryTotal && !Player.scanning
    readonly property string title: hasTrack ? Player.track.title : qsTr("seWer")
    readonly property string artist: hasTrack ? Player.track.artist || t("Неизвестно", "Unknown") : ""
    readonly property string play: Player.playing ? t("Пауза", "Pause") : t("Воспроизвести", "Play")
    readonly property string previous: t("Предыдущий трек", "Previous track")
    readonly property string next: t("Следующий трек", "Next track")
    readonly property string close: t("Закрыть", "Close")
    readonly property string lyrics: t("Текст песни", "Lyrics")
    readonly property string queue: t("Очередь", "Queue")
    readonly property string local: t("Локальная музыка", "Local music")
    readonly property string addFolder: t("Выбрать папку", "Choose folder")
    readonly property string like: Player.liked ? t("Убрать лайк", "Unlike") : t("Нравится", "Like")
    readonly property string eq: t("Эквалайзер", "Equalizer")
    readonly property string history: t("История", "History")
    readonly property string settings: t("Настройки", "Settings")
    readonly property string search: t("Поиск", "Search")
    readonly property string playlists: t("Плейлисты", "Playlists")
    readonly property string room: t("Комната", "Room")
    readonly property string library: t("Треки", "Tracks")
    readonly property SettingsCatalog settingsCatalog: SettingsCatalog {}
    readonly property var windowPresets: [
        { key: "legacy", label: t("Стандарт", "Standard"), w: 900, h: 700 },
        { key: "standard", label: t("Высокий", "Tall"), w: 900, h: 900 }
    ]
    // Hot reload can still be connected to a player built before this option existed.
    property string previewPreset: "legacy"
    readonly property string windowPreset: prefs.windowPreset ?? previewPreset
    readonly property int windowPresetIndex: {
        const index = windowPresets.findIndex(preset => preset.key === windowPreset)
        return index >= 0 ? index : windowPresets.findIndex(preset => preset.key === "legacy")
    }
    signal windowSizeRequested()
    function chooseWindowSize(index: int) {
        const preset = windowPresets[index]
        if (!preset) return
        if (prefs.windowPreset === undefined) previewPreset = preset.key
        else Player.setOption("windowPreset", preset.key)
        windowSizeRequested()
    }
    property var scrollPreview: ({})
    readonly property bool liquidScroll: prefs.liquidScroll ?? scrollPreview.liquidScroll ?? true
    readonly property int liquidStrength: prefs.liquidStrength ?? scrollPreview.liquidStrength ?? 40
    readonly property int liquidReturnSpeed: prefs.liquidReturnSpeed ?? scrollPreview.liquidReturnSpeed ?? 200
    readonly property bool liquidActive: liquidScroll && !reduced
    function setScrollOption(key: string, value: var) {
        if (prefs[key] !== undefined) Player.setOption(key, value)
        else {
            const next = Object.assign({}, scrollPreview)
            next[key] = value
            scrollPreview = next
        }
    }
    property int appearanceTab: 0
    property Item libraryView
    property string page: "player"
    property string beforeFeed: "player"
    // The feed is independent of the catalog. Keep the query, artist and playlist
    // behind it intact while its rows are displayed in either player dock.
    property bool feedPanel: false
    property bool openingTrack: false
    // Don't create rows in the player's dock for the other tab's catalog.
    property bool switchingSource: false
    readonly property string sidebarSource: feedPanel ? "feed" : Player.source
    readonly property bool contextualSource: !["local", "sc"].includes(sidebarSource)
    property real feedOffset: 0
    property var browsePosition: null
    readonly property var feedFilters: [t("Без репостов", "No reposts"), t("Все", "All"),
        t("Треки <10 мин", "Tracks <10 min"), t("Миксы >15 мин", "Mixes >15 min")]
    readonly property Connections feedEvents: Connections {
        target: Player.feed
        function onTrackRequested() { root.feedPanel = true }
        function onFilterChanged() { root.feedOffset = 0 }
    }
    readonly property Connections accountEvents: Connections {
        target: Player
        function onPlaybackSourceReady() {
            if (root.page === "player") root.feedPanel = Player.restorePlayerSource()
        }
        function onAccountChanged() {
            root.feedPanel = false
            root.feedOffset = 0
            root.browsePosition = null
        }
    }
    function closeSource() {
        Player.closePlayerSource()
        feedPanel = false
        browsePosition = null
        artistOrigin = null
    }
    function openSource() {
        if (!feedPanel) Player.expandPlayerSource()
        if (sidebarSource === "feed") {
            toggleFeed()
            return
        }
        page = "tracks"
        const saved = browsePosition
        if (saved && saved.source === Player.source && saved.query === Player.query &&
                saved.key === Player.listName && saved.tab === searchTab)
            Qt.callLater(() => {
                if (root.page === "tracks" && root.browsePosition === saved)
                    root.restoreBrowseScroll(saved.offset)
            })
    }
    function openTrackPlayer(feed: bool) {
        feedPanel = feed
        panelName = "tracks"
        collapsed = null
        openingTrack = true
        navigate("player")
        openingTrack = false
    }
    function openPlaying() {
        panelName = "tracks"
        collapsed = null
        if (page === "player") feedPanel = Player.restorePlayerSource()
        navigate("player")
    }
    function openRow(index: int, key: string, feed: bool) {
        if (Player.pendingTrackKey !== key || Player.room.guest) Player.openRow(index, feed)
        if (!Player.room.guest) openTrackPlayer(feed)
    }
    function toggleFeed() {
        if (page === "feed") {
            page = beforeFeed
            return
        }
        beforeFeed = page
        navigate("feed")
    }
    property bool playlistCloud: false
    property var playlistBrowse: null
    function openPlaylist(cloud: bool, key: string, play: bool, browse: var) {
        root.playlistBrowse = browse
        root.playlistCloud = cloud
        Player.selectSource(cloud ? "cloudList" : "list", key, play)
        if (play) openTrackPlayer(false)
        else root.page = "tracks"
    }
    property int searchTab: 0
    readonly property bool emptySearch: Player.source === "search" && !Player.query.trim()
    onEmptySearchChanged: if (emptySearch) searchTab = 0
    property real playlistOffset: 0
    readonly property bool fromSearch: Player.source === "cloudList" && !!Player.searchPlaylist.id
    readonly property var likedPlaylists: new Set(Player.cloudLists.filter(entry => !entry.own).map(entry => entry.id))
    readonly property var currentCloudList: Player.source === "cloudList" ?
        Player.cloudLists.find(entry => entry.id === Player.listName) ??
        (fromSearch ? Player.searchPlaylist : Player.openedPlaylist) : null
    function openSearchPlaylist(index: int, offset: real) {
        playlistOffset = offset
        Player.openSearchPlaylist(index)
    }
    function backToSearch() {
        if (!fromSearch) return
        Player.backFromPlaylist()
        page = "tracks"
        Qt.callLater(() => {
            if (Player.source === "search") root.restoreBrowseScroll(root.playlistOffset)
        })
    }
    property var artistOrigin: null
    signal captureArtistScroll()
    signal restoreBrowseScroll(real offset)
    function openFeedProfile(row: int, repost: bool) {
        const origin = { page, panel: panelName, source: Player.source, feed: feedPanel, offset: 0 }
        if (!Player.feed.openProfile(row, repost)) return
        artistOrigin = origin
        fullText = false
        page = "tracks"
    }
    function openArtist(index: int, fromSearch: bool) {
        const previous = Player.source
        if (previous !== "artist") {
            artistOrigin = { page, panel: panelName, source: previous, feed: feedPanel, offset: 0 }
            captureArtistScroll()
        }
        if (fromSearch) Player.openArtist(index)
        else Player.trackArtist(index)
        if (Player.source !== "artist") {
            artistOrigin = null
            if (previous === Player.source) return
        }
        root.fullText = false
        root.page = "tracks"
    }
    function backFromArtist() {
        if (Player.source !== "artist") return
        const origin = artistOrigin
        artistOrigin = null
        Player.backFromArtist()
        if (!origin) return
        if (origin.page === "player") {
            panelName = origin.panel
            feedPanel = origin.feed && Player.online
        }
        page = origin.page
        Qt.callLater(() => {
            if (root.page === origin.page && Player.source === origin.source)
                root.restoreBrowseScroll(origin.offset)
        })
    }
    property string panelName: "tracks"
    property string returnPanel: "tracks"
    property bool roomOpen: false
    readonly property bool bottomDock: prefs.bottomDock ?? false
    property bool windowMoving: false
    property string leftWindow: ""
    property string rightWindow: ""
    property string lastExternal: ""
    property var collapsed: null
    readonly property bool folded: !!collapsed && !hasPanels
    readonly property bool stripVisible: bottomDock && !classic && panelName === "tracks"
    readonly property bool collectionOpen: !feedPanel && ["list", "cloudList", "station"].includes(Player.source)
    readonly property bool queueHasEntries: Player.room.active ? (Player.room.state.queue?.length ?? 0) > 0 : Player.manualCount > 0
    readonly property bool hasPanels: !!panelName || roomOpen || !!leftWindow || !!rightWindow
    readonly property bool showLyrics: panelName === "lyrics" || inlineText || externalOpen("lyrics")
    property bool inlineText: false
    property bool fullText: false
    property Item lyricPane
    property int levelReaders: 0
    property bool hudMeter: false
    readonly property bool needLevels: visual.listening || hudMeter || levelReaders > 0
    onNeedLevelsChanged: Player.setLevelsEnabled(needLevels)
    // The lyrics star needs bass onsets only. Drum and drop detection belong to the visualizer.
    readonly property int beatMode: visual.listening ? 2 : lyricPane?.bassActive ? 1 : 0
    onBeatModeChanged: Player.monitorBass(beatMode > 0, beatMode === 2)
    Component.onCompleted: {
        Player.monitorBass(beatMode > 0, beatMode === 2)
        Player.setLevelsEnabled(needLevels)
    }
    property Item lyricsStage
    property string section: "library"
    property var settingsPosition: null
    property string displayedPage: "player"
    readonly property Item artOwner: Item {}
    property Item playerSlot
    property var transfer: null
    readonly property Component artFactory: Component {
        Art {
            id: sharedArtwork
            objectName: "sharedArt"
            anchors.fill: parent
            z: -1
            readonly property Item slot: parent && parent === root.playerSlot ? parent : null
            imageOpacity: parent === root.playerSlot ? 1 : root.coverOpacity
            opacity: slot ? slot.exitOpacity : 1
            scale: slot ? slot.exitScale : 1
            transform: Translate {
                x: sharedArtwork.slot ? sharedArtwork.slot.exitOffset : 0
            }
            radius: parent?.artRadius ?? 12
            url: parent?.artUrl ?? ""
            sleeveKey: parent?.trackKey ?? ""
        }
    }
    function takeArt(slot: Item, key: string, back: bool) {
        const image = slot.image
        if (!image?.ready || reduced || inlineText || transfer || visual.cover) return
        const origin = image.mapToItem(null, Qt.rect(0,0,image.width,image.height))
        if (origin.width <= 0) return
        slot.image = null
        transfer = { image, key, origin, back, url: image.url, corner: slot.artRadius / slot.width }
    }
    function mount(slot: Item, key: string, pixels: int) {
        if (transfer && transfer.key === key && transfer.back === (slot !== playerSlot) && !transfer.target) {
            if (!transfer.back) {
                slot.arrivingKey = key
                slot.arrivingUrl = transfer.url
            }
            transfer.target = slot
            return
        }
        slot.image = artFactory.createObject(artOwner, { parent: slot, pixels })
    }
    signal redirectFlight(bool reverse)
    signal returningToLibrary()
    signal changingCatalog(bool grid)
    signal leavingSource()
    onPageChanged: {
        locatePending = false
        if (displayedPage === "feed" || displayedPage === "tracks") leavingSource()
        if (page === "tracks" || page === "playlists") feedPanel = false
        if (transfer && page !== (transfer.back ? "tracks" : "player")) {
            const reverse = !reduced && !fullText && !inlineText &&
                (page === "player" || page === "tracks") &&
                ["local","sc","favorites"].includes(Player.source) &&
                transfer.key === (Player.pendingTrackKey || Player.currentKey)
            redirectFlight(reverse)
        }
        if (!reduced && !transfer && !fullText && !inlineText && !feedPanel && Player.currentKey) {
            if (page === "tracks" && displayedPage === "player" && playerSlot?.visible &&
                ["local","sc","favorites"].includes(Player.source) && Player.locate() >= 0)
                takeArt(playerSlot, Player.currentKey, true)
            else if (page === "player" && displayedPage === "tracks" && libraryView?.visible) {
                const slot = libraryView.focusPlaying()
                if (slot?.trackKey === Player.currentKey) takeArt(slot, Player.currentKey, false)
            }
        }
        if (displayedPage === "player" && !fullText && !reduced && !transfer &&
            (page === "playlists" || (page === "tracks" && ["local","sc","favorites","history"].includes(Player.source))))
            returningToLibrary()
        const restore = page === "player" && !openingTrack
        if (restore && !transfer) switchingSource = true
        displayedPage = page
        if (restore) feedPanel = Player.restorePlayerSource()
        switchingSource = false
    }
    signal closeEditor()
    signal folderRequested()
    signal filesRequested()
    signal spotifyRequested()
    signal downloadsRequested()
    signal rowMenu(int index, real x, real y)
    signal feedMenu(string key, real x, real y)
    signal editRequested(string kind, int index, string initial)
    signal searchRequested()
    signal commandsRequested()
    signal recapRequested()
    signal recapCardRequested(var snapshot)
    signal settingsGroupRequested(string key)
    property bool locatePending: false
    onPanelNameChanged: if (panelName !== "tracks") locatePending = false
    function locateTrack() {
        if (!hasTrack) return
        panelName = "tracks"
        collapsed = null
        // A folded sidebar only creates its ListView once it begins to open.
        locatePending = true
    }
    function t(r: string, e: string): string { return root.ru ? r : e }
    function syncError(state: string): string {
        switch (state) {
        case "sync_audio": return t("Ошибка аудио", "Audio error")
        case "sync_start": return t("Сбой запуска", "Launch failed")
        case "sync_engine": return t("Сбой Whisper", "Whisper failed")
        case "sync_timeout": return t("Время вышло", "Timed out")
        case "sync_json": return t("Ошибка разметки", "Invalid output")
        default: return t("Мало совпадений", "Too few matches")
        }
    }
    function alpha(c: color, value: real): color { return Qt.rgba(c.r, c.g, c.b, value) }
    function windowColor(material: int): color {
        const tone = tintedPanels && !manualBackground && !coverTheme
            ? tint(base, panelAccent, mica ? .48 : acrylic ? .15 : .075) : base
        if (material === 3) return alpha(tone, 1 - prefs.acrylicTransparency / 100)
        if (material === 2) return alpha(tone, 0.12)
        return mica ? tint("#202024", tintedPanels ? panelAccent : palette.highlight, 0.12) : tone
    }
    function tint(c: color, overlay: color, amount: real): color {
        return Qt.rgba(c.r + (overlay.r - c.r) * amount, c.g + (overlay.g - c.g) * amount,
                       c.b + (overlay.b - c.b) * amount, 1)
    }
    function time(ms: real): string {
        const s = Math.max(0, Math.floor(ms / 1000))
        return Math.floor(s / 60) + ":" + String(s % 60).padStart(2, "0")
    }
    function countLabel(value: real): string {
        if (!value) return ""
        if (value < 1000) return String(value)
        const million = value >= 1000000
        return (value / (million ? 1000000 : 1000)).toFixed(1).replace(/\.0$/, "") + (million ? "M" : "K")
    }
    function navigate(id: string) {
        root.fullText = false
        if (id === "playlists") {
            root.playlistBrowse = null
            root.playlistCloud = Player.online && root.prefs.sourceMode === "sc"
        }
        if (id === "history" || id === "search" || id === "library") {
            // These tabs share the "tracks" page. End a flight before its
            // grid delegate disappears, even when pageChanged won't fire.
            if (id !== "library" && transfer?.back) redirectFlight(false)
            if (id === "search" && Player.source === "artist") { artistOrigin = null; Player.backFromArtist() }
            if (id === "search" && fromSearch) { backToSearch(); return }
            const source = id === "library" ? root.prefs.sourceMode : id
            if (Player.source !== source || (id === "history" && Player.query)) {
                if (page === "tracks") changingCatalog(id === "library")
                switchingSource = page === "player" && id !== "library"
                Player.selectSource(source)
            }
            root.page = "tracks"
        } else root.page = id
    }
    function placement(id: string): string {
        if (id === "effects") return root.prefs.fxPlacement
        if (id === "party") return root.prefs.partyPlacement
        if (id === "lyrics") return root.prefs.lyricsPlacement
        return "sidebar"
    }
    function externalOpen(id: string): bool { return !!id && (leftWindow === id || rightWindow === id) }
    function closeExternal(id: string) {
        if (root.leftWindow === id) root.leftWindow = ""
        if (root.rightWindow === id) root.rightWindow = ""
    }
    function closePanel(id: string) {
        closeExternal(id)
        if (id === "party") root.roomOpen = false
        if (id === "lyrics") { root.inlineText = false; root.fullText = false }
        if (root.panelName === id) root.panelName = root.returnPanel
    }
    function setPlacement(id: string, value: string) {
        if (placement(id) === value) return
        closePanel(id)
        root.collapsed = null
        Player.setOption(id === "effects" ? "fxPlacement" : id + "Placement", value)
    }
    function togglePanel(id: string) {
        root.collapsed = null
        if (externalOpen(id) || root.panelName === id || (id === "party" && root.roomOpen) ||
            (id === "lyrics" && root.inlineText)) {
            closePanel(id)
            return
        }
        if (placement(id) === "window") {
            const preferLeft = id === "party" ? root.prefs.playerLibrarySide !== "left" : root.prefs.playerLibrarySide === "left"
            const useLeft = (!root.leftWindow && (preferLeft || !!root.rightWindow)) ||
                (!!root.leftWindow && !!root.rightWindow && root.lastExternal === root.rightWindow)
            if (useLeft) root.leftWindow = id
            else root.rightWindow = id
            root.lastExternal = id
            return
        }
        openSidebar(id)
    }
    function toggleLyricsSidebar() {
        // The shortcut targets the sidebar without changing the saved placement.
        root.collapsed = null
        if (root.page === "player" && (root.panelName === "lyrics" || root.inlineText || root.fullText)) {
            closePanel("lyrics")
            return
        }
        closeExternal("lyrics")
        root.inlineText = false
        openSidebar("lyrics")
    }
    function openSidebar(id: string) {
        root.page = "player"
        root.fullText = false
        if (id === "party") { root.roomOpen = true; return }
        if (["tracks", "queue", ""].includes(root.panelName)) root.returnPanel = root.panelName
        root.panelName = id
    }
    function collapse() {
        if (hasPanels) {
            root.collapsed = { panel:root.panelName, room:root.roomOpen, left:root.leftWindow, right:root.rightWindow }
            root.panelName = ""
            root.roomOpen = false
            root.leftWindow = ""
            root.rightWindow = ""
        } else {
            const saved = root.collapsed
            root.panelName = saved ? saved.panel : "tracks"
            root.roomOpen = !!saved?.room
            root.leftWindow = saved?.left || ""
            root.rightWindow = saved?.right || ""
            root.collapsed = null
        }
    }
    function dock(side: string) {
        if (root.classic) return
        Player.setOption("bottomDock", side === "bottom")
        if (side !== "bottom") Player.setOption("playerLibrarySide", side)
    }
    function showSearch() {
        if (root.fullText) {
            root.lyricsStage?.findText()
            return
        }
        if (root.page === "settings" || root.page === "playlists") {
            root.searchRequested()
            return
        }
        if (root.page === "player") {
            if (root.sidebarSource === "feed" || root.sidebarSource === "artist") navigate("search")
            else if (root.contextualSource && root.sidebarSource !== "search") root.openSource()
            else {
                Player.setOption("bottomDock", false)
                root.panelName = "tracks"
            }
        } else if (root.page !== "tracks") navigate("library")
        Qt.callLater(root.searchRequested)
    }
}
