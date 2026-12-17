import QtQuick
import SeWer

// Keep the previous loader alive through its exit. A second click can
// reverse that movement or change the destination without a blank frame.
Item {
    id: motion
    required property string requested
    property string presented: ""
    property real amount: 1
    property bool ready: false
    function special(kind: string): bool { return kind === "lyrics" || kind === "effects" }
    Component.onCompleted: {
        presented = requested
        ready = true
    }
    onRequestedChanged: if (ready) change()
    function change() {
        slide.stop()
        if (Ui.reduced || (amount === 1 && !special(presented) && !special(requested))) {
            presented = requested
            amount = 1
            return
        }
        if (!presented) {
            amount = 0
            presented = requested
        }
        const entering = presented === requested
        slide.to = entering ? 1 : 0
        slide.duration = Math.max(1, Math.round((entering ? 390 : 195) * Math.abs(slide.to - amount)))
        slide.start()
    }
    NumberAnimation {
        id: slide
        target: motion
        property: "amount"
        easing.type: Easing.BezierSpline
        easing.bezierCurve: [0.26, 0, 0.22, 1, 1, 1]
        onFinished: {
            if (motion.presented === motion.requested) return
            motion.presented = motion.requested
            if (motion.presented) motion.change()
            else motion.amount = 1
        }
    }
    Connections {
        target: Ui
        function onReducedChanged() { if (Ui.reduced) motion.change() }
    }
}
