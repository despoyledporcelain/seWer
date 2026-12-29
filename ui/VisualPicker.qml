pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import SeWer

Button {
    id: control
    objectName: "visualPicker"
    width: 38; height: 38
    padding: 0
    hoverEnabled: true
    readonly property string heading: Ui.t("Визуализация", "Visualizer")
    Accessible.name: heading
    ActionHint { button: control; caption: picker.visible ? "" : control.heading }
    onClicked: picker.visible ? picker.close() : picker.open()
    background: GlassSurface {
        inset: true
        compact: true
        corner: width / 2
        Rectangle {
            anchors.fill: parent
            radius: width / 2
            color: picker.visible || Ui.visual.cover ? Ui.highlightSurface :
                   control.hovered || control.visualFocus ? Ui.hover : "transparent"
            border.color: control.visualFocus ? Ui.ink : "transparent"
            Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 125 } }
        }
    }
    contentItem: Item {
        Row {
            anchors.centerIn: parent
            spacing: 2.5
            Repeater {
                model: [7,15,21,13,8]
                Rectangle {
                    required property int index
                    required property int modelData
                    anchors.verticalCenter: parent.verticalCenter
                    width: 2.6
                    radius: width/2
                    height: modelData + (Ui.visual.cover ? 4*Math.sin(index*1.7 + Ui.visual.time*4) : 0)
                    color: Ui.visual.cover ? Ui.bright : "#e6ffffff"
                }
            }
        }
    }
    Popup {
        id: picker
        x: control.width - width
        y: control.height + 5
        width: Math.min(406, control.Window.width - 12)
        margins: 6
        padding: 12
        focus: true
        closePolicy: Popup.CloseOnEscape | Popup.CloseOnPressOutsideParent
        transformOrigin: Popup.TopRight
        onVisibleChanged: Ui.visual.choosing = visible
        Component.onDestruction: Ui.visual.choosing = false
        enter: Transition {
            NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Ui.reduced ? 0 : 140 }
            NumberAnimation { property: "scale"; from: .92; to: 1; duration: Ui.reduced ? 0 : 220; easing.type: Easing.OutCubic }
        }
        background: Rectangle {
            radius: 19
            color: Ui.tint("#111118", Ui.visual.tint, .057 * Ui.visual.amount)
            border.color: "#29ffffff"
        }
        contentItem: Column {
            spacing: 10
            Item {
                width: parent.width; height: 30
                LabelText {
                    x: 5; anchors.verticalCenter: parent.verticalCenter
                    width: expand.x - 12
                    text: control.heading
                    font.weight: Font.Bold; size: 15
                }
                Action {
                    id: expand
                    objectName: "expandVisualizer"
                    anchors.right: parent.right
                    extent: 30; iconSize: 17; rounding: 10
                    symbol: "lyrics/fullscreen"
                    label: Ui.t("На весь экран", "Full screen")
                    keyText: "F11"
                    onClicked: { picker.close(); Ui.visual.fullScreen = true }
                }
            }
            Row {
                id: previews
                width: parent.width
                spacing: 8
                Repeater {
                    model: picker.visible ? Ui.visual.names : []
                    Button {
                        id: choice
                        required property int index
                        required property string modelData
                        objectName: "visualPreset" + index
                        readonly property bool chosen: Ui.visual.cover && Ui.visual.preset === index
                        width: (previews.width + previews.spacing) / Ui.visual.names.length - previews.spacing
                        height: width + 24
                        padding: 0
                        hoverEnabled: true
                        Accessible.name: modelData
                        Accessible.checked: chosen
                        onClicked: {
                            Player.setOption("visualPreset", index)
                            Ui.inlineText = false
                            Player.setOption("visualCover", true)
                            picker.close()
                        }
                        background: Rectangle {
                            radius: 13
                            color: choice.chosen ? "#20ffffff" : choice.hovered ? "#0fffffff" : "transparent"
                            border.color: choice.chosen || choice.visualFocus ? "#eaffffff" : "transparent"
                        }
                        contentItem: Item {
                            VisualSurface {
                                x: 4; y: 4
                                width: choice.width - 8; height: width
                                corner: 10
                                preset: choice.index
                                preview: true
                                scale: Ui.reduced ? 1 : choice.down ? .92 : choice.hovered ? 1.035 : 1
                                Behavior on scale { NumberAnimation { duration: 180; easing.type: Easing.OutCubic } }
                            }
                            LabelText {
                                anchors.bottom: parent.bottom
                                height: 28
                                anchors.horizontalCenter: parent.horizontalCenter
                                text: choice.modelData
                                size: 13; font.weight: Font.DemiBold
                                color: choice.chosen || choice.hovered ? "white" : "#c6c5d5"
                            }
                        }
                    }
                }
            }
            SettingChoice {
                objectName: "visualPalette"
                width: parent.width
                readonly property var modes: ["theme", "cover", "color", "original"]
                labels: [Ui.t("Тема","Theme"), Ui.t("Обложка","Artwork"),
                         Ui.t("Свой цвет","Custom"), Ui.t("Оригинал","Original")]
                selected: modes.indexOf(Ui.visual.mode)
                onChosen: i => Player.setOption("visualPalette", modes[i])
            }
            ColorField {
                objectName: "visualColor"
                width: parent.width
                visible: Ui.visual.mode === "color"
                label: Ui.t("Цвет","Color")
                value: Ui.prefs.visualColor ?? "#9382ff"
                onPicked: hex => Player.setOption("visualColor", hex)
            }
            Button {
                id: restore
                objectName: "restoreArtwork"
                width: parent.width; height: 40
                hoverEnabled: true
                Accessible.name: Ui.t("Обложка трека", "Track artwork")
                onClicked: {
                    Player.setOption("visualCover", false)
                    Ui.inlineText = false
                    picker.close()
                }
                background: Rectangle {
                    color: restore.hovered ? "#20ffffff" : "#0dffffff"
                    radius: 11
                    border.color: restore.visualFocus ? "white" : "transparent"
                }
                contentItem: Item {
                    Art {
                        x: 3; anchors.verticalCenter: parent.verticalCenter
                        width: 26; height: 26; radius: 7
                        url: picker.visible ? Player.track.coverUrl || "" : ""
                    }
                    LabelText {
                        x: 38; width: parent.width - 57; height: parent.height
                        text: restore.Accessible.name
                        font.weight: Font.DemiBold
                    }
                    Rectangle {
                        visible: !Ui.visual.cover && !Ui.inlineText
                        anchors.right: parent.right; anchors.rightMargin: 8
                        anchors.verticalCenter: parent.verticalCenter
                        width: 6; height: 6; radius: 3; color: "white"
                    }
                }
            }
        }
    }
}
