pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import SeWer

Rectangle {
    id: root
    objectName: "playlistsPane"
    radius: Ui.radius
    color: Ui.panel
    readonly property bool cloud: Ui.playlistCloud
    readonly property bool loading: cloud && Player.online && Player.listsStatus === "loading"
    readonly property bool failed: cloud && Player.online && !!Player.listsStatus && !loading
    readonly property bool small: width < 670
    readonly property var entries: cloud ? Player.localLists.filter(item => item.spotify).concat(Player.cloudLists) : Player.localLists
    property real arrival: 1
    NumberAnimation {
        id: enter
        target: root; property: "arrival"
        from: 0; to: 1; duration: 560
    }
    function refreshView() {
        if (!Ui.reduced) enter.restart()
        if (cloud && Player.online && !loading) Player.loadPlaylists()
    }
    onCloudChanged: refreshView()
    Component.onCompleted: refreshView()

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 15
        spacing: 12
        RowLayout {
            Layout.fillWidth: true
            spacing: 10
            LabelText {
                text: Ui.playlists
                size: 22
                Layout.minimumWidth: 0
            }
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                color: Ui.muted
                text: root.loading ? Ui.t("Загрузка…", "Loading…") : root.entries.length ? String(root.entries.length) : ""
            }
            Action {
                visible: ["search", "paused", "review", "select"].includes(Player.spotify.stage)
                text: Player.spotify.stage === "search" ? "Spotify  " + Player.spotify.processed + "/" + Player.spotify.total :
                      Player.spotify.stage === "paused" ? Ui.t("На паузе", "Paused") : qsTr("Spotify")
                extent: 32
                onClicked: Ui.spotifyRequested()
            }
            Action {
                visible: !root.cloud
                label: Ui.t("Избранное", "Favorites")
                symbol: "heart1"
                extent: 34
                onClicked: { Player.selectSource("favorites"); Ui.navigate("tracks") }
            }
            Action {
                visible: !root.cloud || Player.online
                objectName: "newPlaylist"
                text: root.small ? "" : Ui.t("Создать","New playlist")
                label: Ui.t("Создать плейлист", "Create playlist")
                symbol: "party/plus"
                primary: true
                onClicked: Player.editor.begin(root.cloud)
            }
            LabelText {
                visible: root.failed
                text: Ui.t("Ошибка загрузки", "Couldn’t load playlists")
                color: Ui.orange
                size: 12
            }
            Action {
                visible: root.cloud && Player.online
                enabled: !root.loading
                symbol: "lyrics/refresh"
                label: Ui.t("Обновить", "Refresh")
                onClicked: Player.loadPlaylists()
            }
        }
        GridView {
            id: lists
            objectName: "playlistGrid"
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            reuseItems: true
            boundsBehavior: Flickable.StopAtBounds
            readonly property int columns: Math.max(1, Math.floor(width / 146))
            cellWidth: Math.max(1, Math.floor(width / columns))
            cellHeight: cellWidth + Math.round(44 * Ui.scale)
            model: root.entries
            ScrollBar.vertical: LiquidScrollBar {
                id: playlistScroll
                view: lists
                wheelStep: Math.min(175, lists.cellHeight * 0.68)
            }
            delegate: Item {
                id: tile
                transform: Translate {
                    y: playlistScroll.displacement(tile.y + tile.height / 2)
                    x: playlistScroll.columnShift(tile.index, lists.columns)
                }
                required property var modelData
                required property int index
                readonly property string title: modelData.title || ""
                readonly property bool spotify: !!modelData.spotify
                readonly property bool remote: root.cloud && !spotify
                readonly property string key: remote ? String(modelData.id || "") : title
                readonly property bool activeList: Player.playingList === key &&
                    Player.playingSource === (remote ? "cloudList" : "list")
                readonly property bool emptyList: modelData.count === 0
                width: lists.cellWidth
                height: lists.cellHeight
                function open(play: bool) {
                    if (key) Ui.openPlaylist(remote, key, play && !emptyList)
                }
                Rectangle {
                    id: card
                    anchors.fill: parent
                    anchors.margins: 9
                    readonly property real phase: Ui.reduced || root.arrival >= 1 ? 1 :
                        Math.max(0, Math.min(1, (root.arrival - Math.min(0.32,
                            0.034 * (tile.index % lists.columns) + 0.068 * Math.floor(tile.index / lists.columns))) / 0.68))
                    opacity: Ui.waveFade(phase)
                    transform: Translate {
                        y: Ui.waveLift(card.phase)
                    }
                    radius: Math.min(16, Ui.radius)
                    color: tile.activeList ? Ui.selected : hover.hovered ? Ui.hover : Ui.fill
                    scale: Ui.reduced ? 1 : cover.down ? 0.985 : hover.hovered ? 1.018 : 1
                    Behavior on scale {
                        NumberAnimation { duration: Ui.reduced ? 0 : 210; easing.type: Easing.OutCubic }
                    }
                    HoverHandler { id: hover }
                    Action {
                        id: browse
                        objectName: "browsePlaylist" + tile.index
                        width: parent.width
                        height: parent.height - parent.width
                        flatStyle: true
                        label: Ui.t("Открыть", "Open") + " · " + tile.title
                        onClicked: tile.open(false)
                        contentItem: Column {
                            spacing: 1
                            topPadding: 4 * Ui.scale
                            LabelText {
                                x: 11
                                width: parent.width - 22
                                size: 11
                                color: tile.activeList ? Ui.accent : Ui.muted
                                objectName: "playlistOrigin" + tile.index
                                text: tile.spotify ? qsTr("Spotify") : tile.remote ? (tile.modelData.owner || qsTr("SoundCloud")) :
                                    Ui.t("На компьютере", "On this PC") + "  ·  " + (tile.modelData.duration || "0:00")
                            }
                            LabelText {
                                x: 11
                                width: parent.width - 22
                                text: tile.title
                                size: 12
                                font.weight: Font.DemiBold
                            }
                        }
                    }
                    Action {
                        id: cover
                        objectName: "playPlaylist" + tile.index
                        anchors.bottom: parent.bottom
                        width: parent.width
                        height: width
                        label: (tile.emptyList ? Ui.t("Открыть", "Open") : Ui.t("Слушать","Play")) + " · " + tile.title
                        onClicked: tile.open(true)
                        background: Art {
                            pixels: 420
                            radius: card.radius
                            url: tile.modelData.cover || ""
                            border.width: cover.visualFocus || tile.activeList ? 2 : 0
                            border.color: Ui.accent
                        }
                        contentItem: Rectangle {
                            color: "#61000000"
                            radius: card.radius
                            opacity: cover.hovered || cover.visualFocus ? 1 : 0
                            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 150 } }
                            Rectangle {
                                anchors.centerIn: parent
                                width: 48
                                height: width
                                radius: width / 2
                                color: Ui.accent
                                Glyph {
                                    anchors.centerIn: parent
                                    width: 24
                                    height: 24
                                    name: tile.emptyList ? "playlists" : "play"
                                    ink: Ui.foreground
                                }
                            }
                        }
                    }
                    Action {
                        objectName: "spotifyVersions" + tile.index
                        visible: tile.spotify
                        enabled: ["idle","done"].includes(Player.spotify.stage)
                        anchors.right: parent.right
                        anchors.top: cover.top
                        anchors.margins: 7
                        extent: 27
                        textSize: 11
                        surface: "#ca08080c"
                        text: Ui.t("Версии", "Versions")
                        onClicked: {
                            if (Player.spotify.versions(tile.title)) Ui.spotifyRequested()
                        }
                    }
                    Rectangle {
                        anchors.left: parent.left
                        anchors.bottom: parent.bottom
                        anchors.margins: 8
                        width: total.implicitWidth + 18
                        height: 25
                        radius: 13
                        color: tile.activeList ? Ui.accent : "#ac08080c"
                        LabelText {
                            id: total
                            anchors.centerIn: parent
                            color: tile.activeList ? Ui.foreground : Ui.ink
                            size: 12
                            text: String(tile.modelData.count || 0)
                        }
                    }
                    Row {
                        anchors.bottom: parent.bottom
                        anchors.right: parent.right
                        anchors.margins: 7
                        spacing: 4
                        Action {
                            visible: !tile.remote && Player.online && !!tile.modelData.cloudOnly
                            text: "SC"
                            extent: 28
                            textSize: 10
                            width: 30
                            label: Ui.t("В SoundCloud","To SoundCloud")
                            surface: "#bc08080c"
                            paint: Ui.orange
                            onClicked: Ui.editRequested("publish",-1,tile.title)
                        }
                        Action {
                            visible: !tile.remote
                            extent: 28
                            iconSize: 15
                            surface: "#bc08080c"
                            symbol: "settings/theme-delete"
                            label: Ui.t("Удалить","Delete")
                            onClicked: Ui.editRequested("delete",-1,tile.title)
                        }
                        PlaylistLike {
                            playlist: tile.remote ? tile.modelData : null
                            surface: "#bc08080c"
                        }
                        Action {
                            visible: !tile.remote || !!tile.modelData.own
                            extent: 28
                            iconSize: 15
                            surface: "#bc08080c"
                            symbol: "edit"
                            label: Ui.t("Редактировать","Edit")
                            onClicked: Player.editor.begin(tile.remote, tile.key)
                        }
                    }
                }
            }
            ColumnLayout {
                visible: lists.count === 0
                anchors.centerIn: parent
                LabelText {
                    color: Ui.muted
                    text: root.loading ? Ui.t("Загрузка…", "Loading…") :
                          root.failed ? Ui.t("Нажми «Обновить», чтобы попробовать снова", "Refresh to try again") :
                          root.cloud && !Player.online ? Ui.t("Войди, чтобы открыть плейлисты SoundCloud", "Sign in to see SoundCloud playlists") :
                          Ui.t("Плейлистов пока нет", "No playlists yet")
                }
                Action {
                    visible: root.cloud && !Player.online
                    enabled: !Player.signingIn
                    Layout.alignment: Qt.AlignHCenter
                    text: Ui.t("Войти в SoundCloud", "Sign in to SoundCloud")
                    surface: Ui.orange
                    paint: "#2b1d12"
                    onClicked: Player.signInSoundCloud()
                }
            }
        }
    }
}
