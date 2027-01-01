pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: field
    required property color tint
    required property real reveal
    required property real flash
    readonly property var space: Ui.prefs.spatial
    readonly property bool orbit: !!space.enabled && space.mode === "orbit"
    readonly property real rx: Math.max(1, width / 2 - 22)
    readonly property real rz: Math.max(1, height / 2 - 16)
    readonly property real norm: Math.max(1, Math.hypot(space.x ?? 0.62, space.z ?? 0))
    property real px: space.enabled ? (space.x ?? 0.62) / norm : 0
    property real pz: space.enabled ? (space.z ?? 0) / norm : 0
    property real angle: 0
    readonly property real phase: orbit ? angle : 0
    readonly property real sx: px * Math.cos(phase) - pz * Math.sin(phase)
    readonly property real sz: px * Math.sin(phase) + pz * Math.cos(phase)
    readonly property bool animate: visible && !Ui.reduced && !pointer.pressed
    readonly property real radiusFactor: Math.hypot(px, pz)
    Behavior on px { enabled: field.animate; NumberAnimation { duration: 450; easing.type: Easing.InOutCubic } }
    Behavior on pz { enabled: field.animate; NumberAnimation { duration: 450; easing.type: Easing.InOutCubic } }
    FrameAnimation {
        running: field.visible && !Player.background && field.orbit && Player.playing && !Ui.reduced
        onTriggered: field.angle = Player.orbitPhase ??
            (field.angle + frameTime * 2 * Math.PI / (field.space.period ?? 20)) % (2 * Math.PI)
    }
    onOrbitChanged: if (orbit) angle = Player.orbitPhase ?? 0

    // The map projects the mixer's unit disc onto a tilted listening plane.
    component Ring: Rectangle {
        required property real factor
        anchors.centerIn: parent
        width: 2 * field.rx * factor
        height: width
        radius: width / 2
        color: "transparent"
        border.width: 1
        border.color: Ui.alpha(field.tint, 0.27)
        transform: Scale {
            origin.y: field.rx * factor
            yScale: field.rz / field.rx
        }
    }
    Repeater {
        model: 4
        delegate: Ring {
            required property int index
            factor: (index + 1) / 4 * (0.65 + field.reveal * 0.35)
            opacity: 0.46 + index * 0.16
        }
    }
    Ring {
        visible: field.orbit
        factor: field.radiusFactor
        border.color: Ui.alpha(field.tint, 0.64)
        border.width: 1.5
    }
    Ring {
        factor: field.flash
        visible: field.flash < 1
        opacity: 1 - field.flash
        border.color: field.tint
        border.width: 2
    }
    Repeater {
        model: 32
        delegate: Rectangle {
            required property int index
            readonly property real a: index * Math.PI / 16
            width: index % 4 === 0 ? 3 : 1.5; height: width; radius: width / 2
            x: field.width / 2 + field.rx * Math.cos(a) - width / 2
            y: field.height / 2 + field.rz * Math.sin(a) - height / 2
            color: Ui.alpha(field.tint, index % 4 === 0 ? 0.85 : 0.44)
        }
    }
    LabelText { text: "L"; size: 10; color: Ui.muted; anchors.verticalCenter: parent.verticalCenter; x: 4 }
    LabelText { text: "R"; size: 10; color: Ui.muted; anchors.verticalCenter: parent.verticalCenter; x: field.width - width - 4 }
    Rectangle {
        anchors.centerIn: parent
        width: 40; height: 40; radius: 20
        color: Ui.settingsWell
        border.color: Ui.alpha(field.tint, 0.32)
        Glyph {
            progress: stageFeedback.motion
            pressure: stageFeedback.pressure
            anchors.centerIn: parent; width: 22; height: 22; name: "examples/headphones"; ink: Ui.ink
        }
    }
    Repeater {
        model: field.orbit && !Ui.reduced ? 13 : 0
        delegate: Rectangle {
            required property int index
            readonly property real a: field.phase - 0.065 * (index + 1)
            x: field.width / 2 + field.rx * (field.px * Math.cos(a) - field.pz * Math.sin(a)) - width / 2
            y: field.height / 2 + field.rz * (field.px * Math.sin(a) + field.pz * Math.cos(a)) - height / 2
            width: 5 - 0.28 * index; height: width; radius: width / 2
            color: field.tint
            opacity: 0.8 - index * 0.055
        }
    }
    Item {
        x: field.width / 2 + field.rx * field.sx
        y: field.height / 2 + field.rz * field.sz
        opacity: field.space.enabled ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 210 } }
        ThemeBackdrop {
            anchors.centerIn: parent
            width: 76; height: width
            mode: "halo"; startColor: "transparent"; accent: field.tint
        }
        BrandStar {
            anchors.centerIn: parent
            scale: pointer.pressed ? 0.64 : 0.49
            rotation: field.phase * 180 / Math.PI + 180 * field.flash
        }
    }
    MouseArea {
        id: pointer
        hoverEnabled: true
        ButtonMotion { id: stageFeedback; over: pointer.containsMouse; held: pointer.pressed }
        anchors.fill: parent
        preventStealing: true
        cursorShape: pressed ? Qt.ClosedHandCursor : Qt.CrossCursor
        onPressed: mouse => place(mouse.x, mouse.y)
        onPositionChanged: mouse => { if (pressed) place(mouse.x, mouse.y) }
        function place(xPos: real, yPos: real) {
            const x = (xPos - width / 2) / field.rx
            const z = (yPos - height / 2) / field.rz
            const r = Math.max(1, Math.hypot(x, z))
            const a = field.space.mode === "orbit" ? (Player.orbitPhase ?? field.angle) : 0
            Player.setOption("spatial", Object.assign({}, field.space, {
                enabled: true, x: (x * Math.cos(a) + z * Math.sin(a)) / r,
                z: (z * Math.cos(a) - x * Math.sin(a)) / r
            }))
        }
    }
}
