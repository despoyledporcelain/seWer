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

    WelcomeSky {
        id: sky
        width: parent.width
        height: root.artHeight
        y: root.centerY - height / 2
    }
    BrandStar {
        anchors.centerIn: sky
        width: 144
        height: 144
        scale: Math.min(0.8, sky.height / 315)
        SequentialAnimation on rotation {
            running: root.visible && !Ui.reduced && !Player.background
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
            id: loginButton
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
                scale: 1 - .13 * loginButton.pressure
                Repeater {
                    model: 4
                    Rectangle {
                        required property int index
                        readonly property real wave: Math.max(0, Math.min(1, (loginButton.motion - .14 * index) * 1.8))
                        x: 3 * index
                        width: 2
                        height: 5 + index * 2 + 5 * Math.sin(Math.PI * wave)
                        y: 16 - height
                        color: loginButton.paint
                    }
                }
                onPaint: {
                    const c = getContext("2d")
                    c.fillStyle = "#241109"
                    c.beginPath()
                    c.arc(17, 10, 7, Math.PI, 2*Math.PI)
                    c.arc(23, 12, 4, -Math.PI/2, Math.PI/2)
                    c.lineTo(12, 16)
                    c.fill()
                }
            }
        }
        Action {
            id: folderLink
            objectName: "welcomeFolder"
            anchors.horizontalCenter: parent.horizontalCenter
            width: 310; extent: 46; rounding: 16
            surface: "#13ffffff"
            textSize: 14
            text: Ui.t("Выбрать папку с музыкой", "Choose a music folder")
            onClicked: Ui.folderRequested()
            Glyph {
                progress: folderLink.motion
                pressure: folderLink.pressure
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
