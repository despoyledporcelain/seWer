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
    property real iconRotation: 0
    readonly property real motion: feedback.motion
    readonly property real pressure: feedback.pressure
    readonly property real labelScale: 1 + .024 * motion - .075 * pressure
    hoverEnabled: true
    implicitWidth: text ? Math.max(extent, row.implicitWidth + 26) : extent
    implicitHeight: extent
    opacity: enabled ? 1 : 0.38
    padding: 0
    Accessible.name: label
    Accessible.role: Accessible.Button
    ActionHint { button: control; caption: control.hint; keyText: control.keyText }
    ButtonMotion { id: feedback; over: control.hovered; held: control.down }
    Binding {
        when: control.contentItem instanceof Text
        target: control.contentItem
        property: "scale"
        value: control.labelScale
    }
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
            Glyph {
                anchors.verticalCenter: parent.verticalCenter
                visible: control.symbol.length > 0
                name: control.symbol
                width: control.iconSize
                height: control.iconSize
                ink: control.paint
                highlighted: control.selected
                progress: control.motion
                pressure: control.pressure
                scale: control.iconScale
                rotation: control.iconRotation
            }
            LabelText {
                visible: !!control.text
                anchors.verticalCenter: parent.verticalCenter
                text: control.text
                scale: control.labelScale
                size: control.textSize
                color: control.paint
            }
        }
    }
}
