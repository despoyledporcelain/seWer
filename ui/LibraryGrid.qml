import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

Item {
    id: root
    clip: true
    property real landing: 1
    property real arrival: 1
    NumberAnimation {
        id: enter
        target: root; property: "arrival"
        from: 0; to: 1; duration: 560
    }
    Component.onCompleted: if (!Ui.reduced && landing === 1 && countReady) enter.start()
    readonly property bool countReady: grid.count > 0
    onCountReadyChanged: if (countReady && !query.activeFocus && !Ui.reduced && landing === 1 && Ui.libraryView === grid) enter.restart()
    readonly property bool cloud: Player.source === "sc"
    readonly property bool loading: cloud ? Player.fetching : Player.scanning
    Loader {
        id: welcome
        anchors.fill: parent
        active: Ui.emptyLibrary
        sourceComponent: WelcomePane {}
    }
    GridView {
        id: grid
        objectName: "libraryGrid"
        anchors.fill: parent
        anchors.leftMargin: 15
        anchors.rightMargin: 15
        visible: !welcome.active
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        reuseItems: true
        cacheBuffer: Math.round(cellHeight * 1.2)
        highlightMoveDuration: 0
        // Reserve scrollable space without putting the editor in GridView's focus scope.
        header: Item { width: grid.width; height: 60 }
        readonly property real scrolled: headerItem ? Math.max(0, contentY - headerItem.y) : 0
        property real pivot: 0
        property bool peek: false
        Timer {
            running: grid.peek && !grid.moving && !gridScroll.pressed && !query.activeFocus && !query.hovered
            interval: 2200
            onTriggered: grid.peek = false
        }
        onScrolledChanged: {
            if (scrolled < 8 || Ui.transfer || !(moving || gridScroll.pressed)) {
                pivot = scrolled
                if (scrolled < 8 || Ui.transfer) peek = false
                return
            }
            if (peek) {
                pivot = Math.min(pivot, scrolled)
                if (scrolled - pivot > 14) { peek = false; pivot = scrolled }
            } else {
                pivot = Math.max(pivot, scrolled)
                if (pivot - scrolled > 24) { peek = true; pivot = scrolled }
            }
        }
        // A pending window resize can reflow the current delegate *after*
        // the loader and GridView have already reported their new dimensions.
        Connections {
            target: grid.currentItem
            enabled: !!Ui.transfer?.back
            function onYChanged() { Qt.callLater(grid.alignLanding) }
        }
        function alignLanding() {
            if (Ui.transfer?.back && Ui.libraryView === grid) centerCurrent()
        }
        onCellWidthChanged: if (Ui.transfer?.back) Qt.callLater(alignLanding)
        onHeightChanged: if (Ui.transfer?.back) Qt.callLater(alignLanding)
        readonly property int columns: Math.max(1, Math.floor(width / 146))
        cellWidth: Math.max(1, Math.floor(width / columns))
        cellHeight: cellWidth + Math.round(49 * Ui.scale)
        model: Player.library
        delegate: LibraryCard {
            id: tile
            transform: Translate {
                y: gridScroll.displacement(tile.y + tile.height / 2)
                x: gridScroll.columnShift(tile.index, grid.columns)
            }
            arrival: Ui.reduced ? 1 : root.arrival
            viewportY: arrival < 1 ? y - grid.contentY : 0
            landing: root.landing
            landingIndex: grid.currentIndex
            columnCount: grid.columns
        }
        // Locate by identity after sorting or changing tracks. An index saved
        // on the last card click may now point to a different album.
        function focusPlaying(): Item {
            const row = Player.locate()
            if (row < 0 || row >= count) return null
            cancelFlick()
            currentIndex = row
            forceLayout()
            if (row < columns) positionViewAtBeginning()
            else positionViewAtIndex(row, GridView.Center)
            forceLayout()
            centerCurrent()
            return currentItem?.artSlot ?? null
        }
        function centerCurrent() {
            if (currentItem && currentIndex >= columns) {
                const mid = currentItem.y + cellHeight / 2
                contentY = Math.max(originY, Math.min(originY + contentHeight - height, mid - height / 2))
            }
        }
        Component.onCompleted: {
            Ui.libraryView = grid
            focusPlaying()
        }
        Connections {
            target: Ui
            function onChangingCatalog(toGrid) {
                if (!toGrid) grid.model = null
            }
            function onCaptureArtistScroll() {
                if (Ui.page === "tracks") Ui.artistOrigin.offset = Math.max(0, grid.contentY - grid.originY)
            }
            function onRestoreBrowseScroll(offset: real) {
                grid.forceLayout()
                grid.contentY = grid.originY + Math.max(0, Math.min(offset, grid.contentHeight - grid.height))
            }
        }
        Component.onDestruction: if (Ui.libraryView === grid) Ui.libraryView = null
        ScrollBar.vertical: LiquidScrollBar {
            id: gridScroll
            view: grid
            parent: root
            x: grid.x + grid.width - width + 10
            y: grid.y
            height: grid.height
            elastic: smoothWheel && root.arrival === 1
            wheelStep: Math.min(175, grid.cellHeight * 0.68)
            smoothWheel: !Ui.transfer && root.landing === 1
        }
    }
    RowLayout {
        id: toolbar
        visible: grid.visible && opacity > 0
        opacity: Math.max(0, 1 - grid.scrolled / 45) * (1 - query.overlayAmount)
        x: grid.x + 9
        y: 6 - Math.min(60, grid.scrolled)
        width: grid.width - 18
        height: 38
        spacing: 12
        Column {
            Layout.minimumWidth: 85 * Ui.scale
            spacing: 2
            LabelText {
                text: root.cloud ? Ui.t("Лайки","Likes") : Player.source === "favorites" ? Ui.t("Избранное","Favorites") : Ui.t("Все треки","All tracks")
                size: 15
                font.weight: Font.Bold
            }
            LabelText {
                text: root.loading ? Ui.t("Загрузка…","Loading…") :
                      Player.query ? Ui.t("%1 из %2", "%1 of %2").arg(grid.count).arg(Player.libraryTotal) : String(Player.libraryTotal)
                size: 11
                color: Ui.settingsHint
            }
        }
        Item {
            id: searchSlot
            Layout.fillWidth: true
            Layout.minimumWidth: 50
            Layout.fillHeight: true
        }
        Choice {
            objectName: "librarySorting"
            visible: !root.cloud
            Layout.preferredWidth: Math.round(332 * Ui.scale)
            Layout.preferredHeight: 38
            readonly property var modes: [0, 2, 1, 3]
            labels: [Ui.t("Исходный","Original"), Ui.t("Артист","Artist"), Ui.t("Название","Title"), Ui.t("Длина","Length")]
            selected: modes.indexOf(Player.order)
            onChosen: index => Player.sortBy(modes[index])
        }
        Action {
            enabled: Player.libraryTotal > 0
            selected: Ui.prefs.shuffle
            text: !root.cloud && grid.width < 760 * Ui.scale ? "" : Ui.t("Случайно","Shuffle")
            label: selected ? Ui.t("Выключить перемешивание", "Turn shuffle off") : Ui.t("Перемешать","Shuffle")
            textSize: 12; symbol: "player/shuffle"; iconSize: 17; rounding: 12
            surface: selected ? Ui.alpha(Ui.accent,0.10) : Ui.fill
            paint: selected ? Ui.accent : Ui.muted
            onClicked: Player.setOption("shuffle", !selected)
        }
    }
    SearchField {
        id: query
        objectName: "libraryQuery"
        visible: grid.visible
        // One editor keeps the caret and IME composition intact as the list changes.
        property bool floatingEdit: false
        readonly property real inlineWidth: Math.min(400, searchSlot.width)
        readonly property real inlineX: toolbar.x + searchSlot.x + (searchSlot.width - inlineWidth) / 2
        overlayAmount: floatingEdit || grid.peek ? 1 : 0
        Behavior on overlayAmount {
            NumberAnimation { duration: Ui.reduced ? 0 : 230; easing.type: Easing.OutCubic }
        }
        width: Math.round(inlineWidth + (Math.min(400, root.width - 48) - inlineWidth) * overlayAmount)
        x: Math.round(inlineX + ((root.width - width) / 2 - inlineX) * overlayAmount)
        y: toolbar.y + (9 - toolbar.y) * overlayAmount
        opacity: Math.max(0, 1 - grid.scrolled / 48) * (1 - overlayAmount) + overlayAmount
        horizontalAlignment: Text.AlignLeft
        placeholderText: width < 205 * Ui.scale ? Ui.search : Ui.t("Поиск в библиотеке", "Search library")
        showShortcut: true
        text: Player.query
        function filter(term: string) {
            grid.cancelFlick()
            Player.search(term)
            grid.positionViewAtBeginning()
        }
        onActiveFocusChanged: {
            floatingEdit = activeFocus && (grid.peek || grid.scrolled > 8)
            if (!activeFocus) grid.peek = false
        }
        onTextEdited: filter(text)
        onAccepted: {
            if (grid.count < 1) return
            grid.currentIndex = 0
            grid.positionViewAtBeginning()
            grid.currentItem?.focusCard()
        }
        Keys.onEscapePressed: { if (text) filter(""); focus = false }
        onClearRequested: filter("")
        Connections {
            target: grid
            function onScrolledChanged() {
                if (query.activeFocus && grid.scrolled > 8) query.floatingEdit = true
            }
        }
        Connections {
            target: Ui
            function onSearchRequested() {
                if (Ui.page !== "tracks" || !query.visible) return
                grid.cancelFlick()
                query.forceActiveFocus()
                query.selectAll()
            }
        }
    }
    EmptyState {
        id: empty
        visible: !grid.count && !welcome.active
        readonly property bool filtered: !root.loading && !Player.fetchFailed && !!Player.query
        symbol: filtered ? "search" : root.loading ? "" : root.cloud ? "heart0" : "topbar/tracks"
        title: root.loading ? Ui.t("Загрузка…","Loading…") : Player.fetchFailed ? Ui.t("Не удалось загрузить","Could not load") :
               filtered ? Ui.t("Треки не найдены","No tracks found") : root.cloud ? Ui.t("Лайков пока нет","No likes yet") : Ui.t("Треков пока нет","No tracks yet")
        detail: filtered ? Ui.t("Попробуй другое название или имя артиста.", "Try another title or artist name.") : ""
        Action {
            objectName: "resetLibrarySearch"
            Layout.alignment: Qt.AlignHCenter
            visible: empty.filtered
            text: Ui.t("Сбросить поиск", "Clear search")
            onClicked: { Player.search(""); Ui.searchRequested() }
        }
        Action {
            Layout.alignment: Qt.AlignHCenter
            visible: !root.loading && Player.fetchFailed
            text: Ui.t("Повторить","Retry")
            onClicked: Player.refresh()
        }
    }
}
