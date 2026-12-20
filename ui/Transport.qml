pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

Item {
    id: root
    readonly property bool narrow: width < (Ui.classic ? 510 : 554)
    function sizeAt(w: real): real { return Math.max(52, Math.min(68, w * 0.12)) }
    function stackAt(w: real): real { return Math.max(0, Math.min(1, ((Ui.classic ? 548 : 570) - w) / 38)) }
    function heightAt(w: real): real {
        const size = sizeAt(w), stack = stackAt(w)
        return (size + 54) * stack + (1 - stack) * Math.max(size, Ui.classic ? 80 : 0)
    }
    readonly property real buttonSize: sizeAt(width)
    readonly property real stacked: stackAt(width)
    implicitHeight: heightAt(width)
    Row {
        anchors.horizontalCenter: parent.horizontalCenter
        y: (1 - root.stacked) * (root.height - height) / 2
        spacing: 4
        Action {
            anchors.verticalCenter: parent.verticalCenter
            extent: 48; iconSize: 30
            symbol: "player/previous"
            flatStyle: true
            label: Ui.previous
            enabled: !Player.room.guest
            paint: Ui.bright
            onClicked: Player.previous()
        }
        Action {
            id: play
            objectName: "playPause"
            extent: root.buttonSize
            iconSize: root.buttonSize * 0.52
            rounding: width / 2
            primary: true
            paint: "#17171b"
            background: Rectangle {
                radius: width / 2
                scale: play.visualFocus ? 1.06 : 1
                gradient: Gradient {
                    GradientStop { position: 0; color: "#ffffff" }
                    GradientStop { position: 0.5; color: Ui.tint("#f2f2f5", Ui.accent, 0.09) }
                    GradientStop { position: 1; color: Ui.tint("#c4c4ca", Ui.accent, 0.26) }
                }
            }
            contentItem: Item {
                Canvas {
                    anchors.centerIn: parent
                    width: play.iconSize
                    height: width
                    visible: !Player.resolving
                    property real blend: Player.playing ? 1 : 0
                    Behavior on blend { NumberAnimation { duration: Ui.reduced ? 0 : 260; easing.type: Easing.InOutCubic } }
                    onBlendChanged: requestPaint()
                    onVisibleChanged: if (visible) requestPaint()
                    rotation: -8 * Math.sin(Math.PI * blend)
                    onPaint: {
                        const c = getContext("2d"), t = blend
                        c.reset()
                        c.scale(width / 36, height / 36)
                        c.fillStyle = c.strokeStyle = play.paint
                        c.lineJoin = "round"
                        c.lineWidth = 4
                        function half(left, right, a, b) {
                            c.beginPath()
                            c.moveTo(left, 18 - a)
                            c.lineTo(right, 18 - b)
                            c.lineTo(right, 18 + b)
                            c.lineTo(left, 18 + a)
                            c.closePath()
                            c.fill()
                            c.stroke()
                        }
                        half(10 - t, 19 - 6*t, 10, 5 + 5*t)
                        half(19 + 4*t, 28 - t, 5 + 5*t, 10*t)
                    }
                }
                Row {
                    id: dots
                    visible: Player.resolving
                    anchors.centerIn: parent
                    spacing: 4
                    property real phase
                    NumberAnimation on phase {
                        running: dots.visible && !Player.background && !Ui.reduced
                        loops: Animation.Infinite
                        from: 0; to: 2 * Math.PI; duration: 1100
                    }
                    Repeater {
                        model: 3
                        delegate: Rectangle {
                            required property int index
                            width: 5; height: 5; radius: 2.5
                            color: play.paint
                            scale: Ui.reduced ? 1 : 1 + 0.32 * Math.sin(dots.phase - index * 1.4)
                        }
                    }
                }
            }
            enabled: !Player.room.guest
            label: Player.resolving ? Ui.t("Отменить загрузку", "Cancel loading") : Ui.play
            onClicked: Player.toggle()
        }
        Action {
            anchors.verticalCenter: parent.verticalCenter
            extent: 48; iconSize: 30
            symbol: "player/next"
            flatStyle: true
            label: Ui.next
            enabled: !Player.room.guest
            paint: Ui.bright
            onClicked: Player.next()
        }
    }
    Row {
        anchors.left: parent.left
        anchors.leftMargin: 4
        y: (1 + root.stacked) * (root.height - height) / 2
        spacing: 1
        Mode { symbol: Player.liked ? "heart1" : "heart0"; label: Ui.like; enabled: Ui.hasTrack; selected: Player.liked; onClicked: Player.toggleLike() }
        Mode { symbol: "player/shuffle"; label: Ui.t("Перемешать", "Shuffle"); selected: Ui.prefs.shuffle; onClicked: Player.setOption("shuffle", !selected) }
        Mode {
            symbol: Ui.prefs.repeat === 2 ? "player/repeat-one" : "player/repeat"
            label: Ui.t("Повтор", "Repeat")
            selected: Ui.prefs.repeat !== 0
            onClicked: Player.setOption("repeat", (Ui.prefs.repeat + 1) % 3)
        }
        Mode { objectName: "toggleLyrics"; symbol: "player/lyrics"; label: Ui.lyrics; selected: Ui.showLyrics; onClicked: Ui.togglePanel("lyrics") }
    }
    component Mode: Action {
        flatStyle: true
        rounding: Math.min(10, Ui.radius)
        id: mode
        paint: selected ? Ui.tint(Ui.bright, Ui.ink, .25) : Ui.ink
        background: Rectangle {
            radius: mode.rounding
            color: Ui.alpha(Ui.bright, mode.visualFocus || mode.down ? .18 : mode.hovered ? .12 : 0)
            Rectangle {
                id: indicator
                property real reveal: mode.selected ? 1 : 0
                readonly property real pulse: Math.max(0, reveal - 1)
                Behavior on reveal {
                    NumberAnimation {
                        duration: Ui.reduced ? 0 : mode.selected ? 280 : 145
                        easing.type: mode.selected ? Easing.OutBack : Easing.InQuad
                        easing.overshoot: 1.8
                    }
                }
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 2
                anchors.horizontalCenter: parent.horizontalCenter
                width: 14 * reveal
                opacity: Math.min(1, reveal * 1.5)
                height: 3; radius: 1.5
                color: Ui.bright
                Rectangle {
                    anchors.centerIn: parent
                    width: parent.width * 1.3
                    height: 7 + 18 * indicator.pulse
                    radius: height / 2
                    color: Ui.alpha(Ui.bright, .17 + indicator.pulse * 1.25)
                }
            }
        }
    }
    RowLayout {
        id: sound
        anchors.right: parent.right
        anchors.rightMargin: 4
        y: (1 + root.stacked) * (root.height - height) / 2
        spacing: 4
        Mode { objectName: "toggleEffects"; symbol: "player/equalizer"; label: Ui.eq; selected: Ui.panelName === "effects" || Ui.externalOpen("effects"); onClicked: Ui.togglePanel("effects") }
        Rail {
            id: volume
            objectName: "volumeRail"
            visible: root.width > 331
            Layout.preferredWidth: Math.min(100, root.width * .15)
            Layout.preferredHeight: 34
            reduced: Ui.reduced
            label: Ui.t("Громкость", "Volume")
            readonly property bool engaged: hovered || pressed || visualFocus
            value: Ui.prefs.muted ? 0 : Math.pow(Ui.prefs.volume, 1 / 2.2)
            stepSize: .01
            snapMode: Rail.NoSnap
            function setLevel(level: real) {
                Player.setOption("volume", Math.pow(Math.max(0, Math.min(1, level)), 2.2))
                if (Ui.prefs.muted) Player.setOption("muted", false)
            }
            onMoved: setLevel(value)
            WheelHandler {
                onWheel: event => {
                    volume.setLevel(volume.value + event.angleDelta.y / 4000)
                    event.accepted = true
                }
            }
            background: Rectangle {
                anchors.centerIn: parent
                width: volume.availableWidth
                height: 6
                radius: height / 2
                color: Ui.alpha(Ui.ink, .18)
                Rectangle {
                    width: parent.width * volume.visualPosition
                    height: parent.height; radius: parent.radius
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0; color: Ui.tint(Ui.accent, Ui.ink, .50) }
                        GradientStop { position: 1; color: Ui.bright }
                    }
                }
            }
            handle: Item {
                width: 10; height: 18
                x: volume.visualPosition * (volume.availableWidth - width)
                y: (volume.height - height) / 2
                Rectangle {
                    anchors.centerIn: parent
                    width: 12
                    height: 12
                    radius: height / 2
                    color: Ui.ink
                    Rectangle {
                        anchors.fill: parent; anchors.margins: -4
                        radius: height / 2
                        color: Ui.alpha(Ui.bright, volume.engaged ? .16 : 0)
                    }
                }
            }
        }
        Mode {
            extent: 36
            Layout.preferredWidth: 40
            text: Ui.prefs.muted ? "0%" : qsTr("%1%").arg(Math.round(Math.pow(Ui.prefs.volume, 1 / 2.2) * 100))
            label: Ui.t("Выключить или вернуть звук", "Toggle mute")
            paint: Ui.settingsHint
            onClicked: Player.setOption("muted", !Ui.prefs.muted)
        }
    }
}
