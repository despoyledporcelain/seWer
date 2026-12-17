pragma ComponentBehavior: Bound
import QtQuick
import SeWer

// Keep a single shaped text run. The shader follows cursor positions in that
// same layout, including kerning, wrapped verses and centered short lines.
Item {
    id: ink
    required property string lyric
    required property real tempo
    required property int pixels
    required property bool centered
    required property bool current
    required property bool wordMode
    required property real intensity
    required property real softness
    required property real arrival
    signal unavailable()
    implicitHeight: run.implicitHeight
    readonly property int pad: Math.ceil(pixels * 0.52)
    readonly property var cue: current && wordMode ? Player.lyricWord : null
    readonly property bool singing: !!cue && cue.to > cue.from && cue.to <= lyric.length
    property real sheen: current && !wordMode ? 1 : 0
    Behavior on sheen {
        enabled: ink.current && !ink.wordMode
        NumberAnimation { duration: Math.round(680 / ink.tempo); easing.type: Easing.InOutSine }
    }
    readonly property real span: singing ? Math.max(1, cue.finish - cue.start) : 1
    readonly property real progress: singing ?
        Math.min(1, Math.max(0, ((clock.running ? clock.ms : Player.lyricPosition)
            + Ui.prefs.lyricOffset - cue.start) / span)) : 0

    FrameAnimation {
        id: clock
        property real ms: 0
        running: ink.visible && !Player.background && ink.singing && Player.playing && !Ui.windowMoving
                 && ink.Window.window?.visibility !== Window.Minimized
        onRunningChanged: if (running) ms = Player.lyricPosition
        onTriggered: {
            // The mixer advances in blocks. Smooth small steps only, never a seek.
            const at = Player.lyricPosition
            ms = Math.abs(at - ms) > 140 * ink.tempo || at < ms ? at :
                ms + (at - ms) * (1 - Math.exp(-frameTime * 62 * ink.tempo))
        }
    }

    readonly property vector4d bounds: {
        // Cursor rectangles are not binding properties. Depend explicitly on
        // every input that can move a glyph, even when line count stays fixed.
        const layoutWidth = run.width
        const layoutHeight = run.implicitHeight
        const fontFamily = run.font.family
        const fontSize = run.font.pixelSize
        const alignment = run.horizontalAlignment
        if (!singing || layoutWidth <= 0 || layoutHeight <= 0 || run.text !== lyric)
            return Qt.vector4d(0, 0, 0, 0)
        const start = cue.from
        let end = cue.to
        while (end > start && /\s/.test(run.text.charAt(end - 1))) --end
        const a = run.positionToRectangle(start)
        const b = run.positionToRectangle(end)
        const last = run.positionToRectangle(Math.max(start, end - 1))
        // A cursor after the last glyph can lie on the next visual line.
        const right = b.y > last.y ? (rtl ? 0 : layoutWidth) : b.x
        return Qt.vector4d(a.x + pad, a.y + pad, right + pad, last.y + last.height + pad)
    }
    readonly property bool rtl: run.text.length > 0 && run.isRightToLeft(0, run.text.length)
    Item {
        id: mask
        x: -ink.pad
        y: -ink.pad
        width: ink.width + 2 * ink.pad
        height: run.implicitHeight + 2 * ink.pad
        TextEdit {
            id: run
            x: ink.pad
            y: ink.pad
            width: ink.width
            enabled: false
            readOnly: true
            activeFocusOnPress: false
            textFormat: TextEdit.PlainText
            text: ink.lyric
            wrapMode: TextEdit.Wrap
            horizontalAlignment: ink.centered ? TextEdit.AlignHCenter : TextEdit.AlignLeft
            font.family: Ui.family
            font.pixelSize: ink.pixels
            font.weight: Font.Bold
            color: mask.layer.enabled ? "white" : "#d1d3e2"
            renderType: TextEdit.QtRendering
        }
        // Ordinary rows render directly. Allocate a texture only while
        // highlighting a cue, fading it out, or softening sidebar text.
        layer.enabled: ink.current || ink.intensity > 0.001 || ink.softness > 0.02
        layer.smooth: true
        layer.effect: ShaderEffect {
            property var source
            property vector2d dimensions: Qt.vector2d(mask.width, mask.height)
            property vector4d wordBox: ink.bounds
            property color tone: Ui.tint(Ui.accent, "#ffffff", 0.25)
            property color secondary: Ui.tint(Ui.endAccent, "#ffffff", 0.34)
            property real em: ink.pixels
            property real energy: ink.intensity
            property real blurRadius: ink.softness
            property real attack: ink.arrival
            property real glow: Ui.prefs.lyricsEffect === "glow" ? 1 : 0
            property real direction: ink.rtl ? -1 : 1
            property real sweep: ink.singing ? ink.progress : ink.cue?.waiting ? -2 : -1
            property real glint: ink.sheen
            property real lineHeightPx: run.implicitHeight / Math.max(1, run.lineCount)
            fragmentShader: Ui.motionShader("lyricink.frag.qsb")
            onStatusChanged: if (status === ShaderEffect.Error) ink.unavailable()
        }
    }
}
