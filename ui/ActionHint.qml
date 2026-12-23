pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Templates as T
import SeWer

Loader {
    id: root
    required property T.AbstractButton button
    required property string caption
    property string keyText: ""
    active: button.visible && button.enabled && button.hovered && !button.down && !!caption
    sourceComponent: ToolTip {
        id: hint
        parent: root.button
        delay: 480
        Component.onCompleted: show(root.caption)
        text: root.caption
        horizontalPadding: 11
        verticalPadding: 7
        margins: 8
        background: Rectangle {
            radius: 10
            color: Ui.popup
            border.color: Ui.alpha(Ui.bright, .16)
        }
        contentItem: Row {
            spacing: 9
            LabelText {
                objectName: "actionHintText"
                anchors.verticalCenter: parent.verticalCenter
                width: Math.min(implicitWidth, 240)
                text: hint.text
                size: 12
                font.weight: Font.Medium
            }
            Rectangle {
                visible: !!root.keyText
                width: shortcut.implicitWidth + 12
                height: shortcut.implicitHeight + 5
                radius: 5
                color: Ui.selected
                LabelText {
                    id: shortcut
                    anchors.centerIn: parent
                    text: root.keyText
                    color: Ui.bright
                    size: 10.5
                }
            }
        }
        enter: Transition {
            NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Ui.reduced ? 0 : 100 }
        }
    }
}
