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
            label: Ui.search
            onClicked: Ui.showSearch()
        }
        Loader {
            active: Player.pinCurrent
            visible: active
            Layout.preferredWidth: Math.min(204, strip.width * 0.36)
            Layout.preferredHeight: 50
            sourceComponent: PinnedTrack { }
        }
        ListView {
            id: tracks
            objectName: "ribbonList"
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            reuseItems: true
            spacing: 4
            boundsBehavior: Flickable.StopAtBounds
            orientation: ListView.Horizontal
            model: Player.library
            delegate: TrackRow {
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
                visible: !tracks.count && !Player.pinCurrent
                anchors.centerIn: parent
                text: Ui.t("Здесь пока нет треков", "No tracks yet")
                color: Ui.muted
            }
            function locate() {
                const row = Player.locate()
                if (row >= 0) positionViewAtIndex(row,ListView.Center)
            }
            Component.onCompleted: Qt.callLater(locate)
            Connections {
                target: Ui
                function onLocateRequested() { tracks.locate() }
            }
        }
    }
}
