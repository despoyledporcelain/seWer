import QtQuick
import QtQuick.Layouts
import SeWer

SettingGroup {
    objectName: "presets"
    RowLayout {
        Layout.fillWidth: true
        spacing: 7
        Repeater {
            model: [
                ["default", Ui.t("Стандарт","Standard"), "#111113", "#070709"],
                ["cover", Ui.t("Обложка","Cover"), Ui.tint("#17171a", Ui.accent, 0.6), "#101013"],
                ["mica", "Mica", "#454c61", "#20212d"],
                ["acrylic", "Acrylic", "#746780", "#393646"],
                ["hyperglass", "HyperGlass", "#40ffffff", "#08ffffff"]
            ]
            delegate: SettingButton {
                id: theme
                required property var modelData
                readonly property string themeId: modelData[0]
                objectName: "preset-" + themeId
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                Layout.minimumWidth: 1
                extent: 104
                label: modelData[1]
                selected: Ui.prefs.theme.preset === themeId
                onClicked: Player.applyTheme(themeId)

                contentItem: ColumnLayout {
                    spacing: 0
                    Rectangle {
                        id: preview
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        Layout.margins: 6
                        radius: 10
                        gradient: Gradient {
                            GradientStop { position: 0; color: theme.modelData[2] }
                            GradientStop { position: 1; color: theme.modelData[3] }
                        }
                        GlassSurface {
                            anchors.fill: parent
                            visible: theme.themeId === "hyperglass"
                            corner: 10
                        }
                        Art {
                            anchors.horizontalCenter: parent.horizontalCenter
                            y: 7
                            width: Math.min(34, preview.width * 0.5)
                            height: width
                            url: Player.track.coverUrl
                            tint: false
                            radius: 7
                            opacity: theme.themeId === "acrylic" ? 0.65 : 1
                        }
                        Rectangle {
                            anchors.horizontalCenter: parent.horizontalCenter
                            anchors.bottom: parent.bottom
                            anchors.bottomMargin: 17
                            width: parent.width * 0.62
                            height: 2; radius: 1
                            color: "#44ffffff"
                            Rectangle {
                                width: parent.width * 0.45
                                height: 2; radius: 1
                                color: "#f7f7fa"
                            }
                        }
                        Row {
                            anchors.horizontalCenter: parent.horizontalCenter
                            anchors.bottom: parent.bottom
                            anchors.bottomMargin: 5
                            spacing: 5
                            Repeater {
                                model: [4,7,4]
                                delegate: Rectangle {
                                    required property int modelData
                                    anchors.verticalCenter: parent.verticalCenter
                                    width: modelData; height: width; radius: width / 2
                                    color: width === 7 ? "#f7f7fa" : "#aaffffff"
                                }
                            }
                        }
                        Rectangle {
                            visible: theme.selected
                            anchors.top: parent.top
                            anchors.right: parent.right
                            anchors.margins: 3
                            width: 18; height: 18; radius: 9
                            color: "#f6f6f7"
                            Glyph { anchors.centerIn: parent; width: 14; height: 14; ink: "#17171b"; name: "party/check" }
                        }
                    }
                    LabelText {
                        Layout.fillWidth: true
                        Layout.leftMargin: 3
                        Layout.rightMargin: 3
                        Layout.bottomMargin: 8
                        horizontalAlignment: Text.AlignHCenter
                        fontSizeMode: Text.HorizontalFit
                        minimumPixelSize: 10
                        size: 12
                        font.weight: theme.selected ? Font.Bold : Font.DemiBold
                        text: theme.label
                    }
                }
            }
        }
    }
}
