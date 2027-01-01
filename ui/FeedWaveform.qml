import QtQuick
import QtQuick.Controls.Basic
import SeWer

Slider {
    id: wave
    required property int row
    required property string trackKey
    property string dragKey: ""
    required property bool current
    required property real duration
    required property var samples
    readonly property real length: current && Player.duration > 0 ? Player.duration : duration
    readonly property real pointer: Math.max(0, Math.min(1, hover.point.position.x / Math.max(1, width)))
    readonly property real mark: pressed ? position : hovered && enabled ? pointer : position
    Accessible.name: Ui.t("Позиция в треке", "Track position")
    enabled: length > 0 && !Player.room.guest
    hoverEnabled: true
    padding: 0
    to: Math.max(1, length)
    value: current ? Player.position : 0
    live: false
    stepSize: 1000
    onMoved: if (!pressed) Player.feed.play(row, Math.round(position * length))
    onPressedChanged: {
        if (pressed) dragKey = trackKey
        else if (dragKey === trackKey && enabled && visible)
            Player.feed.play(row, Math.round(position * length))
    }
    handle: Item { width: 0; height: 0 }
    HoverHandler { id: hover; blocking: false }
    background: Item {
        SignalBar {
            anchors.fill: parent
            reflected: true
            samples: wave.current && Player.waveform.length ? Player.waveform : wave.samples
            progress: wave.mark
            ink: Ui.bright
            endInk: Ui.alpha(Ui.muted, .70)
        }
        Rectangle {
            visible: wave.visualFocus || wave.pressed || (wave.hovered && wave.enabled)
            x: Math.round(wave.mark * (parent.width - width))
            width: 2; height: parent.height
            color: Ui.ink
        }
        Rectangle {
            anchors.right: parent.right
            anchors.bottom: parent.bottom
            radius: 3
            color: "#df101014"
            width: stamp.implicitWidth + 8
            height: stamp.implicitHeight + 2
            LabelText {
                id: stamp
                anchors.centerIn: parent
                size: 11
                text: wave.length <= 0 ? "–:––" :
                    (Ui.showTooltips && (wave.pressed || (wave.hovered && wave.enabled)) ? Ui.time(wave.mark * wave.length) + " / " : "") +
                    Ui.time(wave.length)
            }
        }
    }
}
