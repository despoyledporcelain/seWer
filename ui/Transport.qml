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
    Rectangle {
        readonly property real goal: modes.x + 19 + 39 * modes.slot
        property real leading: goal
        property real trailing: goal
        readonly property real stretch: Math.min(42, Math.abs(leading - trailing))
        x: (leading + trailing - width) / 2
        y: modes.y + (modes.height - height) / 2
        width: 34 + stretch
        height: 34 - stretch * 0.13
        radius: height / 2
        color: Ui.alpha(Ui.bright, 0.10)
        opacity: pointer.hovered ? 1 : 0
        Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 160 } }
        Behavior on leading { NumberAnimation { duration: Ui.reduced ? 0 : 160; easing.type: Easing.OutCubic } }
        Behavior on trailing {
            NumberAnimation { duration: Ui.reduced ? 0 : 340; easing.type: Easing.OutBack; easing.overshoot: 0.72 }
        }
    }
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
            scale: Ui.reduced ? 1 : down ? 0.93 : hovered ? 1.045 : 1
            Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : 160; easing.type: Easing.OutCubic } }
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
                    property real phase: 0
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
        id: modes
        HoverHandler { id: pointer; blocking: false }
        readonly property int slot: Math.max(0, Math.min(3, Math.floor(pointer.point.position.x / 39)))
        property real cursorX: pointer.hovered ? pointer.point.position.x : width / 2
        property real hoverAmount: pointer.hovered && !Ui.reduced ? 1 : 0
        Behavior on cursorX { NumberAnimation { duration: 110; easing.type: Easing.OutCubic } }
        Behavior on hoverAmount { NumberAnimation { duration: 200; easing.type: Easing.OutCubic } }
        anchors.left: parent.left
        anchors.leftMargin: 4
        y: (1 + root.stacked) * (root.height - height) / 2
        spacing: 1
        TabMode { symbol: Player.liked ? "heart1" : "heart0"; label: Ui.like; enabled: Ui.hasTrack; selected: Player.liked; onClicked: Player.toggleLike() }
        TabMode { symbol: "player/shuffle"; label: Ui.t("Перемешать", "Shuffle"); selected: Ui.prefs.shuffle; onClicked: Player.setOption("shuffle", !selected) }
        TabMode {
            symbol: Ui.prefs.repeat === 2 ? "player/repeat-one" : "player/repeat"
            label: Ui.t("Повтор", "Repeat")
            selected: Ui.prefs.repeat !== 0
            onClicked: Player.setOption("repeat", (Ui.prefs.repeat + 1) % 3)
        }
        TabMode { objectName: "toggleLyrics"; symbol: "player/lyrics"; label: Ui.lyrics; selected: Ui.showLyrics; onClicked: Ui.togglePanel("lyrics") }
    }
    component TabMode: Mode {
        id: tab
        scale: 1
        readonly property real dx: modes.cursorX - x - width / 2
        readonly property real proximity: modes.hoverAmount * Math.exp(-dx * dx / 1250)
        property real emphasis: selected ? 1 : 0
        Behavior on emphasis { NumberAnimation { duration: Ui.reduced ? 0 : 340; easing.type: Easing.OutCubic } }
        readonly property real pulse: 4 * emphasis * (1 - emphasis)
        contentItem: Item {
            Glyph {
                width: tab.iconSize; height: width
                name: tab.symbol
                ink: tab.paint
                progress: tab.motion
                x: (parent.width - width) / 2 + tab.dx * tab.proximity * 0.17
                y: (parent.height - height) / 2 - 2 * tab.emphasis - 3 * tab.pulse - 3.5 * tab.proximity
                rotation: tab.dx * tab.proximity * 0.24
                scale: tab.down && !Ui.reduced ? 0.94 : 1 + 0.12 * tab.pulse + 0.18 * tab.proximity
            }
        }
    }
    component Mode: Action {
        flatStyle: true
        rounding: Math.min(19, Ui.radius)
        id: mode
        paint: selected ? Ui.tint(Ui.bright, Ui.ink, .25) : Ui.ink
        background: Rectangle {
            radius: height / 2
            color: Ui.alpha(Ui.bright, mode.visualFocus ? .18 : mode.down ? .1 : 0)
            Rectangle {
                anchors.bottom: parent.bottom
                anchors.bottomMargin: 2
                anchors.horizontalCenter: parent.horizontalCenter
                width: mode.selected ? 14 : 0
                height: 3; radius: 1.5
                color: Ui.bright
                Behavior on width { NumberAnimation { duration: Ui.reduced ? 0 : 240; easing.type: Easing.OutBack } }
                Rectangle { anchors.centerIn: parent; width: parent.width * 1.3; height: 7; radius: 4; color: Ui.alpha(Ui.bright, .17) }
            }
        }
        scale: Ui.reduced ? 1 : down ? 0.94 : hovered ? 1.04 : 1
        Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : 160; easing.type: Easing.OutCubic } }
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
            property real liquid: engaged ? 1 : 0
            property real tail: visualPosition
            Behavior on liquid { NumberAnimation { duration: Ui.reduced ? 0 : 180; easing.type: Easing.OutCubic } }
            Behavior on tail { NumberAnimation { duration: Ui.reduced ? 0 : 135; easing.type: Easing.OutCubic } }
            value: Ui.prefs.muted ? 0 : Math.pow(Ui.prefs.volume, 1 / 2.2)
            stepSize: .01
            snapMode: Rail.NoSnap
            function setLevel(level: real) {
                if (Ui.prefs.muted) Player.setOption("muted", false)
                Player.setOption("volume", Math.pow(Math.max(0, Math.min(1, level)), 2.2))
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
                height: 6 + 5 * volume.liquid
                radius: height / 2
                color: Ui.alpha(Ui.ink, .18)
                Rectangle {
                    width: parent.width * volume.tail
                    height: parent.height; radius: parent.radius
                    color: Ui.alpha(Ui.bright, .42)
                }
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
                    width: 10 + 5 * volume.liquid + Math.min(8, Math.abs(volume.visualPosition - volume.tail) * 55)
                    height: 10 + 5 * volume.liquid
                    radius: height / 2
                    color: Ui.ink
                    Rectangle {
                        anchors.fill: parent; anchors.margins: -4
                        radius: height / 2
                        color: Ui.alpha(Ui.bright, .16 * volume.liquid)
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
