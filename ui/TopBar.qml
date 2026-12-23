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
        property real lift: hovered && !Ui.reduced ? 1 : 0
        property bool destructive: false
        Behavior on lift { NumberAnimation { duration: 205; easing.type: Easing.OutBack; easing.overshoot: 1.15 } }
        iconScale: 1 + lift * .10
        rounding: Math.min(height / 2, Ui.radius + 3)
        paint: selected || hovered || visualFocus ? Ui.ink : Ui.tint(Ui.settingsHint, Ui.ink, .52)
        background: Rectangle {
            radius: bar.rounding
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
        property real phase: shown ? 1 : 0
        width: 44 * phase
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
    Row {
        anchors.left: parent.left
        y: -9 * (1 - root.reveal)
        spacing: 6
        BarAction {
            id: settingsButton
            objectName: "nav-settings"
            DockGlass { anchors.fill: parent; z: -2 }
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
            width: miniRow.implicitWidth
            height: 38
            readonly property bool shown: Ui.hasTrack && Ui.page !== "player" && !Ui.prefs.uiHidden.miniPlayer
            property real phase: shown ? 1 : 0
            visible: phase > 0
            enabled: shown
            opacity: phase
            scale: 0.86 + phase * 0.14
            transformOrigin: Item.Left
            y: 10 * (1 - phase) - 3 * Math.pow(Math.sin(Math.PI * phase), 2)
            Behavior on phase {
                NumberAnimation { duration: Ui.reduced ? 0 : 340; easing.type: Easing.OutCubic }
            }
            DockGlass { anchors.fill: parent }
            Row {
                id: miniRow
                spacing: 1
                BarAction {
                    id: mini
                    objectName: "miniTrack"
                    width: Math.min(194, Math.max(38,tabs.x - 155))
                    label: Ui.title + " · " + Ui.artist
                    onClicked: Ui.openPlaying()
                    contentItem: RowLayout {
                        spacing: 7
                        Art { Layout.preferredHeight: 28; Layout.preferredWidth: 28; Layout.leftMargin: 5; url: Player.track.coverUrl; radius: Math.min(12, Ui.radius) }
                        ColumnLayout {
                            visible: mini.width > 76
                            Layout.fillWidth: true
                            Layout.rightMargin: 4
                            spacing: 0
                            LabelText { text: Ui.title; size: 12; font.weight: Font.Bold; Layout.fillWidth: true }
                            LabelText { text: Ui.artist; size: 10; color: Ui.muted; Layout.fillWidth: true }
                        }
                    }
                }
                BarAction { enabled: !Player.room.guest; symbol: "player/previous"; label: Ui.previous; keyText: "Ctrl+←"; extent: 32; height: 38; iconSize: 18; onClicked: Player.previous() }
                BarAction { enabled: !Player.room.guest; symbol: Player.playing ? "pause" : "play"; label: Ui.play; keyText: Ui.t("Пробел", "Space"); extent: 32; height: 38; iconSize: 18; onClicked: Player.toggle() }
                BarAction { enabled: !Player.room.guest; symbol: "player/next"; label: Ui.next; keyText: "Ctrl+→"; extent: 32; height: 38; iconSize: 18; onClicked: Player.next() }
            }
        }
    }
    Item {
        id: tabs
        anchors.centerIn: parent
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
            width: 40
            height: 32
            y: (tabs.height - height) / 2
            radius: Math.min(height / 2, settingsButton.rounding)
            gradient: Gradient {
                GradientStop { position: 0; color: Ui.alpha(Ui.glassLight, .35) }
                GradientStop { position: .5; color: Ui.highlightSurface }
                GradientStop { position: 1; color: Ui.alpha(Ui.glassReflection, .18) }
            }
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
                    shown: modelData === "playlists" ? !Ui.prefs.uiHidden.playlists :
                           modelData !== "history" || !Ui.prefs.uiHidden.history
                    BarAction {
                        id: tab
                        width: 44
                        symbol: "topbar/" + slot.modelData
                        readonly property bool mainTab: slot.modelData === "player"
                        iconSize: mainTab ? 25 : 22
                        label: [Ui.playlists, Ui.library, Ui.t("Плеер", "Player"), Ui.search, Ui.history][slot.index]
                        selected: tabs.current === slot.modelData
                        background: Rectangle {
                            width: 40; height: 32
                            anchors.centerIn: parent
                            radius: settingsButton.rounding
                            color: Ui.alpha(Ui.glassLight, tab.down ? .19 : tab.lift * .08)
                            border.color: tab.visualFocus ? Ui.ink : "transparent"
                        }
                        objectName: "nav-" + slot.modelData
                        contentItem: Item {
                            Glyph {
                                anchors.centerIn: parent
                                width: tab.iconSize; height: width
                                name: tab.symbol
                                ink: tab.selected ? Ui.ink : tab.hovered ? Ui.bright : tab.paint
                                scale: tab.down && !Ui.reduced ? .91 : tab.iconScale
                                progress: tab.motion
                            }
                        }
                        y: -Math.abs(slot.index - 2) * 5 * (1 - root.reveal)
                        onClicked: Ui.navigate(slot.modelData === "tracks" ? "library" : slot.modelData)
                    }
                }
            }
        }
    }
    Row {
        id: windowControls
        anchors.right: parent.right
        y: -12 * (1 - root.reveal)
        // Collapse on the left so the feed stays under the pointer.
        Slot {
            id: collapseSlot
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
                        scale: foldButton.down && !Ui.reduced ? .91 : foldButton.iconScale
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
                        scale: feed.down && !Ui.reduced ? 0.91 : feed.iconScale
                    }
                }
            }
        }
        Item {
            width: 76
            height: 38
            DockGlass { anchors.fill: parent }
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
    DockGlass {
        z: -1
        y: windowControls.y
        x: windowControls.x
        width: collapseSlot.width + 38
        height: 38
    }
}
