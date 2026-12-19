import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: root
    objectName: "artistHeader"
    spacing: 10
    readonly property var profile: Player.artist
    readonly property bool compact: width < 610
    RowLayout {
        Layout.fillWidth: true
        spacing: root.compact ? 14 : 24
        Art {
            Layout.preferredHeight: root.compact ? 116 : 168
            Layout.preferredWidth: Layout.preferredHeight
            pixels: 336
            radius: 30
            glow: true
            url: root.profile.avatar || ""
        }
        ColumnLayout {
            Layout.fillWidth: true
            spacing: 5
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: root.profile.name || "—"
                size: root.compact ? 18 : 22
                font.bold: true
                maximumLineCount: 2
                wrapMode: Text.Wrap
            }
            LabelText {
                size: 10
                font.capitalization: Font.AllUppercase
                font.letterSpacing: 1.9
                color: Ui.subtle
                text: Ui.t("Исполнитель", "Artist")
            }
            LabelText {
                visible: root.profile.followers > 0
                color: Ui.muted
                text: Number(root.profile.followers || 0).toLocaleString(Qt.locale(Ui.ru ? "ru_RU" : "en_US"), "f", 0) +
                      Ui.t(" подписчиков", " followers")
            }
            RowLayout {
                Layout.topMargin: 7
                spacing: 10
                Action {
                    objectName: "artistPlay"
                    primary: true
                    symbol: "play"
                    iconSize: 13
                    extent: 34
                    rounding: 17
                    enabled: Player.library.count > 0 && !Player.room.guest
                    text: Ui.t("Слушать", "Play all")
                    onClicked: Player.playFirst()
                }
                Action {
                    objectName: "artistFollow"
                    visible: !root.profile.hideFollow && root.profile.id !== Player.soundCloudAccount
                    enabled: !root.profile.followBusy
                    selected: !!root.profile.following
                    extent: 34
                    rounding: 17
                    text: root.profile.followBusy ? Ui.t("Подождите…", "Please wait…") :
                          root.profile.following === undefined ? Ui.t("Проверить подписку", "Check following") :
                          selected ? Ui.t("Вы подписаны", "Following") : Ui.t("Подписаться", "Follow")
                    label: selected ? Ui.t("Отписаться", "Unfollow") : text
                    onClicked: Player.toggleFollow()
                }
            }
        }
    }
    RowLayout {
        Layout.fillWidth: true
        spacing: 26
        Repeater {
            model: [Ui.t("Популярное", "Popular"), Ui.t("Треки", "Tracks")]
            delegate: Action {
                id: tab
                required property int index
                required property string modelData
                objectName: index === 0 ? "popularTab" : "tracksTab"
                readonly property bool activeTab: !!root.profile.popular === (index === 0)
                text: modelData
                Layout.preferredWidth: caption.implicitWidth
                paint: activeTab || hovered ? Ui.ink : Ui.subtle
                extent: 42
                contentItem: LabelText {
                    id: caption
                    text: tab.text
                    color: tab.paint
                    font.weight: Font.DemiBold
                }
                background: Rectangle {
                    color: "transparent"
                    border.color: tab.visualFocus ? Ui.muted : "transparent"
                    Rectangle {
                        width: parent.width
                        height: 2
                        radius: 1
                        anchors.bottom: parent.bottom
                        color: Ui.accent
                        opacity: tab.activeTab ? 1 : 0
                        Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 160 } }
                    }
                }
                onClicked: Player.artistTab(index === 0)
            }
        }
        Item { Layout.fillWidth: true }
        Action {
            extent: 30
            iconSize: 16
            flatStyle: true
            symbol: "lyrics/refresh"
            label: Ui.t("Обновить", "Refresh")
            enabled: !Player.fetching
            onClicked: Player.refresh()
        }
    }
}
