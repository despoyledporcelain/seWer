pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

SettingGroup {
    id: presets
    objectName: "presets"
    property Item inspecting
    trailing: LabelText {
        text: presets.inspecting?.modelData.description ?? Ui.t("Сменить тему  ·  Ctrl+K", "Switch themes  ·  Ctrl+K")
        width: Math.min(implicitWidth, Math.max(100, presets.width - 198))
        color: Ui.settingsHint
        size: 12
    }
    GridLayout {
        Layout.fillWidth: true
        columns: 4
        rowSpacing: 10
        columnSpacing: 10
        uniformCellWidths: true
        Repeater {
            model: Ui.themes.builtIns
            delegate: SettingButton {
                id: tile
                required property var modelData
                objectName: "preset-" + modelData.id
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                Layout.minimumWidth: 1
                extent: width < 120 ? 90 : 100
                label: modelData.name
                Accessible.description: modelData.description
                readonly property bool inspecting: (hovered || visualFocus) && visible
                onInspectingChanged: {
                    if (inspecting) presets.inspecting = tile
                    else if (presets.inspecting === tile) presets.inspecting = null
                }
                selected: Ui.prefs.theme.preset === modelData.id
                Accessible.checkable: true
                Accessible.checked: selected
                onClicked: Ui.themes.choose(modelData.id)
                background: Item {}
                contentItem: ColumnLayout {
                    spacing: 6
                    ThemePreview {
                        id: preview
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        entry: tile.modelData
                        motion: tile.motion
                        pressure: tile.pressure
                        scale: 1 - .04 * tile.pressure
                        transform: Translate { y: 2 * (tile.pressure - tile.motion) }
                        Rectangle {
                            anchors.fill: parent
                            radius: preview.corner
                            color: "transparent"
                            border.color: tile.visualFocus ? Ui.ink : tile.selected ? Ui.glassLight :
                                          tile.hovered ? Ui.alpha(Ui.glassLight, .54) : Ui.glassEdge
                            border.width: tile.selected || tile.visualFocus ? 2 : 1
                            Behavior on border.color { ColorAnimation { duration: Ui.reduced ? 0 : 150 } }
                        }
                        Rectangle {
                            anchors.top: parent.top
                            anchors.right: parent.right
                            anchors.margins: 4
                            width: 18; height: 18; radius: 9
                            color: Ui.glassLight
                            opacity: tile.selected ? 1 : 0
                            scale: Ui.reduced ? 1 : .75 + opacity * .25
                            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 155; easing.type: Easing.OutCubic } }
                            Glyph {
                                progress: tile.motion
                                pressure: tile.pressure
                                anchors.centerIn: parent; width: 13; height: 13; ink: "#17171b"; name: "party/check"
                            }
                        }
                    }
                    RowLayout {
                        Layout.fillWidth: true
                        spacing: 6
                        Rectangle {
                            Layout.leftMargin: 2
                            width: 11; height: width; radius: width / 2
                            gradient: Gradient {
                                GradientStop { position: 0; color: preview.colors.accent }
                                GradientStop { position: 1; color: preview.colors.end }
                            }
                            border.color: Ui.alpha(Ui.ink,.22)
                        }
                        LabelText {
                            Layout.fillWidth: true
                            Layout.minimumWidth: 0
                            fontSizeMode: Text.HorizontalFit
                            minimumPixelSize: 10
                            size: 13
                            font.weight: tile.selected ? Font.Bold : Font.DemiBold
                            color: tile.selected ? Ui.glassLight : tile.hovered ? Ui.ink : Ui.settingsHint
                            text: tile.label
                        }
                    }
                }
            }
        }
    }
}
