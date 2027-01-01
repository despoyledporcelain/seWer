pragma ComponentBehavior: Bound
import QtQuick
import SeWer

ShaderEffect {
    id: effect
    // The source is supplied by the layer, after the icon's own animation.
    property var source
    property color tone: Ui.ink
    property bool transport: false
    property real hover: 0
    property real press: 0
    property real selected: 0
    property real primary: 0
    property vector2d pointer: Qt.vector2d(0, 0)
    readonly property vector2d dimensions: Qt.vector2d(Math.max(1, width), Math.max(1, height))
    readonly property real inkAlpha: tone.a
    // Keep dark checkmarks on light controls, and preserve warning and status colours.
    readonly property real darkInk: !transport && Math.max(tone.r, tone.g, tone.b) < .44 ? 1 : 0
    readonly property real tintAmount: darkInk ? .04 :
        Math.max(tone.r, tone.g, tone.b) - Math.min(tone.r, tone.g, tone.b) > .21 ? .10 : .46
    readonly property color keyLight: transport ? Ui.glassLight : Ui.tint(tone, Ui.glassLight, tintAmount)
    readonly property color bounceLight: transport ? Ui.glassReflection : Ui.tint(tone, Ui.glassReflection, tintAmount)
    fragmentShader: Ui.motionShader("glyphglass.frag.qsb")
}
