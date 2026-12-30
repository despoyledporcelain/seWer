pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Row {
    id: meter
    height: 24
    spacing: 2
    Accessible.ignored: true
    // The main player's progress notifications stop while it is in the tray.
    property var samples: []
    Timer {
        interval: 60
        repeat: true
        running: meter.visible && Player.playing && !Ui.reduced
        triggeredOnStart: true
        onTriggered: meter.samples = Player.levels
    }
    Repeater {
        model: 6
        Rectangle {
            required property int index
            readonly property real peak: [10, 16, 23, 22, 17, 10][index]
            readonly property real level: Math.sqrt(Math.min(1, Math.max(0, meter.samples[Math.min(index, 4)] || 0)))
            width: 3
            height: !Player.playing ? 3 : Ui.reduced ? peak : 4 + (peak - 4) * (.28 + .72 * level)
            y: (meter.height - height) / 2
            radius: 1.5
            color: "#a7a7ac"
            antialiasing: true
            Behavior on height {
                enabled: !Ui.reduced
                NumberAnimation { duration: 118; easing.type: Easing.OutQuad }
            }
        }
    }
}
