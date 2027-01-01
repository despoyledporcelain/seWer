pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

Rectangle {
    id: bar
    objectName: "collectionBar"
    required property bool inStrip
    readonly property bool station: Player.source === "station"
    readonly property bool remote: Player.source === "cloudList"
    readonly property var playlist: Ui.currentCloudList
    readonly property var info: Player.collection
    readonly property bool compact: width < 252
    implicitHeight: 42
    radius: 11
    color: "#0affffff"
    border.color: "#0bffffff"

    RowLayout {
        anchors.fill: parent
        anchors.margins: 6
        spacing: bar.compact ? 1 : 4
        Action {
            id: coverButton
            extent: bar.compact ? 23 : 26
            Layout.rightMargin: bar.compact ? 2 : 5
            enabled: Player.library.count > 0 && !Player.fetching && !Player.room.guest
            label: Ui.t("Слушать с начала", "Play from start")
            onClicked: Player.playFirst()
            contentItem: Art {
                radius: 7
                url: bar.playlist?.cover || bar.info.cover || ""
                Rectangle {
                    anchors.fill: parent
                    radius: 7
                    color: "#99000000"
                    visible: coverButton.hovered || coverButton.visualFocus
                    Glyph {
                        progress: coverButton.motion
                        pressure: coverButton.pressure
                        anchors.centerIn: parent; name: "play"; width: 14; height: 14; ink: Ui.ink
                    }
                }
            }
        }
        Action {
            objectName: "collectionSource"
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            flatStyle: true
            extent: 30
            label: Ui.t("Открыть список треков", "Open track list")
            onClicked: Ui.openSource()
            contentItem: ColumnLayout {
                spacing: 0
                LabelText {
                    Layout.fillWidth: true
                    visible: bar.station
                    size: 9.5
                    color: Ui.muted
                    text: Ui.t("СТАНЦИЯ", "STATION")
                    font.letterSpacing: 1
                }
                LabelText {
                    Layout.fillWidth: true
                    size: 12
                    text: bar.station ? bar.info.title || "" : bar.playlist?.title || (bar.remote ? Ui.playlists : Player.listName)
                }
                LabelText {
                    Layout.fillWidth: true
                    visible: !bar.station
                    size: 10
                    color: Ui.muted
                    text: Player.fetching ? Ui.t("Загрузка…", "Loading…") :
                          (bar.info.count ?? 0) + (bar.info.duration ? "  ·  " + bar.info.duration : "")
                }
            }
        }
        component Tool: Action {
            extent: bar.compact ? 23 : 26
            iconSize: 15
            rounding: 8
            flatStyle: true
        }
        Tool {
            visible: !bar.inStrip
            symbol: "queue/toggle"
            label: Ui.queue
            selected: Ui.queueHasEntries
            onClicked: Ui.panelName = "queue"
        }
        Tool {
            visible: !bar.station
            enabled: Player.library.count > 0 && !Player.room.guest
            symbol: "player/shuffle"
            selected: Ui.prefs.shuffle
            label: Ui.t("Перемешать", "Shuffle")
            onClicked: Player.setOption("shuffle", !selected)
        }
        PlaylistLike {
            playlist: bar.remote ? bar.playlist : null
            extent: bar.compact ? 23 : 26
            flatStyle: true
        }
        Tool {
            visible: !bar.station && (!bar.remote || !!bar.playlist?.own)
            symbol: "edit"
            label: Ui.t("Редактировать плейлист", "Edit playlist")
            onClicked: Player.editor.begin(bar.remote, Player.listName)
        }
        Tool {
            symbol: "topbar/window-close"
            label: bar.station ? Ui.t("Выйти из станции", "Exit station") : Ui.t("Выйти из плейлиста", "Exit playlist")
            onClicked: Player.exitPlaylist()
        }
    }
}
