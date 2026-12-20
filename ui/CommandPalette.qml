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
    readonly property var matches: catalog.find(input.text)
    property var chosen: null
    function choose(index: int) {
        if (!matches[index] || chosen) return
        chosen = matches[index]
        close()
    }
    function move(step: int) {
        if (!list.count) return
        list.currentIndex = (list.currentIndex + step + list.count) % list.count
        list.positionViewAtIndex(list.currentIndex, ListView.Contain)
    }
    function execute() { if (chosen) catalog.run(chosen) }
    background: Rectangle {
        color: Ui.popup
        radius: Math.min(Ui.radius + 6, 22)
        border.color: Ui.alpha(Ui.bright, 0.18)
    }
    contentItem: ColumnLayout {
        spacing: 9
        RowLayout {
            Layout.fillWidth: true
            Glyph {
                Layout.leftMargin: 8
                Layout.preferredHeight: 20
                Layout.preferredWidth: 20
                name: "topbar/search"
                ink: Ui.bright
            }
            Field {
                id: input
                objectName: "commandInput"
                Layout.fillWidth: true
                maximumLength: 160
                font.pixelSize: Math.round(16 * Ui.scale)
                placeholderText: Ui.t("Действие, настройка или плейлист", "Action, setting or playlist")
                background: null
                focus: true
                onTextChanged: {
                    list.currentIndex = palette.matches.length ? 0 : -1
                    list.positionViewAtBeginning()
                }
                Keys.onUpPressed: palette.move(-1)
                Keys.onDownPressed: palette.move(1)
                Keys.onEscapePressed: palette.close()
                Keys.onReturnPressed: palette.choose(list.currentIndex)
                Keys.onEnterPressed: palette.choose(list.currentIndex)
                Keys.onPressed: event => {
                    if ((event.modifiers & Qt.ControlModifier) && (event.key === Qt.Key_K || event.key === "Л".charCodeAt(0))) {
                        event.accepted = true
                        palette.close()
                    }
                }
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
                objectName: "command-" + modelData.kind + "-" + modelData.key
                width: list.width - 6
                extent: 42
                flatStyle: true
                selected: ListView.isCurrentItem
                surface: selected ? Ui.alpha(Ui.bright, 0.14) : "transparent"
                label: modelData.title + " · " + modelData.detail
                activeFocusOnTab: false
                onClicked: palette.choose(index)
                contentItem: RowLayout {
                    spacing: 12
                    Glyph {
                        Layout.leftMargin: 11
                        Layout.preferredWidth: 18
                        Layout.preferredHeight: 18
                        name: result.modelData.icon
                        ink: result.selected ? Ui.ink : Ui.settingsHint
                    }
                    LabelText {
                        Layout.fillWidth: true
                        Layout.minimumWidth: 0
                        text: result.modelData.title
                        font.weight: Font.DemiBold
                        size: 14
                    }
                    LabelText {
                        Layout.rightMargin: 12
                        text: result.modelData.detail || (result.selected ? "Enter" : "")
                        color: Ui.settingsHint
                        size: 12
                    }
                }
            }
            LabelText {
                visible: !list.count
                anchors.centerIn: parent
                text: Ui.t("Ничего не найдено. Попробуй другое слово.", "No matches. Try another word.")
                color: Ui.settingsHint
            }
        }
        RowLayout {
            Layout.fillWidth: true
            Layout.leftMargin: 10
            Layout.rightMargin: 10
            Layout.bottomMargin: 3
            LabelText { size: 12; color: Ui.settingsHint; text: Ui.t("↑ ↓  Выбор      Enter  Открыть", "↑ ↓  Select      Enter  Open") }
            Item { Layout.fillWidth: true }
            LabelText { size: 12; color: Ui.settingsHint; text: "Ctrl+K" }
        }
    }
}
