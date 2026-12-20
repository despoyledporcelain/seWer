import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

Item {
    id: root
    property real landing: 1
    property real arrival: 1
    NumberAnimation {
        id: enter
        target: root; property: "arrival"
        from: 0; to: 1; duration: 560
    }
    Component.onCompleted: if (!Ui.reduced && landing === 1 && countReady) enter.start()
    readonly property bool countReady: grid.count > 0
    onCountReadyChanged: if (countReady && !Ui.reduced && landing === 1 && Ui.libraryView === grid) enter.restart()
    readonly property bool cloud: Player.source === "sc"
    readonly property bool loading: cloud ? Player.fetching : Player.scanning
    readonly property bool welcome: Player.source === "local" && !Player.online && !Ui.prefs.musicFolder && !Player.libraryTotal && !loading
    GridView {
        id: grid
        objectName: "libraryGrid"
        anchors.fill: parent
        anchors.leftMargin: 15
        anchors.rightMargin: 15
        visible: !root.welcome
        clip: true
        boundsBehavior: Flickable.StopAtBounds
        reuseItems: true
        highlightMoveDuration: 0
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
        cellHeight: cellWidth + Math.round(44 * Ui.scale)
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
        header: Item {
            id: gridHeader
            transform: Translate { y: gridScroll.displacement(gridHeader.y + gridHeader.height / 2) }
            width: grid.width
            height: 66
            RowLayout {
                anchors.fill: parent
                anchors.leftMargin: 9
                anchors.rightMargin: 9
                anchors.topMargin: 6
                anchors.bottomMargin: 22
                spacing: 14
                Column {
                    spacing: 2
                    LabelText {
                        text: root.cloud ? Ui.t("ЛАЙКИ","LIKES") : Player.source === "favorites" ? Ui.t("ИЗБРАННОЕ","FAVORITES") : Ui.t("ВСЕ ТРЕКИ","ALL TRACKS")
                        size: 10
                        font.letterSpacing: 1.1
                        color: "#60ffffff"
                    }
                    LabelText {
                        text: root.loading ? Ui.t("Загрузка…","Loading…") : String(Player.libraryTotal)
                        size: 10
                        color: "#50ffffff"
                    }
                }
                Item {
                    Layout.fillWidth: true
                    Layout.minimumWidth: 50
                    Layout.fillHeight: true
                    Field {
                        id: query
                        objectName: "libraryQuery"
                        anchors.centerIn: parent
                        width: Math.min(400,parent.width)
                        horizontalAlignment: Text.AlignHCenter
                        leftPadding: 32
                        rightPadding: 32
                        placeholderText: Ui.t("поиск  (Ctrl+F)", "search  (Ctrl+F)")
                        text: Player.query
                        onTextEdited: Player.search(text)
                        Keys.onEscapePressed: { Player.search(""); focus = false }
                        background: Rectangle { radius: 13; color: query.activeFocus ? "#11ffffff" : "#0affffff" }
                        Glyph {
                            anchors.left: parent.left
                            anchors.leftMargin: 13
                            anchors.verticalCenter: parent.verticalCenter
                            width: 12; height: 12; name: "search"; ink: "#70ffffff"
                        }
                        Action {
                            visible: !!query.text
                            anchors.right: parent.right
                            anchors.rightMargin: 5
                            anchors.verticalCenter: parent.verticalCenter
                            extent: 24; iconSize: 14; symbol: "player/search-clear"; flatStyle: true
                            label: Ui.t("Очистить поиск", "Clear search")
                            onClicked: { Player.search(""); query.forceActiveFocus() }
                        }
                        Connections {
                            target: Ui
                            function onSearchRequested() {
                                grid.positionViewAtBeginning()
                                query.forceActiveFocus()
                                query.selectAll()
                            }
                        }
                    }
                }
                Row {
                    visible: !root.cloud
                    spacing: 3
                    Repeater {
                        model: [Ui.t("ПО ДАТЕ","BY DATE"),Ui.t("ПО АРТИСТУ","BY ARTIST"),Ui.t("ПО НАЗВАНИЮ","BY TITLE"),Ui.t("ПО ДЛИНЕ","BY LENGTH")]
                        delegate: Action {
                            required property int index
                            required property string modelData
                            readonly property int mode: [0,2,1,3][index]
                            extent: 23
                            rounding: 6
                            text: modelData
                            textSize: 9.5
                            selected: Player.order === mode
                            surface: selected ? "#12ffffff" : "transparent"
                            paint: selected || hovered ? "#aaffffff" : "#60ffffff"
                            onClicked: Player.sortBy(mode)
                        }
                    }
                }
                Action {
                    enabled: Player.libraryTotal > 0
                    selected: Ui.prefs.shuffle
                    text: !root.cloud && grid.width < 755 ? "" : Ui.t("Случайно","Shuffle")
                    label: Ui.t("Случайно","Shuffle")
                    textSize: 11; symbol: "player/shuffle"; iconSize: 13; rounding: 12
                    surface: selected ? Ui.alpha(Ui.accent,0.10) : Ui.fill
                    paint: selected ? Ui.accent : Ui.muted
                    onClicked: Player.setOption("shuffle", !selected)
                }
            }
        }
    }
    ColumnLayout {
        anchors.centerIn: parent
        visible: !grid.count
        spacing: 18
        Glyph {
            visible: root.welcome
            Layout.alignment: Qt.AlignHCenter
            Layout.preferredWidth: 48; Layout.preferredHeight: 48
            name: "examples/note-placeholder"; ink: Ui.muted
        }
        LabelText {
            Layout.alignment: Qt.AlignHCenter
            size: root.welcome ? 22 : 14
            color: root.welcome ? Ui.ink : Ui.muted
            text: root.welcome ? Ui.t("добро пожаловать в seWer","welcome to seWer") :
                  root.loading ? Ui.t("Загрузка…","Loading…") : Player.fetchFailed ? Ui.t("Не удалось загрузить","Could not load") :
                  Player.query ? Ui.t("ничего не найдено","nothing found") : root.cloud ? Ui.t("лайков нет","no likes") : Ui.t("Треков пока нет","No tracks yet")
        }
        RowLayout {
            Layout.alignment: Qt.AlignHCenter
            Action { visible: root.welcome; text: Ui.addFolder; symbol: "topbar/source-folder"; onClicked: Ui.folderRequested() }
            Action {
                visible: root.welcome
                text: Ui.t("Войти в SoundCloud","Sign in to SoundCloud")
                paint: Ui.orange
                onClicked: {
                    Ui.settingsPosition = null
                    Ui.section = "library"
                    Ui.navigate("settings")
                }
            }
            Action { visible: Player.fetchFailed; text: Ui.t("Повторить","Retry"); onClicked: Player.refresh() }
        }
    }
}

