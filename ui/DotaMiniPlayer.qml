pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: hud
    objectName: "dotaMiniPlayer"
    implicitWidth: 322
    implicitHeight: 64
    property bool interactive: true
    property real expansion: interactive ? 1 : 0
    readonly property bool trackPaused: Ui.hasTrack && !Player.playing && !Player.resolving
    enabled: interactive
    property color tone: sleeve.ready && sleeve.artworkAccent.a > 0
                         ? Ui.tint(sleeve.artworkAccent, Ui.accent, .20) : Ui.accent
    Behavior on tone { ColorAnimation { duration: Ui.reduced ? 0 : 390; easing.type: Easing.OutCubic } }
    readonly property color accent: Ui.tint("#ffffff", tone, .42)
    readonly property color brightTone: Ui.tint("#ffffff", tone, .62)
    readonly property real controlsReveal: Math.max(0, (expansion - .55) / .45)
    property string shownKey: ""
    property real arrival: 1
    NumberAnimation {
        id: enterTrack
        target: hud; property: "arrival"
        from: 0; to: 1; duration: 330; easing.type: Easing.OutCubic
    }
    readonly property int volume: Ui.prefs.muted ? 0 : Math.round(100 * Math.pow(Ui.prefs.volume, 1 / 2.2))
    property real fraction: 0
    function adjustVolume(steps: int) {
        if (!interactive || !steps) return
        const v = Math.max(0, Math.min(100, volume + 4 * steps))
        Player.setOption("volume", Math.pow(v / 100, 2.2))
        if (Ui.prefs.muted) Player.setOption("muted", false)
        volumeHold.restart()
    }
    function updatePosition() {
        fraction = Player.duration > 0 ? Math.max(0, Math.min(1, Player.position / Player.duration)) : 0
    }
    onVisibleChanged: if (visible) updatePosition()
    Component.onCompleted: {
        shownKey = Player.currentKey
        updatePosition()
    }
    Timer {
        interval: 300; running: hud.visible && Player.playing; repeat: true
        onTriggered: hud.updatePosition()
    }
    Connections {
        target: Player
        function onTrackChanged() {
            hud.updatePosition()
            if (hud.shownKey === Player.currentKey) return
            hud.shownKey = Player.currentKey
            volumeHold.stop()
            if (hud.visible && !Ui.reduced && hud.shownKey) enterTrack.restart()
        }
        function onPlaybackChanged() { hud.updatePosition() }
    }
    Timer { id: volumeHold; interval: 1300 }
    Rectangle {
        id: surface
        width: 228 + 94 * hud.expansion; height: 64
        anchors.centerIn: parent
        scale: Math.min(hud.width / width, hud.height / height)
        radius: Math.max(14, Math.min(22, Ui.radius + 6))
        readonly property real backgroundAlpha: 1 - (Ui.prefs.dotaTransparency ?? 25) / 100
        color: Ui.alpha("#090a11", backgroundAlpha)
        gradient: Ui.prefs.dotaGradient ? coverGradient : null
        Gradient {
            id: coverGradient
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: Ui.alpha(Ui.tint("#090a11", hud.tone, .32), surface.backgroundAlpha) }
            GradientStop { position: .39; color: Ui.alpha(Ui.tint("#090a11", hud.tone, .07), surface.backgroundAlpha) }
            GradientStop { position: 1; color: Ui.alpha(Ui.tint("#080910", hud.tone, .12), surface.backgroundAlpha) }
        }
        border.color: Ui.alpha(hud.accent, .30 * backgroundAlpha)
        WheelHandler {
            target: null
            onWheel: wheel => {
                hud.adjustVolume(Math.sign(wheel.angleDelta.y))
                wheel.accepted = true
            }
        }
        Art {
            id: sleeve
            x: 8; y: 8; width: 48; height: 48
            url: Ui.hasTrack ? Player.track.coverUrl : ""
            pixels: 112; radius: surface.radius - 6
            tint: false
            scale: .86 + .14 * hud.arrival
            rotation: -5 * (1 - hud.arrival)
            opacity: .62 + .34 * hud.arrival
            Rectangle {
                anchors.fill: parent; radius: sleeve.radius
                color: "transparent"; border.color: "#29ffffff"
            }
        }
        Rectangle {
            x: 40; y: 40; width: 18; height: 18; radius: 9
            color: "#f20a0c12"; border.color: "#30ffffff"
            opacity: hud.trackPaused ? 1 - hud.controlsReveal : 0
            scale: .7 + .3 * opacity
            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 135 } }
            Row {
                anchors.centerIn: parent
                spacing: 2
                Repeater {
                    model: 2
                    Rectangle { width: 2; height: 8; radius: 1; color: "#ffffff" }
                }
            }
        }
        Item {
            id: titleViewport
            x: 66; y: 7; width: 149 - 34 * hud.expansion; height: 20
            opacity: .4 + .6 * hud.arrival
            transform: Translate { y: 5 * (1 - hud.arrival) }
            clip: true
            readonly property real overflow: Math.max(0, trackTitle.implicitWidth - width)
            readonly property bool scrolling: visible && !Ui.reduced && overflow > 0
            property real offset: 0
            Text {
                id: trackTitle
                x: -titleViewport.overflow * titleViewport.offset
                anchors.verticalCenter: parent.verticalCenter
                font { family: Ui.family; pixelSize: 14; weight: Font.ExtraBold }
                color: "#ffffff"; textFormat: Text.PlainText
                text: Ui.title
                onTextChanged: {
                    titleViewport.offset = 0
                    if (scrollTitle.running) scrollTitle.restart()
                }
            }
            SequentialAnimation {
                id: scrollTitle
                running: titleViewport.scrolling
                loops: Animation.Infinite
                PauseAnimation { duration: 1350 }
                NumberAnimation {
                    target: titleViewport; property: "offset"; from: 0; to: 1
                    duration: Math.max(900, (trackTitle.implicitWidth - 115) * 34)
                    easing.type: Easing.InOutSine
                }
                PauseAnimation { duration: 1050 }
                NumberAnimation {
                    target: titleViewport; property: "offset"; to: 0
                    duration: Math.max(650, (trackTitle.implicitWidth - 115) * 14)
                    easing.type: Easing.InOutCubic
                }
                onStopped: titleViewport.offset = 0
            }
        }
        Item {
            id: subtitle
            x: titleViewport.x; y: 26; width: titleViewport.width; height: 16
            property real volumeReveal: volumeHold.running ? 1 : 0
            Behavior on volumeReveal {
                NumberAnimation { duration: Ui.reduced ? 0 : 150; easing.type: Easing.OutCubic }
            }
            Text {
                width: parent.width; height: parent.height
                y: (1 - hud.arrival) * 7 - 4 * subtitle.volumeReveal
                opacity: (1 - subtitle.volumeReveal) * hud.arrival
                verticalAlignment: Text.AlignVCenter
                font { family: Ui.family; pixelSize: 12; weight: Font.DemiBold }
                color: "#d3d5de"
                elide: Text.ElideRight; textFormat: Text.PlainText
                text: Player.resolving ? Ui.t("Загрузка…", "Loading…") : Ui.hasTrack ? Ui.artist : "Dota 2"
            }
            Text {
                width: parent.width; height: parent.height
                y: 4 * (1 - subtitle.volumeReveal)
                opacity: subtitle.volumeReveal
                verticalAlignment: Text.AlignVCenter
                font { family: Ui.family; pixelSize: 12; weight: Font.Bold }
                color: hud.accent
                text: Ui.t("Громкость  ", "Volume  ") + hud.volume + "%"
            }
        }
        Rectangle {
            id: timeline
            x: titleViewport.x; y: 49
            width: titleViewport.width - meter.width - 8
            height: 3 + subtitle.volumeReveal; radius: 2; color: "#38ffffff"
            Rectangle {
                height: parent.height; radius: 2
                property real fillRatio: volumeHold.running ? hud.volume / 100 : hud.fraction
                width: parent.width * fillRatio
                gradient: Gradient {
                    orientation: Gradient.Horizontal
                    GradientStop { position: 0; color: hud.brightTone }
                    GradientStop { position: 1; color: hud.accent }
                }
                Behavior on fillRatio { NumberAnimation { duration: Ui.reduced ? 0 : 140; easing.type: Easing.OutQuad } }
            }
        }
        Row {
            id: meter
            anchors.left: timeline.right
            anchors.leftMargin: 8
            anchors.verticalCenter: timeline.verticalCenter
            height: 14; spacing: 2
            // Read the latest snapshot on the HUD's frame clock, including in the tray.
            FrameAnimation {
                running: meter.visible && Player.playing && !Ui.reduced
                onTriggered: {
                    const levels = Player.levels
                    const dt = Math.min(.05, frameTime)
                    for (let i = 0; i < bands.count; ++i) {
                        const bar = bands.itemAt(i)
                        if (!bar) continue
                        const goal = Math.sqrt(Math.min(1, Math.max(0, levels[i] || 0)))
                        const rate = goal > bar.level ? 22 : 7
                        bar.level += (goal - bar.level) * (1 - Math.exp(-rate * dt))
                    }
                }
            }
            Repeater {
                id: bands
                model: 5
                Rectangle {
                    required property int index
                    property real level: 0
                    y: (meter.height - height) / 2
                    antialiasing: true
                    width: 3; radius: 1.5
                    color: Ui.tint(hud.brightTone, "#ffffff", .48 - Math.abs(index - 2) * .19)
                    height: !Player.playing ? 3 : Ui.reduced ? [6, 12, 9, 14, 7][index]
                            : 3 + 11 * level
                    Behavior on height {
                        enabled: !Player.playing && !Ui.reduced
                        NumberAnimation { duration: 180; easing.type: Easing.OutCubic }
                    }
                }
            }
        }
        Row {
            opacity: hud.controlsReveal
            visible: opacity > 0
            enabled: hud.interactive && opacity > .5
            x: 184 + 8 * (1 - opacity); height: 44
            anchors.verticalCenter: parent.verticalCenter
            transformOrigin: Item.Left
            scale: .70 + .30 * opacity
            Action {
                objectName: "hudPrevious"
                anchors.verticalCenter: parent.verticalCenter
                symbol: "player/previous"; label: Ui.previous
                extent: 42; iconSize: 20; flatStyle: true; rounding: 21
                paint: hud.accent
                enabled: !Player.room.guest
                onClicked: Player.previous()
            }
            Action {
                id: playButton
                objectName: "hudToggle"
                anchors.verticalCenter: parent.verticalCenter
                extent: 40; rounding: 20
                symbol: Player.playing || Player.resolving ? "pause" : "play"
                paint: "#11141a"; iconSize: 18
                scale: Ui.reduced ? 1 : down ? .92 : hovered ? 1.06 : 1
                Behavior on scale { NumberAnimation { duration: 145; easing.type: Easing.OutCubic } }
                background: Rectangle {
                    radius: width / 2
                    gradient: Gradient {
                        GradientStop { position: 0; color: Ui.tint(hud.accent, "#ffffff", .72) }
                        GradientStop { position: 1; color: hud.accent }
                    }
                    border.color: "#7affffff"
                    opacity: playButton.down ? .80 : .97
                }
                label: Ui.play; enabled: !Player.room.guest
                onClicked: Player.toggle()
            }
            Action {
                objectName: "hudNext"
                anchors.verticalCenter: parent.verticalCenter
                symbol: "player/next"; label: Ui.next
                extent: 42; iconSize: 20; flatStyle: true; rounding: 21
                paint: hud.accent
                enabled: !Player.room.guest
                onClicked: Player.next()
            }
        }
    }
}
