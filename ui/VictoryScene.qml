pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: scene
    objectName: "victoryScene"
    required property Window shell
    required property int material
    readonly property bool dire: Player.victory.team === "dire"
    readonly property bool scored: Player.victory.radiantScore >= 0 && Player.victory.direScore >= 0
    readonly property string phase: Player.victory.phase
    readonly property bool failed: phase === "login" || phase === "error"
    readonly property var stats: Player.victory.kda ? Player.victory.kda.split(" / ") : []
    readonly property real unit: Math.min(width / 940, height / 680, 1.65)
    readonly property color highlight: Ui.tint(Ui.ink, Ui.accent, .48)
    property real arrival: Ui.reduced ? 1 : 0
    property real hit: 0

    focus: true
    Keys.onEscapePressed: Player.victory.stop()
    Component.onCompleted: {
        forceActiveFocus()
        if (!Ui.reduced) reveal.start()
    }
    NumberAnimation {
        id: reveal
        target: scene; property: "arrival"; to: 1
        duration: 680; easing.type: Easing.OutCubic
    }
    NumberAnimation {
        id: releaseBeat
        target: scene; property: "hit"; to: 0
        duration: 430; easing.type: Easing.OutCubic
    }
    Connections {
        target: Player.victory
        function onBeat(strength) {
            if (Ui.reduced || !scene.visible) return
            releaseBeat.stop()
            scene.hit = Math.max(scene.hit, Math.min(1, strength * 1.5))
            releaseBeat.start()
        }
    }

    Loader {
        anchors.fill: parent
        active: Ui.clearGlass
        sourceComponent: GlassSurface {}
    }
    ThemeBackdrop {
        anchors.fill: parent
        visible: !Ui.clearGlass
        mode: scene.material > 1 ? "default" : Ui.prefs.theme.bgMode
        radius: Ui.radius
        startColor: Ui.windowColor(scene.material)
        endColor: Ui.prefs.theme.bgColor2
        angle: Ui.prefs.theme.bgAngle
        accent: Ui.accent
        glowStrength: (Ui.prefs.theme.bgGlow ?? 100) / 100
    }
    Rectangle {
        anchors.fill: parent
        radius: Ui.radius
        color: Ui.alpha("#08090e", Ui.translucentSettings ? .46 : .22)
    }

    Item {
        id: bar
        width: parent.width; height: 56
        DragHandler { target: null; onActiveChanged: if (active) scene.shell.startSystemMove() }
        LabelText {
            x: 25; anchors.verticalCenter: parent.verticalCenter
            text: "Dota 2"; size: 15; font.weight: Font.Bold
            color: Ui.settingsHint
        }
        Row {
            anchors.right: parent.right; anchors.rightMargin: 12
            anchors.verticalCenter: parent.verticalCenter
            Action { flatStyle: true; symbol: "topbar/window-minimize"; label: Ui.t("Свернуть","Minimize"); onClicked: scene.shell.showMinimized() }
            Action { flatStyle: true; symbol: "topbar/window-close"; label: Ui.close; onClicked: scene.shell.close() }
        }
    }

    // Paint each side once. Only the transform and opacity follow the beat.
    component Wave: Canvas {
        id: wave
        readonly property color tint: Ui.accent
        onTintChanged: requestPaint()
        height: 304 * scene.unit
        opacity: scene.arrival * (.8 + .2 * scene.hit)
        transform: Scale {
            origin.y: wave.height / 2
            yScale: .65 + .35 * scene.arrival + .22 * scene.hit
        }
        onPaint: {
            const c = getContext("2d")
            c.reset()
            const w = width, h = height
            const halo = c.createRadialGradient(0, h * .5, 0, 0, h * .5, h * .5)
            halo.addColorStop(0, Ui.alpha(tint, .26))
            halo.addColorStop(1, Ui.alpha(tint, 0))
            c.fillStyle = halo
            c.fillRect(0, 0, w, h)
            const line = c.createLinearGradient(0, 0, w, 0)
            line.addColorStop(0, tint)
            line.addColorStop(.42, Ui.tint(tint, "#ffffff", .72))
            line.addColorStop(.83, Ui.alpha(tint, .32))
            line.addColorStop(1, Ui.alpha(tint, 0))
            c.strokeStyle = line
            for (let i = 0; i < 36; ++i) {
                const f = i / 35
                c.globalAlpha = .1 + .38 * Math.pow(f, 5)
                c.beginPath()
                c.moveTo(0, h * (.16 + .53 * f))
                c.bezierCurveTo(w * .32, h * (.21 + .98 * f), w * .53, h * (1.03 - 1.04 * f), w, h * (.48 + .04 * f))
                c.stroke()
            }
        }
    }

    Item {
        id: result
        anchors.top: bar.bottom
        anchors.bottom: music.top
        width: parent.width
        readonly property real titleCenterY: height * (scene.stats.length ? .30 : .4)
        readonly property real waveWidth: Math.max(1, (width - title.implicitWidth) / 2 + 38 * scene.unit)
        Wave {
            anchors.left: parent.left; anchors.verticalCenter: title.verticalCenter
            width: result.waveWidth
        }
        Wave {
            anchors.right: parent.right; anchors.verticalCenter: title.verticalCenter
            width: result.waveWidth; rotation: 180
        }
        Text {
            id: title
            objectName: "victoryCrest"
            anchors.horizontalCenter: parent.horizontalCenter
            y: result.titleCenterY - height / 2 + (1 - scene.arrival) * 28
            text: Ui.t("Победа", "Victory")
            font {
                family: Ui.family; weight: Font.Black
                pixelSize: Math.round(116 * scene.unit)
                letterSpacing: -3 * scene.unit
            }
            color: Ui.ink
            opacity: scene.arrival
            scale: .86 + .14 * scene.arrival + .012 * scene.hit
        }
        Item {
            id: score
            width: parent.width
            y: result.titleCenterY + 106 * scene.unit - height / 2
            height: 48 * scene.unit
            opacity: Math.max(0, (scene.arrival - .3) / .7)
            component Team: Row {
                id: side
                required property bool dire
                readonly property bool won: scene.dire === dire
                spacing: 12 * scene.unit
                layoutDirection: dire ? Qt.LeftToRight : Qt.RightToLeft
                anchors.verticalCenter: parent.verticalCenter
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: side.dire ? Player.victory.direScore : Player.victory.radiantScore
                    color: side.won ? scene.highlight : Ui.muted
                    font { family: Ui.family; weight: Font.ExtraBold; pixelSize: Math.round(36 * scene.unit) }
                }
                Text {
                    anchors.verticalCenter: parent.verticalCenter
                    text: side.dire ? Ui.t("Силы тьмы", "Dire") : Ui.t("Силы света", "Radiant")
                    color: side.won ? Ui.ink : Ui.muted
                    font { family: Ui.family; weight: side.won ? Font.Bold : Font.Normal; pixelSize: Math.round(18 * scene.unit) }
                }
                Rectangle {
                    anchors.verticalCenter: parent.verticalCenter
                    visible: side.won
                    width: 7 * scene.unit; height: width; radius: width / 2
                    color: Ui.accent
                }
            }
            Team {
                visible: scene.scored; dire: false
                anchors.right: parent.horizontalCenter; anchors.rightMargin: 24 * scene.unit
            }
            Team {
                visible: scene.scored; dire: true
                anchors.left: parent.horizontalCenter; anchors.leftMargin: 24 * scene.unit
            }
            Text {
                anchors.centerIn: parent
                text: scene.scored ? "–" : scene.dire ? Ui.t("Силы тьмы", "Dire") : Ui.t("Силы света", "Radiant")
                font { family: Ui.family; weight: Font.Bold; pixelSize: Math.round(23 * scene.unit) }
                color: scene.scored ? Ui.subtle : scene.highlight
            }
        }
        Row {
            anchors.horizontalCenter: parent.horizontalCenter
            y: parent.height * .79 - height / 2 + 14 * (1 - opacity)
            opacity: Math.max(0, (scene.arrival - .56) / .44)
            Repeater {
                model: scene.stats.length
                delegate: Item {
                    id: stat
                    required property int index
                    width: 158 * scene.unit; height: 76 * scene.unit
                    Rectangle {
                        visible: stat.index > 0
                        anchors.verticalCenter: parent.verticalCenter
                        width: 1; height: parent.height * .52; color: Ui.hover
                    }
                    Column {
                        anchors.centerIn: parent
                        Text {
                            anchors.horizontalCenter: parent.horizontalCenter
                            text: scene.stats[stat.index]
                            font { family: Ui.family; pixelSize: Math.round(34 * scene.unit); weight: Font.Bold }
                            color: Ui.ink
                        }
                        Text {
                            anchors.horizontalCenter: parent.horizontalCenter
                            text: [Ui.t("Убийства","Kills"), Ui.t("Смерти","Deaths"), Ui.t("Помощь","Assists")][stat.index]
                            color: Ui.settingsHint
                            font { family: Ui.family; pixelSize: Math.round(15 * scene.unit) }
                        }
                    }
                }
            }
        }
    }

    Item {
        id: music
        anchors.bottom: parent.bottom
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(parent.width - 80, 890)
        height: Math.max(92, Math.min(132, scene.height * .15))
        Rectangle {
            width: parent.width; height: 3; color: Ui.hover; radius: 1.5
            Rectangle {
                height: 3; radius: 1.5; color: Ui.accent
                width: parent.width * (scene.phase === "playing" && Player.victory.duration > 0 ?
                                       Math.min(1, Player.victory.position / Player.victory.duration) : 0)
            }
        }
        Row {
            anchors.verticalCenter: parent.verticalCenter
            spacing: 3; height: 36
            Repeater {
                model: 5
                delegate: Rectangle {
                    required property int index
                    width: 4; radius: 2; color: scene.highlight
                    height: [10, 18, 12, 21, 9][index] + scene.hit * (6 + index % 3 * 5)
                    anchors.verticalCenter: parent.verticalCenter
                }
            }
        }
        Column {
            x: 50; anchors.verticalCenter: parent.verticalCenter
            spacing: 3; width: parent.width - stopButton.width - 70
            LabelText {
                width: parent.width
                text: scene.phase === "login" ? Ui.t("Войди в SoundCloud или выбери файл", "Sign in or choose a local file") :
                      scene.failed ? Ui.t("Не удалось включить музыку", "Could not play music") :
                      Ui.t("Все 5 в потоке × Go Mando", "Vse 5 v potoke × Go Mando")
                font.weight: Font.Bold; size: 15
            }
            LabelText {
                width: parent.width; size: 12; color: Ui.settingsHint
                text: scene.failed ? Ui.t("Настройки → Интеграции → Dota 2", "Settings → Integrations → Dota 2") :
                      scene.phase === "loading" ? Ui.t("Загрузка…","Loading…") :
                      Ui.t("Музыка победы", "Victory music") + "   ·   " + Ui.time(Player.victory.position) + " / " + Ui.time(Player.victory.duration)
            }
        }
        Action {
            id: stopButton
            objectName: "stopVictory"
            anchors.right: parent.right; anchors.verticalCenter: parent.verticalCenter
            extent: 42; width: Math.max(142, implicitWidth); rounding: Math.min(21, Ui.radius)
            textSize: 14; primary: true
            text: scene.failed ? Ui.close : Ui.t("Остановить","Stop")
            onClicked: Player.victory.stop()
        }
    }
}
