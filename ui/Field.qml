import QtQuick
import QtQuick.Controls.Basic
import SeWer

TextField {
    id: control
    implicitHeight: 38
    leftPadding: 13
    rightPadding: 12
    font.family: Ui.family
    font.pixelSize: Math.round(13 * Ui.scale)
    renderType: Ui.monochrome ? TextInput.CurveRendering : TextInput.QtRendering
    color: Ui.ink
    placeholderTextColor: Ui.muted
    selectionColor: Ui.accent
    selectedTextColor: Ui.foreground
    selectByMouse: true
    Accessible.name: placeholderText
    background: Rectangle {
        radius: 11
        color: control.activeFocus ? Ui.hover : Ui.fill
        border.width: control.activeFocus ? 1 : 0
        border.color: Ui.alpha(Ui.accent, 0.56)
    }
}
