import QtQuick

QtObject {
    id: motion
    required property real phase
    readonly property int duration: 550
    function ease(t: real): real {
        const p = Math.max(0, Math.min(1, t))
        return p * p * (3 - 2 * p)
    }

    readonly property real enter: Math.pow(1 - phase, 3)
    readonly property real leave: -ease(phase / .62)
    readonly property real artIn: ease((phase - .09) / .48)
    readonly property real artOut: 1 - ease(phase / .54)
    readonly property real titleIn: ease((phase - .22) / .46)
    readonly property real titleOut: 1 - ease(phase / .32)
    readonly property real artistIn: ease((phase - .29) / .49)
    readonly property real artistOut: 1 - ease(phase / .38)
    readonly property real enterScale: 1 - .16 * enter
    readonly property real leaveScale: 1 + .16 * leave
    readonly property real distance: .42
    readonly property real titleShift: 9
    readonly property real artistShift: 13
}
