pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Shapes
import SeWer

Item {
    id: controls
    width: 332
    height: 82
    readonly property bool held: seek.pressed || like.down || prev.down || play.down || next.down || repeatButton.down
    property real elapsed: 0
    property real total: 0
    readonly property real preview: seek.pressed ? seek.position * seek.to : elapsed
    function syncTime() {
        total = Player.duration
        elapsed = Player.position
    }
    onVisibleChanged: if (visible) syncTime()
    Timer {
        interval: 120
        running: controls.visible && Player.playing
        triggeredOnStart: true
        repeat: true
        onTriggered: controls.syncTime()
    }
    Connections {
        target: Player
        enabled: controls.visible
        function onPlaybackChanged() { controls.syncTime() }
        function onTrackChanged() { controls.syncTime() }
        function onProgress() { if (!Player.playing) controls.syncTime() }
    }
    component Stamp: Text {
        anchors.verticalCenter: seek.verticalCenter
        font { family: "Inter"; pixelSize: 12; weight: Font.DemiBold }
        color: "#98989f"
    }
    Stamp {
        id: leftStamp
        text: Ui.time(controls.preview)
    }
    Stamp {
        id: rightStamp
        anchors.right: parent.right
        text: "−" + Ui.time(controls.total - controls.preview)
    }
    Rail {
        id: seek
        objectName: "islandSeek"
        anchors.left: leftStamp.right
        anchors.right: rightStamp.left
        anchors.margins: 9
        height: 28
        enabled: controls.total > 0 && !Player.room.guest && !Player.resolving
        label: Ui.t("Перемотка", "Seek")
        to: Math.max(1, controls.total)
        value: controls.elapsed
        live: false
        thumb: false
        trackColor: "#282829"
        accent: hovered || pressed ? "white" : "#aaaab0"
        thickness: hovered || pressed ? 10 : 7
        Behavior on thickness { NumberAnimation { duration: Ui.reduced ? 0 : 135 } }
        property string key
        onPressedChanged: {
            if (pressed) key = Player.currentKey
            else if (key === Player.currentKey && enabled) Player.seek(position * to)
            else value = Qt.binding(() => controls.elapsed)
        }
    }

    component Control: Action {
        id: button
        width: 60; height: 52
        hint: ""
        iconSize: 27
        paint: "white"
        background: Item {}
        scale: Ui.reduced ? 1 : down ? .82 : hovered ? 1.09 : 1
        Behavior on scale {
            enabled: !Ui.reduced
            NumberAnimation {
                duration: button.down ? 85 : 260
                easing.type: button.down ? Easing.OutQuad : Easing.OutBack
            }
        }
        Behavior on paint { ColorAnimation { duration: Ui.reduced ? 0 : 145 } }
    }
    component Triangle: Shape {
        width: 18; height: 22
        ShapePath {
            strokeWidth: -1
            fillColor: "white"
            PathSvg { path: "M0 3 Q0 -0.5 3 1 L16.5 9 Q19.5 11 16.5 13 L3 21 Q0 22.5 0 19 Z" }
        }
    }
    component Skip: Control {
        id: skip
        property bool back: false
        enabled: !Player.room.guest
        contentItem: Item {
            Row {
                anchors.centerIn: parent
                rotation: skip.back ? 180 : 0
                Triangle {}
                Triangle {}
            }
        }
    }
    Row {
        y: 33
        spacing: 8
        Control {
            id: like
            objectName: "islandLike"
            label: Ui.like
            symbol: Player.liked ? "heart1" : "heart0"
            paint: Player.liked || hovered ? "white" : "#929296"
            onClicked: Player.toggleLike()
        }
        Skip {
            id: prev
            objectName: "islandPrevious"
            back: true
            label: Ui.previous
            onClicked: Player.previous()
        }
        Control {
            id: play
            objectName: "islandToggle"
            enabled: !Player.room.guest
            label: Player.resolving ? Ui.t("Отменить загрузку", "Cancel loading") : Ui.play
            onClicked: Player.toggle()
            property real blend: Player.playing || Player.resolving ? 1 : 0
            Behavior on blend { NumberAnimation { duration: Ui.reduced ? 0 : 165; easing.type: Easing.OutCubic } }
            contentItem: Item {
                Triangle {
                    anchors.centerIn: parent
                    anchors.horizontalCenterOffset: 2
                    opacity: 1 - play.blend
                    scale: 1.66 - play.blend
                }
                Row {
                    anchors.centerIn: parent
                    spacing: 6
                    opacity: play.blend
                    scale: .58 + .42 * play.blend
                    Rectangle { width: 10; height: 34; radius: 2.5; color: "white" }
                    Rectangle { width: 10; height: 34; radius: 2.5; color: "white" }
                }
            }
        }
        Skip {
            id: next
            objectName: "islandNext"
            label: Ui.next
            onClicked: Player.next()
        }
        Control {
            id: repeatButton
            objectName: "islandRepeat"
            selected: Ui.prefs.repeat !== 0
            symbol: Ui.prefs.repeat === 2 ? "player/repeat-one" : "player/repeat"
            paint: selected || hovered ? "white" : "#929296"
            label: Ui.prefs.repeat === 2 ? Ui.t("Выключить повтор", "Turn repeat off") :
                   selected ? Ui.t("Повторять трек", "Repeat track") : Ui.t("Повторять очередь", "Repeat queue")
            onClicked: Player.setOption("repeat", (Ui.prefs.repeat + 1) % 3)
            Rectangle {
                anchors.horizontalCenter: parent.horizontalCenter
                y: 43; width: 4; height: 4; radius: 2
                color: "white"; visible: repeatButton.selected
            }
        }
    }
}
