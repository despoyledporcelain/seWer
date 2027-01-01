pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import SeWer

Item {
    id: tile
    required property real arrival
    required property real viewportY
    required property real landing
    required property int landingIndex
    required property int columnCount
    // Spread out from the destination cell without moving the landing slot.
    readonly property real distance: Math.hypot(index % columnCount - landingIndex % columnCount,
        Math.floor(index / columnCount) - Math.floor(landingIndex / columnCount))
    // Stagger visible rows even when the library opens far down the list.
    readonly property real delay: Math.min(0.32, 0.034 * (index % columnCount) +
        0.068 * Math.max(0, viewportY / Math.max(1, height)))
    readonly property real phase: arrival < 1 ? Math.max(0, Math.min(1, (arrival - delay) / 0.68)) :
        landing >= 1 ? 1 :
        Math.max(0, Math.min(1, (landing - 0.12 - Math.min(0.2, distance * 0.045)) / 0.68))
    readonly property real pulse: phase === 1 || (arrival === 1 && index === landingIndex) ? 0 :
        Math.pow(Math.sin(Math.PI * phase), 2)
    required property int index
    required property var model
    width: GridView.view.cellWidth
    height: GridView.view.cellHeight
    objectName: "libraryCard" + index
    readonly property alias artSlot: artwork
    readonly property bool current: Player.currentKey === model.trackKey
    readonly property bool loading: Player.pendingTrackKey === model.trackKey
    readonly property bool failed: Player.failedTrackKey === model.trackKey
    property bool pooled: false
    GridView.onReused: pooled = false
    GridView.onPooled: pooled = true
    property bool liked: Player.isLiked(model.trackKey)
    function focusCard() { card.forceActiveFocus(Qt.TabFocusReason) }
    function menuAt(x: real, y: real) {
        const p = card.mapToItem(null, x, y)
        Ui.rowMenu(index, p.x, p.y)
    }
    Connections {
        target: Player
        function onLikesChanged() { tile.liked = Qt.binding(() => Player.isLiked(tile.model.trackKey)) }
    }
    ItemDelegate {
        id: card
        ButtonMotion { id: cardFeedback; over: card.hovered && !tile.GridView.view?.moving; held: card.down }
        transform: [
            Translate { y: tile.arrival === 1 && tile.index === tile.landingIndex ? 0 :
                Ui.waveLift(tile.phase) },
            Scale {
                origin.x: card.width / 2
                origin.y: card.height / 2
                xScale: 1 + 0.008 * tile.pulse
                yScale: 1 + 0.015 * tile.pulse
            }
        ]
        objectName: "openLibraryTrack"
        x: 9
        width: tile.width - 18
        height: tile.height - 18
        padding: 0
        hoverEnabled: true
        TrackWarmup {
            trackKey: tile.model.trackKey ?? ""
            hovered: card.hovered && !tile.pooled && tile.visible && !tile.GridView.view?.moving
        }
        readonly property bool showOverlay: (pointer.hovered && !tile.GridView.view?.moving) || visualFocus ||
                                            heart.visualFocus || queueAction.visualFocus || listen.visualFocus
        HoverHandler { id: pointer }
        Accessible.selected: tile.current
        Accessible.name: tile.model.trackTitle + " · " + tile.model.artist
        scale: Ui.reduced ? 1 : down ? 0.98 : showOverlay ? 1.018 : 1
        Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : 185; easing.type: Easing.OutCubic } }
        background: Item {}
        onClicked: {
            const key = tile.model.trackKey
            Player.openRow(tile.index, false)
            if (!Player.room.guest) {
                if ((Player.pendingTrackKey || Player.currentKey) === key)
                    Ui.takeArt(artwork, key, false)
                Ui.openTrackPlayer(false)
            }
        }
        Keys.onMenuPressed: tile.menuAt(width/2, height/2)
        TapHandler {
            acceptedButtons: Qt.RightButton
            onTapped: point => tile.menuAt(point.position.x, point.position.y)
        }
        contentItem: Item {
            opacity: Ui.waveFade(tile.phase)
            Item {
                id: artwork
                width: parent.width
                height: width
                property Item image
                readonly property real artRadius: Math.min(Ui.radius, width * .09)
                readonly property string artUrl: tile.pooled ? "" : tile.model.artwork
                readonly property string trackKey: tile.pooled ? "" : tile.model.trackKey
                Component.onCompleted: Ui.mount(artwork, trackKey, 320)
                Component.onDestruction: if (image) image.destroy()

                Rectangle {
                    anchors.fill: parent
                    radius: artwork.artRadius
                    color: card.showOverlay ? "#50060910" : "transparent"
                    border.width: card.visualFocus || tile.current ? 2 : 1
                    border.color: card.visualFocus ? Ui.ink : tile.current ? Ui.glassLight : Ui.glassEdge
                    Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 150 } }
                }
                Rectangle {
                    visible: tile.current || tile.loading
                    x: 8; y: 8
                    width: 30; height: width; radius: width / 2
                    color: "#d40d0d12"
                    Loader {
                        anchors.centerIn: parent
                        active: tile.current && Player.playing && !tile.loading && !tile.pooled && tile.visible &&
                                !!tile.GridView.view && tile.y + tile.height > tile.GridView.view.contentY &&
                                tile.y < tile.GridView.view.contentY + tile.GridView.view.height
                        sourceComponent: PlaybackMeter {}
                    }
                    Glyph {
                        progress: cardFeedback.motion
                        pressure: cardFeedback.pressure
                        anchors.centerIn: parent
                        visible: !Player.playing || tile.loading
                        width: 15; height: width
                        name: tile.loading ? "topbar/history" : "pause"
                        ink: Ui.ink
                    }
                }
                component QuickAction: Action {
                    extent: 30
                    rounding: extent / 2
                    iconSize: 16
                    surface: "#d20c0d12"
                    paint: Ui.ink
                    opacity: card.showOverlay || selected ? 1 : 0
                    visible: opacity > 0
                    focusPolicy: Qt.TabFocus
                    Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 130 } }
                }
                QuickAction {
                    id: listen
                    anchors.centerIn: parent
                    extent: 44
                    iconSize: 21
                    surface: Ui.ink
                    paint: Ui.monochrome ? "#141414" : "#12131b"
                    enabled: !tile.loading
                    symbol: tile.current && Player.playing && !Player.room.guest ? "pause" : "play"
                    label: Player.room.guest ? Ui.t("Предложить трек", "Suggest track") :
                           tile.current ? Ui.play : Ui.t("Слушать здесь", "Play here")
                    scale: Ui.reduced || card.showOverlay ? 1 : .85
                    Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : 165; easing.type: Easing.OutCubic } }
                    onClicked: Player.playRow(tile.index)
                }
                QuickAction {
                    id: heart
                    anchors { right: parent.right; top: parent.top; margins: 8 }
                    selected: tile.liked && Player.source === "local"
                    symbol: tile.liked ? "heart1" : "heart0"
                    paint: tile.liked ? Ui.bright : Ui.ink
                    label: tile.liked ? Ui.t("Убрать лайк","Unlike") : Ui.t("Нравится","Like")
                    onClicked: Player.toggleLike(tile.index)
                }
                QuickAction {
                    id: queueAction
                    anchors { bottom: parent.bottom; left: parent.left; margins: 8 }
                    symbol: "queue/queue-add"
                    label: Player.room.guest ? Ui.t("Предложить трек", "Suggest track") : Ui.t("В очередь", "Add to queue")
                    onClicked: Player.enqueue(tile.index)
                }
                Rectangle {
                    anchors { right: parent.right; bottom: parent.bottom; margins: 8 }
                    visible: !!duration.text
                    width: duration.implicitWidth + 12
                    height: duration.implicitHeight + 5
                    radius: Math.min(7, Ui.radius)
                    color: "#bd0a0a10"
                    LabelText {
                        id: duration
                        anchors.centerIn: parent
                        text: tile.model.timeText || ""
                        size: 11
                        font.weight: Font.DemiBold
                    }
                }
            }
            Column {
                anchors.top: artwork.bottom
                anchors.topMargin: 7
                width: parent.width
                spacing: 1
                LabelText {
                    width: parent.width
                    size: 14
                    font.weight: Font.Bold
                    color: tile.current ? Ui.bright : Ui.ink
                    text: tile.model.trackTitle
                }
                LabelText {
                    width: parent.width
                    size: 12
                    color: tile.failed ? "#ffa698" : Ui.settingsHint
                    text: tile.loading ? Ui.t("Загрузка…", "Loading…") :
                          tile.failed ? (Player.failedTrackProtected ? "DRM" : Ui.t("Недоступен", "Unavailable")) :
                          (tile.model.artist || Ui.t("Неизвестно","Unknown")).replace(/\s*,\s*/g,", ")
                }
            }
        }
    }
}
