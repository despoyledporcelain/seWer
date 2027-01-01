pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

SettingGroup {
    id: root
    objectName: "saved"
    trailing: LabelText {
        text: Ui.themes.saved.length + " / 24"
        color: Ui.settingsHint
        size: 12
    }
    GridLayout {
        Layout.fillWidth: true
        columns: width < 500 ? 1 : 2
        columnSpacing: 12
        rowSpacing: 8
        uniformCellWidths: true
        Repeater {
            model: root.visible ? Ui.themes.saved.length : 0
            delegate: RowLayout {
                id: row
                required property int index
                readonly property var entry: Ui.themes.saved[index] ?? Ui.themes.current
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                spacing: 2
                SettingButton {
                    id: apply
                    objectName: "preset-" + row.entry.id
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    extent: 58
                    label: row.entry.name ?? ""
                    selected: Ui.prefs.theme.preset === row.entry.id
                    Accessible.checkable: true
                    Accessible.checked: selected
                    onClicked: Ui.themes.choose(row.entry.id)
                    contentItem: RowLayout {
                        spacing: 9
                        ThemePreview {
                            Layout.leftMargin: 6
                            Layout.preferredWidth: 74
                            Layout.preferredHeight: 46
                            entry: row.entry
                            motion: apply.motion
                            pressure: apply.pressure
                            scale: 1 - .055 * apply.pressure
                        }
                        LabelText {
                            id: title
                            text: apply.label
                            Layout.fillWidth: true
                            Layout.minimumWidth: 0
                            Layout.rightMargin: 6
                            font.weight: Font.DemiBold
                        }
                        Glyph {
                            progress: apply.motion
                            pressure: apply.pressure
                            visible: apply.selected
                            Layout.rightMargin: 9
                            Layout.preferredWidth: 16
                            Layout.preferredHeight: 16
                            name: "party/check"
                            ink: Ui.glassLight
                        }
                    }
                    hint: title.truncated ? label : ""
                }
                SettingButton {
                    objectName: "deleteTheme-" + row.entry.id
                    symbol: "settings/theme-delete"
                    surface: "transparent"
                    paint: hovered ? "#ff9696" : Ui.settingsHint
                    label: Ui.t("Удалить «%1»", "Delete “%1”").arg(apply.label)
                    onClicked: Ui.editRequested("deleteTheme", -1, row.entry.id)
                }
            }
        }
    }
}
