import QtQuick
import QtQuick.Controls.Basic

Slider {
    id: control
    property color accent: "#b2b2b2"
    property color trackColor: "#28ffffff"
    property real thickness: 5
    property bool thumb: true
    property bool reduced: false
    property string label: ""
    Accessible.name: label
    hoverEnabled: true
    leftPadding: 0
    rightPadding: 0
    topPadding: 0
    bottomPadding: 0
    implicitWidth: horizontal ? 150 : 28
    implicitHeight: horizontal ? 24 : 160
    background: Rectangle {
        objectName: "railBackground"
        anchors.centerIn: parent
        width: control.horizontal ? control.availableWidth : control.thickness
        height: control.horizontal ? control.thickness : control.availableHeight
        radius: control.thickness / 2
        color: control.trackColor
        Rectangle {
            anchors.bottom: parent.bottom
            width: parent.width * (control.horizontal ? control.position : 1)
            height: parent.height * (control.horizontal ? 1 : control.position)
            radius: parent.radius
            color: control.accent
        }
    }
    handle: Rectangle {
        objectName: "thumb"
        width: control.thumb ? 12 : 0
        height: width
        radius: width / 2
        color: control.accent
        x: control.horizontal ? control.visualPosition * (control.availableWidth - width) : (control.width - width) / 2
        y: control.horizontal ? (control.height - height) / 2 : control.visualPosition * (control.availableHeight - height)
        scale: (control.hovered || control.pressed || control.visualFocus) && !control.reduced ? 1.15 : 1
        border.width: control.visualFocus ? 1 : 0
        border.color: "#ffffff"
    }
}
