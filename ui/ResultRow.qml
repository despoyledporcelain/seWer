import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

ItemDelegate {
    id: row
    required property var model
    required property int index
    property bool best: false
    readonly property bool loading: Player.pendingTrackKey === model.trackKey
    readonly property bool failed: Player.failedTrackKey === model.trackKey
    readonly property string timeLabel: failed ? (Player.failedTrackProtected ? "DRM" : "—") : model.timeText || ""
    readonly property bool current: Player.currentKey === model.trackKey
    readonly property bool detailed: width > 530
    property bool liked: Player.isLiked(model.trackKey)
    objectName: best ? "bestResult" : "resultRow"
    implicitHeight: best ? 102 : 60
    hoverEnabled: true
    ButtonMotion { id: resultFeedback; over: row.hovered && !row.ListView.view?.moving; held: row.down }
    TrackWarmup {
        trackKey: row.model.trackKey ?? ""
        hovered: row.hovered && !(row.ListView.view && row.ListView.view.moving)
    }
    padding: best ? 10 : 6
    clip: best
    Accessible.name: (model.trackTitle || "") + " " + (model.artist || "")
    Accessible.role: Accessible.ListItem
    function openMenu(x: real, y: real) {
        const pos = mapToItem(null, x, y)
        Ui.rowMenu(row.index, pos.x, pos.y)
    }
    function play(open: bool) {
        if (open) Ui.openRow(index, model.trackKey, false)
        else if (!loading) Player.playRow(index)
    }
    onClicked: play(true)
    Keys.onMenuPressed: openMenu(width / 2, height / 2)
    TapHandler {
        acceptedButtons: Qt.RightButton
        onTapped: point => row.openMenu(point.position.x, point.position.y)
    }
    Connections {
        target: Player
        function onLikesChanged() {
            row.liked = Qt.binding(() => Player.isLiked(row.model.trackKey))
        }
    }
    background: Rectangle {
        radius: row.best ? 16 : 9
        color: row.current ? Ui.selected : row.hovered || row.visualFocus ? Ui.hover : row.best ? Ui.alpha(Ui.accent, .11) : "transparent"
        border.width: row.visualFocus || row.best ? 1 : 0
        border.color: row.visualFocus ? Ui.accent : Ui.fill
        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 160 } }
    }
    contentItem: RowLayout {
        spacing: row.best ? 14 : 12
        Art {
            Layout.preferredHeight: row.best ? 82 : 46
            Layout.preferredWidth: Layout.preferredHeight
            pixels: row.best ? 184 : 96
            radius: row.best ? 14 : 8
            url: row.model.artwork || ""
            sleeveKey: row.model.trackKey ?? ""
            glow: row.best
            Action {
                objectName: row.best ? "bestCover" : "resultCover"
                anchors.fill: parent
                rounding: parent.radius
                surface: row.hovered || row.current || row.loading || visualFocus ? "#79000000" : "transparent"
                paint: "white"
                label: row.current ? Ui.play : Ui.t("Слушать", "Play")
                symbol: row.loading || !(row.hovered || row.current || visualFocus) ? "" :
                        row.current && Player.playing ? "pause" : "play"
                text: row.loading ? "…" : ""
                iconSize: row.best ? 25 : 18
                onClicked: row.play(false)
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            Layout.minimumWidth: 10
            transform: Translate { x: 2 * resultFeedback.motion - 2 * resultFeedback.pressure }
            spacing: row.best ? 4 : 2
            LabelText {
                Layout.fillWidth: true
                text: row.model.trackTitle || ""
                size: row.best ? 17 : 14
                font.weight: row.best ? Font.Bold : Font.Medium
                color: row.current ? Ui.bright : Ui.ink
            }
            LabelText {
                Layout.fillWidth: true
                text: row.model.artist || ""
                color: Ui.muted
                size: row.best ? 13 : 11
            }
            LabelText {
                visible: row.best
                Layout.topMargin: 4
                Layout.fillWidth: true
                text: [row.model.playCount ? "▶ " + Ui.countLabel(row.model.playCount) : "",
                       row.model.releaseYear, row.timeLabel].filter(Boolean).join("     ")
                size: 11
                color: row.failed ? "#ff8888" : Ui.muted
            }
        }
        LabelText {
            visible: !row.best && row.detailed
            Layout.preferredWidth: 102
            text: [row.model.playCount ? "▶ " + Ui.countLabel(row.model.playCount) : "",
                   row.model.releaseYear].filter(Boolean).join("    ")
            color: Ui.subtle
            size: 11
        }
        LabelText {
            visible: !row.best
            text: row.timeLabel
            color: row.failed ? "#ff8888" : Ui.muted
            size: 11
        }
        Action {
            objectName: row.best ? "bestLike" : "resultLike"
            symbol: row.liked ? "heart1" : "heart0"
            paint: row.liked ? Ui.accent : Ui.muted
            label: row.liked ? Ui.t("Убрать лайк", "Unlike") : Ui.t("Нравится", "Like")
            text: !row.best && row.detailed ? Ui.countLabel(row.model.likesCount) : ""
            textSize: 11
            extent: 36
            iconSize: 16
            flatStyle: true
            onClicked: Player.toggleLike(row.index)
        }
    }
}
