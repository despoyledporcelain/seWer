pragma Singleton
import QtQuick
import SeWer

QtObject {
    id: root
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
    readonly property bool ru: prefs.language === "RU"
    readonly property bool reduced: prefs.reduceMotion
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
    readonly property color ink: "#ededf4"
    readonly property color muted: "#a7adb9"
    readonly property color subtle: "#828592"
    readonly property bool clearGlass: prefs.windowEffect === "hyperglass"
    readonly property bool acrylic: prefs.windowEffect === "acrylic"
    readonly property bool mica: prefs.windowEffect === "mica"
    readonly property bool translucentSettings: clearGlass || acrylic || mica
    // Workspace already paints the material. Limit extra shading to the controls.
    readonly property real settingsFrost: clearGlass ? prefs.hyperglassFrost / 100 : 0
    readonly property real settingsShade: clearGlass ? 0.30 - 0.22 * prefs.hyperglassTint / 100 :
                                           acrylic ? 0.32 - 0.18 * prefs.acrylicTransparency / 60 : mica ? 0.23 : 0
    readonly property color settingsPanel: alpha(tint("#101015", accent, acrylic ? 0.09 : 0.02), settingsShade)
    readonly property color settingsHint: clearGlass ? "#f0f0f5" : acrylic ? "#d6d6df" : muted
    readonly property color settingsWell: clearGlass ? "#6206090e" : acrylic ? "#3d08080b" : "#49000000"
    readonly property color panel: clearGlass ? "transparent" : prefs.theme.surfaceStyle === "flat" ? "#09ffffff" : classic ? "#0cffffff" : "#10ffffff"
    readonly property color fill: "#0dffffff"
    readonly property color playerSurface: clearGlass ? "transparent" : fill
    readonly property color hover: "#1fffffff"
    readonly property color base: prefs.theme.bgMode === "default" ? "#07070a" : prefs.theme.bgColor || "#07070a"
    readonly property bool fromCover: prefs.accentMode === "cover"
    readonly property SystemPalette palette: SystemPalette {}
    readonly property color accent: fromCover && Player.hasColor ? Player.coverColor :
                                    (prefs.accentMode === "windows" ? palette.highlight : prefs.accentMode === "color" ? prefs.theme.accent : "#b2b2b2")
    readonly property color endAccent: prefs.theme.accentGrad ? prefs.theme.accent2 : accent
    // Disco is opt-in for the current session. Only its tuning is saved.
    property bool discoEnabled: false
    readonly property VisualizerState visual: VisualizerState {
        reduced: root.reduced
        readonly property string mode: root.prefs.visualPalette ?? "theme"
        readonly property bool neutral: root.acrylic || root.prefs.coverEffect === "acrylic"
        readonly property bool tinted: root.prefs.coverTintMode !== "off" && root.prefs.coverTint > 0
        tint: {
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
    property real discoKick: 0
    readonly property color discoInk: prefs.theme.preset === "default" || prefs.accentMode === "off"
        ? "#dadada" : tint(accent, "#ffffff", 0.30)
    property int previewStrength: 90
    property int previewReach: 100
    readonly property real discoStrength: (prefs.discoStrength ?? previewStrength) / 100
    readonly property int discoReach: prefs.discoReach ?? previewReach
    readonly property color bright: tint(ink, accent, 0.26)
    readonly property color selected: alpha(accent, 0.19)
    readonly property color foreground: accent.r * 0.30 + accent.g * 0.59 + accent.b * 0.11 > 0.55 ? "#111116" : "#ffffff"
    readonly property color orange: "#ff9452"
    readonly property real radius: Math.max(0, Math.min(28, prefs.theme.radius ?? 12))
    readonly property color background: prefs.theme.bgMode === "cover" && Player.hasColor ?
                                        tint(base, Player.coverColor, 0.23) : base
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
    readonly property color popup: tint("#202025", accent, 0.08)
    readonly property bool hasTrack: Player.currentKey.length > 0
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
    property bool ornamentPreview: false
    readonly property bool ornaments: prefs.playerOrnaments ?? ornamentPreview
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
    property string beforeMessages: "player"
    readonly property ChatSession chats: ChatSession {
        active: root.page === "messages"
        account: Player.soundCloudAccount
    }
    function toggleMessages() {
        if (page === "messages") {
            page = beforeMessages
            return
        }
        beforeMessages = page
        navigate("messages")
    }
    property bool playlistCloud: false
    function openPlaylist(cloud: bool, key: string, play: bool) {
        root.playlistCloud = cloud
        Player.selectSource(cloud ? "cloudList" : "list", key, play)
        if (play) {
            root.panelName = "tracks"
            root.collapsed = null
        }
        root.page = play ? "player" : "tracks"
    }
    property var artistOrigin: null
    signal captureArtistScroll()
    signal restoreArtistScroll(real offset)
    function openArtist(index: int, fromSearch: bool) {
        const previous = Player.source
        if (previous !== "artist") {
            artistOrigin = { page, panel: panelName, source: previous, offset: 0 }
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
        if (origin.page === "player") panelName = origin.panel
        page = origin.page
        Qt.callLater(() => {
            if (root.page === origin.page && Player.source === origin.source)
                root.restoreArtistScroll(origin.offset)
        })
    }
    property string panelName: "tracks"
    property string returnPanel: "tracks"
    property bool roomOpen: false
    property bool bottomDock: false
    property bool windowMoving: false
    property string leftWindow: ""
    property string rightWindow: ""
    property string lastExternal: ""
    property var collapsed: null
    readonly property bool folded: !!collapsed && !hasPanels
    readonly property bool stripVisible: bottomDock && !classic && panelName === "tracks"
    readonly property bool collectionOpen: ["list", "cloudList", "station"].includes(Player.source)
    readonly property bool queueHasEntries: Player.room.active ? (Player.room.state.queue?.length ?? 0) > 0 : Player.manualCount > 0
    readonly property bool hasPanels: !!panelName || roomOpen || !!leftWindow || !!rightWindow
    readonly property bool showLyrics: panelName === "lyrics" || inlineText || externalOpen("lyrics")
    property bool inlineText: false
    property bool fullText: false
    property Item lyricPane
    property Item lyricsStage
    property string section: "library"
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
            readonly property real retreat: parent === root.playerSlot && parent ? parent.exitAmount : 0
            readonly property real tilt: parent === root.playerSlot && parent ? parent.exitDirection : 1
            readonly property real pulse: parent === root.playerSlot && parent ? parent.beat : 0
            imageOpacity: parent === root.playerSlot ? 1 : root.coverOpacity
            opacity: parent === root.playerSlot && root.coverOpacity < 1 ? 1 : 1 - retreat * retreat
            scale: 1 - 0.075 * retreat - 0.027 * pulse
            rotation: -tilt * (1.8 * retreat + 0.6 * pulse)
            transform: Translate {
                x: -sharedArtwork.tilt * Math.min(32, sharedArtwork.width * 0.065) * sharedArtwork.retreat
            }
            radius: parent?.artRadius ?? 12
            url: parent?.artUrl ?? ""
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
    onPageChanged: {
        if (transfer && page !== (transfer.back ? "tracks" : "player")) {
            const reverse = !reduced && !fullText && !inlineText &&
                (page === "player" || page === "tracks") &&
                ["local","sc","favorites"].includes(Player.source) &&
                transfer.key === (Player.pendingTrackKey || Player.currentKey)
            redirectFlight(reverse)
        }
        if (!reduced && !transfer && !fullText && !inlineText && Player.currentKey) {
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
        displayedPage = page
    }
    signal closeEditor()
    signal folderRequested()
    signal filesRequested()
    signal downloadsRequested()
    signal rowMenu(int index, real x, real y)
    signal editRequested(string kind, int index, string initial)
    signal searchRequested()
    signal locateRequested()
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
        if (material === 3) return alpha(base, 1 - prefs.acrylicTransparency / 100)
        if (material === 2) return alpha(base, 0.12)
        return mica ? tint("#202024", palette.highlight, 0.12) : base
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
        if (id === "playlists")
            root.playlistCloud = Player.online && root.prefs.sourceMode === "sc"
        if (id === "library" && Player.source === root.prefs.sourceMode) {
            root.page = "tracks"
            return
        }
        if (id === "history" || id === "search" || id === "library") {
            if (id === "search" && Player.source === "artist") { artistOrigin = null; Player.backFromArtist() }
            if (id !== "search" || Player.source !== "search")
                Player.selectSource(id === "library" ? root.prefs.sourceMode : id)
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
        root.bottomDock = side === "bottom"
        if (root.bottomDock) {
            if (Player.source !== "search") Player.search("")
        } else Player.setOption("playerLibrarySide", side)
    }
    function showSearch() {
        if (root.page === "settings" || root.page === "messages") {
            root.searchRequested()
            return
        }
        if (root.page === "player") {
            if (root.collectionOpen) root.page = "tracks"
            else {
                root.bottomDock = false
                root.panelName = "tracks"
            }
        } else if (root.page !== "tracks") navigate("library")
        Qt.callLater(root.searchRequested)
    }
}
