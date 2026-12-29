pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Rectangle {
    id: root
    objectName: "launchLogo"
    signal finished()
    radius: Ui.radius
    color: "#090909"
    Accessible.ignored: true

    Item {
        id: mark
        objectName: "launchMark"
        anchors.centerIn: parent
        width: Math.min(232, root.height * 0.32, root.width * 0.4)
        height: width
        readonly property real unit: width / 256
        // Vertical center offset and height, in the icon's 256-unit grid.
        readonly property list<point> profile: [
            Qt.point(-25, 62), Qt.point(-28, 113), Qt.point(-9, 130), Qt.point(22, 131)
        ]

        Repeater {
            model: 7
            delegate: Rectangle {
                id: bar
                required property int index
                objectName: "launchBar"
                readonly property int distance: Math.abs(index - 3)
                readonly property point shape: mark.profile[3 - distance]
                property real rise: 0
                width: 20 * mark.unit
                height: width + (shape.y - 20) * mark.unit * rise
                radius: width / 2
                x: (118 + (index - 3) * 28 - 0.09 * shape.x * rise) * mark.unit
                y: (128 + shape.x * rise) * mark.unit - height / 2
                rotation: 5.14
                antialiasing: true
                gradient: Gradient {
                    GradientStop { position: 0; color: "#ffffff" }
                    GradientStop { position: 0.55; color: "#f0f0f0" }
                    GradientStop { position: 1; color: "#cbcbcb" }
                }
                SequentialAnimation {
                    running: bar.visible
                    PauseAnimation { duration: bar.distance * 22 }
                    NumberAnimation {
                        target: bar; property: "rise"; to: 1
                        duration: 230
                        easing.type: Easing.OutBack
                        easing.overshoot: 1.1
                    }
                }
            }
        }
    }

    SequentialAnimation {
        running: root.visible
        PauseAnimation { duration: 310 }
        ParallelAnimation {
            NumberAnimation { target: mark; property: "opacity"; to: 0; duration: 105; easing.type: Easing.InQuad }
            NumberAnimation { target: root; property: "opacity"; to: 0; duration: 170; easing.type: Easing.InOutSine }
        }
        onFinished: root.finished()
    }
    MouseArea {
        anchors.fill: parent
        enabled: root.opacity > 0.8
        onPressed: root.finished()
    }
    Connections {
        target: Ui
        function onPageChanged() { root.finished() }
    }
}
