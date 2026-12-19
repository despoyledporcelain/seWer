pragma ComponentBehavior: Bound
import QtQuick
import SeWer

// One envelope and clock for the sleeve, the picker and the full-screen stage.
QtObject {
    id: state
    readonly property list<string> names: ["liquid", "silk", "stars"]
    property int preset: 0
    property bool cover: false
    property bool fullScreen: false
    property bool staging: false
    property real reveal: 0
    property Item sourceItem
    property bool choosing: false
    required property bool presented
    required property bool reduced
    required property color tint
    required property real amount
    Behavior on tint {
        ColorAnimation { duration: state.reduced ? 0 : state.choosing ? 130 : 1050 }
    }
    Behavior on amount { NumberAnimation { duration: state.reduced ? 0 : 360 } }
    readonly property vector4d palette: Qt.vector4d(tint.r, tint.g, tint.b, amount)
    readonly property bool awake: presented && !Player.background && !reduced
    readonly property bool listening: awake && Player.playing && !Player.options.muted && Player.options.volume > 0
    onListeningChanged: Player.monitorBass(listening)
    Component.onCompleted: Player.monitorBass(listening)
    readonly property var levels: listening ? Player.levels : []
    property real time: 0
    property real velocity: 0
    property real kick: 0
    property real pressure: 0
    property vector4d ripples: Qt.vector4d(1,0,1,0)
    property vector4d sound: Qt.vector4d(0,0,0,0)
    property vector4d envelope: Qt.vector4d(0,0,0,0)
    property vector4d flow: Qt.vector4d(0,0,0,0)
    readonly property vector4d movement: Qt.vector4d(time, kick, flow.x, flow.y)

    function step(direction: int) {
        preset = (preset + direction + names.length) % names.length
    }
    function reset() {
        sound = envelope = Qt.vector4d(0,0,0,0)
        ripples = Qt.vector4d(1,0,1,0)
        velocity = pressure = kick = 0
    }
    onAwakeChanged: if (!awake) reset()

    readonly property Connections beats: Connections {
        target: Player
        enabled: state.listening
        function onBassHit(strength) {
            // Do not restart the displacement on the next beat. Excite the
            // envelope and let the previous luminous front finish travelling.
            state.pressure = Math.min(1.45, state.pressure + strength*1.35)
            const r = state.ripples
            state.ripples = Qt.vector4d(0, strength, r.x, r.y)
        }
    }

    readonly property FrameAnimation clock: FrameAnimation {
        running: state.awake && (state.listening || state.velocity > 0 || state.pressure > 0)
        function approach(value: real, target: real, rate: real, dt: real): real {
            return target + (value-target)*Math.exp(-rate*dt)
        }
        onTriggered: {
            const dt = Math.min(.05, frameTime)
            const a = state.levels
            const s = state.sound
            const e = state.envelope
            // Cascaded filters keep a new meter sample from changing the
            // shape's velocity in one frame. Treble can still light up quickly.
            state.envelope = Qt.vector4d(
                approach(e.x, (a[0] ?? 0)*.62 + (a[1] ?? 0)*.38, 13, dt),
                approach(e.y, a[2] ?? 0, 15, dt),
                approach(e.z, Math.min(1,(a[3] ?? 0)*1.32), 20, dt),
                approach(e.w, Math.min(1,(a[4] ?? 0)*2.1), 26, dt))
            state.sound = Qt.vector4d(approach(s.x,e.x,8,dt), approach(s.y,e.y,9,dt),
                                      approach(s.z,e.z,14,dt), approach(s.w,e.w,19,dt))
            state.pressure *= Math.exp(-7*dt)
            state.kick = approach(state.kick, state.pressure, 9, dt)
            const r = state.ripples
            if (r.z < 1 || r.x < 1)
                state.ripples = Qt.vector4d(Math.min(1,r.x+dt/.55), r.y, Math.min(1,r.z+dt/.55), r.w)
            state.velocity = approach(state.velocity, state.listening ? .32+.41*s.x+.29*s.y : 0, 5, dt)
            state.time += dt * state.velocity
            // Independent, integrated travel for bass, melody, sparkle and orbit.
            // Silence leaves the scene exactly where it came to rest.
            const f = state.flow
            state.flow = Qt.vector4d(f.x+dt*(s.x*.95+state.kick*2.7), f.y+dt*s.y*1.65,
                                     f.z+dt*(s.w*2.1+s.z*.9), f.w+dt*(s.z+s.y*.45+state.kick*.83))
            if (!state.listening && state.velocity < .003 && state.pressure < .002) state.reset()
        }
    }
}
