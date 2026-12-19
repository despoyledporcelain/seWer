pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: motion
    required property Window shell
    readonly property bool active: Ui.discoEnabled && Ui.page === "player" && !Ui.fullText && !Ui.visual.staging &&
        Player.playing && !Ui.prefs.muted && Ui.prefs.volume > 0 && shell.visible &&
        shell.visibility !== Window.Minimized && Qt.application.state === Qt.ApplicationActive
    readonly property bool listening: active && !Ui.reduced && !Ui.transfer && !Ui.windowMoving &&
        !shell.resizingPreset
    readonly property bool nativeMeter: typeof Player.monitorBass === "function"
    readonly property real level: listening ? Player.levels[0] ?? 0 : 0
    property real bass: level
    Behavior on bass { NumberAnimation { duration: Ui.reduced ? 0 : 160; easing.type: Easing.OutCubic } }
    property int serial: 0
    property real average: 0
    property real previous: 0
    property real lastHit: 0
    readonly property var rings: [first, second, third]
    readonly property string trackKey: Player.currentKey
    readonly property real kick: listening ? Math.max(-0.3, Math.min(1,
        first.bounce + second.bounce + third.bounce)) * Ui.discoStrength : 0
    Binding { target: Ui; property: "discoKick"; value: motion.kick }

    // Three independently ageing fronts let a new kick land before the tail fades.
    component Pulse: QtObject {
        id: pulse
        property real phase: 1
        property real force: 0
        property int seed: 0
        readonly property real bounce: phase >= 0.68 ? 0 :
            force * 1.62 * Math.sin(phase * 16.5) * Math.exp(-phase * 6.4) * (1 - phase)
        readonly property NumberAnimation travel: NumberAnimation {
            target: pulse; property: "phase"
            from: 0; to: 1; duration: 650
        }
        function reset() {
            travel.stop()
            phase = 1
            force = 0
        }
    }
    Pulse { id: first }
    Pulse { id: second }
    Pulse { id: third }

    function clear() {
        first.reset()
        second.reset()
        third.reset()
        lastHit = average = previous = 0
    }
    function strike(strength: real) {
        if (!listening) return
        const now = Date.now()
        if (now - lastHit < 190) return
        lastHit = now
        const ring = rings[serial % rings.length]
        ring.seed = ++serial
        ring.force = Math.max(0.35, Math.min(1, strength))
        ring.travel.restart()
    }
    onTrackKeyChanged: if (serial) clear()
    readonly property bool monitoring: listening || Ui.visual.listening
    onListeningChanged: if (!listening) clear()
    onMonitoringChanged: if (nativeMeter) Player.monitorBass(monitoring)
    Component.onCompleted: if (nativeMeter) Player.monitorBass(monitoring)
    Connections {
        target: Player
        enabled: motion.listening
        ignoreUnknownSignals: true
        function onBassHit(strength) { motion.strike(strength) }
        // Hot-reload preview running an executable from before the meter was added.
        function onProgress() {
            if (motion.nativeMeter) return
            const bass = motion.level
            const rise = bass - motion.previous
            if (bass > Math.max(0.28, motion.average * 1.14) && rise > 0.11)
                motion.strike(0.24 + rise + 0.33 * bass)
            motion.average += 0.14 * (bass - motion.average)
            motion.previous = bass
        }
    }
}
