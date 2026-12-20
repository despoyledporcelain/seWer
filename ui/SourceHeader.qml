pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

RowLayout {
    id: root
    readonly property string source: Ui.sidebarSource
    readonly property bool compact: width < 206
    readonly property string title: source === "feed" ? Ui.t("Лента", "Feed") :
        source === "artist" ? Player.artist.name || Ui.t("Артист", "Artist") :
        source === "station" ? (Player.collection.title ?
            Ui.t("Станция · %1", "Station · %1").arg(Player.collection.title) : Ui.t("Станция", "Station")) :
        source === "list" ? Player.listName :
        source === "cloudList" ? Ui.currentCloudList?.title || Ui.playlists :
        source === "search" ? Ui.search : source === "history" ? Ui.history :
        source === "favorites" ? Ui.t("Избранное", "Favorites") : Ui.library
    spacing: compact ? 2 : 5

    Action {
        id: open
        objectName: Ui.collectionOpen ? "collectionSource" : "sidebarSource"
        extent: 32
        flatStyle: true
        label: Ui.t("Открыть раздел «%1»", "Open %1").arg(root.title)
        Layout.fillWidth: true
        Layout.minimumWidth: 0
        onClicked: Ui.openSource()
        contentItem: RowLayout {
            spacing: 5
            LabelText {
                objectName: "sidebarTitle"
                text: root.title
                size: 14
                font.weight: Font.DemiBold
                elide: Text.ElideRight
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                Layout.leftMargin: 4
            }
            Glyph {
                visible: !root.compact
                name: "party/back"
                rotation: 180
                ink: open.hovered ? Ui.bright : Ui.subtle
                Layout.preferredWidth: 12
                Layout.preferredHeight: 12
                Layout.rightMargin: 4
            }
        }
    }
    Action {
        objectName: "sidebarClose"
        extent: root.compact ? 28 : 32
        iconSize: 14
        flatStyle: true
        symbol: "topbar/window-close"
        label: Ui.t("Вернуться в библиотеку", "Return to library")
        onClicked: Ui.closeSource()
    }
    Action {
        objectName: "sidebarQueue"
        extent: root.compact ? 28 : 32
        iconSize: 17
        selected: Ui.queueHasEntries
        symbol: "queue/toggle"
        label: Ui.queue
        onClicked: Ui.panelName = "queue"
    }
}
