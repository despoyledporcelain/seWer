import QtQuick
import QtQuick.Layouts
import SeWer

SettingGroup {
    id: root
    objectName: "windowSize"
    readonly property var shell: Window.window
    readonly property var preset: Ui.windowPresets[Ui.windowPresetIndex]
    readonly property bool differs: !!shell && (shell.width !== preset.w || shell.height !== preset.h)

    Rectangle {
        Layout.fillWidth: true
        implicitHeight: 82
        color: Ui.settingsWell
        radius: Math.min(18, Ui.radius)

        LiquidSelection {
            targetItem: choices.count > Ui.windowPresetIndex ? choices.itemAt(Ui.windowPresetIndex) : null
            reduced: Ui.reduced
            radius: Math.min(14 + wave * 4, Ui.radius)
            color: Ui.translucentSettings ? Ui.alpha(Ui.bright, Ui.clearGlass ? 0.30 : 0.21) :
                                          Ui.tint("#38383e", Ui.bright, 0.11)
        }
        RowLayout {
            anchors.fill: parent
            anchors.margins: 4
            spacing: 3
            uniformCellSizes: true
            Repeater {
                id: choices
                model: Ui.windowPresets
                delegate: Action {
                    id: choice
                    required property var modelData
                    required property int index
                    objectName: "windowSize-" + modelData.key
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    Layout.minimumWidth: 1
                    selected: Ui.windowPresetIndex === index
                    readonly property string dimensions: modelData.w + " × " + modelData.h
                    label: modelData.label + " · " + dimensions
                    surface: "transparent"
                    rounding: Math.min(14, Ui.radius)
                    onClicked: Ui.chooseWindowSize(index)

                    contentItem: RowLayout {
                        spacing: 12
                        Item { Layout.fillWidth: true }
                        Item {
                            Layout.preferredWidth: 49
                            Layout.preferredHeight: 55
                            Rectangle {
                                id: miniature
                                anchors.centerIn: parent
                                width: Math.round(choice.modelData.w * 0.05)
                                height: Math.round(choice.modelData.h * 0.05)
                                radius: 6
                                color: choice.selected ? "#f0f0f3" : "#20ffffff"
                                border.color: choice.selected ? "#ffffff" : "#4cffffff"
                                scale: Ui.reduced ? 1 : choice.down ? 0.94 : choice.hovered ? 1.07 : 1
                                Behavior on scale { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
                                Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 160 } }
                                Rectangle {
                                    x: 5; y: 4
                                    width: 10; height: 2; radius: 1
                                    color: choice.selected ? "#707078" : "#aaffffff"
                                }
                                Rectangle {
                                    x: 4; y: 9
                                    width: miniature.width - 8
                                    height: miniature.height - 13
                                    radius: 3
                                    color: choice.selected ? "#303037" : "#50000000"
                                    Rectangle {
                                        anchors.right: parent.right
                                        anchors.rightMargin: 2
                                        anchors.verticalCenter: parent.verticalCenter
                                        width: Math.round(parent.width * 0.28)
                                        height: parent.height - 4
                                        radius: 2
                                        color: "#47ffffff"
                                    }
                                }
                            }
                        }
                        ColumnLayout {
                            spacing: 2
                            LabelText {
                                text: choice.modelData.label
                                font.weight: choice.selected ? Font.Bold : Font.DemiBold
                            }
                            LabelText {
                                text: choice.dimensions
                                size: 12
                                color: choice.selected ? Ui.ink : Ui.settingsHint
                            }
                        }
                        Item { Layout.fillWidth: true }
                    }
                }
            }
        }
    }
    LabelText {
        Layout.fillWidth: true
        visible: root.differs && !root.shell.resizingPreset
        size: 12
        color: Ui.settingsHint
        text: root.shell ? Ui.t("Сейчас %1 × %2 · при запуске %3", "Current %1 × %2 · on launch %3")
            .arg(root.shell.width).arg(root.shell.height).arg(root.preset.label) : ""
    }
}
