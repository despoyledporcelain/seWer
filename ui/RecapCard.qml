pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Rectangle {
    id: card
    required property var snapshot
    required property int theme
    readonly property color accent: ["#cec0ff", "#ffcb98", "#88f1d4"][theme]
    readonly property color glow: ["#634dbe", "#a83751", "#007977"][theme]
    readonly property color base: ["#141228", "#241021", "#071d26"][theme]
    readonly property color muted: Ui.tint("#ffffff", base, 0.30)
    readonly property bool solo: snapshot.tracks.length === 1
    width: 540
    height: 675
    color: base
    clip: true

    component Type: Text {
        color: "white"
        font.family: "Nunito"
        font.pixelSize: 16
        font.weight: Font.DemiBold
        renderType: Text.QtRendering
        textFormat: Text.PlainText
        elide: Text.ElideRight
    }

    Canvas {
        id: sky
        width: card.width * 2
        height: card.height * 2
        transformOrigin: Item.TopLeft
        scale: 0.5
        onAvailableChanged: if (available) requestPaint()
        Connections {
            target: card
            function onThemeChanged() { sky.requestPaint() }
        }
        onPaint: {
            const c = getContext("2d")
            c.reset()
            c.scale(2, 2)
            function light(x, y, radius, color) {
                const gradient = c.createRadialGradient(x, y, 0, x, y, radius)
                gradient.addColorStop(0, color)
                gradient.addColorStop(1, Qt.rgba(color.r, color.g, color.b, 0))
                c.fillStyle = gradient
                c.fillRect(0, 0, 540, 675)
            }
            function star(x, y, size) {
                c.save()
                c.translate(x, y)
                c.rotate(0.13)
                c.beginPath()
                c.moveTo(0, -size)
                for (let i = 0; i < 4; ++i) {
                    c.bezierCurveTo(size * 0.11, -size * 0.24, size * 0.24, -size * 0.11, size, 0)
                    c.rotate(Math.PI / 2)
                }
                c.closePath()
                c.fillStyle = "white"
                c.fill()
                c.restore()
            }
            light(426, 69, 295, card.glow)
            c.globalAlpha = 0.35
            light(95, 750, 250, card.glow)
            c.globalAlpha = 1
            for (let i = 0; i < 30; ++i) {
                c.strokeStyle = Qt.rgba(card.accent.r, card.accent.g, card.accent.b, 0.12 + i * 0.012)
                c.lineWidth = 0.85
                c.beginPath()
                c.moveTo(260 + i * 5, -12)
                c.bezierCurveTo(348 + i * 2, 22, 400 - i * 2, 232 - i * 5, 550, 108 + i * 3)
                c.stroke()
            }
            star(434, 87, 39)
            star(485, 48, 10)
            star(367, 50, 5)
            star(472, 140, 6)
        }
    }

    Type { x: 34; y: 29; text: card.snapshot.date; font.pixelSize: 19; color: card.accent }
    Type {
        x: 32; y: 55
        text: Ui.t("Мои итоги", "My recap")
        font.family: "Nunito Black"
        font.weight: Font.Black
        font.pixelSize: 51
        font.letterSpacing: -1.6
    }
    Row {
        x: 34; y: 153
        Repeater {
            model: [card.snapshot.plays, card.snapshot.trackCount, card.snapshot.artistCount]
            delegate: Column {
                required property int index
                required property int modelData
                width: index === 0 ? 185 : index === 1 ? 161 : 126
                spacing: -3
                Type { text: parent.modelData; font.pixelSize: 39; font.weight: Font.ExtraBold }
                Type {
                    color: card.muted
                    text: [Ui.t("Прослушивания", "Plays"), Ui.t("Разные треки", "Unique tracks"),
                           Ui.t("Артисты", "Artists")][parent.index]
                }
            }
        }
    }
    Rectangle { x: 34; y: 245; width: 472; height: 1; color: "#34ffffff" }
    Type {
        x: 34; y: 262
        text: card.solo ? Ui.t("На повторе", "On repeat") : Ui.t("Топ треков", "Top tracks")
        visible: !card.solo || card.snapshot.plays > 1
        font.pixelSize: 23
        font.weight: Font.Bold
    }
    Column {
        x: 34; y: 425 - height / 2
        visible: card.solo
        spacing: 6
        Type {
            width: 472
            text: card.snapshot.tracks[0].title
            font.pixelSize: 41
            font.weight: Font.ExtraBold
            wrapMode: Text.Wrap
            maximumLineCount: 3
        }
        Type {
            width: 472
            color: card.accent
            text: card.snapshot.tracks[0].artist || Ui.t("Неизвестный артист", "Unknown artist")
            font.pixelSize: 26
        }
    }
    Column {
        visible: !card.solo
        x: 34; y: 306
        Repeater {
            model: card.snapshot.tracks
            delegate: Item {
                id: song
                required property int index
                required property var modelData
                width: 472
                height: Math.round(295 / card.snapshot.tracks.length)
                Type { y: 6; text: "0" + (song.index + 1); color: card.accent; font.pixelSize: 21 }
                Type {
                    x: 46; width: 352
                    text: song.modelData.title
                    font.pixelSize: card.snapshot.tracks.length < 5 ? 23 : 19
                    font.weight: Font.Bold
                }
                Type {
                    x: 46; y: card.snapshot.tracks.length < 5 ? 30 : 24; width: 352
                    color: card.muted
                    text: song.modelData.artist || Ui.t("Неизвестный артист", "Unknown artist")
                }
                Type {
                    anchors.right: parent.right
                    y: 8
                    color: card.accent
                    text: "×" + song.modelData.plays
                    font.pixelSize: 18
                }
            }
        }
    }
    Rectangle { x: 34; y: 609; width: 472; height: 1; color: "#34ffffff" }
    Type {
        x: 34; y: 627
        color: card.muted
        font.pixelSize: 14
        text: Ui.t("По последним 200 записям истории", "Based on the last 200 history entries")
    }
    Type {
        anchors.right: parent.right
        anchors.rightMargin: 34
        y: 622
        font.pixelSize: 23
        font.weight: Font.Black
        font.letterSpacing: -1
        text: "seWer"
    }
}
