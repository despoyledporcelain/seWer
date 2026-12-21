import QtQuick
import SeWer

Rectangle {
    id: root
    objectName: "launchLogo"
    signal finished()
    radius: Ui.radius
    color: "#09090e"
    Accessible.ignored: true

    WelcomeSky {
        anchors.centerIn: parent
        width: Math.min(parent.width, 1280)
        height: Math.min(380, parent.height * 0.55)
    }

    Image {
        id: mark
        objectName: "launchMark"
        anchors.centerIn: parent
        width: Math.round(Math.min(232, root.height * 0.32))
        height: width
        source: "qrc:/sewer/assets/launch-logo.png"
        sourceSize: Qt.size(512, 512)
        cache: false
        scale: 0.82
        // The highlight sits inside the star engraved in the lower loop.
        BrandStar {
            id: glint
            x: mark.width * 0.213 - width / 2
            y: mark.height * 0.652 - height / 2
            opacity: 0
        }
    }

    ParallelAnimation {
        running: true
        NumberAnimation {
            target: mark; property: "scale"; to: 1
            duration: 370; easing.type: Easing.OutBack; easing.overshoot: 0.85
        }
        SequentialAnimation {
            NumberAnimation { target: glint; property: "opacity"; to: 1; duration: 165 }
            NumberAnimation { target: glint; property: "opacity"; to: 0; duration: 160 }
        }
        NumberAnimation {
            target: glint; property: "scale"; from: 0.18; to: 0.95
            duration: 325; easing.type: Easing.OutSine
        }
        NumberAnimation { target: glint; property: "rotation"; from: -28; to: 18; duration: 325 }
        SequentialAnimation {
            PauseAnimation { duration: 295 }
            NumberAnimation { target: root; property: "opacity"; to: 0; duration: 185; easing.type: Easing.InOutSine }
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
