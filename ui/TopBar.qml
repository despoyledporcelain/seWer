import QtQuick
import QtQuick.Layouts
import SeWer

Item {
    id: root
    required property Window shell
    implicitHeight: 38
    property real reveal: 1

    component DockGlass: GlassSurface {
        inset: true
        compact: true
        corner: Math.min(height / 2, Ui.radius + 3)
    }

    component BarAction: Action {
        id: bar
        property bool destructive: false
        iconScale: 1 + .065 * motion
        rounding: Math.min(height / 2, Ui.radius + 3)
        paint: selected || hovered || visualFocus ? Ui.ink : Ui.tint(Ui.settingsHint, Ui.ink, .52)
        background: Rectangle {
            anchors.centerIn: parent
            width: bar.width - 4
            height: bar.height - 6
            radius: Math.min(height / 2, bar.rounding)
            color: bar.destructive && bar.hovered ? "#ade45e70" :
                   bar.down ? Ui.alpha(Ui.glassLight, .26) : bar.selected ? Ui.highlightSurface :
                   bar.hovered ? Ui.hover : "transparent"
            border.color: bar.visualFocus ? Ui.ink : "transparent"
            Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 125 } }
        }
    }

    // The slot gives up its space while the button keeps its normal hit area.
    component Slot: Item {
        property bool shown: true
        property real span: 44
        property real phase: shown ? 1 : 0
        width: span * phase
        height: 38
        visible: phase > 0
        enabled: shown
        opacity: phase
        scale: 0.62 + 0.38 * phase
        transformOrigin: Item.Left
        Behavior on phase {
            NumberAnimation { duration: Ui.reduced ? 0 : 260; easing.type: Easing.InOutCubic }
        }
        transform: Translate { y: -8 * (1 - phase) }
    }

    DragHandler {
        target: null
        onActiveChanged: if (active) root.shell.startSystemMove()
    }
    DockGlass {
        anchors.left: leftControls.left
        height: leftControls.height
        // The dock can disappear entirely when the mini player is hidden.
        width: settingsButton.width + (leftControls.spacing + dock.width) * (1 - Math.pow(1 - dock.opacity, 3))
    }
    Row {
        id: leftControls
        anchors.left: parent.left
        spacing: 6
        BarAction {
            id: settingsButton
            objectName: "nav-settings"
            Rectangle {
                anchors { top: parent.top; right: parent.right; margins: 3 }
                width: 9; height: 9; radius: 5
                color: Ui.monochrome ? "white" : "#b7caff"
                visible: Updates.phase === "ready" || Updates.phase === "available"
            }
            symbol: "settings"
            label: Ui.settings
            iconSize: 24
            selected: Ui.page === "settings"
            onClicked: Ui.navigate(selected ? "player" : "settings")
        }
        Item {
            id: dock
            readonly property bool commandsShown: Ui.page === "player"
            readonly property bool miniShown: !commandsShown && Ui.hasTrack && !Ui.prefs.uiHidden.miniPlayer
            property real mix: miniShown ? 1 : 0
            width: Math.min(293, Math.max(137, tabs.x - settingsButton.width - 19))
            height: tabs.height
            visible: opacity > 0
            opacity: commandsShown || miniShown ? 1 : 0
            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 150 } }
            Behavior on mix { NumberAnimation { duration: Ui.reduced ? 0 : 180; easing.type: Easing.InOutCubic } }
            BarAction {
                id: commands
                objectName: "quickCommands"
                anchors.fill: parent
                enabled: dock.commandsShown
                visible: opacity > 0
                opacity: 1 - dock.mix
                label: Ui.t("Быстрые команды", "Quick commands")
                hint: label
                keyText: Ui.shortcuts.commands[0]
                onClicked: Ui.commandsRequested()
                contentItem: Item {
                    Row {
                        anchors.centerIn: parent
                        spacing: 9
                        scale: commands.labelScale
                        LabelText {
                            anchors.verticalCenter: parent.verticalCenter
                            text: Ui.t("Команды", "Commands")
                            size: 12
                            color: commands.paint
                            font.weight: Font.DemiBold
                        }
                        Rectangle {
                            anchors.verticalCenter: parent.verticalCenter
                            width: shortcut.implicitWidth + 10
                            height: shortcut.implicitHeight + 5
                            radius: 5
                            color: Ui.fill
                            border.color: Ui.glassEdge
                            LabelText {
                                id: shortcut
                                anchors.centerIn: parent
                                size: 10
                                color: Ui.settingsHint
                                text: commands.keyText
                            }
                        }
                    }
                }
            }
            Item {
                anchors.fill: parent
                enabled: dock.miniShown
                visible: opacity > 0
                opacity: dock.mix
                Row {
                    id: miniRow
                    width: parent.width
                    readonly property int controlSize: 32
                    spacing: 1
                    BarAction {
                        id: mini
                        objectName: "miniTrack"
                        width: miniRow.width - 3 * (miniRow.controlSize + miniRow.spacing)
                        label: Ui.title + " · " + Ui.artist
                        onClicked: Ui.openPlaying()
                        contentItem: RowLayout {
                            spacing: 7
                            Art {
                                Layout.preferredHeight: 28; Layout.preferredWidth: 28; Layout.leftMargin: 5
                                scale: 1 + .07 * mini.motion - .12 * mini.pressure
                                url: Player.track.coverUrl || ""
                                sleeveKey: Player.currentKey
                                radius: Math.min(8, Ui.radius)
                            }
                            ColumnLayout {
                                visible: mini.width > 74
                                Layout.fillWidth: true
                                Layout.rightMargin: 4
                                spacing: 0
                                LabelText { text: Ui.title; size: 12; font.weight: Font.Bold; Layout.fillWidth: true }
                                LabelText { text: Ui.artist; size: 10; color: Ui.settingsHint; Layout.fillWidth: true }
                            }
                        }
                    }
                    BarAction { enabled: !Player.room.guest; symbol: "player/previous"; label: Ui.previous; keyText: "Ctrl+←"; extent: miniRow.controlSize; height: dock.height; iconSize: 18; onClicked: Player.previous() }
                    BarAction { enabled: !Player.room.guest; symbol: Player.playing ? "pause" : "play"; label: Ui.play; keyText: Ui.t("Пробел", "Space"); extent: miniRow.controlSize; height: dock.height; iconSize: 18; onClicked: Player.toggle() }
                    BarAction { enabled: !Player.room.guest; symbol: "player/next"; label: Ui.next; keyText: "Ctrl+→"; extent: miniRow.controlSize; height: dock.height; iconSize: 18; onClicked: Player.next() }
                }
                Rectangle {
                    visible: parent.visible && Player.duration > 0
                    x: 18; y: parent.height - 4
                    width: parent.width - 36; height: 2; radius: 1
                    color: Ui.glassEdge
                    Rectangle {
                        width: visible && Player.duration > 0 ? parent.width * Math.min(1, Math.max(0, Player.position / Player.duration)) : 0
                        height: parent.height; radius: 1
                        color: Ui.glassLight
                    }
                    Accessible.ignored: true
                }
            }
        }
    }
    Item {
        id: tabs
        // Keep targets in place as the mini player and collapse button appear.
        readonly property var spans: [110, 81, 83, 80, 96]
        readonly property bool captions: root.width >= 420 + 450 * Math.max(1, Ui.scale)
        x: Math.round(Math.max((root.width - width) / 2, Math.min(256, root.width - width - 179)))
        width: buttons.width
        height: 38
        DockGlass { anchors.fill: parent; anchors.leftMargin: -2; anchors.rightMargin: -2 }
        readonly property string current: Ui.page !== "tracks" ? Ui.page :
            Player.source === "history" ? "history" :
            Ui.fromSearch || ["search", "artist"].includes(Player.source) ? "search" : "tracks"
        property string lastTab: "player"
        onCurrentChanged: if (current !== "settings" && current !== "feed") lastTab = current
        readonly property Item activeSlot: nav.count ? nav.itemAt(nav.model.indexOf(lastTab)) : null
        Rectangle {
            id: highlight
            objectName: "navHighlight"
            x: tabs.activeSlot ? tabs.activeSlot.x + 2 : 2
            Behavior on x {
                enabled: !Ui.reduced && !!tabs.activeSlot
                NumberAnimation { duration: 245; easing.type: Easing.InOutCubic }
            }
            width: tabs.activeSlot ? tabs.activeSlot.span - 4 : 40
            Behavior on width {
                enabled: !Ui.reduced && !!tabs.activeSlot
                NumberAnimation { duration: 245; easing.type: Easing.InOutCubic }
            }
            height: 32
            y: (tabs.height - height) / 2
            radius: Math.min(height / 2, settingsButton.rounding)
            color: Ui.highlightSurface
            border.color: Ui.highlightEdge
            opacity: tabs.current === tabs.lastTab && tabs.activeSlot ? tabs.activeSlot.phase : 0
            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 160 } }
        }
        Row {
            id: buttons
            Repeater {
                id: nav
                model: ["playlists", "tracks", "player", "search", "history"]
                delegate: Slot {
                    id: slot
                    required property string modelData
                    required property int index
                    span: tabs.captions ? Math.round(tabs.spans[index] * Math.max(1, Ui.scale)) : 44
                    shown: modelData === "playlists" ? !Ui.prefs.uiHidden.playlists :
                           modelData !== "history" || !Ui.prefs.uiHidden.history
                    BarAction {
                        id: tab
                        width: slot.span
                        symbol: "topbar/" + slot.modelData
                        readonly property bool mainTab: slot.modelData === "player"
                        iconSize: tabs.captions ? 19 : mainTab ? 25 : 22
                        label: [Ui.playlists, Ui.library, Ui.t("Плеер", "Player"), Ui.search, Ui.history][slot.index]
                        hint: tabs.captions ? "" : label
                        Accessible.selected: selected
                        selected: tabs.current === slot.modelData
                        background: Rectangle {
                            width: tab.width - 4; height: 32
                            anchors.centerIn: parent
                            radius: settingsButton.rounding
                            color: Ui.alpha(Ui.glassLight, tab.down ? .19 : tab.motion * .08)
                            border.color: tab.visualFocus ? Ui.ink : "transparent"
                        }
                        objectName: "nav-" + slot.modelData
                        contentItem: Item {
                            Row {
                                anchors.centerIn: parent
                                spacing: 6
                                Glyph {
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: tab.iconSize; height: width
                                    name: tab.symbol
                                    ink: tab.selected ? Ui.ink : tab.hovered ? Ui.bright : tab.paint
                                    highlighted: tab.selected
                                    scale: tab.iconScale
                                    progress: tab.motion
                                    pressure: tab.pressure
                                }
                                LabelText {
                                    anchors.verticalCenter: parent.verticalCenter
                                    visible: tabs.captions
                                    width: Math.min(implicitWidth, tab.width - tab.iconSize - 20)
                                    size: 12
                                    font.weight: tab.selected ? Font.Bold : Font.Medium
                                    color: tab.paint
                                    text: tab.label
                                }
                            }
                        }
                        y: -Math.abs(slot.index - 2) * 5 * (1 - root.reveal)
                        onClicked: Ui.navigate(slot.modelData === "tracks" ? "library" : slot.modelData)
                    }
                }
            }
        }
    }
    DockGlass { anchors.fill: windowControls }
    Row {
        id: windowControls
        anchors.right: parent.right
        y: -12 * (1 - root.reveal)
        // Collapse on the left so the feed stays under the pointer.
        Slot {
            shown: Ui.page === "player"
            BarAction {
                id: foldButton
                symbol: "topbar/sidebar-toggle"
                iconSize: 17
                label: Ui.hasPanels ? Ui.t("Свернуть панели", "Collapse panels") : Ui.t("Вернуть панели", "Restore panels")
                keyText: Ui.shortcuts.saveOrCollapse[0]
                objectName: "togglePanels"
                contentItem: Item {
                    Glyph {
                        anchors.centerIn: parent
                        width: 17; height: 17
                        name: foldButton.symbol; ink: foldButton.paint
                        progress: foldButton.motion
                        pressure: foldButton.pressure
                        scale: foldButton.iconScale
                        rotation: !Ui.hasPanels !== (Ui.prefs.playerLibrarySide === "left") ? 180 : 0
                        Behavior on rotation {
                            enabled: !Ui.reduced
                            NumberAnimation { duration: 390; easing.type: Easing.OutBack; easing.overshoot: 0.72 }
                        }
                    }
                }
                onClicked: Ui.collapse()
            }
        }
        Slot {
            BarAction {
                id: feed
                label: Ui.t("Лента", "Feed")
                hint: label
                objectName: "toggleFeed"
                selected: Ui.page === "feed"
                onClicked: Ui.toggleFeed()
                contentItem: Item {
                    FeedIcon {
                        anchors.centerIn: parent
                        width: 23; height: width
                        ink: feed.paint
                        progress: feed.motion
                        pressure: feed.pressure
                        scale: feed.iconScale
                    }
                }
            }
        }
        Item {
            width: 76
            height: 38
            // Use the existing gap after the feed button, keeping its hit area fixed.
            Rectangle {
                anchors.verticalCenter: parent.verticalCenter
                x: -3
                width: 1
                height: 18
                radius: .5
                color: Ui.alpha(Ui.glassLight, .26)
                Accessible.ignored: true
            }
            Row {
                BarAction {
                    flatStyle: true
                    symbol: "topbar/window-minimize"
                    label: Ui.t("Свернуть", "Minimize")
                    onClicked: root.shell.showMinimized()
                }
                BarAction {
                    flatStyle: true
                    destructive: true
                    symbol: "topbar/window-close"
                    label: Ui.close
                    onClicked: root.shell.close()
                }
            }
        }
    }
}
