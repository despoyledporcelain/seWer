pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

RowLayout {
    id: root
    required property int count
    required property bool more
    readonly property string source: Ui.feedPanel ? "feed" : Player.source
    readonly property bool profile: source === "artist"
    readonly property bool feed: source === "feed"
    readonly property bool compact: width < 206
    readonly property string title: feed ? Ui.t("Лента", "Feed") :
        profile ? Player.artist.name || Ui.t("Артист", "Artist") :
        source === "search" ? Ui.search : source === "history" ? Ui.history :
        source === "favorites" ? Ui.t("Избранное", "Favorites") :
        source === "sc" ? "SoundCloud" : Ui.library
    readonly property string subtitle: feed ? Ui.feedFilters[Player.feed.filter] :
        profile ? Ui.t("Артист", "Artist") :
        source === "search" ? "SoundCloud" :
        source === "local" ? Ui.t("На устройстве", "On device") :
        source === "sc" ? Ui.t("Мне нравится", "Liked tracks") : Ui.library
    spacing: compact ? 2 : 5

    Action {
        id: open
        objectName: "sidebarSource"
        extent: 42
        flatStyle: true
        label: Ui.t("Открыть раздел «%1»", "Open %1").arg(root.title)
        Layout.fillWidth: true
        Layout.minimumWidth: 0
        onClicked: Ui.openSource()
        contentItem: RowLayout {
            spacing: root.compact ? 5 : 8
            Rectangle {
                radius: root.profile ? width / 2 : 10
                color: Ui.alpha(Ui.accent, open.hovered ? .24 : .13)
                Layout.preferredWidth: root.compact ? 28 : 32
                Layout.preferredHeight: Layout.preferredWidth
                Layout.leftMargin: 2
                Loader {
                    anchors.fill: parent
                    active: root.profile
                    sourceComponent: Art { url: Player.artist.avatar || ""; radius: width / 2; tint: false }
                }
                FeedIcon {
                    visible: root.feed
                    anchors.centerIn: parent
                    width: 18; height: width
                    ink: Ui.bright
                }
                Glyph {
                    visible: !root.profile && !root.feed
                    anchors.centerIn: parent
                    width: 17; height: width
                    ink: Ui.bright
                    name: root.source === "history" ? "history" : root.source === "search" ? "search" :
                          root.source === "favorites" || root.source === "sc" ? "heart1" : "topbar/tracks"
                }
            }
            ColumnLayout {
                spacing: 0
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                LabelText {
                    objectName: "sidebarTitle"
                    text: root.title
                    size: 14
                    font.weight: Font.ExtraBold
                    Layout.fillWidth: true
                }
                LabelText {
                    text: root.subtitle + (root.count ? "  ·  " + root.count + (root.more ? "+" : "") : "")
                    color: Ui.settingsHint
                    size: 11
                    Layout.fillWidth: true
                }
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
        objectName: "sidebarQueue"
        extent: root.compact ? 28 : 32
        iconSize: 17
        selected: Ui.queueHasEntries
        symbol: "queue/toggle"
        label: Ui.queue
        onClicked: Ui.panelName = "queue"
    }
}
