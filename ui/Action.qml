import QtQuick
import QtQuick.Controls.Basic
import SeWer

Button {
    id: control
    property string symbol: ""
    property string label: text
    property string hint: !text && symbol ? label : ""
    property string keyText: ""
    property int iconSize: 21
    property int extent: 38
    property bool selected: false
    property bool flatStyle: false
    property bool primary: false
    property color paint: primary ? Ui.foreground : selected ? Ui.accent : Ui.ink
    property color surface: primary ? Ui.accent : selected ? Ui.selected : flatStyle ? "transparent" : Ui.fill
    property real rounding: 10
    property real textSize: 12
    property real iconScale: 1
    property real motion: hovered && !Ui.reduced ? 1 : 0
    hoverEnabled: true
    implicitWidth: text ? Math.max(extent, row.implicitWidth + 26) : extent
    implicitHeight: extent
    opacity: enabled ? 1 : 0.38
    padding: 0
    Accessible.name: label
    Accessible.role: Accessible.Button
    ActionHint { button: control; caption: control.hint; keyText: control.keyText }
    Behavior on motion { NumberAnimation { duration: Ui.reduced ? 0 : 360; easing.type: Easing.OutCubic } }
    background: Rectangle {
        radius: control.rounding
        color: control.down ? Qt.tint(control.surface, "#27ffffff") :
               control.hovered ? Qt.tint(control.surface, Ui.hover) : control.surface
        border.color: control.visualFocus ? Ui.ink : "transparent"
        border.width: control.visualFocus ? 1 : 0
        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 110 } }
    }
    contentItem: Item {
        Row {
            id: row
            anchors.centerIn: parent
            spacing: 7
            scale: control.down && !Ui.reduced ? 0.93 : 1
            Glyph {
                anchors.verticalCenter: parent.verticalCenter
                visible: control.symbol.length > 0
                name: control.symbol
                width: control.iconSize
                height: control.iconSize
                ink: control.paint
                progress: control.motion
                scale: control.iconScale
            }
            LabelText {
                visible: !!control.text
                anchors.verticalCenter: parent.verticalCenter
                text: control.text
                size: control.textSize
                color: control.paint
            }
        }
    }
}
