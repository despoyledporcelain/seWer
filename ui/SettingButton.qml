import QtQuick
import SeWer

Action {
    id: button
    extent: 36
    textSize: 13
    rounding: Math.min(14, Ui.radius)
    paint: primary ? (Ui.monochrome ? "#151515" : "#151518") : Ui.ink
    surface: selected ? Ui.highlightSurface : Ui.fill
    background: Rectangle {
        radius: button.rounding
        scale: 1 - .028 * button.pressure
        color: button.down ? Qt.tint(button.surface, Ui.highlightSurface) :
               button.hovered ? Qt.tint(button.surface, Ui.hover) : button.surface
        border.color: button.visualFocus ? Ui.ink : button.selected || button.hovered ? Ui.glassEdge : "transparent"
        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 120 } }
        Rectangle {
            visible: button.primary
            anchors.fill: parent
            antialiasing: true
            radius: parent.radius
            gradient: Gradient {
                GradientStop { position: 0; color: Ui.tint(Ui.glassLight, Ui.ink, button.hovered ? .62 : .32) }
                GradientStop { position: 1; color: Ui.tint(Ui.glassLight, Ui.glassReflection, button.down ? .92 : .52) }
            }
            border.color: button.visualFocus ? Ui.accent : "transparent"
        }
    }
}
