pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls
import QtQuick.Effects
import QtQuick.Layouts
import SeWer

Rectangle {
    id: root
    required property bool wide
    objectName: "browserPane"
    property real arrival: 1
    property real departure: 0
    property bool dockLeft: false
    property DockMotion dockMotion
    property bool showGrip: false
    // Fade the rows themselves so glass and artwork show through at the edges.
    Rectangle {
        id: listMask
        width: list.width
        height: list.height
        visible: false
        layer.enabled: list.layer.enabled
        readonly property real band: Math.min(0.2, 16 * Ui.scale / Math.max(1, height))
        readonly property real topOpacity: 1 - Math.min(1, Math.max(0, list.contentY - list.originY) / 24)
        readonly property real bottomOpacity: 1 - Math.min(1, Math.max(0,
            list.originY + list.contentHeight - list.contentY - height) / 24)
        gradient: Gradient {
            GradientStop { position: 0; color: Qt.rgba(1, 1, 1, listMask.topOpacity) }
            GradientStop { position: listMask.band; color: "white" }
            GradientStop { position: 1 - listMask.band; color: "white" }
            GradientStop { position: 1; color: Qt.rgba(1, 1, 1, listMask.bottomOpacity) }
        }
    }
    PanelGrip {
        id: handle
        visible: root.showGrip
        dragHint: Ui.t("Перетащи список за звезду", "Drag the star to move the list")
        width: parent.width
        motion: root.dockMotion
        z: 1
    }
    property real pageEntry: 1
    readonly property real rowArrival: wide && (history || searching) ? pageEntry : arrival
    NumberAnimation {
        id: showPage
        target: root; property: "pageEntry"
        from: 0.29; to: 1; duration: 560
    }
    onHistoryChanged: {
        historySearch = false
        if (wide && history && !Ui.reduced) showPage.restart()
    }
    onSearchingChanged: if (wide && searching && !Ui.reduced) showPage.restart()
    Component.onCompleted: if (wide && (history || searching) && !Ui.reduced) showPage.restart()
    readonly property real searchPhase: wide && searching && !Ui.reduced ? Math.max(0, (pageEntry - 0.29) / 0.71) : 1
    opacity: wide ? Ui.waveFade(searchPhase) : Math.min(1, panelPhase * 2)
    readonly property bool transitioning: !Ui.reduced && (rowArrival < 1 || departure > 0)
    readonly property real direction: dockLeft ? -1 : 1
    readonly property real panelPhase: transitioning && !wide ? Math.max(0, Math.min(1,
        departure > 0 ? 1 - departure / 0.52 : (arrival - 0.22) / 0.54)) : 1
    transform: Translate {
        y: Ui.waveLift(root.searchPhase)
        x: root.direction * ((root.departure > 0 ? -24 : 30) * Math.pow(1 - root.panelPhase, 3)
                            - 4 * Math.pow(Math.sin(Math.PI * root.panelPhase), 2))
    }
    property bool queued: !wide && (Ui.panelName || Ui.collapsed?.panel) === "queue"
    readonly property bool shared: queued && Player.room.active
    readonly property bool feed: sidebar && Ui.feedPanel
    readonly property bool history: wide && Player.source === "history"
    property bool showingRecap: false
    property bool historySearch: false
    onShowingRecapChanged: if (showingRecap) historySearch = false
    readonly property bool canRecap: wide && history && !Player.query && Player.library.count > 0
    onCanRecapChanged: if (!canRecap) showingRecap = false
    readonly property bool cloud: feed || ["sc", "search", "artist", "cloudList", "station"].includes(Player.source)
    readonly property bool profile: !queued && !feed && Player.source === "artist"
    readonly property bool playlist: !queued && !feed && (Player.source === "list" || Player.source === "cloudList")
    readonly property var remoteList: playlist ? Ui.currentCloudList : null
    readonly property bool currentPlaylist: playlist && Player.playingSource === Player.source && Player.playingList === Player.listName
    readonly property bool searching: !queued && !feed && Player.source === "search"
    readonly property bool sidebar: !wide && !queued
    readonly property bool likesSidebar: sidebar && Ui.sidebarSource === "sc"
    readonly property bool resultsPage: wide && (searching || profile)
    readonly property bool idle: wide && searching && !Player.query.trim()
    readonly property int tab: wide && searching ? Ui.searchTab : 0
    onTabChanged: if (wide && searching) Qt.callLater(list.revealHeader)
    readonly property bool hasArtists: wide && searching && (tab === 0 || tab === 3) && Player.artists.length > 0
    readonly property bool hasLists: wide && searching && (tab === 0 || tab === 2) && Player.searchPlaylists.length > 0
    readonly property bool tracks: tab < 2
    readonly property bool more: feed ? Player.feed.hasMore : !queued && (tab === 2 ? Player.morePlaylists : tracks && Player.hasMore)
    readonly property bool failed: feed ? !!Player.feed.error : tab === 2 ? Player.playlistsFailed : tab === 3 ? Player.artistsFailed :
        Player.fetchFailed || (wide && searching && tab === 0 && (Player.playlistsFailed || Player.artistsFailed))
    readonly property int columns: Math.max(2, Math.min(5, Math.floor((list.width + 6) / (148 * Ui.scale))))
    readonly property bool recents: searching && !Player.query.trim() && Player.recentSearches.length > 0
    readonly property bool loading: feed ? Player.feed.loading : !queued && (Player.fetching || (Player.source === "local" && Player.scanning))
    readonly property string heading: Player.source === "history" ? Ui.history :
        Player.source === "favorites" ? Ui.t("Избранное", "Favorites") :
        Player.source === "search" ? Ui.search + " · SoundCloud" :
        Player.source === "artist" ? Player.artist.name || Ui.search :
        Player.source === "sc" ? qsTr("SoundCloud") : Player.source === "local" ? Ui.local :
        Player.source === "station" ? Ui.t("Станция", "Station") + " · " + (Player.collection.title || "") :
        Player.source === "cloudList" ? (root.remoteList?.title || Ui.playlists) : Player.listName
    radius: Ui.radius
    color: wide && !resultsPage ? Ui.panel : "transparent"
    GlassSurface {
        anchors.fill: parent
        visible: !root.wide && (!Ui.classic || root.queued || Ui.clearGlass)
        inset: true
        z: -1
    }
    Action {
        visible: root.profile && root.wide
        objectName: "artistBack"
        anchors.left: parent.left
        anchors.top: parent.top
        anchors.margins: 12
        z: 2
        flatStyle: true
        symbol: "party/back"
        label: Ui.t("Назад", "Back")
        onClicked: Ui.backFromArtist()
    }
    ColumnLayout {
        anchors.fill: parent
        anchors.margins: root.wide ? 18 : root.sidebar ? 12 : 10
        anchors.topMargin: root.sidebar && root.showGrip ? handle.height + 2 : anchors.margins
        anchors.bottomMargin: root.sidebar ? 8 : anchors.margins
        anchors.leftMargin: root.resultsPage ? Math.max(root.profile ? 52 : 34, (root.width - 760) / 2) : anchors.margins
        anchors.rightMargin: anchors.leftMargin
        spacing: root.sidebar ? 10 : 8
        Loader {
            Layout.fillWidth: true
            active: root.wide && root.profile
            visible: active
            sourceComponent: ArtistHeader { }
        }
        Loader {
            active: root.sidebar && !root.likesSidebar
            visible: active
            Layout.fillWidth: true
            sourceComponent: SourceHeader {
                trackCount: list.count
                hasMore: root.more
            }
        }
        RowLayout {
            visible: !root.resultsPage && (root.wide || root.queued)
            Layout.fillWidth: true
            spacing: 6
            Action {
                visible: root.queued || root.playlist
                objectName: "collectionBack"
                flatStyle: true
                extent: 26
                symbol: "party/back"
                label: Ui.t("Назад", "Back")
                onClicked: {
                    if (root.playlist && Ui.fromSearch) Ui.backToSearch()
                    else if (root.playlist) {
                        Ui.playlistCloud = Player.source === "cloudList" || (Player.online && Ui.prefs.sourceMode === "sc" &&
                            Player.localLists.some(entry => entry.spotify && entry.title === Player.listName))
                        Ui.page = "playlists"
                    }
                    else Ui.panelName = "tracks"
                }
            }
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: root.shared ? Ui.room : root.queued ? Ui.queue : root.heading
                color: root.currentPlaylist ? Ui.accent : Ui.ink
                size: root.wide ? 22 : root.width < 225 ? 15 : 17
                font.weight: root.queued ? Font.ExtraBold : Font.Bold
            }
            Action {
                objectName: "playCollection"
                visible: root.playlist
                text: root.wide && root.width > 675 ? Ui.t("Слушать", "Play") : ""
                enabled: !root.loading && list.count > 0 && !Player.room.guest
                extent: root.wide ? 32 : 26
                iconSize: 15
                symbol: "play"
                primary: true
                label: Ui.t("Слушать с начала", "Play from start")
                onClicked: {
                    Player.playFirst()
                    Ui.openTrackPlayer(false)
                }
            }
            PlaylistLike {
                playlist: root.remoteList
                extent: root.wide ? 32 : 26
            }
            Action {
                objectName: "editCurrentList"
                visible: root.playlist && (!root.cloud || !!root.remoteList?.own)
                extent: root.wide ? 32 : 26
                iconSize: 16
                symbol: "edit"
                label: Ui.t("Редактировать плейлист", "Edit playlist")
                onClicked: Player.editor.begin(root.cloud, Player.listName)
            }
            Action {
                visible: !root.queued && Ui.collectionOpen
                extent: root.wide ? 32 : 26
                iconSize: 15
                symbol: "topbar/window-close"
                label: root.playlist ? Ui.t("Выйти из плейлиста", "Exit playlist") : Ui.t("Выйти из станции", "Exit station")
                onClicked: Player.exitPlaylist()
            }
            Action {
                objectName: "historyRecapToggle"
                visible: root.canRecap
                text: root.showingRecap ? Ui.t("К списку", "Back to list") : Ui.t("Итоги", "Recap")
                symbol: root.showingRecap ? "party/back" : "equalizer"
                iconSize: 15
                extent: 29
                onClicked: root.showingRecap = !root.showingRecap
            }
            Action {
                objectName: root.queued ? "clearQueue" : "clearHistory"
                visible: root.shared ? !Player.room.guest && roomQueue.count > 0 : root.queued ? Player.canClearQueue : root.history && !root.showingRecap
                text: Ui.t("Очистить", "Clear")
                extent: 29
                textSize: root.queued ? 11 : 12
                flatStyle: root.queued
                paint: root.queued && !hovered ? Ui.settingsHint : Ui.ink
                enabled: root.shared ? roomQueue.count > 0 : root.queued ? Player.canClearQueue : list.count > 0
                onClicked: Ui.editRequested(root.shared ? "clearRoomQueue" : root.queued ? "clearQueue" : "clearHistory",
                                            -1, root.shared ? Player.room.state.code : "")
            }
            Action {
                visible: !root.queued && Player.source === "local"
                text: Ui.addFolder
                extent: 32
                symbol: "topbar/source-folder"
                onClicked: Ui.folderRequested()
            }
            Action {
                visible: !root.queued && Player.source === "local"
                text: Ui.t("Добавить файлы", "Add files")
                symbol: "party/plus"
                extent: 32
                onClicked: Ui.filesRequested()
            }
        }
        RowLayout {
            visible: root.idle
            Layout.alignment: Qt.AlignHCenter
            Layout.fillWidth: true
            Layout.maximumWidth: 560
            Layout.topMargin: Math.max(0, root.height * .16 - 38)
            Layout.bottomMargin: 6
            spacing: 10
            LabelText { text: Ui.search; size: 30; font.weight: Font.Bold; Layout.fillWidth: true }
            LabelText { text: qsTr("SoundCloud"); color: Ui.orange; size: 14; font.weight: Font.Bold }
        }
        RowLayout {
            visible: root.sidebar ? (!Ui.contextualSource || root.searching) :
                     root.wide && !root.profile && !(root.history && !Player.query && !root.historySearch)
            Layout.fillWidth: true
            id: searchBar
            property real expansion: root.idle ? 1 : 0
            Behavior on expansion {
                enabled: root.resultsPage && !Ui.reduced
                NumberAnimation {
                    duration: 420
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: [0.22, 1, 0.36, 1, 1, 1]
                }
            }
            Layout.maximumWidth: root.resultsPage ? 760 - 200 * expansion : Infinity
            Layout.alignment: Qt.AlignHCenter
            Layout.topMargin: root.resultsPage ? expansion * 4 : 0
            scale: 1 - 0.055 * Math.pow(1 - root.searchPhase, 2)
            readonly property real squeeze: root.searching && !Ui.reduced ? 4 * expansion * (1 - expansion) : 0
            transform: Scale {
                origin.x: searchBar.width / 2
                origin.y: searchBar.height / 2
                xScale: 1 + 0.026 * searchBar.squeeze
                yScale: 1 - 0.075 * searchBar.squeeze
            }
            spacing: 6
            SearchField {
                id: query
                objectName: "query"
                Layout.fillWidth: true
                Layout.minimumWidth: 30
                text: Player.query
                implicitHeight: root.resultsPage ? 46 + 8 * searchBar.expansion : root.sidebar ? 36 : 38
                font.pixelSize: Math.round((root.resultsPage ? 15 + 2 * searchBar.expansion : 13) * Ui.scale)
                horizontalAlignment: Text.AlignLeft
                iconSize: root.resultsPage ? 17 + 2 * searchBar.expansion : 16
                iconMargin: root.resultsPage ? 17 + 3 * searchBar.expansion : 11
                placeholderText: root.sidebar && root.searching && width > 186 * Ui.scale ? Ui.t("Поиск в SoundCloud", "Search SoundCloud") :
                                 root.history ? Ui.t("Поиск в истории", "Search history") :
                                 root.likesSidebar ? Ui.t("В лайках", "In likes") :
                                 root.sidebar ? Ui.search : root.searching ? Ui.t("Трек, плейлист или артист", "Track, playlist or artist") : Ui.search
                showShortcut: true
                onClearRequested: Player.search("")
                onTextEdited: Player.search(text)
                onAccepted: {
                    if (root.recents && recentQueries.choice >= 0)
                        recentQueries.openTerm(Player.recentSearches[recentQueries.choice])
                    else if (root.searching && text.trim() && Player.online) Player.refresh()
                }
                Keys.onUpPressed: event => recentQueries.moveChoice(event, -1)
                Keys.onDownPressed: event => recentQueries.moveChoice(event, 1)
                Keys.onEscapePressed: { Player.search(""); root.historySearch = false; focus = false }
                onActiveFocusChanged: {
                    if (!activeFocus && root.history) root.historySearch = false
                    if (!activeFocus) recentQueries.choice = -1
                }
            }
            Action {
                visible: root.sidebar && Ui.classic
                extent: 34
                iconSize: 17
                symbol: "player/shuffle"
                selected: Ui.prefs.shuffle
                label: Ui.t("Перемешать", "Shuffle")
                onClicked: Player.setOption("shuffle", !selected)
            }
            Loader {
                active: root.likesSidebar
                visible: active
                sourceComponent: SourceHeader { queueOnly: true }
            }
            Action {
                visible: root.wide && !root.history && !root.resultsPage
                extent: 38
                text: [Ui.t("По порядку", "Original order"), Ui.t("По названию", "By title"),
                       Ui.t("По артисту", "By artist"), Ui.t("По длине", "By length")][Player.order]
                onClicked: Player.sortBy((Player.order + 1) % 4)
            }
        }
        SearchTabs {
            visible: root.wide && root.searching && !root.idle
            Layout.fillWidth: true
        }
        RowLayout {
            visible: root.cloud && !root.queued && list.count > 0 &&
                     (Player.sessionState === "expired" || Player.sessionState === "denied")
            Layout.fillWidth: true
            spacing: 6
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                color: Ui.muted
                size: 12
                wrapMode: Text.Wrap
                text: Ui.t("Для синхронизации нужен вход", "Sign in to sync")
            }
            Action {
                text: Ui.t("Войти", "Sign in")
                enabled: !Player.signingIn
                extent: 29
                onClicked: Player.signInSoundCloud()
            }
        }
        Loader {
            Layout.fillWidth: true
            active: root.queued && Ui.hasTrack
            visible: active
            sourceComponent: QueueCurrent { }
        }
        LabelText {
            Layout.fillWidth: true
            visible: root.queued && !root.shared && Ui.hasTrack && Ui.prefs.repeat === 2
            text: Ui.t("Включён повтор трека", "Repeat track is on")
            color: Ui.muted
            size: 12
            wrapMode: Text.Wrap
        }
        RoomQueue {
            id: roomQueue
            visible: root.shared
            Layout.fillHeight: true
            Layout.fillWidth: true
        }
        ListView {
            id: recentQueries
            objectName: "recentQueries"
            ScrollBar.vertical: LiquidScrollBar { id: recentScroll; view: recentQueries; wheelStep: 82 }
            visible: root.recents
            Layout.maximumWidth: root.resultsPage ? 560 : Infinity
            Layout.alignment: Qt.AlignHCenter
            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            spacing: 4
            boundsBehavior: Flickable.StopAtBounds
            model: root.recents ? Player.recentSearches : []
            property int choice: -1
            onModelChanged: choice = -1
            function moveChoice(event, step) {
                event.accepted = visible && count > 0 && !query.inputMethodComposing && event.modifiers === Qt.NoModifier
                if (!event.accepted) return
                choice = choice < 0 && step < 0 ? count - 1 : (choice + step + count) % count
                if (choice === 0) positionViewAtBeginning()
                else positionViewAtIndex(choice, ListView.Contain)
            }
            function openTerm(term: string) {
                Player.search(term)
                if (Player.online) Player.refresh()
                query.forceActiveFocus()
            }
            header: RowLayout {
                id: recentTitle
                transform: Translate { y: recentScroll.displacement(recentTitle.y + recentTitle.height / 2) }
                width: ListView.view.width
                height: 40
                LabelText { text: Ui.t("Недавние запросы", "Recent searches"); font.weight: Font.Bold; size: 14; Layout.fillWidth: true }
                Action { text: Ui.t("Очистить", "Clear"); extent: 28; flatStyle: true; onClicked: Player.forgetSearch() }
            }
            delegate: RowLayout {
                id: recent
                required property int index
                readonly property real phase: !root.wide || Ui.reduced ? 1 :
                    Math.max(0, Math.min(1, (Math.min(root.searchPhase, searchBar.expansion) -
                        Math.min(0.35, 0.09 + index * 0.045)) / 0.65))
                opacity: Ui.waveFade(phase)
                transform: Translate { y: Ui.waveLift(recent.phase) + recentScroll.displacement(recent.y + recent.height / 2) }
                required property string modelData
                width: ListView.view.width
                Action {
                    id: queryButton
                    Layout.fillWidth: true
                    Layout.minimumWidth: 32
                    flatStyle: true
                    selected: recentQueries.choice === recent.index
                    surface: selected ? Ui.highlightSurface : "transparent"
                    Accessible.selected: selected
                    rounding: Math.min(13, Ui.radius)
                    label: recent.modelData
                    contentItem: RowLayout {
                        spacing: 13
                        Glyph {
                            progress: queryButton.motion
                            pressure: queryButton.pressure
                            Layout.leftMargin: 10
                            Layout.preferredWidth: 16; Layout.preferredHeight: 16
                            name: "history"; ink: Ui.muted
                        }
                        LabelText { text: recent.modelData; size: 14; Layout.fillWidth: true; Layout.minimumWidth: 0 }
                    }
                    onClicked: recentQueries.openTerm(recent.modelData)
                }
                Action {
                    extent: 28
                    iconSize: 14
                    symbol: "player/search-clear"
                    label: Ui.t("Удалить запрос «%1»", "Remove “%1”").arg(recent.modelData)
                    flatStyle: true
                    onClicked: Player.forgetSearch(recent.modelData)
                }
            }
        }
        Loader {
            id: pinned
            active: root.sidebar && !root.feed && Player.pinCurrent
            visible: active
            Layout.fillWidth: true
            Layout.preferredHeight: 50
            Layout.bottomMargin: -5
            sourceComponent: PinnedTrack { inlineDuration: true }
        }
        Loader {
            active: root.showingRecap
            visible: active
            Layout.fillWidth: true
            Layout.fillHeight: true
            sourceComponent: HistoryRecap { }
        }
        TrackListView {
            id: list
            canLocate: root.sidebar && !Ui.stripVisible
            pinnedTrack: pinned.item as Item
            visible: !root.shared && !root.recents && !root.showingRecap
            objectName: "trackList"
            layer.enabled: root.sidebar && visible && contentHeight > height &&
                           GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
            layer.effect: MultiEffect {
                maskEnabled: true
                maskSource: listMask
                maskThresholdMin: 0.5
                maskSpreadAtMin: 1.0
            }
            MouseArea {
                id: reorder
                objectName: "queueDrag"
                parent: list
                width: 32
                height: list.height
                z: 8
                visible: root.queued && !root.shared
                preventStealing: true
                cursorShape: fromRow >= 0 ? Qt.ClosedHandCursor : Qt.OpenHandCursor
                property int fromRow: -1
                property int targetRow: -1
                property int lower: 0
                property int upper: 0
                property real pitch: 44
                property real startY: 0
                property real grabOffset: 0
                property string title
                property string artistName
                property string coverUrl
                property string trackKey
                readonly property real previewY: Math.max(startY + (lower - fromRow) * pitch,
                    Math.min(startY + (upper - fromRow) * pitch, mouseY + list.contentY - grabOffset))
                function updateTarget() {
                    if (fromRow >= 0) targetRow = fromRow + Math.round((previewY - startY) / pitch)
                }
                function cancelMove() { fromRow = -1; targetRow = -1 }
                onPressed: mouse => {
                    const y = mouse.y + list.contentY
                    const index = list.indexAt(mouse.x, y)
                    const item = index < 0 ? null : list.itemAtIndex(index) as TrackRow
                    if (!item || y < item.y + item.headingHeight || item.lastRow <= item.firstRow) {
                        mouse.accepted = false
                        return
                    }
                    list.cancelFlick()
                    startY = item.y + item.headingHeight
                    grabOffset = y - startY
                    pitch = item.rowHeight + list.spacing
                    lower = item.firstRow
                    upper = item.lastRow
                    title = item.model.trackTitle || ""
                    artistName = item.model.artist || ""
                    coverUrl = item.model.artwork || ""
                    trackKey = item.model.trackKey
                    targetRow = index
                    fromRow = index
                }
                onPositionChanged: updateTarget()
                onCanceled: cancelMove()
                onVisibleChanged: if (!visible) cancelMove()
                onReleased: {
                    updateTarget()
                    const from = fromRow, to = targetRow
                    cancelMove()
                    if (from >= 0 && to !== from) Player.moveQueued(from, to)
                }
                Connections {
                    target: Player.queue
                    function onModelAboutToBeReset() { reorder.cancelMove() }
                    function onRowsAboutToBeRemoved() { reorder.cancelMove() }
                    function onRowsAboutToBeInserted() { reorder.cancelMove() }
                    function onRowsAboutToBeMoved() { reorder.cancelMove() }
                }
                Timer {
                    running: reorder.fromRow >= 0
                    interval: 16
                    repeat: true
                    onTriggered: {
                        const y = reorder.mouseY
                        const delta = y < 36 ? y - 36 : Math.max(0, y - list.height + 36)
                        if (!delta || (delta < 0 && reorder.targetRow === reorder.lower)
                                   || (delta > 0 && reorder.targetRow === reorder.upper)) return
                        list.contentY = list.originY + Math.max(0, Math.min(list.contentHeight - list.height,
                            list.contentY - list.originY + Math.max(-11, Math.min(11, delta * .25))))
                        reorder.updateTarget()
                    }
                }
                Rectangle {
                    visible: reorder.fromRow >= 0
                    y: reorder.previewY - list.contentY
                    width: list.width
                    height: reorder.pitch - list.spacing
                    radius: Math.min(Ui.radius, 12)
                    color: Ui.tint(Ui.popup, Ui.accent, .14)
                    border.color: Ui.alpha(Ui.bright, .28)
                    scale: !visible || Ui.reduced ? 1 : .98
                    Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : 160 } }
                    RowLayout {
                        anchors.fill: parent
                        anchors.margins: 5
                        spacing: 9
                        Glyph { name: "queue/queue-grip"; ink: Ui.bright; Layout.preferredWidth: 17; Layout.preferredHeight: 18 }
                        Art { url: reorder.coverUrl; sleeveKey: reorder.trackKey; radius: 6; Layout.preferredWidth: 30; Layout.preferredHeight: 30 }
                        ColumnLayout {
                            Layout.fillWidth: true
                            Layout.minimumWidth: 0
                            spacing: 1
                            LabelText { text: reorder.title; Layout.fillWidth: true; Layout.minimumWidth: 0; size: 12; font.weight: Font.Bold }
                            LabelText { text: reorder.artistName; Layout.fillWidth: true; Layout.minimumWidth: 0; size: 11; color: Ui.settingsHint }
                        }
                        LabelText { text: (reorder.targetRow + 1).toString(); size: 11; color: Ui.bright; Layout.rightMargin: 6 }
                    }
                }
            }
            readonly property bool showingResults: root.wide && root.searching && !root.idle && (count > 0 || root.hasArtists || root.hasLists)
            property real resultPhase: 1
            onShowingResultsChanged: if (showingResults && !Ui.reduced) showResults.restart()
            NumberAnimation {
                id: showResults
                target: list; property: "resultPhase"
                from: 0; to: 1; duration: 560
            }
            opacity: showingResults && !Ui.reduced ? Ui.waveFade(resultPhase) : locateOpacity

            Layout.fillWidth: true
            Layout.fillHeight: true
            clip: true
            reuseItems: true
            cacheBuffer: root.sidebar ? 216 : 160
            boundsBehavior: Flickable.StopAtBounds
            // Append rows in place so each new page keeps the current scroll position.
            ListModel {
                id: playlistRows
                readonly property int rows: root.tab === 2 ? Math.ceil(Player.searchPlaylists.length / root.columns) : 0
                onRowsChanged: {
                    if (count > rows) remove(rows, count - rows)
                    while (count < rows) append({ rowNumber: count })
                }
            }
            model: root.shared || (root.sidebar && Ui.switchingSource) ? null :
                   root.queued ? Player.queue : root.feed ? Player.feed :
                   root.tab === 2 ? playlistRows : root.tab === 3 ? null : Player.library
            header: root.history && root.wide && list.count > 0 ? recentHeader :
                    root.searching && root.wide && (root.hasArtists || (root.tab === 0 && (list.count || root.hasLists))) ? searchHeader : null
            function fillShortPage() {
                if (visible && root.profile && Player.hasMore && !Player.fetching && !Player.fetchFailed &&
                    !Player.query.trim() && contentHeight > 0 && contentHeight <= height) Player.loadMore()
            }
            onContentHeightChanged: Qt.callLater(fillShortPage)
            onHeightChanged: Qt.callLater(fillShortPage)
            function revealHeader() {
                if (!root.wide || moving || !(root.history || root.searching)) return
                forceLayout()
                positionViewAtBeginning()
            }
            onHeaderItemChanged: if (headerItem && (root.history || root.searching))
                Qt.callLater(revealHeader)
            footer: !root.queued && root.more ? moreButton : null
            onMovementEnded: {
                if (root.feed) {
                    if (contentY + height >= originY + contentHeight - 160) Player.feed.loadMore()
                    return
                }
                if (!root.queued && root.more && !(root.tab === 2 ? Player.playlistsFailed : Player.fetchFailed) &&
                    contentY + height >= originY + contentHeight - 160)
                    root.tab === 2 ? Player.loadMorePlaylists() : Player.loadMore()
            }
            section.property: root.history ? "day" : ""
            section.delegate: dayHeading
            spacing: root.queued || root.history || root.resultsPage ? 2 : 0
            delegate: root.tab === 2 ? playlistRow : root.resultsPage ? searchRow : standardRow
            Component {
                id: playlistRow
                Row {
                    id: strip
                    required property int index
                    readonly property int first: index * root.columns
                    width: list.width
                    spacing: 6
                    transform: Translate { y: trackScroll.displacement(strip.y + strip.height / 2) }
                    Repeater {
                        model: Player.searchPlaylists.slice(strip.first, strip.first + root.columns)
                        delegate: SearchPlaylistCard {
                            view: list
                            width: (list.width + 6) / root.columns - 6
                            firstIndex: strip.first
                        }
                    }
                }
            }
            Component {
                id: standardRow
                TrackRow {
                    queued: root.queued
                    inlineDuration: root.sidebar
                    feed: root.feed
                    movingFrom: reorder.fromRow
                    movingTo: reorder.targetRow
                    wide: root.wide
                    scrollOffset: trackScroll.displacement(y + height / 2)
                    // Stagger by visible position, including after scrolling and delegate reuse.
                    readonly property real depth: root.transitioning ?
                        Math.max(0, Math.min(1, (y - list.contentY) / Math.max(1, list.height))) : 0
                    wavePhase: !root.transitioning ? 1 : Math.max(0, Math.min(1,
                        root.departure > 0 ? 1 - (root.departure - (1 - depth) * 0.15) / 0.28
                                           : (root.rowArrival - 0.29 - depth * 0.20) / 0.51))
                }
            }
            Component {
                id: searchRow
                ResultRow {
                    id: hit
                    readonly property real phase: !list.showingResults || Ui.reduced ? 1 :
                        Math.max(0, Math.min(1, (list.resultPhase - Math.min(0.4, 0.2 + index * 0.04)) / 0.6))
                    opacity: Ui.waveFade(phase)
                    transform: Translate { y: Ui.waveLift(hit.phase) + trackScroll.displacement(hit.y + hit.height / 2) }
                    visible: !root.searching || root.tab === 1 || index > 0
                    height: visible ? implicitHeight : 0
                    width: list.width
                }
            }
            moveDisplaced: Transition {
                enabled: !Ui.reduced
                NumberAnimation { property: "y"; duration: 260; easing.type: Easing.InOutCubic }
            }
            ScrollBar.vertical: LiquidScrollBar {
                id: trackScroll
                view: list
                parent: root
                x: list.parent.x + list.x + list.width - width + 9
                y: list.parent.y + list.y
                height: list.height
                elastic: !root.transitioning
                wheelStep: (root.sidebar ? 98 : 126) * Ui.scale
            }
            Loader {
                anchors.fill: parent
                active: root.resultsPage && !list.count && root.loading && !root.hasArtists && !root.hasLists
                sourceComponent: LoadingRows { }
            }
            EmptyState {
                id: empty
                visible: !list.count && !pinned.active && !root.hasArtists && !root.hasLists && !root.more &&
                         !(root.resultsPage && root.loading) && !(root.idle && Player.online)
                readonly property bool needsLogin: root.cloud && (!Player.online || Player.sessionState === "expired")
                readonly property bool filtered: !root.queued && !root.feed && !root.loading && !root.failed &&
                                                 !needsLogin && !!Player.query.trim()
                symbol: root.loading ? "" : root.queued ? "queue/toggle" : filtered ? "search" :
                        root.history ? "topbar/history" : "topbar/tracks"
                detail: root.queued ? Ui.t("Наведи курсор на трек и нажми «В очередь».", "Hover over a track and click “Add to queue”.") :
                        filtered && !root.searching ? Ui.t("Попробуй другое название или имя артиста.", "Try another title or artist name.") : ""
                title: root.loading ? Ui.t("Загрузка…", "Loading…") :
                          root.queued ? Ui.t("Очередь пуста", "Queue is empty") :
                          root.cloud && !Player.online ? Ui.t("Войди, чтобы открыть библиотеку SoundCloud", "Sign in to browse SoundCloud") :
                          root.failed ? Ui.t("Ошибка загрузки", "Could not load results") :
                          root.feed ? Ui.t("Нет треков под этот фильтр", "No tracks match this filter") :
                          root.sidebar && root.searching && Player.query.trim() ? Ui.t("Треки не найдены", "No tracks found") :
                          root.searching && !Player.query.trim() ? Ui.t("Найди трек, плейлист или артиста", "Find a track, playlist or artist") :
                          root.tab === 2 ? Ui.t("Плейлисты не найдены", "No playlists found") :
                          root.tab === 3 ? Ui.t("Артисты не найдены", "No artists found") :
                          root.tab === 1 ? Ui.t("Треки не найдены", "No tracks found") :
                          root.profile ? Ui.t("Ничего не найдено", "No matches") :
                          Player.query ? Ui.t("Ничего не найдено", "No matches") :
                          root.history ? Ui.t("История пока пуста", "No listening history yet") : Ui.t("Здесь пока нет треков", "No tracks yet")
                Action {
                    visible: root.queued && list.height >= 205 * Ui.scale
                    Layout.alignment: Qt.AlignHCenter
                    text: Ui.t("Выбрать треки", "Choose tracks")
                    extent: 33
                    paint: Ui.glassLight
                    surface: Ui.highlightSurface
                    onClicked: Ui.panelName = "tracks"
                }
                Action {
                    objectName: "resetTrackSearch"
                    visible: empty.filtered && !root.searching
                    Layout.alignment: Qt.AlignHCenter
                    text: Ui.t("Сбросить поиск", "Clear search")
                    onClicked: {
                        if (root.history) root.historySearch = true
                        Player.search("")
                        if (query.visible) query.forceActiveFocus()
                    }
                }
                Action {
                    visible: !root.loading && !root.queued && Player.online && Player.sessionState !== "expired" && (root.failed || (root.searching && !!Player.query.trim()))
                    Layout.alignment: Qt.AlignHCenter
                    text: root.failed ? Ui.t("Повторить", "Retry") :
                          root.sidebar || root.tab ? Ui.t("Все результаты", "All results") : Ui.t("Новый поиск", "New search")
                    onClicked: {
                        if (root.feed) Player.feed.retry()
                        else if (root.failed) Player.refresh()
                        else if (root.sidebar) { Ui.searchTab = 0; Ui.openSource() }
                        else if (root.tab) Ui.searchTab = 0
                        else { Player.search(""); query.forceActiveFocus() }
                    }
                }
                Action {
                    visible: !root.loading && !root.queued && empty.needsLogin
                    enabled: !Player.signingIn
                    Layout.alignment: Qt.AlignHCenter
                    text: Ui.t("Войти в SoundCloud", "Sign in to SoundCloud")
                    surface: Ui.orange
                    paint: "#2b1d12"
                    onClicked: Player.signInSoundCloud()
                }
                Action {
                    visible: !root.loading && !root.queued && !root.feed && !Player.query && Player.source === "local"
                    Layout.alignment: Qt.AlignHCenter
                    text: Ui.addFolder
                    surface: root.cloud ? Ui.orange : Ui.fill
                    paint: root.cloud ? "#23150b" : Ui.ink
                    onClicked: Ui.folderRequested()
                }
            }
        }
        SwitchRow {
            objectName: "queueAutoplay"
            visible: root.queued && !root.shared && (Ui.hasTrack ? Player.currentKey.startsWith("sc:") : Ui.prefs.sourceMode === "sc")
            label: Ui.t("Автоплей станций", "Station autoplay")
            checked: Ui.prefs.stationAutoplay
            onToggle: Player.setOption("stationAutoplay", !checked)
        }
    }
    Component {
        id: searchHeader
        SearchHeader {
            id: searchTop
            width: list.width
            view: list
            columns: root.columns
            onHeightChanged: if (height > 0) Qt.callLater(list.revealHeader)
            transform: Translate { y: trackScroll.displacement(searchTop.y + searchTop.height / 2) }
        }
    }
    Component {
        id: moreButton
        Item {
            id: footer
            transform: Translate { y: trackScroll.displacement(footer.y + footer.height / 2) }
            width: list.width
            height: 48
            Action {
                anchors.centerIn: parent
                enabled: !root.loading
                text: root.loading ? Ui.t("Загрузка…", "Loading…") : root.failed ? Ui.t("Повторить", "Retry") : Ui.t("Загрузить ещё", "Load more")
                onClicked: {
                    if (root.feed) {
                        if (root.failed) Player.feed.retry()
                        else Player.feed.loadMore()
                    } else if (root.tab === 2) Player.loadMorePlaylists()
                    else Player.loadMore()
                }
            }
        }
    }
    Component {
        id: recentHeader
        HistoryStrip {
            id: historyTop
            transform: Translate { y: trackScroll.displacement(historyTop.y + historyTop.height / 2) }
            width: list.width
            arrival: Ui.reduced ? 1 : Math.max(0, (root.pageEntry - 0.29) / 0.71)
        }
    }
    Component {
        id: dayHeading
        LabelText {
            id: day
            transform: Translate { y: trackScroll.displacement(day.y + day.height / 2) }
            required property string section
            objectName: "historyDay"
            width: list.width
            height: root.wide ? 38 : 28
            color: Ui.bright
            size: root.wide ? 16 : 13
            text: {
                if (!section) return ""
                const now = new Date()
                if (section === Qt.formatDate(now, "yyyy-MM-dd")) return Ui.t("Сегодня", "Today")
                now.setDate(now.getDate() - 1)
                if (section === Qt.formatDate(now, "yyyy-MM-dd")) return Ui.t("Вчера", "Yesterday")
                const date = new Date(section + "T12:00:00")
                return date.toLocaleDateString(Qt.locale(Ui.ru ? "ru_RU" : "en_US"), Ui.ru ? "d MMMM yyyy" : "MMMM d, yyyy")
            }
        }
    }
    Connections {
        target: Ui
        // The shared model resets before Player.source notifies the page loader.
        // Detach the outgoing list so it never builds rows for the grid.
        function onChangingCatalog(grid) {
            if (grid && root.wide) list.model = null
        }
        function onLeavingSource() {
            if (root.wide && Ui.displayedPage === "tracks" && Ui.page === "player")
                Ui.browsePosition = { source: Player.source, query: Player.query, key: Player.listName,
                                      tab: Ui.searchTab, offset: Math.max(0, list.contentY - list.originY) }
        }
        function onCaptureArtistScroll() {
            if (root.visible && (root.wide ? Ui.page === "tracks" : Ui.page === "player"))
                Ui.artistOrigin.offset = Math.max(0, list.contentY - list.originY)
        }
        function onRestoreBrowseScroll(offset: real) {
            if (root.wide !== (Ui.page === "tracks")) return
            Qt.callLater(() => {
                if (!list || !root.visible) return
                list.forceLayout()
                list.contentY = list.originY + Math.max(0, Math.min(offset, list.contentHeight - list.height))
            })
        }
        function onRecapRequested() {
            if (root.canRecap && Ui.page === "tracks") root.showingRecap = true
        }
        function onSearchRequested() {
            if (root.queued || Ui.page !== (root.wide ? "tracks" : "player")) return
            if (root.wide && root.history) {
                root.showingRecap = false
                root.historySearch = true
            }
            if (query.visible) { query.forceActiveFocus(); query.selectAll() }
        }
    }
}
