import QtQuick
import SeWer

Rectangle {
    id: graph
    objectName: "fadePreview"
    implicitHeight: 116
    radius: Math.min(16, Ui.radius)
    color: Ui.fill
    readonly property real seconds: Ui.prefs.crossfade
    readonly property string shape: Ui.prefs.crossfadeCurve
    readonly property color outgoing: Ui.tint(Ui.accent, "#ffffff", .33)
    readonly property color incoming: Ui.tint(Ui.endAccent, "#9dc1ff", .74)
    property real span: seconds / 16
    Behavior on span {
        enabled: !scrub.pressed && !Ui.reduced
        NumberAnimation { duration: 240; easing.type: Easing.OutCubic }
    }
    function gain(x: real, next: bool): real {
        const p = span > 0 ? Math.max(0, Math.min(1, .5 + (x - .5) / span)) : (x < .5 ? 0 : 1)
        if (shape === "linear") return next ? p : 1 - p
        const angle = (shape === "smooth" ? p*p*(3 - 2*p) : p) * Math.PI / 2
        return next ? Math.sin(angle) : Math.cos(angle)
    }
    Rectangle {
        anchors.centerIn: parent
        width: graph.span * (graph.width - 24)
        height: parent.height
        color: Ui.alpha(graph.outgoing, .08)
    }
    Canvas {
        id: waves
        anchors.fill: parent
        anchors.margins: 12
        onWidthChanged: requestPaint()
        onHeightChanged: requestPaint()
        onPaint: {
            const c = getContext("2d")
            c.reset()
            const h = height - 23
            for (let k = 0; k < 2; ++k) {
                c.strokeStyle = k ? graph.incoming : graph.outgoing
                c.globalAlpha = .45
                c.lineWidth = 2
                c.beginPath()
                for (let x = k * 2; x < width; x += 4) {
                    const amplitude = (.56 + .18*Math.sin(x*.17+k) + .21*Math.cos(x*.74)) * graph.gain(x/width, !!k)
                    c.moveTo(x, height)
                    c.lineTo(x, height - h * amplitude)
                }
                c.stroke()
                c.globalAlpha = 1
                c.beginPath()
                for (let x = 0; x <= width; ++x) {
                    const y = height - h * graph.gain(x/width, !!k)
                    if (x === 0) c.moveTo(x, y)
                    else c.lineTo(x, y)
                }
                c.stroke()
            }
        }
    }
    onSpanChanged: waves.requestPaint()
    onShapeChanged: waves.requestPaint()
    onIncomingChanged: waves.requestPaint()
    onOutgoingChanged: waves.requestPaint()
    LabelText {
        anchors.horizontalCenter: parent.horizontalCenter
        y: 8
        font.weight: Font.Bold
        text: graph.seconds ? graph.seconds + Ui.t(" с", " s") : Ui.t("Без перехода", "No overlap")
    }
    Repeater {
        model: [-1, 1]
        delegate: Rectangle {
            required property int modelData
            x: (graph.width - width + modelData * graph.span * (graph.width - 24)) / 2
            y: 33; height: parent.height - 44
            width: scrub.containsMouse ? 4 : 2; radius: 2
            color: Ui.alpha(Ui.ink, scrub.containsMouse ? .85 : .44)
        }
    }
    MouseArea {
        id: scrub
        anchors.fill: parent
        cursorShape: Qt.SizeHorCursor
        hoverEnabled: true
        preventStealing: true
        function setOverlap(px: real) {
            const seconds = Math.abs(px - width / 2) * 32 / Math.max(1, width - 24)
            Player.setOption("crossfade", Math.min(12, Math.round(seconds * 2) / 2))
        }
        onPressed: mouse => setOverlap(mouse.x)
        onPositionChanged: mouse => { if (pressed) setOverlap(mouse.x) }
    }
}
