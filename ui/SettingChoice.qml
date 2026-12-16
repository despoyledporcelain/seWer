import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: group
    required property var labels
    required property int selected
    property string label: ""
    property int columns: labels.length
    signal chosen(int index)
    Layout.fillWidth: true
    spacing: 7

    LabelText {
        visible: !!group.label
        text: group.label
        color: Ui.translucentSettings ? Ui.settingsHint : "#c5c5ce"
        Layout.fillWidth: true
    }
    Rectangle {
        Layout.fillWidth: true
        implicitHeight: cells.implicitHeight + 8
        color: Ui.settingsWell
        radius: Math.min(16, Ui.radius)
        LiquidSelection {
            id: marker
            objectName: "choiceHighlight"
            targetItem: group.selected >= 0 && group.selected < options.count ? options.itemAt(group.selected) : null
            reduced: Ui.reduced
            radius: Math.min(12 + wave * 4, Ui.radius * (1 + wave * 0.4))
            color: Ui.translucentSettings ? Ui.alpha(Ui.bright, Ui.clearGlass ? 0.34 : 0.23) :
                                          Ui.tint("#38383e", Ui.bright, 0.11)
        }
        GridLayout {
            id: cells
            anchors.fill: parent
            anchors.margins: 4
            rowSpacing: 3; columnSpacing: 3
            columns: group.columns
            Repeater {
                id: options
                model: group.labels
                delegate: Action {
                    id: option
                    required property int index
                    required property string modelData
                    Layout.fillWidth: true
                    Layout.preferredWidth: 1
                    Layout.minimumWidth: 1
                    extent: 32
                    label: group.label ? group.label + " · " + modelData : modelData
                    selected: group.selected === index
                    onClicked: group.chosen(index)
                    background: Rectangle {
                        radius: Math.min(12, Ui.radius)
                        color: option.hovered && !option.selected ? "#15ffffff" : "transparent"
                        border.color: option.visualFocus ? Ui.ink : "transparent"
                        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 140 } }
                    }
                    contentItem: LabelText {
                        leftPadding: 5; rightPadding: 5
                        horizontalAlignment: Text.AlignHCenter
                        fontSizeMode: Text.HorizontalFit
                        minimumPixelSize: 10
                        font.weight: option.selected ? Font.Bold : Font.DemiBold
                        text: option.modelData
                        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 145 } }
                        color: option.selected || option.hovered ? "#ffffff" : Ui.translucentSettings ? Ui.settingsHint : "#b4b4bd"
                        size: 13
                    }
                }
            }
        }
    }
}
