pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import SeWer

SettingGroup {
    objectName: "presets"
    RowLayout {
        Layout.fillWidth: true
        spacing: 9
        Repeater {
            model: [
                ["default", Ui.t("Стандарт","Standard"), "#212121", "#090909"],
                ["cover", Ui.t("Обложка","Cover"), "#07070a", "#07070a"],
                ["mica", "Mica", "#4c5b7a", "#25293c"],
                ["acrylic", "Acrylic", "#939393", "#424242"],
                ["hyperglass", "HyperGlass", "#303030", "#757575"]
            ]
            delegate: SettingButton {
                id: theme
                required property var modelData
                readonly property string themeId: modelData[0]
                readonly property bool glass: themeId === "hyperglass"
                readonly property bool sleeve: themeId === "cover"
                readonly property bool acrylic: themeId === "acrylic"
                readonly property color light: sleeve ? Ui.tint(Ui.coverPalette.main, "#ffffff", .67) :
                                               themeId === "mica" ? "#f2f2fc" : "#f2f2f2"
                objectName: "preset-" + themeId
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                Layout.minimumWidth: 1
                extent: 104
                label: modelData[1]
                selected: Ui.prefs.theme.preset === themeId
                Accessible.checkable: true
                Accessible.checked: selected
                onClicked: Player.applyTheme(themeId)
                background: Item {}
                contentItem: ColumnLayout {
                    spacing: 7
                    Item {
                        id: preview
                        Layout.fillWidth: true
                        Layout.fillHeight: true
                        readonly property real corner: Math.min(14, Ui.radius)
                        readonly property real split: Math.round(width * .65)
                        scale: Ui.reduced ? 1 : theme.down ? .97 : 1
                        transform: Translate {
                            y: Ui.reduced || theme.down ? 0 : -2 * theme.motion
                        }
                        Behavior on scale {
                            NumberAnimation { duration: Ui.reduced ? 0 : 135; easing.type: Easing.OutCubic }
                        }
                        ThemeBackdrop {
                            anchors.fill: parent
                            mode: theme.sleeve ? "cover" : "gradient"
                            startColor: theme.sleeve ? Ui.coverBase(Ui.coverPalette) : theme.modelData[2]
                            endColor: theme.sleeve ? Ui.coverPalette.edge : theme.modelData[3]
                            angle: theme.glass ? 62 : 154
                            accent: Ui.coverPalette.main
                            lights: theme.sleeve ? Ui.coverPalette.lights : []
                            radius: preview.corner
                        }
                        ThemeBackdrop {
                            visible: theme.glass || theme.acrylic
                            anchors.fill: parent
                            mode: "halo"
                            startColor: "transparent"
                            accent: theme.glass ? "#fafafa" : "#cccccc"
                            radius: preview.corner
                        }
                        Loader {
                            anchors.fill: parent
                            active: theme.glass
                            sourceComponent: GlassSurface {
                                corner: preview.corner
                                inset: true
                                compact: true
                                previewPreset: true
                            }
                        }
                        Item {
                            width: preview.split
                            height: parent.height
                            Rectangle {
                                anchors.fill: parent
                                anchors.margins: 5
                                radius: 7
                                color: theme.themeId === "default" ? "#09ffffff" : "#34090909"
                                border.color: Ui.alpha(theme.light, .26)
                            }
                            Art {
                                anchors.horizontalCenter: parent.horizontalCenter
                                y: 9
                                width: Math.max(0, Math.min(40, parent.width - 12, parent.height - 37))
                                height: width
                                url: Player.track.coverUrl
                                tint: false
                                radius: 7
                                opacity: theme.acrylic ? .68 : 1
                                scale: 1 + .045 * theme.motion
                            }
                            Rectangle {
                                anchors.horizontalCenter: parent.horizontalCenter
                                anchors.bottom: parent.bottom
                                anchors.bottomMargin: 23
                                width: Math.round(parent.width * .74)
                                height: 2; radius: 1
                                color: "#44ffffff"
                                Rectangle {
                                    width: parent.width * (.43 + .19 * theme.motion)
                                    height: 2; radius: 1
                                    color: theme.light
                                }
                            }
                            Row {
                                anchors.horizontalCenter: parent.horizontalCenter
                                anchors.bottom: parent.bottom
                                anchors.bottomMargin: 9
                                spacing: 4
                                Glyph { name: "player/previous"; ink: theme.light; width: 9; height: 9 }
                                Rectangle {
                                    width: 9; height: 9; radius: 4.5
                                    color: theme.light
                                    Glyph { anchors.centerIn: parent; name: "play"; ink: "#242424"; width: 7; height: 7 }
                                }
                                Glyph { name: "player/next"; ink: theme.light; width: 9; height: 9 }
                            }
                        }
                        Rectangle {
                            x: preview.split
                            y: 7
                            width: Math.max(0, preview.width - x - 6)
                            height: parent.height - 14
                            radius: 7
                            color: theme.glass ? "#25090909" : "#17ffffff"
                            border.color: theme.glass ? "#55ffffff" : "#12ffffff"
                            Column {
                                id: miniList
                                anchors.centerIn: parent
                                width: Math.max(0, parent.width - 8)
                                spacing: 5
                                Repeater {
                                    model: 4
                                    delegate: Row {
                                        id: miniTrack
                                        required property int index
                                        spacing: 3
                                        opacity: index === 1 ? .9 : .42
                                        Rectangle { width: 7; height: 7; radius: 2; color: theme.light }
                                        Rectangle {
                                            width: Math.max(0, miniList.width - 10) * [1, .78, .92, .58][miniTrack.index]
                                            height: 2; radius: 1
                                            y: 2
                                            color: theme.light
                                        }
                                    }
                                }
                            }
                        }
                        Rectangle {
                            anchors.fill: parent
                            radius: preview.corner
                            color: "transparent"
                            border.color: theme.visualFocus ? Ui.ink : theme.selected ? Ui.glassLight :
                                          theme.hovered ? Ui.alpha(Ui.glassLight, .54) : Ui.glassEdge
                            border.width: theme.selected || theme.visualFocus ? 2 : 1
                            Behavior on border.color { ColorAnimation { duration: Ui.reduced ? 0 : 150 } }
                        }
                        Rectangle {
                            anchors.top: parent.top; anchors.right: parent.right
                            anchors.margins: 3
                            width: 18; height: 18; radius: 9
                            color: Ui.glassLight
                            opacity: theme.selected ? 1 : 0
                            scale: Ui.reduced ? 1 : .75 + opacity * .25
                            Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 155; easing.type: Easing.OutCubic } }
                            Glyph { anchors.centerIn: parent; width: 13; height: 13; ink: "#17171b"; name: "party/check" }
                        }
                    }
                    LabelText {
                        Layout.fillWidth: true
                        Layout.leftMargin: 3
                        Layout.rightMargin: 3
                        Layout.bottomMargin: 2
                        horizontalAlignment: Text.AlignHCenter
                        fontSizeMode: Text.HorizontalFit
                        minimumPixelSize: 10
                        size: 12
                        font.weight: theme.selected ? Font.Bold : Font.DemiBold
                        color: theme.selected ? Ui.glassLight : theme.hovered ? Ui.ink : Ui.settingsHint
                        text: theme.label
                    }
                }
            }
        }
    }
}
