pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

Popup {
    id: dialog
    objectName: "themeDialog"
    parent: Overlay.overlay
    anchors.centerIn: parent
    width: Math.min(434, parent.width - 44)
    padding: 22
    modal: true
    focus: true
    readonly property bool editing: Ui.themes.editable
    readonly property bool full: Ui.themes.saved.length >= 24
    onOpened: {
        field.text = editing ? Ui.themes.name : ""
        field.forceActiveFocus()
        field.selectAll()
    }
    function commit(replace: bool) {
        const name = field.text.trim()
        if (!name) return
        const ok = replace ? Player.updateTheme(Ui.themes.source.id, name) : Player.saveTheme(name)
        if (!ok) return
        Ui.themes.previous = null
        close()
    }
    background: Rectangle {
        color: Ui.popup
        radius: Math.min(Ui.radius + 6, 22)
        border.color: Ui.highlightEdge
    }
    contentItem: ColumnLayout {
        spacing: 14
        LabelText {
            text: Ui.t("Сохранить тему", "Save theme")
            size: 20
            font.weight: Font.Bold
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: 14
            ThemePreview {
                Layout.preferredWidth: 143
                Layout.preferredHeight: 90
                entry: Ui.themes.current
            }
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                wrapMode: Text.Wrap
                color: Ui.settingsHint
                text: Ui.t("В тему войдут цвета, шрифт, панели, обложки, визуализация и оформление текста песен.",
                           "Includes colors, typography, panels, artwork, visualizer and lyrics styling.")
            }
        }
        Field {
            id: field
            objectName: "themeName"
            Layout.fillWidth: true
            placeholderText: Ui.t("Название темы", "Theme name")
            maximumLength: 24
            onAccepted: if (confirm.enabled) confirm.clicked()
        }
        LabelText {
            visible: dialog.full
            Layout.fillWidth: true
            color: Ui.settingsHint
            wrapMode: Text.Wrap
            text: Ui.t("Сохранено 24 темы. Чтобы добавить новую, удали одну из старых.",
                       "24 themes saved. Delete one to make room for a new theme.")
        }
        RowLayout {
            Layout.fillWidth: true
            spacing: 7
            SettingButton {
                text: Ui.t("Отмена", "Cancel")
                onClicked: dialog.close()
            }
            Item { Layout.fillWidth: true }
            SettingButton {
                objectName: "saveThemeCopy"
                visible: dialog.editing
                enabled: !dialog.full && !!field.text.trim()
                text: Ui.t("Создать копию", "Save a copy")
                onClicked: dialog.commit(false)
            }
            SettingButton {
                id: confirm
                objectName: "confirmTheme"
                enabled: !!field.text.trim() && (dialog.editing || !dialog.full)
                primary: true
                text: dialog.editing ? Ui.t("Обновить", "Update") : Ui.t("Сохранить", "Save")
                onClicked: dialog.commit(dialog.editing)
            }
        }
    }
}
