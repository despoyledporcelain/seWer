import QtQuick
import SeWer

// 0 = library left, 1 = library right. Both docks and the player share the
// same continuous coordinate, including a re-grab before the previous landing.
Item {
    id: motion
    required property bool leftSide
    required property bool available
    signal dockRequested(string side)
    property bool held: false
    property bool room: false
    property bool snapped: false
    property real travel: 1
    property real startPosition: 0
    property real goal: 0
    property real offset: 0
    property real velocity: 0
    property real tail: 0
    property real tailSpeed: 0
    property real dy: 0
    property real pullY: 0
    readonly property real rest: leftSide ? 0 : 1
    readonly property bool moving: held || clock.running
    readonly property real position: moving ? offset : rest
    readonly property real tension: Math.max(0, 4 * position * (1 - position))
    readonly property real bend: moving && !Ui.reduced ? Math.tanh((offset - tail) * travel / 92) : 0
    readonly property real floatUp: moving && !Ui.reduced ? tension : 0

    function start(isRoom: bool, distance: real) {
        if (!available) return
        const current = position
        if (!moving) {
            tail = current
            velocity = tailSpeed = 0
        }
        room = isRoom
        travel = Math.max(1, distance)
        startPosition = offset = goal = current
        held = true
        snapped = false
    }

    function pull(x: real, y: real): string {
        if (!held) return ""
        const raw = startPosition + (room ? -x : x) / travel
        const distance = (leftSide ? raw : 1 - raw) * travel
        const threshold = Math.min(228, travel * 0.43)
        snapped = distance >= threshold - (snapped ? Math.min(48, threshold / 4) : 0)
        // The threshold only selects the landing. Never take the panel away
        // from the pointer. Resist gently at the outer edges.
        const edge = Math.max(0, Math.min(1, raw))
        goal = edge + 14 / travel * Math.tanh((raw - edge) * travel / 14)
        pullY = 22 * Math.tanh(y / 38)
        if (Ui.reduced) offset = edge
        else clock.start()
        return snapped ? (leftSide ? "right" : "left") : ""
    }
    function finish(side: string) {
        if (!held) return
        if (side && available) dockRequested(side)
        goal = rest
        pullY = 0
        if (available && !Ui.reduced && side !== "bottom") clock.start()
        else reset()
        held = false
    }
    function reset() {
        held = false
        clock.stop()
        velocity = tailSpeed = dy = pullY = 0
        offset = tail = goal = rest
    }
    onAvailableChanged: if (!available) reset()
    Connections {
        target: Ui
        function onReducedChanged() { if (Ui.reduced) motion.reset() }
    }

    // A responsive grip and a softer trailing mass. Integrate small substeps
    // so the same gesture settles consistently at 60 and 144 Hz.
    FrameAnimation {
        id: clock
        onTriggered: {
            const dt = Math.min(0.05, frameTime)
            const steps = Math.max(1, Math.ceil(dt * 240))
            const h = dt / steps
            let x = motion.offset, v = motion.velocity
            let b = motion.tail, u = motion.tailSpeed
            const speed = motion.held ? 58 : 17
            const damping = motion.held ? 1.94 : 1.67
            for (let i = 0; i < steps; ++i) {
                v += h * speed * (speed * (motion.goal - x) - damping * v)
                x += v * h
                u += h * (576 * (x - b) - 36 * u)
                b += u * h
            }
            motion.velocity = v
            motion.tailSpeed = u
            motion.offset = x
            motion.tail = b
            motion.dy += (motion.pullY - motion.dy) * (1 - Math.exp(-20 * dt))
            if (Math.abs(x - motion.goal) + Math.abs(x - b) < 0.0002 &&
                Math.abs(v) + Math.abs(u) < 0.004 && Math.abs(motion.pullY - motion.dy) < 0.05) {
                motion.offset = motion.tail = motion.goal
                motion.velocity = motion.tailSpeed = 0
                motion.dy = motion.pullY
                stop()
            }
        }
    }
}
