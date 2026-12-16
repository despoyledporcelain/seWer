import QtQuick

Item {
    id: dock
    required property bool onLeft
    required property real reveal
    default property alias content: sheet.data
    readonly property bool moving: reveal > 0 && reveal < 1
    readonly property real pulse: 4 * reveal * (1 - reveal)
    readonly property real edge: width * (onLeft ? reveal : 1 - reveal)
    visible: reveal > 0
    enabled: reveal === 1
    required property DockMotion motion
    required property bool room
    readonly property bool carried: motion.room === room
    readonly property real bend: carried ? motion.bend * (room ? -1 : 1) : 0
    readonly property real lift: carried ? motion.floatUp : 0
    readonly property real stretch: Math.abs(bend)
    z: carried ? 2 : 1
    y: carried ? motion.dy - 9 * lift : 0
    transformOrigin: Item.Top
    rotation: bend * 2.1
    layer.enabled: carried && motion.moving && !Ui.reduced && !moving &&
                   GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
    layer.smooth: true
    layer.effect: ShaderEffect {
        property var source
        property real bend: dock.bend
        property real breadth: Math.min(320, dock.width)
        mesh: GridMesh { resolution: Qt.size(2, 32) }
        vertexShader: Ui.motionShader("dock.vert.qsb")
    }
    transform: [
        Scale {
            origin.x: dock.width / 2
            origin.y: dock.height / 2
            xScale: 1 + 0.044 * dock.stretch + 0.024 * dock.lift
            yScale: 1 - 0.032 * dock.stretch - 0.02 * dock.lift
        },
        Matrix4x4 {
            matrix: Qt.matrix4x4(1, -0.033 * dock.bend, 0, 0,
                                  0, 1, 0, 0,
                                  0, 0, 1, 0,
                                  0, 0, 0, 1)
        }
    ]
    // Occlude the player only while crossing it. No illuminated grab surface.
    property Item backing: Rectangle {
        parent: dock
        anchors.fill: parent
        z: -1
        radius: Ui.radius
        color: Ui.base
        visible: opacity > 0
        opacity: Math.min(1, dock.motion.tension * 3) * (dock.carried ? 1 : 0)
    }
    clip: moving

    // Keep the list at full layout width while its inner edge follows the player.
    property Item surface: Item {
        id: sheet
        parent: dock
        width: dock.width
        height: dock.height
        x: dock.edge - (dock.onLeft ? width : 0)
        opacity: Math.min(1, dock.reveal * 3)
        layer.enabled: dock.moving && GraphicsInfo.api !== GraphicsInfo.Software
        layer.smooth: true
        transform: Scale {
            origin.x: dock.onLeft ? sheet.width : 0
            origin.y: sheet.height * 0.38
            xScale: 1 - 0.06 * dock.pulse
            yScale: 1 - 0.12 * dock.pulse
        }
    }

    property Item highlight: BrandStar {
        parent: dock
        objectName: "foldStar"
        z: 1
        visible: dock.moving
        opacity: dock.pulse
        scale: 0.82 * dock.pulse
        rotation: (dock.onLeft ? 1 : -1) * (28 * dock.reveal - 14)
        x: dock.edge + (dock.onLeft ? -1 : 1) * 23 * dock.pulse - width / 2
        y: dock.height * 0.38 - height / 2 - 12 * dock.pulse
    }
}
