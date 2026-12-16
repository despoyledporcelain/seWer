import QtQuick

Item {
    id: root
    required property int position
    required property bool reduced
    property int tab: 0
    property int previous: -1
    property int previousTab: 0
    property bool initialized: false
    Accessible.ignored: true

    // The preview loads QML from a temporary module and keeps its original resources.
    property string artPath: {
        const exe = Qt.application.arguments[0].replace(/\\/g, "/")
        if (Qt.application.name === "seWer Dev" && /^[A-Za-z]:\//.test(exe))
            return "file:///" + encodeURI(exe.slice(0, exe.lastIndexOf("/") + 1)) + "../../assets/"
        return "qrc:/sewer/assets/"
    }

    Component.onCompleted: {
        previous = position
        previousTab = tab
        initialized = true
    }
    // A search result can change both indices in one event. Count only the sidebar
    // distance in that case, so the last appearance tab never adds extra turns.
    onPositionChanged: if (initialized) Qt.callLater(rotateStars)
    onTabChanged: if (initialized) Qt.callLater(rotateStars)
    function rotateStars() {
        const steps = position !== previous ? position - previous : tab - previousTab
        previous = position
        previousTab = tab
        if (!steps || !visible || reduced) return
        near.turn(steps)
        middle.turn(steps)
        far.turn(steps)
    }

    component Star: Image {
        id: star
        required property int speedMs
        required property real degrees
        source: root.artPath + "settings-star.png"
        sourceSize: Qt.size(324,324)
        visible: status === Image.Ready
        mipmap: true
        height: width
        transformOrigin: Item.Center
        Accessible.ignored: true
        function turn(steps: int) {
            spin.stop()
            spin.from = rotation
            spin.to = rotation + steps * degrees
            spin.duration = speedMs + 110 * (Math.abs(steps) - 1)
            spin.start()
        }
        NumberAnimation {
            id: spin
            target: star; property: "rotation"
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.30, 0.04, 0.24, 1, 1, 1]
        }
        onVisibleChanged: if (!visible) spin.stop()
        Connections {
            target: root
            function onReducedChanged() { if (root.reduced) spin.stop() }
        }
    }

    Image {
        anchors.fill: parent
        source: root.artPath + "settings-ribbon.png"
        sourceSize: Qt.size(810,324)
        visible: status === Image.Ready
        mipmap: true
        Accessible.ignored: true
    }
    Repeater {
        model: [[.13,.53,.031], [.36,.19,.041], [.54,.73,.021], [.83,.25,.027], [.90,.60,.048]]
        delegate: Rectangle {
            required property var modelData
            width: modelData[2] * root.width
            height: width
            radius: width / 2
            x: modelData[0] * root.width - radius
            y: modelData[1] * root.height - radius
            gradient: Gradient {
                GradientStop { position: 0; color: "#ffffff" }
                GradientStop { position: 0.6; color: "#d3d3d4" }
                GradientStop { position: 1; color: "#777779" }
            }
            Accessible.ignored: true
        }
    }
    Star {
        id: far
        objectName: "settingsStarLeft"
        width: root.width * 0.15
        x: root.width * 0.235 - width / 2
        y: root.height * 0.37 - height / 2
        rotation: -12
        speedMs: 650
        degrees: 120
    }
    Star {
        id: middle
        objectName: "settingsStarMiddle"
        width: root.width * 0.218
        x: root.width * 0.414 - width / 2
        y: root.height * 0.652 - height / 2
        rotation: 13
        speedMs: 740
        degrees: 102
    }
    Star {
        id: near
        objectName: "settingsStarRight"
        width: root.width * 0.359
        x: root.width * 0.689 - width / 2
        y: root.height * 0.51 - height / 2
        rotation: -7
        speedMs: 820
        degrees: 84
    }
}
