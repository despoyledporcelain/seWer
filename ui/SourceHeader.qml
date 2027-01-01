pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

RowLayout {
    id: root
    property int trackCount: -1
    property bool hasMore: false
    property bool queueOnly: false
    readonly property string source: Ui.sidebarSource
    readonly property bool compact: width < 206
    readonly property bool library: !Ui.contextualSource
    readonly property string title: source === "feed" ? Ui.t("Лента", "Feed") :
        source === "artist" ? Player.artist.name || Ui.t("Артист", "Artist") :
        source === "station" ? (Player.collection.title ?
            Ui.t("Станция · %1", "Station · %1").arg(Player.collection.title) : Ui.t("Станция", "Station")) :
        source === "list" ? Player.listName :
        source === "cloudList" ? Ui.currentCloudList?.title || Ui.playlists :
        source === "search" ? Ui.search : source === "history" ? Ui.history :
        source === "favorites" ? Ui.t("Избранное", "Favorites") :
        source === "sc" ? Ui.t("Лайки", "Likes") : Ui.library
    spacing: compact ? 2 : 5

    Action {
        id: open
        visible: !root.queueOnly
        objectName: root.library ? "librarySource" : Ui.collectionOpen ? "collectionSource" : "sidebarSource"
        extent: 32
        flatStyle: true
        label: Ui.t("Открыть раздел «%1»", "Open %1").arg(root.title)
        hint: label
        Layout.fillWidth: true
        Layout.minimumWidth: 0
        onClicked: Ui.openSource()
        contentItem: RowLayout {
            spacing: root.compact ? 5 : 8
            LabelText {
                objectName: "sidebarTitle"
                text: root.title
                size: root.library ? 18 : root.compact ? 14 : 16
                font.weight: Font.ExtraBold
                elide: Text.ElideRight
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                Layout.maximumWidth: implicitWidth
                Layout.leftMargin: 5
            }
            LabelText {
                visible: root.trackCount > 0 && (root.library || (!root.compact && root.width >= 270))
                text: Ui.countLabel(root.trackCount) + (root.hasMore ? "+" : "")
                size: 12
                color: Ui.settingsHint
                font.weight: Font.DemiBold
            }
            Glyph {
                progress: open.motion
                pressure: open.pressure
                visible: root.library || !root.compact
                name: "party/back"
                rotation: 180
                ink: open.hovered ? Ui.glassLight : Ui.settingsHint
                Layout.preferredWidth: 13
                Layout.preferredHeight: 13
            }
            Item { Layout.fillWidth: true; Layout.preferredWidth: 0 }
        }
    }
    Action {
        visible: !root.queueOnly && !root.library
        objectName: "sidebarClose"
        extent: root.compact ? 28 : 32
        iconSize: 14
        flatStyle: true
        symbol: "topbar/window-close"
        label: Ui.t("Вернуться в библиотеку", "Return to library")
        onClicked: Ui.closeSource()
    }
    Action {
        objectName: root.library ? "libraryQueue" : "sidebarQueue"
        extent: root.compact ? 28 : 32
        iconSize: 18
        rounding: Math.min(Ui.radius, extent / 2)
        selected: Ui.queueHasEntries
        paint: selected ? Ui.glassLight : Ui.ink
        surface: selected ? Ui.highlightSurface : Ui.fill
        symbol: "queue/toggle"
        label: Ui.queue
        onClicked: Ui.panelName = "queue"
    }
}
