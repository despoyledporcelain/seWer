import QtQuick
import QtQuick.Layouts
import SeWer

Column {
    id: root
    property real arrival: 1
    spacing: 10
    bottomPadding: 6
    readonly property var users: Player.artists
    readonly property int count: Player.library.count
    component Heading: LabelText {
        height: 24
        size: 11
        font.capitalization: Font.AllUppercase
        font.letterSpacing: 1.3
        color: Ui.subtle
    }
    Heading {
        visible: root.count > 0
        text: Ui.t("Лучшее", "Top result")
    }
    Loader {
        id: topResult
        width: parent.width
        active: root.count > 0
        readonly property real phase: Math.min(1, root.arrival / 0.72)
        transform: Translate { y: Ui.waveLift(topResult.phase) }
        scale: 1 - 0.04 * (1 - phase) + 0.012 * Math.sin(Math.PI * phase)
        sourceComponent: ResultRow {
            model: Player.library.first
            index: 0
            best: true
        }
    }
    Heading {
        visible: root.users.length > 0
        text: Ui.t("Исполнители", "Artists")
    }
    Row {
        width: parent.width
        spacing: 10
        visible: root.users.length > 0
        Repeater {
            model: root.users
            delegate: Action {
                id: card
                required property var modelData
                required property int index
                objectName: "artistCard" + index
                readonly property real phase: Math.max(0, Math.min(1,
                    (root.arrival - 0.09 - Math.min(0.2, index * 0.055)) / 0.71))
                opacity: Ui.waveFade(phase)
                transform: Translate { y: Ui.waveLift(card.phase) }
                scale: 1 - 0.08 * Math.pow(1 - phase, 2) + 0.02 * Math.sin(Math.PI * phase)
                width: (root.width - 30) / 4
                height: avatar.width + 76
                flatStyle: true
                rounding: 14
                label: modelData.name
                onClicked: Player.openArtist(index)
                contentItem: Column {
                    topPadding: 10
                    spacing: 6
                    Art {
                        id: avatar
                        anchors.horizontalCenter: parent.horizontalCenter
                        width: Math.max(0, Math.min(124, card.width - 16))
                        height: width
                        radius: width / 2
                        pixels: 248
                        url: card.modelData.avatar || ""
                    }
                    LabelText {
                        width: parent.width
                        horizontalAlignment: Text.AlignHCenter
                        text: card.label
                        font.weight: Font.Medium
                    }
                    LabelText {
                        visible: card.modelData.followers > 0
                        width: parent.width
                        horizontalAlignment: Text.AlignHCenter
                        text: Ui.countLabel(card.modelData.followers) + Ui.t(" подписчиков", " followers")
                        size: 11
                        color: Ui.subtle
                    }
                }
            }
        }
    }
    Action {
        anchors.horizontalCenter: parent.horizontalCenter
        visible: Player.fetchFailed && !Player.fetching && !Player.hasMore
        text: Ui.t("Повторить поиск треков", "Retry track search")
        onClicked: Player.refresh()
    }
    Heading {
        visible: root.count > 1
        text: Ui.library
    }
}
