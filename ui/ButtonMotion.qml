import QtQuick
import SeWer

// Visual feedback only. The control keeps its bounds, focus and input handlers.
Item {
    id: feedback
    required property bool over
    required property bool held
    readonly property bool active: visible && enabled && !Ui.reduced
    readonly property real motion: active ? phase : 0
    readonly property real pressure: active ? depth : 0
    property real phase: active && over ? 1 : 0
    property real depth: 0

    // Keep an almost linear clock so the individual strokes can start in sequence.
    Behavior on phase {
        enabled: feedback.active
        SmoothedAnimation {
            velocity: feedback.over ? 3.25 : 5
            maximumEasingTime: 40
            reversingMode: SmoothedAnimation.Immediate
        }
    }

    // Even a tap between frames should register. Never queue clicks or reset
    // the depth to zero when the user presses during the return.
    readonly property bool pushing: active && held
    onPushingChanged: {
        if (pushing) {
            release.stop()
            push.restart()
        } else if (active && !push.running) {
            release.start()
        }
    }
    onActiveChanged: if (!active) {
        push.stop()
        release.stop()
        depth = 0
    }
    NumberAnimation {
        id: push
        target: feedback
        property: "depth"
        to: 1
        duration: 65
        easing.type: Easing.OutQuad
        onFinished: if (!feedback.pushing && feedback.active) release.start()
    }
    NumberAnimation {
        id: release
        target: feedback
        property: "depth"
        to: 0
        duration: 195
        easing.type: Easing.OutBack
        easing.overshoot: 1.05
    }
}
