pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Shapes
import SeWer

GlassSymbol {
    id: icon
    ink: Ui.muted
    Accessible.ignored: true

    Rectangle {
        anchors.centerIn: parent
        scale: 1 + .27 * Math.sin(Math.PI * icon.progress) - .22 * icon.pressure
        width: icon.width * 0.21
        height: width
        radius: width / 2
        color: icon.ink
    }
    component Ripple: Shape {
        id: ripple
        required property bool outer
        anchors.centerIn: parent
        width: 24; height: 24
        scale: icon.width / 24 * (1 + .14 * Math.max(0, icon.progress - (outer ? .25 : 0)) - .19 * icon.pressure)
        ShapePath {
            strokeColor: icon.ink
            fillColor: "transparent"
            strokeWidth: 1.8
            capStyle: ShapePath.RoundCap
            PathSvg {
                path: ripple.outer ? "M5 5 Q-1 12 5 19 M19 5 Q25 12 19 19"
                                   : "M8 8 Q4.5 12 8 16 M16 8 Q19.5 12 16 16"
            }
        }
    }
    Ripple { outer: false }
    Ripple { outer: true }
}
