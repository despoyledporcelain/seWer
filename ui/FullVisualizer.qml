pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Rectangle {
    id: stage
    objectName: "fullVisualizer"
    required property rect origin
    required property bool fromScene
    required property real initialLift
    readonly property real progress: Ui.visual.reveal
    readonly property real remaining: 1 - progress
    readonly property real chrome: Math.min(1, Math.max(0, (progress - .55) / .45))
    color: Qt.rgba(.027, .027, .055, progress * (2 - progress))
    focus: true
    readonly property real inset: Math.min(80, width*.045)
    readonly property bool controlsShown: idle.running || !Player.playing || seek.seeking
    function choose(direction: int) {
        Ui.visual.step(direction)
        idle.restart()
    }
    Timer { id: idle; interval: 2700; running: true }
    Timer { id: wheelPause; interval: 180 }
    HoverHandler {
        blocking: false
        readonly property point location: point.position
        onLocationChanged: idle.restart()
    }
    Connections {
        target: Player
        function onPlaybackChanged() { idle.restart() }
    }
    Shortcut { sequence: "F11"; onActivated: Ui.visual.fullScreen = !Ui.visual.fullScreen }
    Shortcut { sequence: "Escape"; onActivated: Ui.visual.fullScreen = false }
    Shortcut { sequence: "Left"; onActivated: stage.choose(-1) }
    Shortcut { sequence: "Right"; onActivated: stage.choose(1) }
    Shortcut { sequence: "Space"; enabled: !Player.room.guest; onActivated: Player.toggle() }

    VisualSurface {
        id: scene
        objectName: "travelingVisualizer"
        x: stage.origin.x * stage.remaining
        y: stage.origin.y * stage.remaining
        width: stage.origin.width * stage.remaining + stage.width * stage.progress
        height: stage.origin.height * stage.remaining + stage.height * stage.progress
        corner: Ui.radius * stage.remaining
        edgeFade: stage.fromScene && Ui.prefs.playerCoverMode !== "full"
                  ? stage.origin.width * Ui.visual.feather * stage.remaining : 0
        glass: stage.fromScene ? Ui.visual.backdrop * stage.remaining : 0
        lift: stage.initialLift * stage.remaining
        opacity: Math.min(1, stage.progress * (stage.fromScene ? 8 : 2.4))
    }
    MouseArea {
        anchors.fill: parent
        hoverEnabled: true
        cursorShape: stage.controlsShown ? Qt.ArrowCursor : Qt.BlankCursor
        onPressed: idle.restart()
        onDoubleClicked: Ui.visual.fullScreen = false
        onWheel: wheel => {
            if (wheelPause.running || !wheel.angleDelta.y) return
            stage.choose(wheel.angleDelta.y < 0 ? 1 : -1)
            wheelPause.restart()
        }
    }

    Item {
        anchors.fill: parent
        property real shown: stage.controlsShown ? 1 : 0
        Behavior on shown { NumberAnimation { duration: Ui.reduced ? 0 : 280; easing.type: Easing.OutCubic } }
        opacity: shown * stage.chrome
        transform: Translate { y: 12 * (1 - stage.chrome) }
        visible: opacity > 0
        enabled: opacity > .05
        Rectangle {
            anchors.fill: parent
            gradient: Gradient {
                GradientStop { position: 0; color: "#9504040c" }
                GradientStop { position: .22; color: "transparent" }
                GradientStop { position: .56; color: "transparent" }
                GradientStop { position: 1; color: "#ee04040c" }
            }
        }
        Item {
            width: parent.width; height: 110
            Action {
                anchors.left: parent.left; anchors.leftMargin: stage.inset
                anchors.verticalCenter: parent.verticalCenter
                symbol: "lyrics/fullscreen-back"; iconSize: 17; rounding: 20
                label: Ui.t("К плееру", "Back to player")
                text: stage.width > 760 ? label : ""
                surface: "#48080812"
                onClicked: Ui.visual.fullScreen = false
            }
            Rectangle {
                anchors.centerIn: parent
                width: presets.width+8; height: 42; radius: 21
                color: "#6b0a0817"
                border.color: "#24ffffff"
                Row {
                    id: presets
                    anchors.centerIn: parent
                    Repeater {
                        model: Ui.visual.names
                        Action {
                            required property int index
                            required property string modelData
                            objectName: "stagePreset" + index
                            selected: Ui.visual.preset === index
                            paint: selected ? "#15141c" : "#f4ffffff"
                            surface: selected ? "white" : "transparent"
                            rounding: 17; extent: 34; textSize: 13
                            text: modelData
                            onClicked: { Player.setOption("visualPreset", index); idle.restart() }
                        }
                    }
                }
            }
        }

        Item {
            anchors.bottom: parent.bottom
            anchors.bottomMargin: Math.min(52, stage.height*.052)
            x: stage.inset; width: parent.width-2*x
            height: seek.height + 84
            Art {
                width: 58; height: 58; radius: 13; pixels: 144
                url: Player.track.coverUrl || ""; tint: false
                sleeveKey: Player.currentKey
            }
            Column {
                x: 74; width: Math.max(50, controls.x - x - 28)
                y: (58-height)/2; spacing: 1
                LabelText {
                    text: Ui.title; width: parent.width; color: "white"
                    size: 21; font.weight: Font.Bold
                }
                LabelText { text: Ui.artist; width: parent.width; color: "#bbffffff"; size: 15 }
            }
            Row {
                id: controls
                anchors.right: parent.right
                enabled: !Player.room.guest
                spacing: 14
                Action {
                    anchors.verticalCenter: parent.verticalCenter
                    symbol: "player/previous"; label: Ui.previous
                    flatStyle: true; iconSize: 24; extent: 44; rounding: 22
                    onClicked: Player.previous()
                }
                Action {
                    symbol: Player.playing ? "pause" : "play"; label: Ui.play
                    paint: "#111119"; surface: "white"
                    iconSize: 25; extent: 58; rounding: 29
                    onClicked: Player.toggle()
                }
                Action {
                    anchors.verticalCenter: parent.verticalCenter
                    symbol: "player/next"; label: Ui.next
                    flatStyle: true; iconSize: 24; extent: 44; rounding: 22
                    onClicked: Player.next()
                }
            }
            Timeline {
                id: seek
                onSeekingChanged: idle.restart()
                anchors.bottom: parent.bottom
                width: parent.width
                height: bars ? 54 : 38
            }
        }
    }
}
