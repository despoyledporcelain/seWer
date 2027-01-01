pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

Item {
    id: root
    readonly property bool narrow: width < (Ui.classic ? 510 : 554)
    function sizeAt(w: real): real { return Math.max(52, Math.min(68, w * 0.12)) }
    function stackAt(w: real): real { return Math.max(0, Math.min(1, (548 - w) / 38)) }
    function heightAt(w: real): real {
        const size = sizeAt(w), stack = stackAt(w)
        return (size + 54) * stack + (1 - stack) * Math.max(size, Ui.classic ? 80 : 0)
    }
    readonly property real buttonSize: sizeAt(width)
    readonly property real stacked: stackAt(width)
    implicitHeight: heightAt(width)
    component GlassGlyph: Glyph {
        id: glyph
        required property Action button
        transport: true
        highlighted: button.selected
        primaryIcon: button.primary
        width: button.iconSize
        height: width
        name: button.symbol
        ink: button.paint
        progress: button.motion
        pressure: button.pressure
        Accessible.ignored: true

        HoverHandler {
            id: cursor
            parent: glyph.button
            blocking: false
            enabled: glyph.glass && !Ui.reduced && !Player.background
        }
        lightPosition: cursor.hovered
            ? Qt.vector2d(cursor.point.position.x / button.width - .5,
                          cursor.point.position.y / button.height - .5)
            : Qt.vector2d(0, 0)
    }
    component TransportButton: Action {
        id: control
        flatStyle: true
        paint: selected || hovered || visualFocus ? Ui.glassReflection : Ui.glassLight
        background: Rectangle {
            radius: control.rounding
            color: "transparent"
            border.color: control.visualFocus ? Ui.glassReflection : "transparent"
        }
        contentItem: Item {
            GlassGlyph { anchors.centerIn: parent; button: control }
        }
    }
    component Skip: TransportButton {
        anchors.verticalCenter: parent.verticalCenter
        extent: 48
        iconSize: 43
        rounding: extent / 2
        enabled: !Player.room.guest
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
        TransportButton {
            id: play
            objectName: "playPause"
            extent: root.buttonSize
            iconSize: Math.round(root.buttonSize * .97)
            rounding: 12
            primary: true
            symbol: "player/toggle"
            contentItem: Item {
                ThemeBackdrop {
                    anchors.centerIn: parent
                    visible: Ui.prefs.ambientGlow && (Ui.prefs.accentMode !== "off" || Ui.clearGlass)
                    width: parent.width * 1.85
                    height: width
                    mode: "glow"
                    startColor: "transparent"
                    accent: Ui.glassLight
                    opacity: .38 + .24 * play.motion
                }
                GlassGlyph {
                    anchors.centerIn: parent
                    button: play
                    visible: !Player.resolving
                    blend: Player.playing ? 1 : 0
                    Behavior on blend { NumberAnimation { duration: Ui.reduced ? 0 : 260; easing.type: Easing.InOutCubic } }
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
        Mode {
            symbol: "player/shuffle"
            indicatorWidth: 16
            label: selected ? Ui.t("Выключить перемешивание", "Turn shuffle off") : Ui.t("Перемешать", "Shuffle")
            selected: Ui.prefs.shuffle
            onClicked: Player.setOption("shuffle", !selected)
        }
        Mode {
            symbol: Ui.prefs.repeat === 2 ? "player/repeat-one" : "player/repeat"
            indicatorWidth: 16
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
    component Mode: TransportButton {
        id: mode
        property int indicatorWidth: 11
        rounding: Math.min(10, Ui.radius)
        iconSize: 30
        background: Item {
            Rectangle {
                anchors.fill: parent
                radius: mode.rounding
                color: "transparent"
                border.color: mode.visualFocus ? Ui.glassReflection : "transparent"
            }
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
                anchors.horizontalCenter: parent.horizontalCenter
                width: mode.indicatorWidth * reveal
                opacity: Math.min(1, reveal * 1.5)
                height: 2.5; radius: 1.25
                color: Ui.tint(Ui.glassReflection, "white", .38)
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
            Accessible.description: qsTr("%1%").arg(mute.level)
            ButtonMotion {
                id: volumeMotion
                enabled: !Player.background
                over: volume.engaged
                held: volume.pressed
            }
            HoverHandler {
                id: volumePointer
                blocking: false
                enabled: !Ui.reduced && !Player.background
            }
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
                height: 10
                radius: height / 2
                color: Ui.alpha(Ui.tint(Ui.monochrome ? "#090909" : "#09090c", Ui.glassLight, .12), .56)
                border.color: volume.visualFocus ? Ui.ink : Ui.alpha(Ui.glassLight, volume.engaged ? .48 : .26)
                // The colour moves under a continuous glass surface.
                Rectangle {
                    x: volume.mirrored ? parent.width - 1 - width : 1
                    y: 1
                    width: Math.max(0, parent.width - 2) * volume.position
                    height: parent.height - 2
                    radius: height / 2
                    opacity: .8 + .16 * volumeMotion.motion
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0; color: Ui.tint(Ui.accent, Ui.glassLight, .44) }
                        GradientStop { position: 1; color: Ui.tint(Ui.endAccent, Ui.glassReflection, .65) }
                    }
                }
                Rectangle {
                    anchors.fill: parent
                    anchors.margins: 1
                    radius: height / 2
                    gradient: Gradient {
                        GradientStop { position: 0; color: Ui.alpha(Ui.ink, .50) }
                        GradientStop { position: .27; color: Ui.alpha(Ui.glassLight, .14) }
                        GradientStop { position: .48; color: Ui.alpha(Ui.glassLight, .05) }
                        GradientStop { position: .56; color: Ui.alpha(Ui.monochrome ? "#090909" : "#09090c", .14) }
                        GradientStop { position: 1; color: Ui.alpha(Ui.glassReflection, .34) }
                    }
                }
            }
            handle: Item {
                // Only the lens changes shape. Slider travel stays the same during a drag.
                width: 10; height: 22
                x: volume.visualPosition * (volume.availableWidth - width)
                y: (volume.height - height) / 2
                Item {
                    id: lens
                    anchors.centerIn: parent
                    width: 22; height: 22
                    transform: Scale {
                        origin.x: lens.width / 2
                        origin.y: lens.height / 2
                        xScale: 1 + .09 * volumeMotion.motion + .14 * volumeMotion.pressure
                        yScale: 1 + .09 * volumeMotion.motion - .09 * volumeMotion.pressure
                    }
                    Rectangle {
                        anchors.centerIn: parent
                        anchors.verticalCenterOffset: 1
                        width: 18; height: 18
                        radius: height / 2
                        color: Ui.alpha(Ui.monochrome ? "#080808" : "#08080c", .34)
                    }
                    GlassSymbol {
                        anchors.fill: parent
                        transport: true
                        ink: Ui.glassLight
                        progress: volumeMotion.motion
                        pressure: volumeMotion.pressure
                        lightPosition: volumePointer.hovered
                            ? Qt.vector2d(volumePointer.point.position.x / Math.max(1, volume.width) - .5,
                                          volumePointer.point.position.y / Math.max(1, volume.height) - .5)
                            : Qt.vector2d(0, 0)
                        Rectangle {
                            anchors.centerIn: parent
                            width: 16; height: 16
                            radius: width / 2
                            border.color: Ui.alpha(Ui.ink, .92)
                            gradient: Gradient {
                                GradientStop { position: 0; color: Ui.ink }
                                GradientStop { position: .38; color: Ui.alpha(Ui.glassLight, .87) }
                                GradientStop { position: .66; color: Ui.alpha(Ui.glassReflection, .44) }
                                GradientStop { position: 1; color: Ui.glassLight }
                            }
                        }
                    }
                    Rectangle {
                        x: 6 + 3 * volume.visualPosition
                        y: 5.5
                        width: 5; height: 2
                        radius: 1
                        rotation: -24 + 18 * volume.visualPosition
                        color: Ui.alpha("white", .84)
                    }
                }
            }
        }
        Mode {
            id: mute
            objectName: "toggleMute"
            extent: 36
            iconSize: 22
            symbol: "player/volume"
            Layout.preferredWidth: 62
            readonly property int level: Ui.prefs.muted ? 0 : Math.round(Math.pow(Ui.prefs.volume, 1 / 2.2) * 100)
            Accessible.description: qsTr("%1%").arg(level)
            contentItem: Item {
                GlassGlyph {
                    anchors.verticalCenter: parent.verticalCenter
                    x: 2
                    button: mute
                    waves: Ui.prefs.muted ? -1 : mute.level === 0 ? 0 : mute.level < 50 ? 1 : 2
                }
                LabelText {
                    anchors.verticalCenter: parent.verticalCenter
                    x: 24
                    width: parent.width - x
                    horizontalAlignment: Text.AlignHCenter
                    text: qsTr("%1%").arg(mute.level)
                    color: mute.paint
                    size: 12
                    font.weight: Font.Medium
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
