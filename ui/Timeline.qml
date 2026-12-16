import QtQuick
import SeWer

Item {
    id: timeline
    readonly property bool live: Ui.prefs.progressBarStyle === "live"
    readonly property bool wave: Ui.prefs.progressBarStyle === "waveform" && Player.waveform.length > 0
    readonly property bool bars: live || wave
    readonly property bool beside: Ui.classic && width > 330
    property real extraHeight: Ui.hasPanels ? 0 : 14
    implicitHeight: (beside ? 26 : 40) + (bars ? 10 + (live ? extraHeight : 0) : 0)
    Rail {
        id: seek
        objectName: "seek"
        x: timeline.beside ? 56 : 0
        width: parent.width - x * 2
        height: parent.height - (timeline.beside ? 0 : 16)
        from: 0
        to: Math.max(1, Player.duration)
        enabled: Player.duration > 0 && !Player.room.guest
        accent: Ui.accent
        thickness: hovered ? 8 : 6
        thumb: !timeline.bars && (hovered || pressed || visualFocus)
        reduced: Ui.reduced
        label: Ui.t("Перемотка", "Seek")
        value: Player.position
        live: false
        background: Item {
            anchors.fill: parent
            Rectangle {
                visible: !timeline.bars
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width
                height: seek.thickness
                radius: height / 2
                color: seek.trackColor
                Rectangle {
                    height: parent.height
                    radius: height / 2
                    width: parent.width * seek.position
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0; color: Ui.accent }
                        GradientStop { position: 1; color: Ui.endAccent }
                    }
                }
            }
            SignalBar {
                objectName: "waveProgress"
                anchors.fill: parent
                visible: timeline.bars
                live: timeline.live
                ink: Ui.accent
                endInk: Ui.endAccent
                progress: visible ? seek.position : 0
                precise: seek.hovered || seek.visualFocus || seek.pressed
                samples: !visible ? [] : !live ? Player.waveform :
                    Player.playing && !Ui.reduced && !Ui.windowMoving ? Player.levels : []
            }
        }
        onMoved: if (!pressed) Player.seek(value)
        onPressedChanged: if (!pressed) Player.seek(position * to)
    }
    LabelText {
        anchors.left: parent.left
        anchors.bottom: timeline.beside ? undefined : parent.bottom
        anchors.verticalCenter: timeline.beside ? parent.verticalCenter : undefined
        text: Ui.time(seek.pressed ? seek.position * seek.to : Player.position)
        color: Ui.muted
        size: 12
    }
    LabelText {
        anchors.right: parent.right
        anchors.bottom: timeline.beside ? undefined : parent.bottom
        anchors.verticalCenter: timeline.beside ? parent.verticalCenter : undefined
        text: "−" + Ui.time(Player.duration - (seek.pressed ? seek.position * seek.to : Player.position))
        color: Ui.muted
        size: 12
    }
}
