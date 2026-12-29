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
    component Skip: Action {
        anchors.verticalCenter: parent.verticalCenter
        extent: 48
        iconSize: 32
        rounding: extent / 2
        flatStyle: true
        enabled: !Player.room.guest
        paint: hovered || visualFocus ? Ui.glassReflection : Ui.glassLight
    }
    Row {
        anchors.horizontalCenter: parent.horizontalCenter
        y: (1 - root.stacked) * (root.height - height) / 2
        spacing: 7
        Skip {
            symbol: "player/previous"
            label: Ui.previous
            keyText: "Ctrl+←"
            onClicked: Player.previous()
        }
        Action {
            id: play
            objectName: "playPause"
            extent: root.buttonSize
            iconSize: root.buttonSize * 0.52
            rounding: width / 2
            primary: true
            paint: Ui.tint(Ui.monochrome ? "#101010" : "#10101b", Ui.accent, .11)
            scale: Ui.reduced ? 1 : down ? .95 : hovered ? 1.035 : 1
            Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : play.down ? 85 : 165; easing.type: Easing.OutCubic } }
            background: Item {
                ThemeBackdrop {
                    visible: Ui.prefs.ambientGlow && (Ui.prefs.accentMode !== "off" || Ui.clearGlass)
                    anchors.centerIn: parent
                    width: parent.width * 2.45
                    height: width
                    mode: "glow"
                    startColor: "transparent"
                    accent: Ui.glassLight
                    opacity: play.hovered ? 1 : .72
                    Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 160 } }
                }
                Rectangle {
                    anchors.fill: parent
                    anchors.margins: -4
                    radius: width / 2
                    color: Ui.alpha(Ui.glassLight, play.hovered ? .16 : .085)
                    border.color: play.visualFocus ? Ui.glassReflection : Ui.glassEdge
                    border.width: play.visualFocus ? 2 : 1
                }
                Rectangle {
                    anchors.fill: parent
                    radius: width / 2
                    border.color: Ui.alpha(Ui.glassReflection, .55)
                    gradient: Gradient {
                        GradientStop { position: 0; color: Ui.tint(Ui.glassLight, Ui.monochrome ? "white" : "#fffaff", .62) }
                        GradientStop { position: .48; color: Ui.glassLight }
                        GradientStop { position: 1; color: Ui.tint(Ui.glassReflection, Ui.glassLight, .38) }
                    }
                }
            }
            contentItem: Item {
                Canvas {
                    anchors.centerIn: parent
                    width: play.iconSize
                    height: width
                    visible: !Player.resolving
                    readonly property color ink: play.paint
                    onInkChanged: requestPaint()
                    property real blend: Player.playing ? 1 : 0
                    Behavior on blend { NumberAnimation { duration: Ui.reduced ? 0 : 260; easing.type: Easing.InOutCubic } }
                    onBlendChanged: requestPaint()
                    onVisibleChanged: if (visible) requestPaint()
                    rotation: -8 * Math.sin(Math.PI * blend)
                    onPaint: {
                        const c = getContext("2d"), t = blend
                        c.reset()
                        c.scale(width / 36, height / 36)
                        c.fillStyle = c.strokeStyle = ink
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
            hint: label
            keyText: Ui.t("Пробел", "Space")
            onClicked: Player.toggle()
        }
        Skip {
            symbol: "player/next"
            label: Ui.next
            keyText: "Ctrl+→"
            onClicked: Player.next()
        }
    }
    Row {
        anchors.left: parent.left
        anchors.leftMargin: 4
        y: (1 + root.stacked) * (root.height - height) / 2
        spacing: 1
        Mode { symbol: Player.liked ? "heart1" : "heart0"; label: Ui.like; enabled: Ui.hasTrack; selected: Player.liked; onClicked: Player.toggleLike() }
        Mode { symbol: "player/shuffle"; label: selected ? Ui.t("Выключить перемешивание", "Turn shuffle off") : Ui.t("Перемешать", "Shuffle"); selected: Ui.prefs.shuffle; onClicked: Player.setOption("shuffle", !selected) }
        Mode {
            symbol: Ui.prefs.repeat === 2 ? "player/repeat-one" : "player/repeat"
            label: Ui.prefs.repeat === 2 ? Ui.t("Выключить повтор", "Turn repeat off") :
                   selected ? Ui.t("Повторять трек", "Repeat track") : Ui.t("Повторять очередь", "Repeat queue")
            selected: Ui.prefs.repeat !== 0
            onClicked: Player.setOption("repeat", (Ui.prefs.repeat + 1) % 3)
        }
        Mode {
            objectName: "toggleLyrics"
            symbol: "player/lyrics"
            label: Ui.lyrics
            keyText: Ui.placement("lyrics") === "sidebar" ? "Ctrl+T" : ""
            selected: Ui.showLyrics
            onClicked: Ui.togglePanel("lyrics")
        }
    }
    component Mode: Action {
        flatStyle: true
        rounding: Math.min(10, Ui.radius)
        id: mode
        iconSize: 23
        paint: selected || hovered || visualFocus ? Ui.glassReflection : Ui.tint(Ui.ink, Ui.glassLight, .38)
        background: Rectangle {
            radius: mode.rounding
            color: Ui.alpha(Ui.glassLight, mode.down ? .18 : mode.hovered ? .12 : mode.selected ? .075 : 0)
            border.color: mode.visualFocus ? Ui.glassReflection : "transparent"
            Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 115 } }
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
                color: Ui.glassReflection
                Rectangle {
                    anchors.centerIn: parent
                    width: parent.width * 1.3
                    height: 7 + 18 * indicator.pulse
                    radius: height / 2
                    color: Ui.alpha(Ui.glassLight, .17 + indicator.pulse * 1.25)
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
            Layout.preferredWidth: Math.max(42, Math.min(104, root.width * .135, root.width - 292,
                root.stacked > .7 ? 104 : (root.width - root.buttonSize) / 2 - 174))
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
                color: Ui.alpha(Ui.glassLight, .20)
                Rectangle {
                    width: parent.width * volume.visualPosition
                    height: parent.height; radius: parent.radius
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0; color: Ui.tint(Ui.accent, Ui.glassLight, .44) }
                        GradientStop { position: 1; color: Ui.tint(Ui.endAccent, Ui.glassReflection, .65) }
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
                    color: Ui.glassReflection
                    Rectangle {
                        anchors.fill: parent; anchors.margins: -4
                        radius: height / 2
                        color: Ui.alpha(Ui.glassLight, volume.engaged ? .22 : .07)
                    }
                }
            }
        }
        Mode {
            id: mute
            objectName: "toggleMute"
            extent: 36
            Layout.preferredWidth: 62
            readonly property int level: Ui.prefs.muted ? 0 : Math.round(Math.pow(Ui.prefs.volume, 1 / 2.2) * 100)
            Accessible.description: qsTr("%1%").arg(level)
            contentItem: Item {
                Canvas {
                    anchors.verticalCenter: parent.verticalCenter
                    x: 4
                    width: 18; height: 18
                    readonly property color ink: mute.paint
                    readonly property int waves: Ui.prefs.muted ? -1 : mute.level === 0 ? 0 : mute.level < 50 ? 1 : 2
                    onWavesChanged: requestPaint()
                    onInkChanged: requestPaint()
                    onPaint: {
                        const c = getContext("2d")
                        c.clearRect(0, 0, width, height)
                        c.fillStyle = ink
                        c.strokeStyle = ink
                        c.lineWidth = 1.6
                        c.lineJoin = "round"
                        c.lineCap = "round"
                        c.beginPath()
                        c.moveTo(2, 7)
                        c.lineTo(5, 7)
                        c.lineTo(9, 3.5)
                        c.lineTo(9, 14.5)
                        c.lineTo(5, 11)
                        c.lineTo(2, 11)
                        c.closePath()
                        c.fill()
                        c.stroke()
                        if (waves < 0) {
                            c.beginPath()
                            c.moveTo(12, 7); c.lineTo(16, 11)
                            c.moveTo(16, 7); c.lineTo(12, 11)
                            c.stroke()
                        }
                        for (let i = 0; i < waves; ++i) {
                            c.beginPath()
                            c.arc(8, 9, 5 + 3 * i, -.69, .69)
                            c.stroke()
                        }
                    }
                    Accessible.ignored: true
                }
                LabelText {
                    anchors.verticalCenter: parent.verticalCenter
                    x: 24
                    width: parent.width - x
                    horizontalAlignment: Text.AlignHCenter
                    text: qsTr("%1%").arg(mute.level)
                    color: mute.paint
                    size: 12
                    font.weight: Font.DemiBold
                    fontSizeMode: Text.HorizontalFit
                    minimumPixelSize: 10
                }
            }
            WheelHandler {
                onWheel: event => {
                    volume.setLevel(volume.value + event.angleDelta.y / 4000)
                    event.accepted = true
                }
            }
            label: Ui.prefs.muted ? Ui.t("Включить звук", "Unmute") : Ui.t("Выключить звук", "Mute")
            hint: label
            keyText: Ui.shortcuts.mute[0]
            paint: Ui.prefs.muted ? Ui.settingsHint : Ui.glassLight
            onClicked: Player.setOption("muted", !Ui.prefs.muted)
        }
    }
}
