pragma ComponentBehavior: Bound
import QtQuick
import SeWer

GlyphMask {
    id: glyph
    property bool transport: false
    property bool highlighted: false
    property bool primaryIcon: false
    property vector2d lightPosition: Qt.vector2d(0, 0)
    property bool shaderFailed: false
    readonly property bool glass: visible && !!name && !shaderFailed &&
        GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown

    // Keep a high-resolution mask for the bevel without enlarging the hit target.
    textureSize: glass ? Qt.size(width * 2, height * 2) : Qt.size(0, 0)
    layer.enabled: glass
    layer.textureSize: textureSize
    layer.smooth: true
    layer.effect: IconGlass {
        tone: glyph.ink
        transport: glyph.transport
        hover: glyph.progress
        press: glyph.pressure
        selected: glyph.highlighted ? 1 : 0
        primary: glyph.primaryIcon ? 1 : 0
        pointer: glyph.lightPosition
        onStatusChanged: if (status === ShaderEffect.Error) glyph.shaderFailed = true
    }
}
