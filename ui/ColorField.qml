import QtQuick
import QtQuick.Layouts
import QtQuick.Dialogs as Native
import SeWer

RowLayout {
    id: row
    required property string label
    required property color value
    signal picked(string hex)
    Layout.fillWidth: true
    LabelText { text: row.label; Layout.fillWidth: true }
    Field {
        id: hex
        Layout.preferredWidth: 98
        implicitHeight: 32
        text: row.value.toString()
        maximumLength: 7
        Accessible.name: row.label
        validator: RegularExpressionValidator { regularExpression: /^#[0-9a-fA-F]{6}$/ }
        onEditingFinished: {
            if (acceptableInput) row.picked(text.toLowerCase())
            text = Qt.binding(() => row.value.toString())
        }
    }
    Action {
        extent: 30
        surface: row.value
        label: row.label
        onClicked: { picker.selectedColor = row.value; picker.open() }
    }
    Native.ColorDialog {
        id: picker
        title: row.label
        onAccepted: row.picked(selectedColor.toString())
    }
}
