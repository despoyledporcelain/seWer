import QtQuick
import SeWer

Rectangle {
    id: root
    readonly property bool ready: cover.ready
    readonly property color artworkAccent: cover.glowColor
    property bool glow: false
    ThemeBackdrop {
        visible: root.glow && cover.ready && Ui.prefs.ambientGlow && Ui.prefs.accentMode !== "off"
        anchors.centerIn: parent
        width: root.width * 2.8
        height: width
        mode: "glow"
        startColor: "transparent"
        accent: visible ? cover.glowColor : "transparent"
        z: -1
    }
    property string url: ""
    property string sleeveKey: ""
    property bool failed: false
    property int pixels: 96
    property bool tint: true
    property real imageOpacity: tint ? Ui.coverOpacity : 1
    radius: 8
    color: ready || cover.sleeveKey ? "transparent" : Ui.tint(Ui.monochrome ? "#111111" : "#111116", Ui.accent, 0.06)
    Glyph {
        visible: !cover.ready && !cover.sleeveKey
        anchors.centerIn: parent
        name: "examples/note-placeholder"
        width: Math.min(parent.width, parent.height) * 0.4
        height: width
        ink: Ui.alpha(Ui.ink, 0.28)
    }
    Cover {
        id: cover
        anchors.fill: parent
        source: root.url
        sleeveKey: !root.url || root.failed ? root.sleeveKey : ""
        onSourceChanged: root.failed = false
        onLoadFailed: root.failed = true
        radius: root.radius
        pixels: root.pixels
        readonly property bool gpuTint: root.tint && ready && Ui.artworkStrength > 0 &&
            GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
        tint: root.tint && !gpuTint ? Ui.coverTint : "transparent"
        layer.enabled: gpuTint
        layer.smooth: true
        layer.effect: ShaderEffect {
            property var source
            property color tone: Ui.artworkTone
            property real strength: Ui.artworkStrength
            fragmentShader: Ui.motionShader("artwork.frag.qsb")
        }
        opacity: root.imageOpacity
    }
}
