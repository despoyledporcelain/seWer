import QtQuick
import SeWer

Field {
    id: field
    property bool showShortcut: false
    hoverEnabled: true
    property real focusAmount: activeFocus ? 1 : 0
    Behavior on focusAmount { NumberAnimation { duration: Ui.reduced ? 0 : 210; easing.type: Easing.OutCubic } }
    onVisibleChanged: if (!visible) focus = false
    TextMetrics {
        id: prompt
        font: field.font
        text: field.showShortcut ? field.placeholderText : ""
    }
    Rectangle {
        visible: field.showShortcut && !field.activeFocus && !field.text &&
                 field.width > field.leftPadding + prompt.advanceWidth + width + 24
        anchors.right: parent.right
        anchors.rightMargin: 10
        anchors.verticalCenter: parent.verticalCenter
        width: key.implicitWidth + 12
        height: key.implicitHeight + 5
        radius: 5
        color: Ui.alpha(Ui.glassLight, .07)
        border.color: Ui.glassEdge
        LabelText {
            id: key
            anchors.centerIn: parent
            size: 10
            color: Ui.settingsHint
            text: "Ctrl+F"
        }
    }
    background: Rectangle {
        radius: Math.min(height / 2, Ui.radius * .76)
        color: Ui.alpha(Ui.monochrome ? "#090909" : "#070919", (Ui.clearGlass ? .25 : .16) - field.focusAmount * .06)
        border.color: Ui.alpha(Ui.glassLight, .09 + .34 * field.focusAmount + (field.hovered ? .06 : 0))
        Behavior on border.color { ColorAnimation { duration: Ui.reduced ? 0 : 110 } }
        Rectangle {
            anchors.fill: parent
            anchors.margins: 1
            radius: Math.max(0, parent.radius - 1)
            gradient: Gradient {
                GradientStop { position: 0; color: Ui.alpha(Ui.glassLight, .048 + .07 * field.focusAmount) }
                GradientStop { position: 1; color: Ui.alpha(Ui.glassReflection, .018 + .035 * field.focusAmount) }
            }
        }
        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            width: parent.width * .58 * field.focusAmount
            height: 1.5; radius: 1
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: "transparent" }
                GradientStop { position: .39; color: Ui.glassLight }
                GradientStop { position: .68; color: Ui.glassReflection }
                GradientStop { position: 1; color: "transparent" }
            }
            opacity: field.focusAmount
        }
    }
}
