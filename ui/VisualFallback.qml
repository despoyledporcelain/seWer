pragma ComponentBehavior: Bound
import QtQuick
import SeWer

// Software scene graph, including machines where a graphics device was lost.
Rectangle {
    id: scene
    required property int preset
    required property real corner
    required property real lift
    required property real glass
    readonly property real side: Math.min(width, height - 2*lift)
    readonly property real t: Ui.visual.time
    readonly property vector4d camera: Ui.visual.camera
    readonly property real zoom: 1 + camera.z
    readonly property color light: Ui.visual.dualTone ? Ui.tint(Ui.visual.tint,"white",.30) :
        Ui.tint(preset === 0 ? "#65dffa" : preset === 1 ? "#ff869e" :
                preset === 3 ? "#ff984a" : preset === 4 ? "#a3caff" : "#f7deaf", Ui.visual.tint, Ui.visual.amount)
    readonly property color reflection: Ui.visual.dualTone ? Ui.tint(Ui.visual.secondary,"white",.24) : light
    readonly property real shade: Ui.coverTheme ? Math.max(0,1-glass/.84) : 1-glass
    radius: corner
    gradient: Gradient {
        GradientStop { position: 0; color: Ui.alpha(Ui.tint("#070818","#090909",Ui.visual.amount), scene.shade) }
        GradientStop { position: .52; color: Ui.alpha(Ui.tint(Ui.tint("#1c1236","#1d1d1d",Ui.visual.amount), scene.light, .18), scene.shade) }
        GradientStop { position: 1; color: Ui.alpha(Ui.visual.dualTone ? Ui.tint("#090912",scene.reflection,.09) : Ui.tint("#100920","#101010",Ui.visual.amount), scene.shade) }
    }
    Repeater {
        model: scene.preset === 1 ? 17 : scene.preset < 3 ? 5 : 0
        Rectangle {
            required property int index
            anchors.centerIn: parent
            anchors.verticalCenterOffset: -scene.lift + scene.camera.y*scene.side*(.3+.04*index)
            anchors.horizontalCenterOffset: scene.camera.x*scene.side*(.3+.04*index)
            readonly property real phase: scene.t + index * (scene.preset === 1 ? .13 : 1.24)
            width: scene.side * scene.zoom * (.66 + .11*Math.sin(phase) + .09*Ui.visual.beat)
            height: width * (scene.preset === 0 ? .8 : scene.preset === 1 ? .36 : .52)
            radius: height / 2
            readonly property color tone: Ui.tint(scene.light,scene.reflection,index/(scene.preset === 1 ? 16 : 4))
            color: Ui.alpha(tone, scene.preset === 0 ? .095 : .014)
            border.color: Ui.alpha(tone,(Ui.visual.dualTone ? .61 : .32) + .24*Ui.visual.drums.y)
            gradient: Ui.visual.dualTone && scene.preset === 0 && index === 0 ? pearl : null
            Gradient {
                id: pearl
                GradientStop { position: 0; color: Ui.tint(scene.light,"white",.95) }
                GradientStop { position: .15; color: scene.light }
                GradientStop { position: .48; color: Ui.alpha(Ui.visual.tint,.3) }
                GradientStop { position: .78; color: Ui.alpha(scene.reflection,.8) }
                GradientStop { position: 1; color: Ui.tint(scene.reflection,"white",.85) }
            }
            rotation: Math.sin(phase * .57) * 55
        }
    }
    Loader {
        active: scene.preset >= 3
        anchors.centerIn: parent
        anchors.verticalCenterOffset: -scene.lift + scene.camera.y*scene.side*.5
        anchors.horizontalCenterOffset: scene.camera.x*scene.side*.5
        width: scene.side * scene.zoom * (.89 + .06*Ui.visual.beat)
        height: width
        sourceComponent: scene.preset === 3 ? horizon : metal
    }
    Component {
        id: horizon
        Item {
            rotation: -15 + 5*Math.sin(scene.t*.45)
            Rectangle {
                anchors.centerIn: parent
                width: parent.width*.44; height: width; radius: width/2
                color: "#030309"
                border.width: Math.max(1,width*.014)
                border.color: scene.light
            }
            Repeater {
                model: 10
                Rectangle {
                    required property int index
                    anchors.centerIn: parent
                    anchors.verticalCenterOffset: parent.height*.045
                    width: parent.width*(.98-index*.047)
                    height: width*(.10+.031*Math.sin(scene.t+index))
                    radius: height/2
                    color: "transparent"
                    border.color: Ui.alpha(Ui.tint(scene.light,scene.reflection,index/9),.19+index*.047)
                    border.width: Math.max(1,height*.065)
                }
            }
        }
    }
    Component {
        id: metal
        Item {
            rotation: scene.t*17
            Repeater {
                model: 18
                Rectangle {
                    required property int index
                    anchors.centerIn: parent
                    readonly property real phase: scene.t*.65+index*.18
                    width: parent.width*(.84-index*.028+.04*Math.sin(phase))
                    height: width*(.87+.09*Math.sin(phase))
                    radius: height/2
                    rotation: index*3
                    color: "transparent"
                    border.width: Math.max(1,parent.width*.024)
                    border.color: Ui.tint("#0c1020",Ui.tint(Ui.tint(scene.light,scene.reflection,index/17),"white",.64),
                                          .52+.48*Math.cos(index*.94+phase))
                }
            }
        }
    }
    BrandStar {
        visible: scene.preset === 2
        anchors.centerIn: parent
        anchors.verticalCenterOffset: -scene.lift + scene.camera.y*scene.side*.6
        anchors.horizontalCenterOffset: scene.camera.x*scene.side*.6
        scale: scene.side * scene.zoom / 118 * (1 + .16*Ui.visual.beat)
        rotation: 12*Math.sin(scene.t)
    }
}
