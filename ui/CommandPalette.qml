pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

Popup {
    id: palette
    objectName: "commandPalette"
    parent: Overlay.overlay
    width: Math.min(570, parent.width - 44)
    height: Math.min(456, parent.height - 66, 110 + 44 * Math.max(2, matches.length))
    x: (parent.width - width) / 2
    y: Math.round((parent.height - Math.min(456, parent.height - 66)) * 0.36)
    padding: 12
    modal: true
    focus: true
    closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutside
    onOpened: input.forceActiveFocus()
    enter: Transition {
        NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Ui.reduced ? 0 : 110 }
        NumberAnimation { property: "scale"; from: 0.97; to: 1; duration: Ui.reduced ? 0 : 155; easing.type: Easing.OutCubic }
    }
    CommandCatalog { id: catalog }
    property bool tracksOnly: false
    readonly property var commands: tracksOnly ? [] : catalog.find(input.text)
    readonly property var matches: commands.concat(tracks)
    property var tracks: []
    property int request: -1
    property int pendingChoice: 0
    readonly property bool searching: delay.running || request >= 0
    readonly property var highlighted: matches[list.currentIndex]
    property var chosen: null
    property bool queueNext: false
    function switchMode() {
        if (Player.room.active) return
        pendingChoice = 0
        tracksOnly = !tracksOnly
        list.positionViewAtBeginning()
        input.forceActiveFocus()
    }
    function refresh() {
        delay.stop()
        request = -1
        pendingChoice = 0
        tracks = []
        if (input.text.trim().length >= 2 && !Player.room.active && !chosen) delay.start()
    }
    Timer {
        id: delay
        interval: 85
        onTriggered: {
            const text = Ui.settingsCatalog.normalize(input.text)
            palette.request = Player.findQuickTracks(text, text.length >= 3 ? Ui.settingsCatalog.alternative(text) : "")
        }
    }
    Connections {
        target: Player
        function onQuickTracksReady(request: int, rows: list<var>) {
            if (request !== palette.request || !palette.visible) return
            const index = list.currentIndex
            palette.request = -1
            if (!rows.length) { palette.pendingChoice = 0; return }
            palette.tracks = rows.map(row => ({
                kind: "track", key: row.key, icon: "play", title: row.title, artist: row.artist,
                detail: row.local ? Ui.t("На устройстве", "On device") : "SoundCloud",
                canQueue: row.canQueue
            }))
            list.currentIndex = Math.max(0, index)
            if (palette.pendingChoice) palette.choose(0, palette.pendingChoice === 2)
        }
        function onLibraryChanged() { palette.refresh() }
        function onAccountChanged() { palette.refresh() }
        function onLikesChanged() { palette.refresh() }
        function onQueueChanged() { palette.refresh() }
    }
    Connections {
        target: Player.room
        function onChanged() {
            if (Player.room.active) palette.tracksOnly = false
            palette.refresh()
        }
    }
    function choose(index: int, next: bool) {
        if (!matches.length && searching) {
            pendingChoice = next ? 2 : 1
            return
        }
        if (!matches[index] || chosen) return
        if (next && !matches[index].canQueue) return
        queueNext = next
        chosen = matches[index]
        close()
    }
    function move(step: int) {
        if (!list.count) return
        list.currentIndex = (list.currentIndex + step + list.count) % list.count
        list.positionViewAtIndex(list.currentIndex, ListView.Contain)
    }
    function execute() {
        if (!chosen) return
        if (chosen.kind === "track") Player.useQuickTrack(chosen.key, queueNext)
        else catalog.run(chosen)
    }
    background: PopupSurface { radius: Math.min(Ui.radius + 6, 22) }
    contentItem: ColumnLayout {
        spacing: 9
        RowLayout {
            Layout.fillWidth: true
            Glyph {
                progress: inputFeedback.motion
                pressure: inputFeedback.pressure
                Layout.leftMargin: 8
                Layout.preferredHeight: 20
                Layout.preferredWidth: 20
                name: "topbar/search"
                ink: Ui.bright
            }
            Field {
                id: input
                hoverEnabled: true
                ButtonMotion { id: inputFeedback; over: input.hovered; held: false }
                objectName: "commandInput"
                Layout.fillWidth: true
                maximumLength: 160
                font.pixelSize: Math.round(16 * Ui.scale)
                placeholderText: palette.tracksOnly ? Ui.t("Трек или артист", "Track or artist") :
                    Ui.t("Треки, плейлисты, темы, команды", "Tracks, playlists, themes, commands")
                background: null
                focus: true
                onTextChanged: {
                    palette.refresh()
                    list.currentIndex = palette.matches.length ? 0 : -1
                    list.positionViewAtBeginning()
                }
                Keys.onUpPressed: palette.move(-1)
                Keys.onDownPressed: palette.move(1)
                Keys.onEscapePressed: palette.close()
                Keys.onTabPressed: event => {
                    if (Player.room.active) event.accepted = false
                    else palette.switchMode()
                }
                Keys.onReturnPressed: event => palette.choose(list.currentIndex, !!(event.modifiers & Qt.ShiftModifier))
                Keys.onEnterPressed: event => palette.choose(list.currentIndex, !!(event.modifiers & Qt.ShiftModifier))
                Keys.onPressed: event => {
                    if ((event.modifiers & Qt.ControlModifier) && (event.key === Qt.Key_K || event.key === "Л".charCodeAt(0))) {
                        event.accepted = true
                        palette.close()
                    }
                }
            }
            Action {
                objectName: "commandTracksOnly"
                visible: !Player.room.active
                text: Ui.t("Треки", "Tracks")
                symbol: "topbar/tracks"
                selected: palette.tracksOnly
                paint: selected ? Ui.ink : Ui.settingsHint
                surface: selected ? Ui.alpha(Ui.accent, 0.48) : Ui.fill
                iconSize: 14
                extent: 27
                textSize: 11
                label: Ui.t("Только треки", "Tracks only") + " · Tab"
                onClicked: palette.switchMode()
            }
            Action {
                text: "Esc"
                extent: 26
                textSize: 11
                label: Ui.close
                onClicked: palette.close()
            }
        }
        Rectangle { Layout.fillWidth: true; implicitHeight: 1; color: Ui.hover }
        ListView {
            id: list
            objectName: "commandResults"
            Layout.fillHeight: true
            Layout.fillWidth: true
            clip: true
            boundsBehavior: Flickable.StopAtBounds
            model: palette.matches
            reuseItems: true
            spacing: 2
            highlightMoveDuration: 0
            keyNavigationEnabled: false
            onModelChanged: currentIndex = palette.matches.length ? 0 : -1
            ScrollBar.vertical: LiquidScrollBar { view: list; wheelStep: 86 }
            delegate: Action {
                id: result
                required property int index
                required property var modelData
                readonly property bool isTheme: modelData.kind === "theme"
                readonly property bool currentTheme: isTheme && modelData.key === Ui.prefs.theme.preset
                objectName: "command-" + modelData.kind + "-" + modelData.key
                width: list.width - 6
                extent: 42
                flatStyle: true
                selected: ListView.isCurrentItem
                surface: selected ? Ui.alpha(Ui.bright, 0.14) : "transparent"
                label: [modelData.title, modelData.artist, modelData.detail].filter(Boolean).join(" · ")
                Accessible.checkable: isTheme
                Accessible.checked: currentTheme
                activeFocusOnTab: false
                onClicked: palette.choose(index, false)
                contentItem: RowLayout {
                    spacing: 12
                    Glyph {
                        progress: result.motion
                        pressure: result.pressure
                        visible: !result.isTheme
                        Layout.leftMargin: 11
                        Layout.preferredWidth: 18
                        Layout.preferredHeight: 18
                        name: result.modelData.icon || ""
                        ink: result.selected ? Ui.ink : Ui.settingsHint
                    }
                    Loader {
                        active: result.isTheme
                        visible: active
                        Layout.leftMargin: 11
                        Layout.preferredWidth: 18
                        Layout.preferredHeight: 18
                        sourceComponent: Rectangle {
                            id: swatch
                            readonly property var colors: result.modelData.entry ? Ui.themes.colors(result.modelData.entry) : null
                            radius: 9
                            border.color: Ui.alpha(Ui.ink, .26)
                            gradient: Gradient {
                                orientation: Gradient.Horizontal
                                GradientStop { position: 0; color: swatch.colors?.accent ?? "transparent" }
                                GradientStop { position: 1; color: swatch.colors?.end ?? "transparent" }
                            }
                        }
                    }
                    ColumnLayout {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        spacing: 0
                        LabelText {
                            Layout.fillWidth: true
                            Layout.minimumWidth: 0
                            text: result.modelData.title
                            font.weight: Font.DemiBold
                            size: 14
                        }
                        LabelText {
                            visible: !!text
                            Layout.fillWidth: true
                            Layout.minimumWidth: 0
                            text: result.modelData.artist || ""
                            color: Ui.settingsHint
                            size: 11
                        }
                    }
                    Glyph {
                        progress: result.motion
                        pressure: result.pressure
                        visible: result.currentTheme
                        Layout.preferredWidth: 16
                        Layout.preferredHeight: 16
                        name: "party/check"
                        ink: Ui.glassLight
                    }
                    LabelText {
                        Layout.rightMargin: queueButton.visible ? 0 : 12
                        text: result.modelData.detail || (result.selected ? "Enter" : "")
                        color: Ui.settingsHint
                        size: 12
                    }
                    Action {
                        id: queueButton
                        objectName: "commandNext-" + result.index
                        visible: !!result.modelData.canQueue
                        Layout.rightMargin: 8
                        extent: 27
                        text: Ui.t("Далее", "Next")
                        label: Ui.t("Поставить следующим", "Play next") + " · Shift+Enter"
                        activeFocusOnTab: false
                        onClicked: palette.choose(result.index, true)
                    }
                }
            }
            LabelText {
                visible: !list.count && !palette.searching
                anchors.centerIn: parent
                text: palette.tracksOnly && input.text.trim().length < 2 ?
                    Ui.t("Введи хотя бы два символа", "Type at least two characters") :
                    Ui.t("Ничего не найдено. Попробуй другое слово.", "No matches. Try another word.")
                color: Ui.settingsHint
            }
        }
        RowLayout {
            Layout.fillWidth: true
            Layout.leftMargin: 10
            Layout.rightMargin: 10
            Layout.bottomMargin: 3
            LabelText {
                size: 12
                color: Ui.settingsHint
                text: Ui.t("↑ ↓  Выбор      Enter  ", "↑ ↓  Select      Enter  ") +
                    (palette.highlighted?.kind === "track" ? Ui.t("Слушать", "Play") :
                     palette.highlighted?.kind === "theme" ? Ui.t("Применить", "Apply") : Ui.t("Открыть", "Open"))
            }
            Item { Layout.fillWidth: true }
            LabelText {
                size: 12
                color: Ui.settingsHint
                text: palette.highlighted?.canQueue ? "Shift+Enter  " + Ui.t("Далее", "Next") :
                    Player.room.active ? "Ctrl+K" : "Tab  " + (palette.tracksOnly ? Ui.t("Всё", "All") : Ui.t("Только треки", "Tracks only"))
            }
        }
    }
}
