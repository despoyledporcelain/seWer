pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Window {
    id: halo
    required property Window shell
    required property Window leftPanel
    required property Window rightPanel
    required property DiscoMotion motion
    readonly property int pad: Ui.discoReach + 36
    readonly property int west: leftPanel.visible ? Math.min(leftPanel.x, shell.x) : shell.x
    readonly property int east: rightPanel.visible
        ? Math.max(rightPanel.x + rightPanel.width, shell.x + shell.width) : shell.x + shell.width
    readonly property real power: Ui.discoStrength * (Ui.clearGlass ? 0.72 : 1)
    objectName: "discoHalo"
    transientParent: shell
    flags: Qt.Tool | Qt.FramelessWindowHint | Qt.WindowTransparentForInput |
           Qt.WindowDoesNotAcceptFocus | Qt.NoDropShadowWindowHint
    color: "transparent"
    visible: motion.active && shell.visibility === Window.Windowed && !shell.resizingPreset
    x: west - pad
    y: shell.y - pad
    width: east - west + 2 * pad
    height: shell.height + 2 * pad

    Loader {
        anchors.fill: parent
        active: halo.visible
        sourceComponent: Item {
            id: surface
            readonly property bool hardware: halo.motion.nativeMeter &&
                GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
            readonly property var rings: halo.motion.rings
            opacity: Ui.reduced ? 0.42 : 1
            ShaderEffect {
                id: glow
                anchors.fill: parent
                visible: surface.hardware && status !== ShaderEffect.Error
                property vector4d geometryPx: Qt.vector4d(width, height, halo.pad, Ui.radius)
                property vector4d dynamics: Qt.vector4d(halo.motion.bass, Math.max(0, halo.motion.kick),
                                                       halo.power, Ui.discoReach)
                property vector4d fronts: Qt.vector4d(surface.rings[0].phase, surface.rings[1].phase,
                                                     surface.rings[2].phase, 0)
                property vector4d forces: Qt.vector4d(surface.rings[0].force, surface.rings[1].force,
                                                     surface.rings[2].force, 0)
                property color pigment: Ui.discoInk
                fragmentShader: surface.hardware ? Ui.motionShader("disco.frag.qsb") : ""
            }
            // A soft stepped halo also works in software and old preview builds.
            Repeater {
                model: glow.visible ? 0 : 10
                delegate: Rectangle {
                    required property int index
                    readonly property real band: (index + 1) * Ui.discoReach * 0.055
                    anchors.fill: parent
                    anchors.margins: halo.pad - band
                    radius: Ui.radius + band
                    color: "transparent"
                    border.width: band
                    border.color: Ui.alpha(Ui.discoInk, halo.power * (0.022 + 0.052 * halo.motion.bass))
                }
            }
            Repeater {
                model: surface.rings
                delegate: Item {
                    id: burst
                    required property var modelData
                    readonly property real time: modelData.phase
                    readonly property real force: modelData.force
                    readonly property int seed: modelData.seed
                    readonly property real spread: (1 - Math.pow(1 - time, 2)) *
                        Ui.discoReach * (0.60 + 0.4 * force)
                    anchors.fill: parent
                    visible: time < 1 && force > 0
                    Rectangle {
                        visible: !glow.visible
                        anchors.fill: parent
                        anchors.margins: halo.pad - burst.spread
                        radius: Ui.radius + burst.spread
                        color: "transparent"
                        border.width: 2 + 5 * (1 - burst.time)
                        border.color: Ui.discoInk
                        opacity: halo.power * burst.force * Math.sin(Math.PI * burst.time) *
                            (1 - burst.time) * 0.6
                    }
                    Repeater {
                        model: 8
                        delegate: Image {
                            id: spark
                            required property int index
                            readonly property int edge: (index + burst.seed) % 4
                            readonly property bool horizontal: edge === 0 || edge === 2
                            readonly property real hash: (index * 47 + burst.seed * 31) % 97 / 97
                            readonly property real start: 0.10 + 0.38 * hash + (index >= 4 ? 0.42 : 0)
                            readonly property real t: Math.max(0, (burst.time - hash * 0.1) / (1 - hash * 0.1))
                            readonly property real flight: 1 - Math.pow(1 - t, 3)
                            readonly property real distance: width / 2 + Ui.discoReach * flight *
                                (0.46 + 0.44 * hash) * (0.65 + 0.35 * burst.force)
                            readonly property real slide: (hash - 0.5) * 84 * flight + 12 * Math.sin(Math.PI*t)
                            readonly property real base: halo.pad + start *
                                ((horizontal ? burst.width : burst.height) - 2 * halo.pad) + slide
                            width: 14 + (index % 3 === 0 ? 25 : 12) * burst.force
                            height: width
                            x: (horizontal ? base : edge === 1 ? burst.width - halo.pad + distance :
                                halo.pad - distance) - width / 2
                            y: (!horizontal ? base : edge === 2 ? burst.height - halo.pad + distance :
                                halo.pad - distance) - height / 2
                            rotation: (index % 2 ? -1 : 1) * (12 + 80 * flight + 40 * hash)
                            scale: (0.22 + 0.84 * Math.sin(Math.PI * Math.pow(t, 0.72))) * halo.power
                            opacity: Math.min(1, t * 7) * (1 - t*t) * burst.force
                            source: "qrc:/sewer/assets/settings-star.png"
                            sourceSize: Qt.size(96,96)
                            mipmap: true
                            Accessible.ignored: true
                        }
                    }
                }
            }
        }
    }
}
