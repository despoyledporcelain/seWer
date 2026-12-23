import QtQuick
import QtQuick.Layouts
import SeWer

Rectangle {
    id: group
    required property var labels
    required property int selected
    signal chosen(int index)
    implicitHeight: 36
    radius: 10
    color: Ui.fill
    Rectangle {
        visible: group.selected >= 0 && group.labels.length > 0
        width: Math.max(0, (group.width - 4) / Math.max(1,group.labels.length) - 2)
        height: parent.height - 6
        radius: 9
        y: 3
        x: 3 + group.selected * (width + 2)
        color: Ui.highlightSurface
        border.color: Ui.highlightEdge
        Behavior on x { NumberAnimation { duration: Ui.reduced ? 0 : 185; easing.type: Easing.OutCubic } }
    }
    RowLayout {
        anchors.fill: parent
        anchors.margins: 3
        spacing: 2
        Repeater {
            model: group.labels
            delegate: Action {
                required property int index
                required property string modelData
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                Layout.minimumWidth: 1
                Layout.fillHeight: true
                extent: 28
                flatStyle: true
                text: modelData
                textSize: 12
                surface: "transparent"
                paint: selected ? Ui.ink : Ui.alpha(Ui.ink, 0.78)
                rounding: 8
                selected: group.selected === index
                onClicked: group.chosen(index)
            }
        }
    }
}
