pragma ComponentBehavior: Bound
import QtQuick
import SeWer

// One envelope and clock for the sleeve, the picker and the full-screen stage.
QtObject {
    id: state
    readonly property list<string> names: ["liquid", "silk", "stars", "void", "chrome"]
    readonly property int preset: Player.options.visualPreset ?? 0
    readonly property bool cover: Player.options.visualCover ?? false
    property bool fullScreen: false
    property bool staging: false
    property real reveal: 0
    property Item sourceItem
    property bool choosing: false
    required property bool presented
    required property bool reduced
    required property string mode
    required property color tint
    required property bool dualTone
    required property color secondary
    required property real backdrop
    readonly property real feather: backdrop > 0 ? .23 : .16
    Behavior on secondary {
        ColorAnimation { duration: state.reduced ? 0 : state.choosing ? 130 : 1050 }
    }
    required property real amount
    Behavior on tint {
        ColorAnimation { duration: state.reduced ? 0 : state.choosing ? 130 : 1050 }
    }
    Behavior on amount { NumberAnimation { duration: state.reduced ? 0 : 360 } }
    readonly property vector4d palette: Qt.vector4d(tint.r, tint.g, tint.b, amount)
    readonly property bool awake: presented && !Player.background && !reduced
    readonly property bool audible: !Player.background && !reduced && Player.playing &&
                                    !Player.options.muted && Player.options.volume > 0
    readonly property bool listening: presented && audible
    readonly property var levels: listening ? Player.levels : []
    readonly property vector4d traits: listening ? Player.visualCharacter : Qt.vector4d(0,0,0,0)
    readonly property VisualDynamics physics: VisualDynamics {}
    readonly property vector4d character: physics.character
    readonly property vector4d accent: physics.accent
    readonly property vector4d camera: physics.camera
    property real time: 0
    property real velocity: 0
    property real kick: 0
    property real pressure: 0
    property vector2d impulse: Qt.vector2d(0,0)
    property vector2d drums: Qt.vector2d(0,0)
    property real drumAge: 1
    readonly property real beat: kick + (.62 - .24*kick)*drums.x + .26*accent.y
    property vector4d ripples: Qt.vector4d(1,0,1,0)
    property vector4d sound: Qt.vector4d(0,0,0,0)
    property vector4d envelope: Qt.vector4d(0,0,0,0)
    property vector4d flow: Qt.vector4d(0,0,0,0)
    readonly property vector4d movement: Qt.vector4d(time, beat, flow.x, flow.y)

    function step(direction: int) {
        Player.setOption("visualPreset", (preset + direction + names.length) % names.length)
    }
    function reset() {
        sound = envelope = Qt.vector4d(0,0,0,0)
        ripples = Qt.vector4d(1,0,1,0)
        velocity = pressure = kick = 0
        physics.reset()
        resetDrums()
    }
    function resetDrums() {
        impulse = drums = Qt.vector2d(0,0)
        drumAge = 1
    }
    function ripple(strength: real) {
        ripples = Qt.vector4d(0, strength, ripples.x, ripples.y)
    }
    onAwakeChanged: if (!awake) reset()

    readonly property Connections beats: Connections {
        target: Player
        enabled: state.listening
        function onTrackChanged() { state.resetDrums(); state.physics.reset() }
        function onDropApproaching(milliseconds: int) { state.physics.prepare(milliseconds) }
        function onDropHit() {
            state.physics.release()
            state.ripple(1)
        }
        function onBassHit(strength) {
            // In a roll the leading edge already launched the wave. Let the
            // later sub peak sustain the shape without striking it a second time.
            const rolling = state.drumAge < .32
            state.pressure = Math.min(1.45, state.pressure + strength*(rolling ? .42 : 1.35))
            if (!rolling) {
                state.ripple(strength)
                state.physics.strike(strength,0)
            }
        }
        function onDrumHit(impact: real, snap: real) {
            state.drumAge = 0
            state.impulse = Qt.vector2d(impact, snap)
            state.physics.strike(impact,snap)
            if (impact > .42) state.ripple(.85*impact)
        }
    }

    readonly property FrameAnimation clock: FrameAnimation {
        running: state.awake && (state.listening || state.velocity > 0 || state.pressure > 0 || state.drumAge < 1)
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
            if (state.drumAge < 1) {
                // Exact response of a short attack/decay pair, peaking at
                // 23 ms. A new transient never jumps the displayed value.
                const tail = Math.exp(-20*dt)
                const attack = tail*tail*tail*tail
                const pulse = 2.12*(tail-attack)
                const d = state.drums
                const i = state.impulse
                state.drums = Qt.vector2d(Math.min(1,d.x*tail+i.x*pulse), Math.min(1,d.y*tail+i.y*pulse))
                state.impulse = Qt.vector2d(i.x*attack,i.y*attack)
                state.drumAge += dt
                if (state.drumAge >= .42) state.resetDrums()
            }
            const r = state.ripples
            if (r.z < 1 || r.x < 1) {
                const travel = dt/(state.drumAge < .32 ? .34 : .55)
                state.ripples = Qt.vector4d(Math.min(1,r.x+travel), r.y, Math.min(1,r.z+travel), r.w)
            }
            state.physics.advance(dt,state.time,state.flow,s,state.traits)
            const m = state.character
            const pace = .17+.25*s.x+.28*s.y+.28*m.y+.21*m.w+.54*state.accent.y
            state.velocity = approach(state.velocity, state.listening ? pace : 0, 5, dt)
            state.time += dt * state.velocity
            // Independent, integrated travel for bass, melody, sparkle and orbit.
            // Silence leaves the scene exactly where it came to rest.
            const f = state.flow
            const travel = .54+.46*m.w+.26*m.y
            state.flow = Qt.vector4d(f.x+dt*(s.x*(.52+.63*m.x)+state.beat*2.7), f.y+dt*s.y*1.65*travel,
                                     f.z+dt*((s.w*2.1+s.z*.9)*travel+state.drums.y*1.8),
                                     f.w+dt*((s.z+s.y*.45)*travel+state.beat*.83))
            if (!state.listening && state.velocity < .003 && state.pressure < .002) state.reset()
        }
    }
}
