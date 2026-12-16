import QtQuick
import QtQuick.Layouts
import QtQuick.Controls
import SeWer

Rectangle {
    id: root
    objectName: "lyricsPane"
    property bool full: false
    property bool inlineMode: false
    color: inlineMode ? "transparent" : Ui.playerSurface
    radius: Ui.radius
    property DockMotion dockMotion
    property bool dockLeft: false
    property real arrival: 1
    property real departure: 0
    property real localArrival: 1
    readonly property real wave: Math.min(arrival, localArrival)
    Component.onCompleted: if (dockMotion && !Ui.reduced && arrival === 1) unfold.start()
    NumberAnimation {
        id: unfold
        target: root
        property: "localArrival"
        from: 0.29; to: 1; duration: 460
    }
    readonly property bool floating: !!dockMotion && !Ui.classic
    property bool menuOpen: false
    property real reveal: !floating || menuOpen ? 1 : 0
    Behavior on reveal {
        NumberAnimation { duration: Ui.reduced ? 0 : root.menuOpen ? 260 : 200; easing.type: Easing.OutCubic }
    }
    function toggleMenu() {
        menuOpen = !menuOpen
        if (menuOpen) dismiss.restart()
    }
    Timer {
        id: dismiss
        interval: 3200
        onTriggered: if (!overMenu.hovered && !query.visible) root.menuOpen = false
    }
    PanelGrip {
        id: handle
        objectName: "lyricsGrip"
        visible: root.floating
        width: parent.width
        z: 3
        motion: root.dockMotion
        allowBottom: false
        Accessible.name: Ui.t("Меню и перемещение текста", "Lyrics menu and placement")
        onTapped: root.toggleMenu()
        onDragStarted: root.menuOpen = false
        Keys.onSpacePressed: root.toggleMenu()
        Keys.onReturnPressed: root.toggleMenu()
    }
    Rectangle {
        z: 1
        visible: root.floating && root.reveal > 0
        width: parent.width
        height: (header.height + 32) * root.reveal
        radius: root.radius
        color: Ui.popup
        opacity: root.reveal
        MouseArea { anchors.fill: parent }
        HoverHandler {
            id: overMenu
            onHoveredChanged: if (!hovered && root.menuOpen) dismiss.restart()
        }
    }
    ColumnLayout {
        id: header
        objectName: "lyricsMenu"
        z: 2
        x: 13
        width: parent.width - 26
        y: root.floating ? handle.height - 14 * (1 - root.reveal) : 13
        visible: root.reveal > 0
        enabled: !root.floating || root.menuOpen
        opacity: root.reveal * root.reveal
        scale: 0.94 + 0.06 * root.reveal
        transformOrigin: Item.Top
        RowLayout {
            Layout.fillWidth: true
            LabelText { text: root.full ? Ui.title : Ui.lyrics; size: 16; Layout.fillWidth: true }
            Action {
                objectName: "editLyrics"
                symbol: "edit"
                extent: 28
                iconSize: 16
                enabled: Ui.hasTrack
                selected: Player.lyricsQuery.manual
                label: Ui.t("Изменить запрос", "Edit search")
                onClicked: query.open()
            }
            Action { symbol: "lyrics/refresh"; iconSize: 17; extent: 28; label: Ui.t("Обновить","Refresh"); onClicked: Player.requestLyrics(true, true) }
            Action {
                symbol: root.full ? "lyrics/fullscreen-back" : "lyrics/fullscreen"
                extent: 28
                iconSize: 17
                label: root.full ? Ui.t("Свернуть","Collapse") : Ui.t("Развернуть","Expand")
                onClicked: { Ui.page = "player"; Ui.fullText = !Ui.fullText }
            }
            Action {
                visible: !root.full
                symbol: "party/close"; extent: 28; iconSize: 18; label: Ui.close
                onClicked: Ui.closePanel("lyrics")
            }
        }
        RowLayout {
            Layout.fillWidth: true
            visible: Player.lyricSources.length > 0
            spacing: 4
            Repeater {
                model: Player.lyricSources
                delegate: Action {
                    id: source
                    required property var modelData
                    readonly property string name: modelData.id === "lrclib" ? "LRCLIB" : "Genius"
                    readonly property string caption: {
                        if (modelData.state === "searching") return Ui.t("Ищу…", "Searching…")
                        if (modelData.state === "error") return Ui.t("Ошибка", "Error")
                        if (modelData.state === "miss") return Ui.t("Не найден", "No match")
                        if (modelData.state === "cached" && modelData.active) return Ui.t("Из кэша", "Cached")
                        return modelData.synced ? Ui.t("По времени", "Synced") : Ui.t("Текст", "Plain")
                    }
                    Layout.fillWidth: true
                    Layout.preferredWidth: 1
                    Layout.minimumWidth: 0
                    extent: 42
                    selected: modelData.active
                    flatStyle: true
                    enabled: modelData.available
                    opacity: enabled ? 1 : 0.7
                    label: name + " · " + caption
                    onClicked: Player.pickLyrics(modelData.id)
                    contentItem: Column {
                        topPadding: 5
                        spacing: 1
                        LabelText {
                            width: parent.width
                            text: source.name
                            size: 12
                            color: source.paint
                            horizontalAlignment: Text.AlignHCenter
                        }
                        LabelText {
                            width: parent.width
                            text: source.caption
                            size: 10
                            color: Ui.muted
                            horizontalAlignment: Text.AlignHCenter
                        }
                    }
                }
            }
        }
    }
    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 13
        anchors.topMargin: root.floating ? handle.height + 2 : header.height + 18
        ListView {
            id: lines
            objectName: "lyricLines"
            ScrollBar.vertical: LiquidScrollBar {
                id: lyricScroll
                view: lines
                intensity: 0.7
                wheelStep: 3 * Ui.prefs.lyricsSize + lines.spacing * 2
                smoothWheel: !Ui.prefs.lyricsFollow
            }
            Layout.fillWidth: true
            Layout.fillHeight: true
            boundsBehavior: Flickable.StopAtBounds
            clip: true
            spacing: root.full ? 20 : 12
            model: Player.lines
            onModelChanged: Qt.callLater(function() {
                if (!lines.count) return
                if (Ui.prefs.lyricsFollow && Player.currentLine >= 0)
                    lines.positionViewAtIndex(Player.currentLine, ListView.Center)
                else lines.positionViewAtBeginning()
            })
            reuseItems: true
            currentIndex: Ui.prefs.lyricsFollow ? Player.currentLine : -1
            highlightRangeMode: Ui.prefs.lyricsFollow ? ListView.ApplyRange : ListView.NoHighlightRange
            preferredHighlightBegin: height * 0.35
            preferredHighlightEnd: height * 0.57
            highlightMoveDuration: Ui.reduced ? 0 : 260
            highlightMoveVelocity: -1
            delegate: LabelText {
                id: lyricLine
                required property var modelData
                required property int index
                readonly property bool activeLine: index === Player.currentLine
                readonly property bool byWord: activeLine && Ui.prefs.lyricsSync === "word" && !Ui.reduced && !modelData.section
                width: lines.width
                function escapedLine(value: string): string {
                    return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
                }
                textFormat: byWord ? Text.StyledText : Text.PlainText
                text: {
                    if (!byWord) return modelData.text
                    const n = Player.wordEnd
                    return escapedLine(modelData.text.substring(0,n)) + "<font color='" + Ui.muted.toString() +
                           "'>" + escapedLine(modelData.text.substring(n)) + "</font>"
                }
                size: (root.full ? 1.65 : 1) * (modelData.section ? 14 : Ui.prefs.lyricsSize)
                wrapMode: Text.Wrap
                horizontalAlignment: Ui.prefs.lyricsCentered || root.full || root.inlineMode ? Text.AlignHCenter : Text.AlignLeft
                color: activeLine ? Ui.bright : modelData.time < 0 ? Ui.ink : Ui.muted
                readonly property real depth: root.wave < 1 || root.departure > 0 ?
                    Math.max(0, Math.min(1, (y - lines.contentY) / Math.max(1, lines.height))) : 0
                readonly property real phase: Ui.reduced ? 1 : Math.max(0, Math.min(1,
                    root.departure > 0 ? 1 - (root.departure - (1 - depth) * 0.15) / 0.28
                                        : (root.wave - 0.29 - depth * 0.28) / 0.43))
                property real emphasis: activeLine || modelData.time < 0 ? 1 : 0.7
                Behavior on emphasis { NumberAnimation { duration: Ui.reduced ? 0 : 160 } }
                opacity: emphasis * Math.min(1, phase * 2.4)
                style: activeLine && Ui.prefs.lyricsEffect === "glow" ? Text.Outline : Text.Normal
                styleColor: Ui.alpha(Ui.accent, 0.28)
                transform: [
                    Translate { y: lyricScroll.displacement(lyricLine.y + lyricLine.height / 2) },
                    Translate {
                        x: (root.dockLeft ? -1 : 1) * (root.departure > 0 ? -16 : 16) * Math.pow(1 - lyricLine.phase, 3)
                        y: 21 * Math.pow(1 - lyricLine.phase, 3) - 5 * Math.pow(Math.sin(Math.PI * lyricLine.phase), 2)
                    },
                    Translate {
                    y: lyricLine.activeLine && Ui.prefs.lyricsEffect === "lift" && !Ui.reduced ? -3 : 0
                    Behavior on y { NumberAnimation { duration: Ui.reduced ? 0 : 170; easing.type: Easing.OutCubic } }
                    }
                ]
                TapHandler {
                    enabled: modelData.time >= 0 && !Player.room.guest
                    onTapped: Player.seek(Math.max(0, modelData.time - Ui.prefs.lyricOffset))
                }
            }
            LabelText {
                anchors.centerIn: parent
                width: parent.width - 18
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                visible: lines.count === 0
                text: Player.lyricsState === "loading" ? Ui.t("Ищу текст…","Looking up lyrics…") :
                      Player.lyricsState === "network" ? Ui.t("Ошибка сети","Network error") :
                      Ui.hasTrack ? Ui.t("Текст не найден","Lyrics not found") : Ui.t("Выбери трек","Choose a track")
                color: Ui.muted
            }
        }
        Timeline { Layout.fillWidth: true; visible: root.full }
    }
    Popup {
        id: query
        objectName: "lyricsEditor"
        parent: Overlay.overlay
        anchors.centerIn: parent
        modal: true
        width: Math.min(382, parent ? parent.width - 32 : 382)
        padding: 18
        background: Rectangle { radius: 16; color: Ui.popup }
        onClosed: if (root.menuOpen) dismiss.restart()
        onOpened: {
            artist.text = Player.lyricsQuery.artist
            title.text = Player.lyricsQuery.title
            title.forceActiveFocus()
            title.selectAll()
        }
        Connections {
            target: Player
            function onLyricQueryChanged() { if (query.visible) query.close() }
        }
        contentItem: ColumnLayout {
            spacing: 10
            LabelText { text: Ui.t("Поиск текста", "Find lyrics"); size: 17 }
            Field {
                id: artist
                Layout.fillWidth: true
                placeholderText: Ui.t("Исполнитель", "Artist")
                maximumLength: 240
                onAccepted: title.forceActiveFocus()
            }
            Field {
                id: title
                Layout.fillWidth: true
                placeholderText: Ui.t("Название трека", "Track title")
                maximumLength: 240
                onAccepted: if (find.enabled) find.clicked()
            }
            LabelText {
                Layout.fillWidth: true
                color: Ui.muted
                wrapMode: Text.Wrap
                text: Ui.prefs.lyricsOnline ?
                    Ui.t("Плеер запомнит запрос для этой песни.", "The player will remember this search for this song.") :
                    Ui.t("Интернет-поиск выключен. Доступны сохранённые тексты.", "Online search is off. Only saved lyrics are available.")
            }
            RowLayout {
                Layout.fillWidth: true
                Action {
                    visible: Player.lyricsQuery.manual
                    text: Ui.t("Сбросить", "Reset")
                    onClicked: Player.setLyricsQuery("", "")
                }
                Item { Layout.fillWidth: true }
                Action { text: Ui.t("Отмена", "Cancel"); onClicked: query.close() }
                Action {
                    id: find
                    primary: true
                    text: Ui.t("Найти", "Search")
                    enabled: !!title.text.trim()
                    onClicked: Player.setLyricsQuery(artist.text, title.text)
                }
            }
        }
    }
}
