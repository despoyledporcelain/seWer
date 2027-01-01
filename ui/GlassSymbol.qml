pragma ComponentBehavior: Bound
import QtQuick
import SeWer

// For icons built out of QML shapes rather than a painted GlyphMask.
Item {
    id: symbol
    property color ink: Ui.ink
    property real progress: 0
    property real pressure: 0
    property bool transport: false
    property vector2d lightPosition: Qt.vector2d(0, 0)
    property bool shaderFailed: false
    layer.enabled: visible && !shaderFailed && GraphicsInfo.api !== GraphicsInfo.Software &&
                   GraphicsInfo.api !== GraphicsInfo.Unknown
    layer.textureSize: Qt.size(width * 2, height * 2)
    layer.smooth: true
    layer.effect: IconGlass {
        tone: symbol.ink
        transport: symbol.transport
        pointer: symbol.lightPosition
        hover: symbol.progress
        press: symbol.pressure
        onStatusChanged: if (status === ShaderEffect.Error) symbol.shaderFailed = true
    }
}
