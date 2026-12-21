import QtQuick
import QtQuick.Layouts
import SeWer

Rectangle {
    id: root
    readonly property bool compact: height < 570
    readonly property string query: search.text.trim()
    property alias searchText: search.text
    signal go(string page)
    signal submit()
    function clearSearch() {
        search.clear()
        search.focus = false
    }
    radius: Math.min(26, Ui.radius * 1.3)
    color: "#700b0b0e"
    gradient: Gradient {
        GradientStop {
            position: 0
            color: Ui.translucentSettings ? Ui.alpha(Ui.tint("#1b1b20", Ui.accent, Ui.acrylic ? 0.16 : 0.045),
                                                      Ui.settingsShade + 0.12) : "#98232328"
        }
        GradientStop { position: 1; color: Ui.translucentSettings ? Ui.settingsPanel : "#98111115" }
    }
    Connections {
        target: Ui
        function onSearchRequested() {
            if (Ui.page === "settings") {
                search.forceActiveFocus()
                search.selectAll()
            }
        }
    }

    component LinkFace: RowLayout {
        id: face
        required property var button
        required property bool dark
        readonly property color foreground: dark ? "#161619" : button.paint
        Accessible.ignored: true
        spacing: 10
        transform: Translate { x: 3 * face.button.pulse }
        Glyph {
            Layout.leftMargin: 12
            Layout.preferredWidth: 21
            Layout.preferredHeight: 21
            ink: face.foreground
            scale: 1 + 0.10 * face.button.pulse
            name: face.button.details[2]
            progress: face.button.motion
        }
        LabelText {
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            Layout.rightMargin: 7
            font.weight: face.button.covered ? Font.Bold : Font.DemiBold
            fontSizeMode: Text.HorizontalFit
            minimumPixelSize: 11
            size: 14
            text: face.button.label
            color: face.foreground
            style: Ui.clearGlass && !face.dark ? Text.Raised : Text.Normal
        }
    }

    component Link: Action {
        id: link
        required property string page
        readonly property var details: Ui.settingsCatalog.pages[page]
        objectName: "settings-" + page
        Layout.fillWidth: true
        extent: root.compact ? Math.max(30, Math.min(37, Math.floor((root.height - 155) / 8))) : 44
        selected: !root.query && Ui.section === page
        label: details[Ui.ru ? 0 : 1]
        readonly property real distance: Math.abs(links.y + y + height / 2 - marker.y - marker.height / 2)
        readonly property bool covered: !root.query && distance < marker.height / 2
        property real emphasis: selected ? 1 : 0
        Behavior on emphasis {
            NumberAnimation { duration: Ui.reduced ? 0 : 360; easing.type: Easing.InOutCubic }
        }
        readonly property real pulse: Ui.reduced ? 0 : 4 * emphasis * (1 - emphasis)
        paint: hovered ? "#ffffff" : Ui.translucentSettings ? Ui.settingsHint : "#c4c4cb"
        onClicked: root.go(page)
        background: Rectangle {
            radius: Math.min(16, Ui.radius)
            color: link.down ? "#28ffffff" : link.hovered && !link.covered ? "#11ffffff" : "transparent"
            border.color: link.visualFocus ? Ui.ink : "transparent"
            Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 100 } }
        }
        contentItem: Item {
            LinkFace {
                anchors.fill: parent
                button: link
                dark: false
                visible: mask.height < height || marker.opacity < 1
            }
            // Only invert the part of the text and icon under the moving pearl.
            Item {
                id: mask
                readonly property real topEdge: marker.y - links.y - link.y
                y: Math.max(0, topEdge)
                height: Math.max(0, Math.min(link.height, topEdge + marker.height) - y)
                width: link.width
                visible: height > 0
                opacity: marker.opacity
                clip: true
                LinkFace {
                    button: link
                    dark: true
                    y: -mask.y
                    width: link.width
                    height: link.height
                }
            }
        }
    }

    LiquidSelection {
        id: marker
        objectName: "settingsHighlight"
        readonly property var destinations: ({
            library: libraryLink, playback: playbackLink, lyrics: lyricsLink, appearance: appearanceLink,
            discord: discordLink, system: systemLink, integrations: integrationsLink, about: aboutLink
        })
        targetItem: destinations[Ui.section] ?? null
        reduced: Ui.reduced
        radius: Math.min(16 + wave * 6, Ui.radius * (1 + wave * 0.4))
        opacity: root.query ? 0 : 1
        Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 130 } }
        gradient: Gradient {
            GradientStop { position: 0; color: "#ffffff" }
            GradientStop { position: 0.62; color: "#e9e9eb" }
            GradientStop { position: 1; color: "#c5c5c9" }
        }
        border.color: targetItem?.visualFocus ? Ui.accent : "transparent"
    }

    ColumnLayout {
        id: links
        anchors.fill: parent
        anchors.margins: root.compact ? 10 : 13
        spacing: root.compact ? 2 : 4
        RowLayout {
            Layout.fillWidth: true
            Layout.leftMargin: 10
            Layout.topMargin: root.compact ? 1 : 7
            Layout.bottomMargin: root.compact ? 6 : 12
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: Ui.settings
                fontSizeMode: Text.HorizontalFit
                minimumPixelSize: 16
                size: 23
                font.weight: Font.ExtraBold
            }
            Action {
                objectName: "settingsCommands"
                text: "Ctrl+K"
                textSize: 11
                extent: 26
                label: Ui.t("Быстрые команды", "Quick commands")
                onClicked: Ui.commandsRequested()
            }
        }
        SearchField {
            id: search
            objectName: "settingsSearch"
            Layout.fillWidth: true
            Layout.bottomMargin: root.compact ? 7 : 14
            leftPadding: 36
            rightPadding: 30
            placeholderText: Ui.search
            placeholderTextColor: Ui.settingsHint
            Accessible.name: Ui.t("Поиск по настройкам","Search settings")
            onAccepted: root.submit()
            Keys.onEscapePressed: root.clearSearch()
            Glyph {
                x: 11
                anchors.verticalCenter: parent.verticalCenter
                width: 18; height: 18
                name: "topbar/search"
                ink: search.activeFocus ? Ui.bright : Ui.settingsHint
            }
            Action {
                visible: search.text.length > 0
                anchors.right: parent.right
                anchors.verticalCenter: parent.verticalCenter
                extent: 30
                symbol: "player/search-clear"
                label: Ui.t("Очистить поиск","Clear search")
                iconSize: 15
                flatStyle: true
                onClicked: root.clearSearch()
            }
            LabelText {
                visible: !search.text && !search.activeFocus
                anchors.right: parent.right
                anchors.rightMargin: 12
                anchors.verticalCenter: parent.verticalCenter
                text: "Ctrl+F"
                size: 11
                color: Ui.translucentSettings ? Ui.settingsHint : Ui.subtle
            }
        }
        Link { id: libraryLink; page: "library" }
        Link { id: playbackLink; page: "playback" }
        Link { id: lyricsLink; page: "lyrics" }
        Link { id: appearanceLink; page: "appearance" }
        Rectangle {
            Layout.fillWidth: true
            Layout.margins: root.compact ? 6 : 10
            implicitHeight: 1
            color: "#18ffffff"
        }
        Link { id: discordLink; page: "discord" }
        Link { id: systemLink; page: "system" }
        Item { Layout.fillHeight: true }
        Link { id: integrationsLink; page: "integrations" }
        Link { id: aboutLink; page: "about" }
    }
}
