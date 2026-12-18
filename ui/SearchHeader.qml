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
        size: 15
        font.weight: Font.Bold
        color: Ui.ink
    }
    Heading {
        visible: root.count > 0
        text: Ui.t("Лучшее совпадение", "Top result")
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
    Grid {
        id: artists
        columns: Math.max(1, Math.min(root.users.length, width > 530 ? 2 : 1))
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
                width: (artists.width - (artists.columns - 1) * artists.spacing) / artists.columns
                height: 74
                surface: Ui.fill
                rounding: 14
                label: modelData.name
                onClicked: Ui.openArtist(index, true)
                contentItem: RowLayout {
                    spacing: 12
                    ChatAvatar {
                        Layout.leftMargin: 11
                        implicitWidth: 52
                        implicitHeight: 52
                        color: Ui.tint("#242429", Ui.accent, .18)
                        nickname: card.label
                        avatarUrl: card.modelData.avatar || ""
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        spacing: 4
                        LabelText {
                            Layout.fillWidth: true
                            Layout.minimumWidth: 0
                            text: card.label
                            font.weight: Font.Bold
                            size: 15
                        }
                        LabelText {
                            Layout.fillWidth: true
                            visible: card.modelData.followers > 0
                            text: Ui.countLabel(card.modelData.followers) + Ui.t(" подписчиков", " followers")
                            size: 12
                            color: Ui.settingsHint
                        }
                    }
                    Glyph {
                        Layout.rightMargin: 16
                        Layout.preferredWidth: 16; Layout.preferredHeight: 16
                        name: "party/back"; rotation: 180
                        ink: card.hovered ? Ui.bright : Ui.muted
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
