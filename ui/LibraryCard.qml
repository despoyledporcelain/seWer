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
    property bool liked: Player.isLiked(model.trackKey)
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
            hovered: card.hovered && !tile.GridView.view.moving
        }
        readonly property bool showOverlay: hovered || visualFocus || heart.hovered || heart.visualFocus
        Accessible.name: tile.model.trackTitle + " · " + tile.model.artist
        scale: Ui.reduced ? 1 : down ? 0.98 : showOverlay ? 1.018 : 1
        Behavior on scale { NumberAnimation { duration: 200; easing.type: Easing.OutCubic } }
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
            Rectangle {
                width: parent.width
                height: parent.height - width
                topLeftRadius: 16
                topRightRadius: 16
                color: Ui.fill
                Column {
                    anchors.centerIn: parent
                    width: parent.width - 16
                    spacing: 2
                    LabelText {
                        width: parent.width
                        horizontalAlignment: Text.AlignHCenter
                        size: 11
                        color: "#55ffffff"
                        text: (tile.model.artist || Ui.t("Неизвестно","Unknown")).replace(/\s*,\s*/g,", ")
                    }
                    LabelText {
                        width: parent.width
                        horizontalAlignment: Text.AlignHCenter
                        size: 12
                        font.weight: Font.Medium
                        color: "#e0ffffff"
                        text: tile.model.trackTitle
                    }
                }
            }
            Item {
                id: artwork
                anchors.bottom: parent.bottom
                width: parent.width
                height: width
                property Item image
                readonly property real artRadius: width * 0.04
                readonly property string artUrl: tile.model.artwork
                readonly property string trackKey: tile.model.trackKey
                Component.onCompleted: Ui.mount(artwork, trackKey, 320)
                Component.onDestruction: if (image) image.destroy()
                Rectangle {
                    anchors.fill: parent
                    bottomLeftRadius: artwork.artRadius
                    bottomRightRadius: artwork.artRadius
                    color: "#52000000"
                    opacity: card.showOverlay ? 1 : 0
                    Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 180 } }
                    Glyph {
                        anchors.centerIn: parent
                        width: 26
                        height: width
                        name: "play"
                        ink: "white"
                        scale: card.showOverlay || Ui.reduced ? 1 : 0.6
                        Behavior on scale { NumberAnimation { duration: 260; easing.type: Easing.OutBack } }
                    }
                }
                Action {
                    id: heart
                    visible: Player.source === "sc"
                    anchors.right: parent.right
                    anchors.bottom: parent.bottom
                    anchors.margins: 7
                    extent: 26
                    rounding: 13
                    iconSize: 13
                    symbol: tile.liked ? "heart1" : "heart0"
                    surface: "#99000000"
                    paint: tile.liked ? Ui.accent : Ui.ink
                    label: tile.liked ? Ui.t("Убрать лайк","Unlike") : Ui.t("Нравится","Like")
                    opacity: card.showOverlay ? 1 : 0
                    Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 180 } }
                    onClicked: Player.toggleLike(tile.index)
                }
            }
        }
    }
}
