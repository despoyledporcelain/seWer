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
    onClicked: toggle()
    checkable: false
    hoverEnabled: true
    background: Rectangle {
        radius: 11
        color: root.inSettings && root.hovered ? "#0cffffff" : "transparent"
    }
    padding: 0
    contentItem: LabelText {
        rightPadding: 56
        text: root.label
        color: root.enabled ? Ui.ink : Ui.muted
        wrapMode: Text.Wrap
    }
    Rectangle {
        width: 42; height: 24; radius: 12
        x: root.width - width
        y: (root.height - height) / 2
        color: root.inSettings ? (root.checked ? Ui.bright : "#56000000") :
               root.checked ? Ui.alpha(Ui.accent, 0.36) : Ui.alpha(Ui.bright, 0.08)
        border.color: root.visualFocus ? Ui.ink : root.inSettings && Ui.clearGlass ? "#9affffff" :
                      root.inSettings ? "#28ffffff" : "transparent"
        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 160 } }
        Rectangle {
            x: root.checked ? 22 : 4
            y: 4
            width: 16; height: 16; radius: 8
            color: root.checked ? (root.inSettings ? "#1b1b20" : Ui.ink) : Ui.muted
            Rectangle {
                anchors.fill: parent
                radius: 8
                visible: root.inSettings
                gradient: Gradient {
                    GradientStop { position: 0; color: "#45ffffff" }
                    GradientStop { position: 1; color: "#30000000" }
                }
            }
            Behavior on x { NumberAnimation { duration: Ui.reduced ? 0 : 160; easing.type: Easing.OutCubic } }
        }
    }
}
