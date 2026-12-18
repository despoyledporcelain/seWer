import QtQuick
import QtQuick.Layouts
import SeWer

Item {
    id: root
    required property Window shell
    implicitHeight: 38
    property real reveal: 1

    component BarAction: Action {
        property real lift: hovered && !Ui.reduced ? 1 : 0
        Behavior on lift { NumberAnimation { duration: 260; easing.type: Easing.OutBack; easing.overshoot: 1.4 } }
        iconScale: 1 + lift * 0.14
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

    MouseArea {
        anchors.fill: parent
        onPressed: root.shell.startSystemMove()
        onDoubleClicked: root.shell.visibility === Window.Maximized ? root.shell.showNormal() : root.shell.showMaximized()
    }
    Row {
        anchors.left: parent.left
        y: -9 * (1 - root.reveal)
        spacing: 6
        BarAction {
            id: settingsButton
            Rectangle {
                anchors { top: parent.top; right: parent.right; margins: 3 }
                width: 9; height: 9; radius: 5
                color: "#b7caff"
                visible: Updates.phase === "ready" || Updates.phase === "available"
            }
            symbol: "settings"
            label: Ui.settings
            iconSize: 24
            selected: Ui.page === "settings"
            onClicked: Ui.navigate(selected ? "player" : "settings")
        }
        Row {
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
            spacing: 1
            BarAction {
                id: mini
                objectName: "miniTrack"
                width: Math.min(194, Math.max(38,tabs.x - 155))
                label: Ui.title + " · " + Ui.artist
                onClicked: Ui.navigate("player")
                contentItem: RowLayout {
                    spacing: 5
                    Art { Layout.preferredHeight: 30; Layout.preferredWidth: 30; Layout.leftMargin: 4; url: Player.track.coverUrl; radius: 7 }
                    ColumnLayout {
                        visible: mini.width > 76
                        Layout.fillWidth: true
                        Layout.rightMargin: 4
                        spacing: 0
                        LabelText { text: Ui.title; size: 12; Layout.fillWidth: true }
                        LabelText { text: Ui.artist; size: 10; color: Ui.muted; Layout.fillWidth: true }
                    }
                }
            }
            BarAction { enabled: !Player.room.guest; symbol: "player/previous"; label: Ui.previous; extent: 32; height: 38; iconSize: 18; onClicked: Player.previous() }
            BarAction { enabled: !Player.room.guest; symbol: Player.playing ? "pause" : "play"; label: Ui.play; extent: 32; height: 38; iconSize: 18; onClicked: Player.toggle() }
            BarAction { enabled: !Player.room.guest; symbol: "player/next"; label: Ui.next; extent: 32; height: 38; iconSize: 18; onClicked: Player.next() }
        }
    }
    Item {
        id: tabs
        anchors.centerIn: parent
        width: buttons.width
        height: 38
        HoverHandler { id: pointer; blocking: false }
        property real cursorX: pointer.hovered ? pointer.point.position.x : width / 2
        property real hoverAmount: pointer.hovered && !Ui.reduced ? 1 : 0
        Behavior on cursorX { NumberAnimation { duration: 110; easing.type: Easing.OutCubic } }
        Behavior on hoverAmount { NumberAnimation { duration: 200; easing.type: Easing.OutCubic } }
        Rectangle {
            anchors.fill: parent
            radius: settingsButton.rounding
            color: Ui.fill
        }
        readonly property string current: Ui.page !== "tracks" ? Ui.page :
            Player.source === "history" ? "history" :
            ["search", "artist"].includes(Player.source) ? "search" : "tracks"
        property string lastTab: "player"
        onCurrentChanged: if (current !== "settings" && current !== "messages") lastTab = current
        readonly property Item activeSlot: nav.count ? nav.itemAt(nav.model.indexOf(lastTab)) : null
        Rectangle {
            id: highlight
            objectName: "navHighlight"
            readonly property real goal: tabs.activeSlot ? tabs.activeSlot.x + 22 : 22
            property real leading: goal
            property real trailing: goal
            readonly property real stretch: Math.min(42, Math.abs(leading - trailing))
            x: (leading + trailing - width) / 2
            width: 34 + stretch
            height: 34 - stretch * 0.13
            y: (tabs.height - height) / 2
            radius: settingsButton.rounding
            color: Ui.alpha(Ui.accent, 0.24)
            border.color: Ui.alpha(Ui.accent, 0.28)
            opacity: tabs.current === tabs.lastTab && tabs.activeSlot ? tabs.activeSlot.phase : 0
            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 160 } }
            Behavior on leading {
                NumberAnimation { duration: Ui.reduced ? 0 : 160; easing.type: Easing.OutCubic }
            }
            Behavior on trailing {
                enabled: !Ui.reduced && !!tabs.activeSlot
                NumberAnimation { duration: 340; easing.type: Easing.OutBack; easing.overshoot: 0.72 }
            }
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
                        readonly property real dx: tabs.cursorX - slot.x - width / 2
                        readonly property real proximity: tabs.hoverAmount * Math.exp(-dx * dx / 1250)
                        iconSize: mainTab ? 28 : 23
                        label: [Ui.playlists, Ui.library, Ui.t("Плеер", "Player"), Ui.search, Ui.history][slot.index]
                        selected: tabs.current === slot.modelData
                        background: Rectangle {
                            width: 34; height: 34
                            anchors.centerIn: parent
                            radius: settingsButton.rounding
                            color: "transparent"
                            border.color: tab.visualFocus ? Ui.ink : "transparent"
                        }
                        objectName: "nav-" + slot.modelData
                        property real emphasis: selected ? 1 : 0
                        Behavior on emphasis {
                            NumberAnimation { duration: Ui.reduced ? 0 : 340; easing.type: Easing.OutCubic }
                        }
                        Behavior on paint { ColorAnimation { duration: Ui.reduced ? 0 : 160 } }
                        readonly property real pulse: 4 * emphasis * (1 - emphasis)
                        contentItem: Item {
                            Glyph {
                                width: tab.iconSize; height: width
                                name: tab.symbol
                                ink: tab.paint
                                progress: tab.motion
                                x: (parent.width - width) / 2 + tab.dx * tab.proximity * 0.17
                                y: (parent.height - height) / 2
                                   - 3 * tab.pulse - 3.5 * tab.proximity
                                rotation: tab.dx * tab.proximity * 0.24
                                scale: tab.down && !Ui.reduced ? 0.94 : 1 + 0.12 * tab.pulse + 0.18 * tab.proximity
                                Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : 110; easing.type: Easing.OutCubic } }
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
        anchors.right: parent.right
        y: -12 * (1 - root.reveal)
        Slot {
            BarAction {
                id: messages
                label: Ui.t("Сообщения", "Messages")
                objectName: "toggleMessages"
                selected: Ui.page === "messages"
                onClicked: Ui.toggleMessages()
                contentItem: Item {
                    Item {
                        anchors.centerIn: parent
                        width: 22; height: 22
                        scale: messages.down && !Ui.reduced ? 0.91 : messages.iconScale
                        rotation: -7 * messages.lift
                        Rectangle {
                            x: 3; y: 13; width: 7; height: 8
                            rotation: 20; radius: 2; color: messages.paint
                        }
                        Rectangle {
                            y: 1; width: 22; height: 18; radius: 9
                            color: messages.paint
                            Row {
                                anchors.centerIn: parent
                                spacing: 2
                                Repeater {
                                    model: 3
                                    Rectangle {
                                        required property int index
                                        width: 3; height: 3; radius: 1.5
                                        color: "#222228"
                                        y: -2 * Math.sin(Math.PI * messages.motion) * (index === 1 ? 1 : -0.5)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
        Slot {
            shown: Ui.page === "player"
            BarAction {
                symbol: "topbar/sidebar-toggle"
                iconSize: 16
                label: Ui.t("Боковая панель", "Sidebar")
                objectName: "togglePanels"
                rotation: !Ui.hasPanels !== (Ui.prefs.playerLibrarySide === "left") ? 180 : 0
                Behavior on rotation {
                    enabled: !Ui.reduced
                    NumberAnimation { duration: 390; easing.type: Easing.OutBack; easing.overshoot: 0.72 }
                }
                onClicked: Ui.collapse()
            }
        }
        Rectangle {
            width: 76
            height: 38
            radius: 10
            color: Ui.fill
            Row {
                BarAction {
                    flatStyle: true
                    symbol: "topbar/window-minimize"
                    label: Ui.t("Свернуть", "Minimize")
                    onClicked: root.shell.showMinimized()
                }
                BarAction {
                    flatStyle: true
                    symbol: "topbar/window-close"
                    label: Ui.close
                    onClicked: root.shell.close()
                }
            }
        }
    }
}
