import QtQuick
import QtQuick.Layouts
import SeWer

Item {
    id: root
    readonly property bool narrow: width < (Ui.classic ? 494 : 555)
    function sizeAt(w: real): real { return Math.max(49, Math.min(68, w * 0.11)) }
    function stackAt(w: real): real { return Math.max(0, Math.min(1, ((Ui.classic ? 528 : 594) - w) / 58)) }
    function heightAt(w: real): real {
        const size = sizeAt(w), stack = stackAt(w)
        return (size + 42) * stack + (1 - stack) * Math.max(size, Ui.classic ? 76 : 0)
    }
    readonly property real buttonSize: sizeAt(width)
    readonly property real stacked: stackAt(width)
    implicitHeight: heightAt(width)
    Row {
        anchors.horizontalCenter: parent.horizontalCenter
        y: (1 - root.stacked) * (root.height - height) / 2
        spacing: 4
        Action {
            anchors.verticalCenter: parent.verticalCenter
            extent: 48; iconSize: 30
            symbol: "player/previous"
            flatStyle: true
            label: Ui.previous
            enabled: !Player.room.guest
            paint: Ui.bright
            onClicked: Player.previous()
        }
        Action {
            objectName: "playPause"
            extent: root.buttonSize
            iconSize: root.buttonSize * 0.52
            rounding: width / 2
            primary: true
            symbol: Player.resolving ? "" : Player.playing ? "pause" : "play"
            text: Player.resolving ? "…" : ""
            enabled: !Player.room.guest
            label: Player.resolving ? Ui.t("Отменить загрузку", "Cancel loading") : Ui.play
            onClicked: Player.toggle()
        }
        Action {
            anchors.verticalCenter: parent.verticalCenter
            extent: 48; iconSize: 30
            symbol: "player/next"
            flatStyle: true
            label: Ui.next
            enabled: !Player.room.guest
            paint: Ui.bright
            onClicked: Player.next()
        }
    }
    Row {
        anchors.left: parent.left
        y: (1 + root.stacked) * (root.height - height) / 2
        spacing: 1
        Action { symbol: Player.liked ? "heart1" : "heart0"; label: Ui.like; enabled: Ui.hasTrack; selected: Player.liked; flatStyle: true; onClicked: Player.toggleLike() }
        Action { symbol: "player/shuffle"; label: Ui.t("Перемешать", "Shuffle"); flatStyle: true; selected: Ui.prefs.shuffle; onClicked: Player.setOption("shuffle", !selected) }
        Action {
            symbol: Ui.prefs.repeat === 2 ? "player/repeat-one" : "player/repeat"
            label: Ui.t("Повтор", "Repeat")
            flatStyle: true
            selected: Ui.prefs.repeat !== 0
            onClicked: Player.setOption("repeat", (Ui.prefs.repeat + 1) % 3)
        }
        Action { objectName: "toggleLyrics"; symbol: "player/lyrics"; label: Ui.lyrics; flatStyle: true; selected: Ui.showLyrics; onClicked: Ui.togglePanel("lyrics") }
    }
    RowLayout {
        anchors.right: parent.right
        y: (1 + root.stacked) * (root.height - height) / 2
        spacing: 6
        Action { objectName: "toggleEffects"; symbol: "player/equalizer"; label: Ui.eq; flatStyle: true; selected: Ui.panelName === "effects" || Ui.externalOpen("effects"); onClicked: Ui.togglePanel("effects") }
        Rail {
            visible: root.width > 331
            orientation: Ui.classic && !root.narrow ? Qt.Vertical : Qt.Horizontal
            Layout.preferredWidth: horizontal ? Math.min(112, root.width * 0.17) : 24
            Layout.preferredHeight: horizontal ? 24 : 72
            accent: Ui.accent
            reduced: Ui.reduced
            label: Ui.t("Громкость", "Volume")
            value: Ui.prefs.muted ? 0 : Math.pow(Ui.prefs.volume, 1 / 2.2)
            onMoved: {
                const gain = Math.pow(value, 2.2)
                Player.setOption("muted", false)
                Player.setOption("volume", gain)
            }
        }
        Action {
            extent: 36
            Layout.preferredWidth: 40
            text: Ui.prefs.muted ? "0%" : qsTr("%1%").arg(Math.round(Math.pow(Ui.prefs.volume, 1 / 2.2) * 100))
            label: Ui.t("Выключить или вернуть звук", "Toggle mute")
            flatStyle: true
            paint: Ui.muted
            onClicked: Player.setOption("muted", !Ui.prefs.muted)
        }
    }
}
