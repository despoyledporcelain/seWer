pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: root
    required property real side
    required property real arrival
    readonly property real margin: (width - side) / 2
    readonly property real unit: Math.min(76, side * 0.16, margin * 0.84)
    readonly property real topInset: (height - side) / 2
    readonly property real enter: Ui.reduced ? 1 : Math.max(0, Math.min(1, (arrival - 0.36) / 0.56))
    readonly property real lift: Ui.waveLift(enter)
    property real turn: 1
    readonly property real pulse: Math.sin(Math.PI * turn)
    opacity: Ui.waveFade(enter)
    clip: true
    Accessible.ignored: true

    // Sample the five mixer bands independently of the timeline style.
    readonly property bool motion: visible && !Player.background && !Ui.reduced && !Ui.windowMoving &&
        Window.window?.visibility !== Window.Minimized
    readonly property bool listening: motion && Player.playing
    readonly property var levels: listening ? Player.levels : []
    property real bass: (levels[0] ?? 0) * 0.65 + (levels[1] ?? 0) * 0.35
    property real voice: levels[2] ?? 0
    property real air: (levels[3] ?? 0) * 0.55 + (levels[4] ?? 0) * 0.45
    property real phase: 0
    component Response: Behavior {
        enabled: root.motion
        NumberAnimation { duration: root.listening ? 160 : 340; easing.type: Easing.OutCubic }
    }
    Response on bass {}
    Response on voice {}
    Response on air {}
    NumberAnimation on phase {
        from: 0; to: Math.PI * 2; duration: 7200
        loops: Animation.Infinite
        running: root.motion
        paused: running && !root.listening
    }
    readonly property real sway: Math.sin(phase) * voice
    readonly property real kick: bass * bass

    readonly property string trackKey: Player.currentKey
    onTrackKeyChanged: if (visible && !Ui.reduced && arrival === 1) spin.restart()
    NumberAnimation {
        id: spin
        target: root; property: "turn"
        from: 0; to: 1; duration: 650
        easing.type: Easing.BezierSpline
        easing.bezierCurve: [0.30, 0.04, 0.24, 1, 1, 1]
    }
    onVisibleChanged: if (!visible) spin.complete()
    Connections {
        target: Ui
        function onReducedChanged() { if (Ui.reduced) spin.complete() }
    }

    component Ribbon: Image {
        id: ribbon
        required property int direction
        source: "qrc:/sewer/assets/settings-ribbon.png"
        sourceSize: Qt.size(810, 324)
        mipmap: true
        width: Math.min(root.width, root.side * 1.32)
        height: width * 0.4
        rotation: -16 + 3 * root.pulse + direction * (5 * root.sway + 3 * root.kick)
        opacity: (Ui.clearGlass ? 0.5 : 0.86) + 0.12 * root.voice
        scale: 1 + 0.06 * root.pulse + 0.09 * root.kick
        transform: Translate {
            x: ribbon.direction * root.unit * 0.16 * root.sway
            y: ribbon.direction * root.unit * (0.25 * root.kick + 0.12 * root.voice * Math.cos(root.phase))
        }
    }
    Ribbon {
        direction: 1
        x: root.margin - width * 0.36
        y: root.topInset + root.side * 0.245 - height / 2 + root.lift
    }
    Ribbon {
        direction: -1
        x: root.width - root.margin - width * 0.64
        y: root.height - root.topInset - root.side * 0.245 - height / 2 - root.lift
        mirrorVertically: true
        mirror: true
    }
    component Star: Image {
        source: "qrc:/sewer/assets/settings-star.png"
        sourceSize: Qt.size(324, 324)
        mipmap: true
        height: width
        scale: 1 + 0.12 * root.pulse - 0.22 * (1 - root.enter) + 0.14 * root.kick + 0.08 * root.air
    }
    Star {
        objectName: "playerStar"
        width: root.unit
        x: root.width - root.margin / 2 - width / 2
        y: root.topInset + root.side * 0.12 - height / 2 + root.lift
        rotation: 8 + 90 * (root.turn - 1) + 32 * (root.enter - 1) + 17 * root.air + 9 * root.sway
        transform: Translate { y: root.unit * (0.12 * root.sway - 0.18 * root.kick) }
    }
    Star {
        width: root.unit * 0.76
        x: root.margin / 2 - width / 2
        y: root.height - root.topInset - root.side * 0.15 - height / 2 - root.lift
        rotation: -12 - 90 * (root.turn - 1) - 24 * (root.enter - 1) - 14 * root.voice - 12 * root.air
        transform: Translate { y: root.unit * (0.17 * root.kick + 0.14 * root.sway) }
    }
    Repeater {
        model: [[.33,.49,.13], [.68,.73,.19], [.64,.94,.085],
                [.34,.026,.13], [.67,.25,.19], [.42,.59,.10]]
        delegate: Rectangle {
            id: pearl
            required property int index
            required property var modelData
            readonly property real energy: index % 3 === 0 ? root.voice : index % 3 === 1 ? root.kick : root.air
            readonly property real angle: root.phase * 2 + index * 2.4
            scale: 1 + 0.35 * energy
            transform: Translate {
                x: Math.cos(pearl.angle) * root.unit * 0.09 * pearl.energy
                y: Math.sin(pearl.angle) * root.unit * 0.21 * pearl.energy
            }
            width: root.unit * modelData[2]
            height: width
            radius: width / 2
            x: (index < 3 ? 0 : root.width - root.margin) + modelData[0] * root.margin - radius
            y: root.topInset + modelData[1] * root.side - radius + (index % 2 ? 1 : -1) * (root.lift + root.pulse * 5)
            gradient: Gradient {
                GradientStop { position: 0; color: "#ffffff" }
                GradientStop { position: 0.54; color: "#d8d8dc" }
                GradientStop { position: 1; color: "#78787d" }
            }
        }
    }
}
