import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: picker
    required property string label
    required property color value
    signal picked(string hex)
    property bool expanded: false
    property real hue: 0
    property real saturation: 0
    property real brightness: 0
    function sync() {
        if (value.hsvHue >= 0) hue = value.hsvHue
        saturation = value.hsvSaturation
        brightness = value.hsvValue
    }
    function commit() {
        picked(Qt.hsva(hue, saturation, brightness, 1).toString())
    }
    onValueChanged: if (!pad.pressed && !spectrum.pressed) sync()
    onVisibleChanged: if (!visible) expanded = false
    Layout.fillWidth: true
    spacing: 9
    RowLayout {
        Layout.fillWidth: true
        LabelText { text: picker.label; Layout.fillWidth: true; Layout.minimumWidth: 0 }
        Field {
            Layout.preferredWidth: 102
            implicitHeight: 34
            text: picker.value.toString()
            maximumLength: 7
            Accessible.name: picker.label
            validator: RegularExpressionValidator { regularExpression: /^#[0-9a-fA-F]{6}$/ }
            onEditingFinished: {
                if (acceptableInput) picker.picked(text.toLowerCase())
                text = Qt.binding(() => picker.value.toString())
            }
        }
        Action {
            extent: 34
            implicitWidth: 56
            surface: picker.value
            label: picker.label
            onClicked: { picker.sync(); picker.expanded = !picker.expanded }
            background: Rectangle {
                radius: 11
                color: picker.value
                border.color: picker.expanded || parent.visualFocus ? Ui.ink : "#44ffffff"
                border.width: picker.expanded ? 2 : 1
            }
        }
    }
    Rectangle {
        Layout.fillWidth: true
        visible: picker.expanded
        implicitHeight: 172
        radius: Math.min(16, Ui.radius)
        color: Ui.translucentSettings ? Ui.fill : Ui.settingsWell
        Rectangle {
            id: field
            anchors { left: parent.left; right: parent.right; top: parent.top; margins: 12 }
            height: 116
            radius: 9
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: "#ffffff" }
                GradientStop { position: 1; color: Qt.hsva(picker.hue, 1, 1, 1) }
            }
            Rectangle {
                anchors.fill: parent
                radius: parent.radius
                gradient: Gradient {
                    GradientStop { position: 0; color: "#00000000" }
                    GradientStop { position: 1; color: "#000000" }
                }
            }
            Rectangle {
                x: field.width * picker.saturation - 8
                y: field.height * (1 - picker.brightness) - 8
                width: 16; height: 16; radius: 8
                color: picker.value
                border.color: "white"; border.width: 2
                Rectangle { anchors.fill: parent; anchors.margins: -1; radius: 9; color: "transparent"; border.color: "#66000000" }
            }
            MouseArea {
                id: pad
                anchors.fill: parent
                preventStealing: true
                function updateColor(px: real, py: real) {
                    picker.saturation = Math.max(0, Math.min(1, px / width))
                    picker.brightness = Math.max(0, Math.min(1, 1 - py / height))
                    picker.commit()
                }
                onPressed: mouse => updateColor(mouse.x, mouse.y)
                onPositionChanged: mouse => { if (pressed) updateColor(mouse.x, mouse.y) }
            }
        }
        Rail {
            id: spectrum
            anchors { left: field.left; right: field.right; top: field.bottom; topMargin: 9 }
            label: Ui.t("Цветовой тон", "Hue")
            accent: "white"
            reduced: Ui.reduced
            value: picker.hue
            onMoved: { picker.hue = value; picker.commit() }
            background: Rectangle {
                anchors.centerIn: parent
                width: parent.width; height: 10; radius: 5
                gradient: Gradient {
                    orientation: Gradient.Horizontal
                    GradientStop { position: 0; color: "#ff4242" }
                    GradientStop { position: 1/6; color: "#ffff42" }
                    GradientStop { position: 2/6; color: "#42ff42" }
                    GradientStop { position: 3/6; color: "#42ffff" }
                    GradientStop { position: 4/6; color: "#4242ff" }
                    GradientStop { position: 5/6; color: "#ff42ff" }
                    GradientStop { position: 1; color: "#ff4242" }
                }
            }
        }
    }
}
