pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: bars
    implicitWidth: 15
    implicitHeight: 20
    property vector3d envelope: Qt.vector3d(0, 0, 0)
    property vector3d motion: Qt.vector3d(0, 0, 0)
    readonly property bool moving: motion.x + motion.y + motion.z > .002
    LevelMeter { id: demand; shown: bars.visible }
    FrameAnimation {
        running: bars.visible && !Player.background && !Ui.reduced &&
                 (demand.active || bars.moving)
        function follow(value: real, goal: real, dt: real): real {
            const rate = goal > value ? 31 : 9
            return goal + (value - goal) * Math.exp(-rate * dt)
        }
        onTriggered: {
            const dt = Math.min(frameTime, .05)
            const a = demand.active ? Player.levels : null
            const e = bars.envelope
            const p = bars.motion
            // Bass leads in the middle. Let mids and highs trail on either side.
            const low = a ? Math.min(1, a[0] * .8 + a[1] * .4) : 0
            const mid = a ? Math.min(1, a[2] * .9 + a[1] * .32) : 0
            const high = a ? Math.min(1, a[3] * .85 + a[4] * .65 + low * .16) : 0
            bars.envelope = Qt.vector3d(follow(e.x, mid, dt), follow(e.y, low, dt),
                                       follow(e.z, high, dt))
            bars.motion = Qt.vector3d(e.x + (p.x - e.x) * Math.exp(-18 * dt),
                                     e.y + (p.y - e.y) * Math.exp(-26 * dt),
                                     e.z + (p.z - e.z) * Math.exp(-15 * dt))
        }
    }
    Repeater {
        model: 3
        Rectangle {
            required property int index
            readonly property real level: Ui.reduced ? (Player.playing ? .65 : 0) :
                index === 0 ? bars.motion.x : index === 1 ? bars.motion.y : bars.motion.z
            x: index * 6
            width: 3
            height: 4 + (index === 1 ? 16 : 13) * level
            y: (bars.height - height) / 2 - (index === 1 ? 0 : level)
            radius: 1.5
            antialiasing: true
            color: Ui.glassLight
        }
    }
}
