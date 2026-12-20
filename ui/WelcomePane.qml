import QtQuick
import SeWer

Item {
    id: root
    readonly property real artHeight: Math.min(290, height * 0.44)
    readonly property real centerY: Math.round((height - actions.height) / 2 - 26)
    opacity: 0
    Component.onCompleted: {
        if (Ui.reduced) opacity = 1
        else appear.start()
    }
    NumberAnimation {
        id: appear
        target: root; property: "opacity"; to: 1
        duration: 340; easing.type: Easing.OutCubic
    }

    // Draw the filaments only on resize or palette changes.
    Canvas {
        id: sky
        width: parent.width
        height: root.artHeight
        y: root.centerY - height / 2
        property color tint: Ui.tint("#ac91ff", Ui.accent, 0.25)
        onTintChanged: requestPaint()
        onPaint: {
            const c = getContext("2d")
            c.reset()
            const w = width, h = height, mid = w / 2
            const halo = c.createRadialGradient(mid, h/2, 0, mid, h/2, h/2)
            halo.addColorStop(0, "#88fff5ef")
            halo.addColorStop(0.26, Ui.alpha(tint, 0.36))
            halo.addColorStop(1, Ui.alpha(tint, 0))
            c.fillStyle = halo
            c.fillRect(0, 0, w, h)
            const ribbon = c.createLinearGradient(0, 0, w, 0)
            ribbon.addColorStop(0, "transparent")
            ribbon.addColorStop(0.18, "#ffae85")
            ribbon.addColorStop(0.5, "#fff6ee")
            ribbon.addColorStop(0.82, tint)
            ribbon.addColorStop(1, "transparent")
            c.strokeStyle = ribbon
            for (let i = 0; i < 38; ++i) {
                const f = i / 37
                c.globalAlpha = 0.09 + 0.32 * Math.pow(f, 4)
                c.beginPath()
                c.moveTo(0, h * (0.32 + f * 0.34))
                c.bezierCurveTo(w * 0.24, h * (1.35 - f), w * 0.27, h * (-0.46 + f), mid, h/2)
                c.bezierCurveTo(w * 0.73, h * (1.46 - f), w * 0.76, h * (-0.35 + f), w, h * (0.68 - f * 0.34))
                c.stroke()
            }
            c.fillStyle = "#fff"
            for (let j = 1; j <= 92; ++j) {
                const x = (j * 0.618034) % 1
                const y = (j * j * 0.1317) % 1
                c.globalAlpha = Math.sin(x*Math.PI) * Math.sin(y*Math.PI) * 0.75
                const d = 0.7 + j % 4 * 0.4
                c.fillRect(w*x, h*y, d, d)
            }
        }
    }
    BrandStar {
        anchors.centerIn: sky
        width: 144
        height: 144
        scale: Math.min(0.8, sky.height / 315)
        SequentialAnimation on rotation {
            running: root.visible && !Ui.reduced
            loops: Animation.Infinite
            NumberAnimation { from: -7; to: 7; duration: 3400; easing.type: Easing.InOutSine }
            NumberAnimation { from: 7; to: -7; duration: 3400; easing.type: Easing.InOutSine }
        }
    }
    Column {
        id: actions
        anchors.horizontalCenter: parent.horizontalCenter
        y: root.centerY + 52
        spacing: 10
        LabelText {
            anchors.horizontalCenter: parent.horizontalCenter
            text: "seWer"
            size: 52
            font.weight: Font.ExtraBold
            font.letterSpacing: -2
            color: "#ffffff"
        }
        LabelText {
            anchors.horizontalCenter: parent.horizontalCenter
            text: Ui.t("Слушай свои лайки и плейлисты или музыку с компьютера.",
                       "Listen to your likes and playlists or play music from your computer.")
            color: Ui.muted
            size: 14
            bottomPadding: 18
        }
        Action {
            objectName: "welcomeLogin"
            anchors.horizontalCenter: parent.horizontalCenter
            width: 310; extent: 50; rounding: 16
            surface: "#ff854b"
            paint: "#241109"
            textSize: 15
            text: Player.signingIn ? Ui.t("Вход в SoundCloud…", "Signing in…")
                                   : Ui.t("Войти в SoundCloud", "Sign in to SoundCloud")
            onClicked: Player.signInSoundCloud()
            Canvas {
                anchors.left: parent.left
                anchors.leftMargin: 20
                anchors.verticalCenter: parent.verticalCenter
                width: 28; height: 20
                onPaint: {
                    const c = getContext("2d")
                    c.fillStyle = "#241109"
                    for (let i = 0; i < 4; ++i)
                        c.fillRect(3*i, 11 - i*2, 2, 5 + i*2)
                    c.beginPath()
                    c.arc(17, 10, 7, Math.PI, 2*Math.PI)
                    c.arc(23, 12, 4, -Math.PI/2, Math.PI/2)
                    c.lineTo(12, 16)
                    c.fill()
                }
            }
        }
        Action {
            objectName: "welcomeFolder"
            anchors.horizontalCenter: parent.horizontalCenter
            width: 310; extent: 46; rounding: 16
            surface: "#13ffffff"
            textSize: 14
            text: Ui.t("Выбрать папку с музыкой", "Choose a music folder")
            onClicked: Ui.folderRequested()
            Glyph {
                anchors.left: parent.left
                anchors.leftMargin: 23
                anchors.verticalCenter: parent.verticalCenter
                width: 21; height: 21
                name: "topbar/source-folder"
                ink: Ui.ink
            }
        }
    }
}
