import QtQuick
import SeWer

Field {
    id: field
    readonly property bool searchInput: true
    property real focusAmount: activeFocus ? 1 : 0
    Behavior on focusAmount { NumberAnimation { duration: Ui.reduced ? 0 : 210; easing.type: Easing.OutCubic } }
    onVisibleChanged: if (!visible) focus = false
    background: Rectangle {
        radius: Math.min(height / 2, Ui.radius + 3)
        color: Ui.alpha(Ui.tint(Ui.ink, Ui.accent, .12 + .25 * field.focusAmount),
                        (Ui.translucentSettings ? .11 : .075) + .065 * field.focusAmount)
        Rectangle {
            anchors.horizontalCenter: parent.horizontalCenter
            anchors.bottom: parent.bottom
            width: parent.width * .58 * field.focusAmount
            height: 2; radius: 1
            color: Ui.bright
            opacity: field.focusAmount
        }
    }
}
