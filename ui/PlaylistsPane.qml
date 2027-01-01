pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import SeWer

Item {
    id: root
    objectName: "playlistsPane"
    readonly property bool cloud: Ui.playlistCloud
    readonly property bool loading: cloud && Player.online && Player.listsStatus === "loading"
    readonly property bool failed: cloud && Player.online && !!Player.listsStatus && !loading
    readonly property bool small: width < 760 * Ui.scale
    readonly property var entries: cloud ? Player.localLists.filter(item => item.spotify).concat(Player.cloudLists) : Player.localLists
    readonly property string term: filter.text.trim().toLowerCase()
    readonly property var matches: term ? entries.filter(entry =>
        [entry.title, entry.owner].some(value => value && value.toLowerCase().includes(term))) : entries
    property real arrival: 1
    Connections {
        target: Ui
        function onSearchRequested() {
            if (Ui.page !== "playlists") return
            filter.forceActiveFocus()
            filter.selectAll()
        }
    }
    NumberAnimation {
        id: enter
        target: root; property: "arrival"
        from: 0; to: 1; duration: 560
    }
    function refreshView() {
        if (!Ui.reduced) enter.restart()
        if (cloud && Player.online && !loading) Player.loadPlaylists()
    }
    onCloudChanged: {
        filter.clear()
        refreshView()
    }
    Component.onCompleted: {
        const saved = Ui.playlistBrowse
        if (saved && saved.cloud === cloud && saved.key === Player.listName) {
            filter.text = saved.query
            Qt.callLater(restorePosition, saved.offset)
        }
        refreshView()
    }
    function restorePosition(offset: real) {
        lists.forceLayout()
        lists.contentY = lists.originY + Math.max(0, Math.min(offset, lists.contentHeight - lists.height))
    }

    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 15
        spacing: 12
        RowLayout {
            Layout.fillWidth: true
            spacing: 10
            Layout.leftMargin: 9
            Layout.rightMargin: 9
            LabelText {
                text: Ui.playlists
                size: 20
                font.weight: Font.ExtraBold
            }
            LabelText {
                color: Ui.settingsHint
                visible: root.entries.length > 0
                text: root.term ? Ui.t("%1 из %2", "%1 of %2").arg(lists.count).arg(root.entries.length) :
                      String(root.entries.length)
            }
            Item { Layout.fillWidth: true }
            SearchField {
                id: filter
                objectName: "playlistQuery"
                Layout.preferredWidth: Math.min(290, root.width * .32)
                Layout.minimumWidth: 110
                Layout.fillWidth: true
                Layout.maximumWidth: 310
                showShortcut: true
                placeholderText: width >= 225 * Ui.scale ? Ui.t("Название или автор", "Title or creator") : Ui.search
                onTextChanged: lists.positionViewAtBeginning()
                onClearRequested: clear()
                Keys.onEscapePressed: { clear(); focus = false }
                onAccepted: if (lists.count) {
                    lists.currentIndex = 0
                    lists.currentItem?.focusTitle()
                }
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
            Action {
                visible: root.cloud && Player.online
                enabled: !root.loading
                symbol: "lyrics/refresh"
                label: root.failed ? Ui.t("Повторить загрузку", "Retry loading") : Ui.t("Обновить", "Refresh")
                paint: root.failed ? Ui.orange : Ui.ink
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
            cellHeight: cellWidth + Math.round(49 * Ui.scale)
            model: root.matches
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
                function focusTitle() { browse.forceActiveFocus(Qt.TabFocusReason) }
                function open(play: bool) {
                    if (key) Ui.openPlaylist(remote, key, play && !emptyList, {
                        cloud: root.cloud, key: tile.key, query: filter.text,
                        offset: lists.contentY - lists.originY
                    })
                }
                Rectangle {
                    id: card
                    anchors.fill: parent
                    anchors.leftMargin: 9
                    anchors.rightMargin: 9
                    anchors.bottomMargin: 18
                    readonly property real phase: Ui.reduced || root.arrival >= 1 ? 1 :
                        Math.max(0, Math.min(1, (root.arrival - Math.min(0.32,
                            0.034 * (tile.index % lists.columns) + 0.068 * Math.floor(tile.index / lists.columns))) / 0.68))
                    opacity: Ui.waveFade(phase)
                    transform: Translate {
                        y: Ui.waveLift(card.phase)
                    }
                    radius: Math.min(16, Ui.radius)
                    color: "transparent"
                    scale: Ui.reduced ? 1 : cover.down ? 0.985 : hover.hovered ? 1.018 : 1
                    Behavior on scale {
                        NumberAnimation { duration: Ui.reduced ? 0 : 210; easing.type: Easing.OutCubic }
                    }
                    HoverHandler { id: hover }
                    Action {
                        id: browse
                        objectName: "browsePlaylist" + tile.index
                        anchors.bottom: parent.bottom
                        width: parent.width
                        height: parent.height - parent.width
                        flatStyle: true
                        label: Ui.t("Открыть", "Open") + " · " + tile.title
                        hint: label
                        onClicked: tile.open(false)
                        contentItem: Column {
                            spacing: 1
                            topPadding: 7
                            LabelText {
                                width: parent.width
                                text: tile.title
                                size: 14
                                color: tile.activeList ? Ui.bright : Ui.ink
                                font.weight: Font.Bold
                            }
                            LabelText {
                                width: parent.width
                                size: 12
                                color: Ui.settingsHint
                                objectName: "playlistOrigin" + tile.index
                                text: tile.spotify ? qsTr("Spotify") : tile.remote ? (tile.modelData.owner || qsTr("SoundCloud")) :
                                    Ui.t("На компьютере", "On this PC") + "  ·  " + (tile.modelData.duration || "0:00")
                            }
                        }
                    }
                    Action {
                        id: cover
                        objectName: "playPlaylist" + tile.index
                        anchors.top: parent.top
                        width: parent.width
                        height: width
                        label: (tile.emptyList ? Ui.t("Открыть", "Open") : Ui.t("Слушать","Play")) + " · " + tile.title
                        onClicked: tile.open(true)
                        background: Art {
                            pixels: 420
                            radius: card.radius
                            url: tile.modelData.cover || ""
                            sleeveKey: tile.key
                            Rectangle {
                                anchors.fill: parent
                                radius: parent.radius
                                color: "transparent"
                                border.width: cover.visualFocus || tile.activeList ? 2 : 1
                                border.color: cover.visualFocus || tile.activeList ? Ui.glassLight : Ui.glassEdge
                            }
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
                                    progress: cover.motion
                                    pressure: cover.pressure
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
                        anchors.top: cover.top
                        anchors.margins: 8
                        width: total.implicitWidth + 14
                        height: 23
                        radius: Math.min(8, Ui.radius)
                        color: tile.activeList ? Ui.accent : "#ac08080c"
                        LabelText {
                            id: total
                            anchors.centerIn: parent
                            color: tile.activeList ? Ui.foreground : Ui.ink
                            size: 12
                            text: String(tile.modelData.count || 0)
                        }
                    }
                    FocusScope {
                        anchors { right: parent.right; bottom: cover.bottom; margins: 7 }
                        width: tools.width; height: tools.height
                        Row {
                            id: tools
                            anchors.bottom: parent.bottom
                            anchors.right: parent.right
                            spacing: 4
                            opacity: hover.hovered || parent.activeFocus || tile.remote && !tile.modelData.own ? 1 : 0
                            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 140 } }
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
            }
            EmptyState {
                visible: lists.count === 0
                readonly property bool signedOut: root.cloud && !Player.online
                symbol: root.term ? "search" : "topbar/playlists"
                title: root.term ? Ui.t("Плейлисты не найдены", "No matches") :
                       root.loading ? Ui.t("Загрузка…", "Loading…") :
                       root.failed ? Ui.t("Не удалось загрузить плейлисты", "Couldn’t load playlists") :
                       signedOut ? qsTr("SoundCloud") : Ui.t("Плейлистов пока нет", "No playlists yet")
                detail: signedOut && !root.term ? Ui.t("Войди, чтобы увидеть свои плейлисты.", "Sign in to see your playlists.") : ""
                Action {
                    visible: !!root.term || !root.loading
                    Layout.alignment: Qt.AlignHCenter
                    text: root.term ? Ui.t("Сбросить поиск", "Clear search") :
                          root.failed ? Ui.t("Повторить", "Retry") :
                          root.cloud && !Player.online ? Ui.t("Войти в SoundCloud", "Sign in to SoundCloud") :
                          Ui.t("Создать плейлист", "Create playlist")
                    enabled: !Player.signingIn
                    onClicked: {
                        if (root.term) { filter.clear(); filter.forceActiveFocus() }
                        else if (root.failed) Player.loadPlaylists()
                        else if (root.cloud && !Player.online) Player.signInSoundCloud()
                        else Player.editor.begin(root.cloud)
                    }
                }
            }
        }
    }
}
