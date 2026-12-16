import QtQuick
import SeWer

Action {
    id: button
    extent: 36
    textSize: 13
    rounding: Math.min(14, Ui.radius)
    paint: primary ? "#151518" : Ui.ink
    surface: selected ? Ui.selected : Ui.clearGlass ? "#40091018" : Ui.acrylic ? "#1cffffff" : "#12ffffff"
    background: Rectangle {
        radius: button.rounding
        color: button.down ? "#38ffffff" : button.hovered ? Qt.tint(button.surface, "#13ffffff") : button.surface
        border.color: button.visualFocus ? Ui.ink : "transparent"
        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 120 } }
        Rectangle {
            visible: button.primary
            anchors.fill: parent
            antialiasing: true
            radius: parent.radius
            gradient: Gradient {
                GradientStop { position: 0; color: button.hovered ? "#ffffff" : "#f4f4f6" }
                GradientStop { position: 1; color: button.down ? "#aaaaae" : "#ceced2" }
            }
            border.color: button.visualFocus ? Ui.accent : "transparent"
        }
    }
}
