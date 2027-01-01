pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import SeWer

Item {
    id: graph
    required property color tint
    required property real reveal
    required property real flash
    readonly property var labels: ["60", "170", "350", "1k", "3.5k", "8k", "15k"]
    LevelMeter { id: demand; shown: graph.visible }
    readonly property var levels: demand.active ? Player.levels : []
    readonly property real step: width / 7
    readonly property real plotHeight: Math.max(50, height - 46)
    readonly property color ink: Ui.tint(tint, Ui.ink, 0.21)
    onInkChanged: curve.requestPaint()
    // Five live meter bands sit behind the seven draggable EQ controls.
    // Only the moving control points invalidate the curved fill.
    Row {
        x: 4
        y: 23
        height: graph.plotHeight
        Repeater {
            model: 5
            delegate: Item {
                id: meter
                required property int index
                width: (graph.width - 8) / 5
                height: graph.plotHeight
                property real peak: Math.min(1, Math.sqrt(graph.levels[index] ?? 0) * 1.65)
                Behavior on peak { NumberAnimation { duration: Ui.reduced ? 0 : 155; easing.type: Easing.OutCubic } }
                Row {
                    anchors.bottom: parent.bottom
                    Repeater {
                        model: 7
                        delegate: Item {
                            required property int index
                            width: meter.width / 7
                            height: meter.height
                            Rectangle {
                                anchors.bottom: parent.bottom
                                anchors.horizontalCenter: parent.horizontalCenter
                                width: Math.max(1, parent.width - 2)
                                radius: width / 2
                                height: meter.peak * parent.height * (0.32 + 0.22 * Math.sin(parent.index * Math.PI / 6))
                                color: graph.ink
                                opacity: 0.13
                            }
                        }
                    }
                }
            }
        }
    }
    Canvas {
        id: curve
        y: 23
        width: graph.width
        height: graph.plotHeight
        onWidthChanged: requestPaint()
        onHeightChanged: requestPaint()
        onPaint: {
            const c = getContext("2d")
            c.reset()
            const dx = graph.step
            const points = []
            for (let i = 0; i < 7; ++i) {
                const band = rails.itemAt(i)
                points.push(height / 2 - (band?.shown ?? 0) * (height - 14) / 24)
            }
            c.beginPath()
            c.moveTo(0, points[0])
            c.lineTo(dx * 0.5, points[0])
            for (let i = 1; i < 7; ++i) {
                const mid = i * dx
                c.bezierCurveTo(mid, points[i-1], mid, points[i], mid + dx / 2, points[i])
            }
            c.lineTo(width, points[6])
            c.lineWidth = 7
            c.strokeStyle = Ui.alpha(graph.tint, 0.14)
            c.stroke()
            c.lineWidth = 2.2
            c.strokeStyle = graph.ink
            c.stroke()
            c.lineTo(width, height)
            c.lineTo(0, height)
            c.closePath()
            const wash = c.createLinearGradient(0, 0, 0, height)
            wash.addColorStop(0, Ui.alpha(graph.tint, 0.55))
            wash.addColorStop(1, Ui.alpha(graph.tint, 0.015))
            c.fillStyle = wash
            c.fill()
        }
    }
    Rectangle {
        width: parent.width; height: 1
        anchors.centerIn: parent
        color: Ui.alpha(Ui.ink, 0.14)
    }
    Repeater {
        id: rails
        model: graph.labels
        delegate: Rail {
            id: band
            required property int index
            required property string modelData
            x: index * graph.step
            y: 23
            width: graph.step
            height: graph.plotHeight
            orientation: Qt.Vertical
            from: -12; to: 12; stepSize: 1
            snapMode: Slider.SnapAlways
            label: modelData + (index < 3 ? " Hz" : "Hz")
            value: Ui.prefs.eqOn ? Ui.prefs.eqGains[index] : 0
            onMoved: Player.setBand(index, value)
            readonly property real wave: Math.max(0, 1 - Math.abs(graph.flash * 10 - index - 1.5) / 1.5)
            property real shown: value * graph.reveal
            onShownChanged: curve.requestPaint()
            Behavior on shown {
                enabled: !Ui.reduced && !band.pressed && graph.reveal === 1
                SequentialAnimation {
                    PauseAnimation { duration: band.index * 24 }
                    NumberAnimation { duration: 370; easing.type: Easing.OutBack; easing.overshoot: 0.58 }
                }
            }
            background: Item {
                Rectangle {
                    anchors.horizontalCenter: parent.horizontalCenter
                    height: parent.height
                    width: 1
                    color: Ui.alpha(Ui.ink, band.hovered ? 0.32 : 0.1)
                }
                Rectangle {
                    anchors.horizontalCenter: parent.horizontalCenter
                    width: 3; radius: 1.5
                    height: Math.abs(band.shown) * (parent.height - 14) / 24
                    y: parent.height / 2 - (band.shown > 0 ? height : 0)
                    color: Ui.alpha(graph.ink, 0.55)
                }
            }
            handle: Rectangle {
                x: (band.width - width) / 2
                y: (band.height - height) * (12 - band.shown) / 24
                width: 14; height: 14; radius: 7
                color: Ui.tint(Ui.base, graph.tint, 0.12)
                border.color: graph.ink
                border.width: 2
                scale: 1 + 0.24 * band.wave + (band.pressed || band.hovered || band.visualFocus ? 0.18 : 0)
                Rectangle {
                    anchors.centerIn: parent
                    width: 6; height: 6; radius: 3
                    color: Ui.ink
                }
                Rectangle {
                    anchors.centerIn: parent
                    width: 28; height: 28; radius: 14
                    color: graph.tint
                    opacity: 0.28 * band.wave + (band.pressed ? 0.22 : 0)
                }
            }
            LabelText {
                y: -21; width: parent.width
                horizontalAlignment: Text.AlignHCenter
                size: 11; font.weight: Font.Bold
                readonly property int db: Math.round(band.shown)
                text: db > 0 ? "+" + db : db
                color: db || band.hovered ? graph.ink : Ui.muted
            }
            LabelText {
                y: parent.height + 5; width: parent.width
                horizontalAlignment: Text.AlignHCenter
                size: 10; text: band.modelData
                color: band.hovered || band.pressed ? Ui.ink : Ui.muted
            }
        }
    }
}
