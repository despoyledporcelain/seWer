import QtQuick
import SeWer

Item {
    id: wave
    required property string kind
    required property Item motion
    default property alias content: sheet.data
    readonly property bool above: kind === motion.front
    readonly property bool shown: above ? motion.progress > 0 : kind === motion.back && motion.progress < 1
    readonly property bool running: motion.progress > 0 && motion.progress < 1
    readonly property bool gpu: running && shown && !motion.failed && !Ui.reduced &&
        GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
    readonly property real seam: Math.round(motion.grip + (parent.height - motion.grip) * motion.progress)
    visible: shown
    enabled: kind === motion.desired
    z: above ? 1 : 0
    width: parent.width
    y: !gpu && running && !above ? seam : 0
    height: !gpu && running && above ? seam : parent.height - y
    clip: !gpu && running
    property Item surface: Item {
        id: sheet
        parent: wave
        y: -wave.y
        width: wave.width
        height: wave.parent.height
        layer.enabled: wave.gpu
        layer.smooth: true
        layer.effect: ShaderEffect {
            property var source
            property vector2d dimensions: Qt.vector2d(sheet.width, sheet.height)
            property real progress: wave.motion.progress
            property real reverseMask: wave.above ? 0 : 1
            property real grip: wave.motion.grip
            property color accent: Ui.accent
            fragmentShader: Ui.motionShader("panelwave.frag.qsb")
            onStatusChanged: if (status === ShaderEffect.Error) wave.motion.failed = true
        }
    }
}
