import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: root
    required property string label
    required property real number
    required property real defaultValue
    property real start: 0
    property real end: 100
    property real step: 1
    property string unit: ""
    signal change(real value)
    Layout.fillWidth: true
    opacity: enabled ? 1 : 0.45
    spacing: 2
    RowLayout {
        Layout.fillWidth: true
        LabelText { text: root.label; Layout.fillWidth: true }
        Action {
            extent: 26
            iconSize: 15
            symbol: "lyrics/refresh"
            flatStyle: true
            paint: hovered ? Ui.bright : Ui.settingsHint
            visible: Math.abs(root.number - root.defaultValue) > 0.0001
            label: Ui.t("Сбросить", "Reset") + " · " + root.label + " · " + root.defaultValue + root.unit
            onClicked: root.change(root.defaultValue)
        }
        LabelText {
            text: root.number + root.unit
            color: slider.engaged ? Ui.ink : Ui.glassLight
            size: 12
            font.weight: Font.Bold
            horizontalAlignment: Text.AlignHCenter
            Layout.preferredWidth: Ui.page === "settings" ? Math.max(54,implicitWidth + 18) : implicitWidth
            Layout.preferredHeight: Ui.page === "settings" ? 24 : implicitHeight
            Rectangle {
                visible: Ui.page === "settings"
                anchors.fill: parent
                z: -1
                color: slider.engaged ? Ui.highlightSurface : Ui.fill
                radius: height / 2
                Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 135 } }
            }
        }
    }
    Rail {
        id: slider
        readonly property bool engaged: hovered || pressed || visualFocus
        Layout.fillWidth: true
        label: root.label
        accent: Ui.glassLight
        trackColor: Ui.alpha(Ui.glassLight, Ui.clearGlass ? .28 : .18)
        reduced: Ui.reduced
        from: root.start
        to: root.end
        stepSize: root.step
        snapMode: Rail.SnapAlways
        value: root.number
        onMoved: root.change(value)
        background: Rectangle {
            objectName: "railBackground"
            anchors.centerIn: parent
            width: slider.availableWidth
            height: slider.thickness
            radius: height / 2
            color: slider.trackColor
            Rectangle {
                width: parent.width * slider.position
                height: parent.height
                radius: parent.radius
                gradient: Gradient {
                    orientation: Gradient.Horizontal
                    GradientStop { position: 0; color: Ui.glassReflection }
                    GradientStop { position: 1; color: slider.accent }
                }
            }
        }
        handle: Rectangle {
            objectName: "thumb"
            width: 14; height: 14; radius: 7
            x: slider.visualPosition * (slider.availableWidth - width)
            anchors.verticalCenter: parent.verticalCenter
            color: Ui.ink
            border.color: slider.accent
            scale: Ui.reduced || !slider.engaged || slider.pressed ? 1 : 1.1
            Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : 130; easing.type: Easing.OutCubic } }
            Rectangle {
                anchors.fill: parent
                anchors.margins: -4
                z: -1
                radius: width / 2
                color: Ui.highlightSurface
                border.color: slider.visualFocus ? Ui.ink : "transparent"
                opacity: slider.engaged ? 1 : 0
                Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 135 } }
            }
        }
    }
}
