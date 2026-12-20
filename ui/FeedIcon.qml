import QtQuick
import QtQuick.Shapes
import SeWer

Item {
    id: icon
    property color ink: Ui.muted
    Accessible.ignored: true

    Rectangle {
        anchors.centerIn: parent
        width: icon.width * 0.21
        height: width
        radius: width / 2
        color: icon.ink
    }
    Shape {
        anchors.centerIn: parent
        width: 24; height: 24
        scale: icon.width / 24
        ShapePath {
            strokeColor: icon.ink
            fillColor: "transparent"
            strokeWidth: 1.8
            capStyle: ShapePath.RoundCap
            PathSvg { path: "M5 5 Q-1 12 5 19 M8 8 Q4.5 12 8 16 M16 8 Q19.5 12 16 16 M19 5 Q25 12 19 19" }
        }
    }
}
