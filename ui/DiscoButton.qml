import QtQuick
import QtQuick.Controls.Basic
import SeWer

Button {
    id: control
    objectName: "toggleDisco"
    width: 38
    height: 38
    padding: 0
    hoverEnabled: true
    checked: Ui.discoEnabled
    onClicked: Ui.discoEnabled = !Ui.discoEnabled
    Accessible.name: Ui.t("Диско-режим", "Disco mode")
    Accessible.checkable: true
    Accessible.checked: checked
    ToolTip.visible: hovered || visualFocus
    ToolTip.delay: 450
    ToolTip.text: checked ? (Ui.reduced ? Ui.t("Диско · движение отключено", "Disco · motion reduced")
                                       : Ui.t("Выключить диско", "Turn disco off"))
                          : Ui.t("Включить диско", "Turn disco on")
    property real emphasis: checked ? 1 : 0
    Behavior on emphasis { NumberAnimation { duration: Ui.reduced ? 0 : 260; easing.type: Easing.OutCubic } }
    background: Rectangle {
        radius: width / 2
        color: Ui.alpha(Ui.discoInk, 0.19 * control.emphasis +
            (control.visualFocus || control.hovered ? 0.14 : 0) + 0.16 * Math.max(0, Ui.discoKick))
    }
    contentItem: Item {
        scale: Ui.reduced ? 1 : control.down ? 0.90 : control.hovered ? 1.10 : 1
        Behavior on scale { NumberAnimation { duration: 160; easing.type: Easing.OutCubic } }
        Canvas {
            anchors.centerIn: parent
            width: 72; height: 72
            scale: 0.32 + 0.038 * Ui.discoKick
            opacity: 0.76 + 0.24 * control.emphasis
            rotation: -16 + 92 * control.emphasis + 15 * Ui.discoKick
            onPaint: {
                const c = getContext("2d")
                c.reset()
                c.translate(36,36)
                c.beginPath()
                c.arc(0,0,34,0,2*Math.PI,false)
                c.fillStyle = "#363636"
                c.fill()
                c.clip()
                // Project the mirror tiles onto the sphere, narrowing at the poles.
                for (let j = 0; j < 7; ++j) {
                    for (let i = 0; i < 7; ++i) {
                        const a = Math.PI * ((j + 0.05)/7 - 0.5)
                        const b = Math.PI * ((j + 0.95)/7 - 0.5)
                        const l = Math.sin(Math.PI * ((i + 0.05)/7 - 0.5))
                        const r = Math.sin(Math.PI * ((i + 0.95)/7 - 0.5))
                        const value = Math.min(1, 0.38 + ((i*11 + j*7) % 5) * 0.095 +
                            0.59 * Math.exp(-((i-2)*(i-2) + (j-2)*(j-2))/4))
                        c.fillStyle = Qt.rgba(value,value,value,1)
                        c.beginPath()
                        c.moveTo(l*34*Math.cos(a),34*Math.sin(a))
                        c.lineTo(r*34*Math.cos(a),34*Math.sin(a))
                        c.lineTo(r*34*Math.cos(b),34*Math.sin(b))
                        c.lineTo(l*34*Math.cos(b),34*Math.sin(b))
                        c.closePath()
                        c.fill()
                    }
                }
            }
        }
        BrandStar {
            x: 7; y: -16
            scale: 0.25 + 0.07 * control.emphasis + 0.12 * Ui.discoKick
            rotation: 28 * control.emphasis
        }
    }
}
