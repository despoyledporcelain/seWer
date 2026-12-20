pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import SeWer

Rectangle {
    id: strip
    objectName: "bottomStrip"
    radius: Math.min(16, Ui.radius)
    color: Ui.playerSurface
    implicitHeight: Ui.collectionOpen ? 112 : 68
    Loader {
        anchors.top: parent.top
        anchors.horizontalCenter: parent.horizontalCenter
        anchors.topMargin: 5
        width: Math.min(420, strip.width - 20)
        active: Ui.collectionOpen
        sourceComponent: CollectionBar { inStrip: true }
    }
    RowLayout {
        anchors.fill: parent
        anchors.margins: 5
        anchors.topMargin: Ui.collectionOpen ? 49 : 5
        spacing: 5
        PanelGrip { belowPlayer: true; Layout.preferredWidth: 18; Layout.fillHeight: true }
        Action {
            extent: 32
            iconSize: 19
            label: Ui.queue
            selected: Ui.queueHasEntries
            symbol: "queue/toggle"
            onClicked: Ui.panelName = "queue"
        }
        Action {
            visible: !Ui.collectionOpen
            extent: 32
            iconSize: 17
            symbol: "topbar/search"
            label: Ui.feedPanel ? Ui.t("Лента", "Feed") : Ui.search
            onClicked: Ui.feedPanel ? Ui.openSource() : Ui.showSearch()
            contentItem: Item {
                FeedIcon { visible: Ui.feedPanel; anchors.centerIn: parent; width: 18; height: width; ink: Ui.bright }
                Glyph { visible: !Ui.feedPanel; anchors.centerIn: parent; width: 17; height: width; name: "topbar/search"; ink: Ui.ink }
            }
        }
        Loader {
            id: pinned
            active: !Ui.feedPanel && Player.pinCurrent
            visible: active
            Layout.preferredWidth: Math.min(204, strip.width * 0.36)
            Layout.preferredHeight: 50
            sourceComponent: PinnedTrack { }
        }
        TrackListView {
            id: tracks
            canLocate: Ui.stripVisible
            pinnedTrack: pinned.item as Item
            objectName: "ribbonList"
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            reuseItems: true
            spacing: 4
            boundsBehavior: Flickable.StopAtBounds
            orientation: ListView.Horizontal
            model: Ui.feedPanel ? Player.feed : Player.library
            onMovementEnded: if (Ui.feedPanel && contentX + width >= originX + contentWidth - 200) Player.feed.loadMore()
            delegate: TrackRow {
                feed: Ui.feedPanel
                width: 204; height: 50; queued: false; wide: false
                stripOffset: stripScroll.displacement(x + width / 2)
            }
            ScrollBar.horizontal: LiquidScrollBar {
                id: stripScroll
                view: tracks
                wheelStep: 130
                intensity: 0.8
            }
            LabelText {
                visible: !tracks.count && !pinned.active
                anchors.centerIn: parent
                text: Ui.t("Здесь пока нет треков", "No tracks yet")
                color: Ui.muted
            }
        }
    }
}
