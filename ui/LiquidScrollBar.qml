import QtQuick
import QtQuick.Controls.Basic
import SeWer

ScrollBar {
    id: bar
    required property Flickable view
    property real wheelStep: 96
    property bool smoothWheel: true
    readonly property bool held: hovered || pressed
    readonly property bool scrolling: active || held || !!view?.moving
    readonly property bool across: orientation === Qt.Horizontal
    readonly property real extent: view ? (across ? view.width : view.height) : 0
    readonly property real velocity: view ? (across ? view.horizontalVelocity : view.verticalVelocity) : 0
    readonly property real speed: !Ui.liquidActive || pressed ? 0 : Math.min(1, Math.abs(velocity) / 1600)
    property real expansion: held ? 1 : scrolling ? 0.42 : 0
    property real stretch: speed
    property real strength: pressed ? 0.8 : held ? 0.71 : scrolling ? 0.57 : 0.19

    // Share one motion envelope across delegates, including newly recycled rows.
    property bool elastic: true
    property real intensity: 1
    readonly property bool scrollable: !!view?.visible && size < 1
    readonly property bool animateItems: elastic && scrollable && Ui.liquidActive && !pressed
    readonly property real spreadScale: Ui.liquidStrength / 100
    readonly property real returnRate: Ui.liquidReturnSpeed / 100
    readonly property real impulse: animateItems && view && view.moving ?
        Math.max(-1, Math.min(1, velocity / 1120)) : 0
    property real dragLag: 0
    property real spread: 0
    onAnimateItemsChanged: if (!animateItems) {
        dragLag = 0
        spread = 0
    }
    FrameAnimation {
        running: bar.animateItems && (bar.impulse !== 0 || bar.spread > 0)
        property real filteredLag: 0
        property real filteredGap: 0
        onRunningChanged: if (!running) {
            filteredLag = 0
            filteredGap = 0
        }
        property real elapsedRelease: 0
        property real lastGap: 0
        property real lastLag: 0
        onTriggered: {
            const dt = Math.min(frameTime, 0.05)
            if (bar.impulse !== 0) {
                // Two cascaded filters start at zero slope, even for a full wheel notch.
                // Integrate both together so the response is independent of frame rate.
                const relaxing = Math.abs(bar.impulse) < bar.spread && bar.impulse * bar.dragLag >= 0
                const step = relaxing ? dt * bar.returnRate / 0.14 : dt / 0.052
                const decay = Math.exp(-step)
                const lag = bar.impulse
                const gap = Math.abs(lag)
                bar.dragLag = lag + (bar.dragLag - lag + step * (filteredLag - lag)) * decay
                bar.spread = gap + (bar.spread - gap + step * (filteredGap - gap)) * decay
                filteredLag = lag + (filteredLag - lag) * decay
                filteredGap = gap + (filteredGap - gap) * decay
                lastGap = bar.spread
                lastLag = bar.dragLag
                elapsedRelease = 0
            } else {
                // Finish independently of the last velocity sample, even at a hard stop.
                elapsedRelease = Math.min(1, elapsedRelease + dt * bar.returnRate / 0.8)
                const remaining = 1 - Math.sin(elapsedRelease * Math.PI / 2)
                bar.dragLag = lastLag * remaining
                bar.spread = lastGap * remaining
                filteredLag = bar.dragLag
                filteredGap = bar.spread
            }
        }
    }
    function displacement(center: real): real {
        if (!animateItems || (!dragLag && !spread) || !view || extent <= 0) return 0
        const start = across ? view.contentX : view.contentY
        const depth = Math.max(0, Math.min(1, (center - start) / extent))
        const reach = Math.min(110, extent * 0.175) * intensity * spreadScale
        const offset = reach * (dragLag * 0.5 + spread * (depth - 0.5))
        const before = Math.max(0, start - (across ? view.originX : view.originY))
        const after = Math.max(0, (across ? view.contentWidth : view.contentHeight) - extent - before)
        return Math.max(-after, Math.min(before, offset))
    }
    function columnShift(index: int, columns: int): real {
        return animateItems && columns > 1 ? (2 * (index % columns) / (columns - 1) - 1) * Math.min(1, spread * spreadScale) * 8 : 0
    }

    implicitWidth: across ? 0 : 10
    implicitHeight: across ? 7 : 0
    padding: 0
    hoverEnabled: true
    policy: ScrollBar.AsNeeded
    visible: scrollable && policy !== ScrollBar.AlwaysOff
    minimumSize: Math.min(1, 32 / Math.max(1, extent))
    Behavior on expansion {
        enabled: !Ui.reduced
        NumberAnimation { duration: 230; easing.type: Easing.OutCubic }
    }
    Behavior on stretch {
        enabled: !Ui.reduced
        NumberAnimation { duration: 145; easing.type: Easing.OutCubic }
    }
    Behavior on strength {
        enabled: !Ui.reduced
        SequentialAnimation {
            PauseAnimation { duration: bar.scrolling ? 0 : 420 }
            NumberAnimation { duration: bar.scrolling ? 110 : 340; easing.type: Easing.OutCubic }
        }
    }

    background: Rectangle {
        radius: width / 2
        color: Ui.alpha(Ui.bright, 0.055 * bar.expansion)
    }
    contentItem: Item {
        id: thumb
        // Stretch the trailing edge inside the track without changing the drag range.
        readonly property real length: bar.across ? width : height
        readonly property real start: bar.across ? x : y
        readonly property real extra: Math.min(19, length * 0.44) * bar.stretch
        readonly property real above: Math.min(Math.max(0, start), bar.velocity > 0 ? extra * 0.8 : extra * 0.2)
        readonly property real below: Math.min(Math.max(0, bar.extent - start - length), extra - above)
        readonly property real thickness: 3 + bar.expansion * 4 - bar.stretch * 0.7
        Rectangle {
            x: bar.across ? -thumb.above : (thumb.width - width) / 2
            y: bar.across ? (thumb.height - height) / 2 : -thumb.above
            width: bar.across ? thumb.length + thumb.above + thumb.below : thumb.thickness
            height: bar.across ? thumb.thickness : thumb.length + thumb.above + thumb.below
            radius: thumb.thickness / 2
            opacity: bar.strength
            antialiasing: true
            gradient: Gradient {
                orientation: bar.across ? Gradient.Horizontal : Gradient.Vertical
                GradientStop { position: 0; color: "#fcfcff" }
                GradientStop { position: 0.48; color: Ui.bright }
                GradientStop { position: 1; color: Ui.tint(Ui.bright, Ui.accent, 0.46) }
            }
        }
    }

    // Add each wheel notch to the remaining stopping distance. Let Flickable
    // own the motion, bounds, cancellation and movementEnded notifications.
    WheelHandler {
        parent: bar.view
        target: null
        acceptedDevices: PointerDevice.Mouse
        enabled: bar.smoothWheel && (bar.across || Ui.liquidActive) && bar.scrollable && !!bar.view && bar.view.interactive && !bar.pressed
        onWheel: event => {
            const list = bar.view
            const delta = event.angleDelta.y || (bar.across ? event.angleDelta.x : 0)
            if (bar.across && (!Ui.liquidActive || event.pixelDelta.y)) {
                list.cancelFlick()
                list.contentX = Math.max(list.originX, Math.min(list.originX + list.contentWidth - list.width,
                    list.contentX - (event.pixelDelta.y || event.pixelDelta.x || delta)))
                event.accepted = true
                return
            }
            if (!delta || event.pixelDelta.y || event.modifiers !== Qt.NoModifier) {
                event.accepted = false
                return
            }
            const direction = delta > 0 ? 1 : -1
            const beginning = bar.across ? list.atXBeginning : list.atYBeginning
            const end = bar.across ? list.atXEnd : list.atYEnd
            if (direction > 0 ? beginning : end) {
                event.accepted = false
                return
            }
            const remaining = list.flicking ? Math.max(0, -direction * bar.velocity) : 0
            const distance = Math.min(bar.extent * 0.8, bar.wheelStep) * Math.abs(delta) / 120
            const speed = Math.sqrt(remaining * remaining + 2 * list.flickDeceleration * distance)
            const impulse = direction * Math.min(speed, 3800)
            list.flick(bar.across ? impulse : 0, bar.across ? 0 : impulse)
            event.accepted = true
        }
    }
}
