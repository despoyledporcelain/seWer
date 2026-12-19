pragma ComponentBehavior: Bound
import QtQuick
import SeWer

// Software scene graph, including machines where a graphics device was lost.
Rectangle {
    id: scene
    required property int preset
    required property real corner
    required property real lift
    readonly property real side: Math.min(width, height - 2*lift)
    readonly property real t: Ui.visual.time
    readonly property color light: Ui.tint(preset === 0 ? "#65dffa" : preset === 1 ? "#ff869e" : "#f7deaf",
                                            Ui.visual.tint, Ui.visual.amount)
    radius: corner
    gradient: Gradient {
        GradientStop { position: 0; color: Ui.tint("#070818","#090909",Ui.visual.amount) }
        GradientStop { position: .52; color: Ui.tint(Ui.tint("#1c1236","#1d1d1d",Ui.visual.amount), scene.light, .18) }
        GradientStop { position: 1; color: Ui.tint("#100920","#101010",Ui.visual.amount) }
    }
    Repeater {
        model: scene.preset === 1 ? 17 : 5
        Rectangle {
            required property int index
            anchors.centerIn: parent
            anchors.verticalCenterOffset: -scene.lift
            readonly property real phase: scene.t + index * (scene.preset === 1 ? .13 : 1.24)
            width: scene.side * (.66 + .11*Math.sin(phase) + .09*Ui.visual.kick)
            height: width * (scene.preset === 0 ? .8 : scene.preset === 1 ? .36 : .52)
            radius: height / 2
            color: Ui.alpha(scene.light, scene.preset === 0 ? .095 : .014)
            border.color: Ui.alpha(scene.light,.32)
            rotation: Math.sin(phase * .57) * 55
        }
    }
    BrandStar {
        visible: scene.preset === 2
        anchors.centerIn: parent
        anchors.verticalCenterOffset: -scene.lift
        scale: scene.side / 118 * (1 + .16*Ui.visual.kick)
        rotation: 12*Math.sin(scene.t)
    }
}
