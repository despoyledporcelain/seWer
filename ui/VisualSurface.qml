pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: surfaceItem
    property int preset: Ui.visual.preset
    property real corner: 0
    property real edgeFade: 0
    property real lift: 0
    property bool preview: false
    property real glass: 0
    property int previous: -1
    property int current: -1
    property real dissolve: 1
    readonly property bool gpu: GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
    Accessible.ignored: true
    Component.onCompleted: current = preset
    onPresetChanged: {
        if (current < 0 || current === preset) return
        fade.stop()
        previous = current
        current = preset
        if (!preview && visible && !Ui.reduced) fade.start()
        else dissolve = 1
    }
    NumberAnimation {
        id: fade
        target: surfaceItem; property: "dissolve"
        from: 0; to: 1; duration: 540
        easing.type: Easing.InOutCubic
    }

    component Scene: Item {
        id: scene
        required property int styleIndex
        readonly property real resolution: Math.min(Screen.devicePixelRatio, Math.sqrt(2073600 / Math.max(1,width*height)))
        ShaderEffect {
            id: effect
            anchors.fill: parent
            visible: surfaceItem.gpu && status !== ShaderEffect.Error
            property vector4d surface: Qt.vector4d(width, height, surfaceItem.corner, scene.styleIndex)
            property real lift: surfaceItem.lift
            property real edgeFade: surfaceItem.edgeFade
            property real glass: surfaceItem.glass
            property vector4d motion: Ui.visual.movement
            property vector4d bands: Ui.visual.sound
            property vector4d pigment: Ui.visual.palette
            property vector4d secondary: Qt.vector4d(Ui.visual.secondary.r, Ui.visual.secondary.g,
                                                    Ui.visual.secondary.b, Ui.visual.dualTone ? 1 : 0)
            property vector4d ripples: Ui.visual.ripples
            property vector2d currents: Qt.vector2d(Ui.visual.flow.z, Ui.visual.flow.w)
            property vector2d drums: Ui.visual.drums
            property vector4d camera: Ui.visual.camera
            property vector4d accent: Ui.visual.accent
            property vector4d response: Ui.visual.character
            property matrix4x4 dropsA: Ui.visual.physics.dropsA
            property matrix4x4 dropsB: Ui.visual.physics.dropsB
            fragmentShader: surfaceItem.gpu ? Ui.motionShader("visualizer.frag.qsb") : ""
            // Bound shader cost on high-DPI and UHD displays.
            layer.enabled: visible && scene.resolution < Screen.devicePixelRatio - .01
            layer.smooth: true
            layer.textureSize: Qt.size(Math.max(1, Math.round(width * scene.resolution)),
                                       Math.max(1, Math.round(height * scene.resolution)))
        }
        Loader {
            anchors.fill: parent
            active: !effect.visible && surfaceItem.visible
            sourceComponent: VisualFallback {
                glass: surfaceItem.glass
                preset: scene.styleIndex
                corner: surfaceItem.corner
                lift: surfaceItem.lift
            }
        }
    }
    Scene { anchors.fill: parent; styleIndex: surfaceItem.current }
    Loader {
        anchors.fill: parent
        active: surfaceItem.dissolve < 1
        opacity: 1 - surfaceItem.dissolve
        sourceComponent: Scene { styleIndex: surfaceItem.previous }
    }
}
