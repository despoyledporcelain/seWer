pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Row {
    id: meter
    height: 24
    spacing: 2
    Accessible.ignored: true
    // Compensate for quieter upper bands without limiting any bar's reach.
    readonly property var sensitivity: [10, 12, 14, 18, 16, 23]
    FrameAnimation {
        running: meter.visible && Player.playing && !Ui.reduced
        onRunningChanged: {
            if (!running)
                for (let i = 0; i < bars.count; ++i) {
                    const bar = bars.itemAt(i)
                    if (bar) bar.level = 0
                }
        }
        onTriggered: {
            const levels = Player.islandLevels()
            const dt = Math.min(.06, frameTime)
            const attack = 1 - Math.exp(-dt / .026)
            const release = 1 - Math.exp(-dt / .115)
            for (let i = 0; i < bars.count; ++i) {
                const bar = bars.itemAt(i)
                if (!bar) continue
                const target = 1 - Math.exp(-levels[i] * meter.sensitivity[i])
                bar.level += (target - bar.level) * (target > bar.level ? attack : release)
            }
        }
    }
    Repeater {
        id: bars
        model: 6
        Rectangle {
            required property int index
            property real level: 0
            width: 3
            height: !Player.playing ? 3 : Ui.reduced ? [23, 16, 15, 18, 14, 12][index]
                                                      : 3 + (meter.height - 3) * level
            y: (meter.height - height) / 2
            radius: 1.5
            color: "#a7a7ac"
            antialiasing: true
            Behavior on height {
                enabled: !Ui.reduced && !Player.playing
                NumberAnimation { duration: 118; easing.type: Easing.OutQuad }
            }
        }
    }
}
