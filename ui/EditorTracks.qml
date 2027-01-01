pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: pane
    required property bool draft
    readonly property var ed: Player.editor
    readonly property var source: draft ? ed.rows : ed.choices
    readonly property int count: source.count
    readonly property bool loading: !draft && ed.searching
    readonly property int pitch: 54
    property var marked: new Set()
    property int anchorIndex: -1
    property int found: -1
    property alias field: query
    spacing: 8

    function resetMarks() {
        marked = new Set()
        anchorIndex = -1
    }
    function mark(index: int, range: bool) {
        const next = new Set(marked)
        if (range && anchorIndex >= 0) {
            for (let i = Math.min(index, anchorIndex); i <= Math.max(index, anchorIndex); ++i) next.add(i)
        } else if (next.has(index)) next.delete(index)
        else next.add(index)
        anchorIndex = index
        marked = next
    }
    function markAll() {
        if (marked.size === count) { resetMarks(); return }
        const all = new Set()
        for (let i = 0; i < count; ++i) all.add(i)
        marked = all
    }
    function applySelection() {
        if (!marked.size) return
        const ids = Array.from(marked)
        if (draft) ed.removeMany(ids)
        else ed.addMany(ids)
    }
    function jump(start: int, step: int) {
        found = ed.matchRow(query.text, start, step)
        if (found >= 0) list.positionViewAtIndex(found, ListView.Center)
    }
    function reset() {
        resetMarks()
        if (draft) { query.clear(); found = -1 }
        list.positionViewAtBeginning()
    }
    function focusSearch() {
        if (query.visible) { query.forceActiveFocus(); query.selectAll() }
    }
    function changedRows() {
        resetMarks()
        drag.cancel()
        if (draft && query.text) Qt.callLater(jump, 0, 1)
    }
    Connections {
        target: pane.source
        function onModelReset() { pane.changedRows() }
        function onRowsInserted() { pane.changedRows() }
        function onRowsRemoved() { pane.changedRows() }
        function onRowsMoved() { pane.changedRows() }
    }
    RowLayout {
        Layout.fillWidth: true
        Layout.preferredHeight: 34
        spacing: 6
        LabelText {
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            text: pane.marked.size ? Ui.t("Выбрано %1", "%1 selected").arg(pane.marked.size) :
                  pane.draft ? Ui.t("В плейлисте", "Playlist") : Ui.t("Добавить треки", "Add tracks")
            size: pane.marked.size ? 14 : 16
            font.weight: Font.Bold
        }
        Action {
            visible: pane.count > 0
            text: pane.marked.size ? Ui.t("Снять", "Clear") : Ui.t("Выбрать все", "Select all")
            textSize: 11
            extent: 30
            flatStyle: true
            paint: Ui.settingsHint
            onClicked: pane.marked.size ? pane.resetMarks() : pane.markAll()
        }
        Action {
            objectName: pane.draft ? "removeSelection" : "addSelection"
            visible: pane.marked.size > 0
            label: pane.draft ? Ui.t("Убрать выбранные", "Remove selected") : Ui.t("Добавить выбранные", "Add selected")
            text: pane.draft ? Ui.t("Убрать", "Remove") : Ui.t("Добавить", "Add")
            primary: !pane.draft
            paint: pane.draft ? "#ffaaa5" : Ui.foreground
            extent: 31
            onClicked: pane.applySelection()
        }
    }
    RowLayout {
        Layout.fillWidth: true
        Layout.preferredHeight: 36
        spacing: 4
        SearchField {
            id: query
            objectName: pane.draft ? "draftSearch" : "poolSearch"
            Layout.fillWidth: true
            Layout.minimumWidth: 1
            Layout.preferredHeight: 36
            visible: pane.draft || pane.ed.tab !== 2
            text: pane.draft ? "" : pane.ed.query
            showShortcut: pane.draft
            placeholderText: pane.draft ? Ui.t("Найти в плейлисте", "Find in playlist") :
                             pane.ed.tab === 1 ? Ui.t("Поиск в SoundCloud", "Search SoundCloud") :
                             Ui.t("Трек или артист", "Track or artist")
            onTextEdited: {
                if (pane.draft) pane.jump(0, 1)
                else pane.ed.find(text, pane.ed.tab)
            }
            onClearRequested: {
                if (pane.draft) { clear(); pane.found = -1 }
                else pane.ed.find("", pane.ed.tab)
            }
            onAccepted: {
                if (pane.draft && pane.count) pane.jump((pane.found + 1) % pane.count, 1)
                else if (!pane.draft && pane.count && !pane.loading) {
                    if (pane.marked.size) pane.applySelection()
                    else pane.ed.add(0)
                }
            }
            Keys.onDownPressed: if (pane.count) {
                if (pane.draft && text) pane.jump((pane.found + 1) % pane.count, 1)
                else { list.currentIndex = 0; list.forceActiveFocus(Qt.TabFocusReason) }
            }
            Keys.onUpPressed: if (pane.draft && pane.count && text)
                pane.jump((pane.found + pane.count - 1) % pane.count, -1)
        }
        Action {
            visible: pane.draft && !!query.text.trim() && pane.found >= 0
            extent: 32
            symbol: "party/arrow"
            iconSize: 16
            label: Ui.t("Следующее совпадение", "Next match")
            onClicked: pane.jump((pane.found + 1) % pane.count, 1)
        }
        LabelText {
            visible: pane.draft && !!query.text.trim() && pane.found < 0
            text: Ui.t("Не найдено", "No match")
            size: 12
            color: Ui.settingsHint
        }
        LabelText {
            visible: !pane.draft && pane.ed.tab === 2
            Layout.fillWidth: true
            text: Ui.t("Похожие треки SoundCloud", "Related SoundCloud tracks")
            color: Ui.settingsHint
        }
    }

    Item {
        Layout.fillWidth: true
        Layout.fillHeight: true
        Layout.minimumHeight: 60
        clip: true
        ListView {
            id: list
            objectName: pane.draft ? "draftTracks" : "poolTracks"
            anchors.fill: parent
            reuseItems: true
            cacheBuffer: 162
            model: pane.source
            boundsBehavior: Flickable.StopAtBounds
            activeFocusOnTab: count > 0
            highlightMoveDuration: 100
            interactive: drag.from < 0
            Keys.onPressed: event => {
                if (currentIndex < 0 || !count) return
                const ctrl = event.modifiers & Qt.ControlModifier
                if (ctrl && event.key === Qt.Key_A) pane.markAll()
                else if (event.key === Qt.Key_Space) pane.mark(currentIndex, !!(event.modifiers & Qt.ShiftModifier))
                else if (pane.draft && ctrl && (event.key === Qt.Key_Up || event.key === Qt.Key_Down)) {
                    const target = currentIndex + (event.key === Qt.Key_Up ? -1 : 1)
                    if (target >= 0 && target < count) {
                        pane.ed.move(currentIndex, target)
                        currentIndex = target
                    }
                } else if (pane.draft && event.key === Qt.Key_Delete) {
                    if (pane.marked.size) pane.applySelection()
                    else pane.ed.remove(currentIndex)
                } else if (!pane.draft && (event.key === Qt.Key_Return || event.key === Qt.Key_Enter)) {
                    if (pane.marked.size) pane.applySelection()
                    else pane.ed.add(currentIndex)
                } else return
                event.accepted = true
            }
            ScrollBar.vertical: LiquidScrollBar { view: list; width: 6; elastic: false }
            delegate: Rectangle {
                id: row
                required property int index
                required property var model
                readonly property bool marked: pane.marked.has(index)
                readonly property bool focusRow: list.activeFocus && ListView.isCurrentItem
                readonly property bool atGrip: drag.containsMouse && drag.from < 0 &&
                                               drag.mouseY + list.contentY >= y && drag.mouseY + list.contentY < y + height
                readonly property bool hot: hover.hovered || focusRow
                property real gap: drag.from < 0 ? 0 :
                    index > drag.from && index <= drag.to ? -pane.pitch :
                    index < drag.from && index >= drag.to ? pane.pitch : 0
                Behavior on gap {
                    enabled: !Ui.reduced && drag.from >= 0
                    NumberAnimation { duration: 130; easing.type: Easing.OutCubic }
                }
                width: list.width - 6
                height: pane.pitch - 2
                radius: Math.min(11, Ui.radius)
                opacity: drag.from === index ? 0 : 1
                color: marked ? Ui.highlightSurface : pane.found === index ? Ui.selected : hot ? Ui.hover : "transparent"
                border.color: focusRow ? Ui.glassLight : pane.found === index ? Ui.highlightEdge : "transparent"
                transform: Translate { y: row.gap }
                HoverHandler { id: hover }
                ButtonMotion { id: rowFeedback; over: hover.hovered || row.atGrip; held: selectArea.pressed }
                MouseArea {
                    id: selectArea
                    objectName: (pane.draft ? "draftSelect" : "poolSelect") + row.index
                    anchors.fill: parent
                    anchors.leftMargin: pane.draft ? 26 : 0
                    anchors.rightMargin: 40
                    cursorShape: Qt.PointingHandCursor
                    Accessible.role: Accessible.CheckBox
                    Accessible.name: row.model.trackTitle + " · " + row.model.artist
                    Accessible.checked: row.marked
                    Accessible.onPressAction: pane.mark(row.index, false)
                    onClicked: event => {
                        list.currentIndex = row.index
                        list.forceActiveFocus(Qt.MouseFocusReason)
                        pane.mark(row.index, !!(event.modifiers & Qt.ShiftModifier))
                    }
                }
                RowLayout {
                    anchors.fill: parent
                    anchors.leftMargin: 4
                    anchors.rightMargin: 3
                    spacing: 7
                    Item {
                        visible: pane.draft
                        Layout.preferredWidth: 20
                        Layout.fillHeight: true
                        LabelText {
                            anchors.centerIn: parent
                            visible: !row.hot && !row.atGrip
                            text: row.index + 1
                            size: row.index >= 999 ? 9 : 11
                            color: Ui.settingsHint
                        }
                        Glyph {
                            progress: rowFeedback.motion
                            pressure: rowFeedback.pressure
                            visible: row.hot || row.atGrip
                            anchors.centerIn: parent
                            width: 17; height: width
                            name: "queue/queue-grip"
                            ink: Ui.glassLight
                        }
                    }
                    Art {
                        Layout.preferredWidth: 36
                        Layout.preferredHeight: 36
                        url: row.model.artwork || ""
                        sleeveKey: row.model.trackKey
                        radius: Math.min(Ui.radius, 8)
                        Rectangle {
                            anchors.fill: parent
                            radius: parent.radius
                            visible: row.marked || (pane.marked.size && row.hot)
                            color: row.marked ? Ui.glassLight : "#a40a0b10"
                            Glyph {
                                progress: rowFeedback.motion
                                pressure: rowFeedback.pressure
                                visible: row.marked
                                anchors.centerIn: parent
                                width: 20; height: width
                                name: "party/check"
                                ink: "#16161a"
                            }
                        }
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        spacing: 1
                        LabelText {
                            text: row.model.trackTitle
                            Layout.fillWidth: true; Layout.minimumWidth: 0
                            font.weight: Font.Bold
                            size: 13
                        }
                        LabelText {
                            text: row.model.artist || Ui.t("Неизвестно", "Unknown")
                            color: Ui.settingsHint
                            Layout.fillWidth: true; Layout.minimumWidth: 0
                            size: 11
                        }
                    }
                    LabelText {
                        visible: row.width > 255 && !moves.visible
                        text: row.model.timeText
                        size: 11
                        color: Ui.settingsHint
                    }
                    Row {
                        id: moves
                        visible: pane.draft && row.hot && drag.from < 0
                        spacing: 2
                        Repeater {
                            model: 2
                            Action {
                                id: arrow
                                required property int index
                                readonly property int target: row.index + (index ? 1 : -1)
                                enabled: target >= 0 && target < pane.count
                                extent: 26; iconSize: 15
                                symbol: "party/back"
                                iconRotation: index ? -90 : 90
                                label: index ? Ui.t("Ниже","Down") : Ui.t("Выше","Up")
                                keyText: index ? "Ctrl+↓" : "Ctrl+↑"
                                onClicked: pane.ed.move(row.index, target)
                            }
                        }
                    }
                    Action {
                        symbol: pane.draft ? "queue/queue-close" : "party/plus"
                        extent: 30
                        iconSize: 16
                        flatStyle: pane.draft
                        paint: pane.draft && hovered ? "#ffa698" : Ui.glassLight
                        label: pane.draft ? Ui.t("Убрать", "Remove") : Ui.t("Добавить", "Add")
                        onClicked: pane.draft ? pane.ed.remove(row.index) : pane.ed.add(row.index)
                    }
                }
            }
            spacing: 2
        }
        // Keep the grab in viewport coordinates, independent of delegate reuse.
        MouseArea {
            id: drag
            visible: pane.draft && list.count > 0
            width: 27
            height: parent.height
            preventStealing: true
            hoverEnabled: true
            cursorShape: pressed ? Qt.ClosedHandCursor : Qt.OpenHandCursor
            property int from: -1
            property int to: -1
            property real grab: 0
            property string title
            property string artist
            property string url
            property string key
            function cancel() { from = -1; to = -1 }
            function updateDrop() {
                if (from >= 0) to = Math.max(0, Math.min(list.count - 1,
                    Math.round((list.contentY - list.originY + mouseY - grab) / pane.pitch)))
            }
            onPressed: event => {
                const index = list.indexAt(36, list.contentY + event.y)
                const item = list.itemAtIndex(index)
                if (!item) { event.accepted = false; return }
                list.cancelFlick()
                grab = event.y + list.contentY - item.y
                title = item.model.trackTitle
                artist = item.model.artist
                url = item.model.artwork
                key = item.model.trackKey
                from = to = index
            }
            onPositionChanged: updateDrop()
            onCanceled: cancel()
            onReleased: {
                updateDrop()
                const a = from, b = to
                cancel()
                if (a >= 0 && a !== b) pane.ed.move(a,b)
            }
            Timer {
                interval: 16; repeat: true
                running: drag.from >= 0 && (drag.mouseY < 34 || drag.mouseY > list.height - 34)
                onTriggered: {
                    const d = drag.mouseY < 34 ? drag.mouseY - 34 : drag.mouseY - list.height + 34
                    list.contentY = list.originY + Math.max(0, Math.min(list.contentHeight - list.height,
                        list.contentY - list.originY + Math.max(-13,Math.min(13,d*.42))))
                    drag.updateDrop()
                }
            }
        }
        Rectangle {
            visible: drag.from >= 0
            width: list.width - 6
            height: pane.pitch - 2
            y: Math.min(list.height - height, Math.max(0, drag.mouseY - drag.grab))
            radius: Math.min(11, Ui.radius)
            color: Ui.tint(Ui.popup, Ui.glassLight, .14)
            border.color: Ui.glassLight
            RowLayout {
                anchors.fill: parent
                anchors.margins: 7
                LabelText { text: drag.to + 1; size: 12 }
                Art { Layout.preferredHeight: 36; Layout.preferredWidth: 36; url: visible ? drag.url : ""; sleeveKey: drag.key }
                ColumnLayout {
                    Layout.fillWidth: true
                    spacing: 1
                    LabelText { text: drag.title; Layout.fillWidth: true; Layout.minimumWidth: 0; font.weight: Font.Bold }
                    LabelText { text: drag.artist; Layout.fillWidth: true; Layout.minimumWidth: 0; color: Ui.settingsHint; size: 11 }
                }
            }
        }
        EmptyState {
            visible: !pane.count
            symbol: pane.loading ? "" : pane.draft ? "topbar/playlists" : "search"
            title: pane.ed.busy || pane.loading ? Ui.t("Загрузка…", "Loading…") :
                   pane.draft ? Ui.t("Пока без треков", "No tracks yet") :
                   pane.ed.tab === 1 && !pane.ed.query.trim() ? Ui.t("Поиск в SoundCloud", "Search SoundCloud") :
                   Ui.t("Больше треков нет", "No more tracks")
            detail: pane.loading || pane.ed.busy ? "" : pane.draft ?
                    Ui.t("Нажми плюс у трека справа или выбери несколько треков.", "Click the plus on the right or select several tracks.") :
                    pane.ed.tab === 1 && !pane.ed.query.trim() ? Ui.t("Введи название или артиста.", "Type a title or artist.") :
                    pane.ed.query ? Ui.t("Попробуй другой запрос.", "Try a different search.") : ""
        }
    }
}
