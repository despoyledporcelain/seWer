import QtQuick
import QtQuick.Layouts
import QtQuick.Controls.Basic
import SeWer

ItemDelegate {
    id: root
    required property string label
    readonly property bool inSettings: Ui.page === "settings"
    signal toggle()
    Layout.fillWidth: true
    implicitHeight: Math.max(inSettings ? 38 : 34, contentItem.implicitHeight)
    Accessible.name: label
    Accessible.role: Accessible.CheckBox
    Accessible.checkable: true
    Accessible.checked: checked
    onClicked: toggle()
    checkable: false
    hoverEnabled: true
    background: Rectangle {
        radius: 11
        color: root.inSettings && root.hovered ? Ui.alpha(Ui.glassLight, .038) : "transparent"
        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 125 } }
    }
    padding: 0
    contentItem: LabelText {
        rightPadding: 56
        text: root.label
        color: root.enabled ? Ui.ink : Ui.muted
        wrapMode: Text.Wrap
    }
    Rectangle {
        id: track
        width: 42; height: 24; radius: 12
        x: root.width - width
        y: (root.height - height) / 2
        readonly property color inactive: root.hovered ? Ui.fill : Ui.settingsWell
        property real position: root.checked ? 1 : 0
        Behavior on position {
            NumberAnimation { duration: Ui.reduced ? 0 : 185; easing.type: Easing.OutCubic }
        }
        color: inactive
        border.color: root.visualFocus ? Ui.ink : Ui.alpha(Ui.glassLight, root.hovered ? .41 : .21)
        Rectangle {
            anchors.fill: parent
            anchors.margins: root.visualFocus ? 2 : 0
            radius: height / 2
            opacity: track.position
            gradient: Gradient {
                orientation: Gradient.Horizontal
                GradientStop { position: 0; color: Ui.glassLight }
                GradientStop { position: 1; color: Ui.tint(Ui.glassLight, Ui.glassReflection, .68) }
            }
        }
        Rectangle {
            width: root.down && !Ui.reduced ? 20 : 16
            height: 16; radius: 8
            x: 4 + (track.width - 8 - width) * track.position
            anchors.verticalCenter: parent.verticalCenter
            color: Ui.tint(root.hovered ? Ui.ink : Ui.tint(Ui.settingsHint, Ui.ink, .4),
                           Ui.monochrome ? "#1b1b1b" : "#1b1b24", track.position)
            border.color: Ui.alpha(Ui.ink, .15)
            Behavior on width { NumberAnimation { duration: Ui.reduced ? 0 : 110; easing.type: Easing.OutCubic } }
        }
    }
}
