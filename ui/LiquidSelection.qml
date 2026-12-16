import QtQuick

// The indicator and the layout containing its target share the same parent.
Rectangle {
    id: root
    required property Item targetItem
    required property bool reduced
    property Item current
    property rect origin
    property real progress: 1
    readonly property real goalX: current && current.parent ? current.parent.x + current.x : 0
    readonly property real goalY: current && current.parent ? current.parent.y + current.y : 0
    readonly property real dx: goalX - origin.x
    readonly property real dy: goalY - origin.y
    readonly property real wave: progress >= 1 ? 0 : Math.sin(Math.PI * progress)
    readonly property real pullX: Math.min(64, Math.abs(dx) * 0.45) * wave
    readonly property real pullY: Math.min(42, Math.abs(dy) * 0.65) * wave
    readonly property real extraWidth: pullX - 0.17 * pullY
    readonly property real extraHeight: pullY - 0.07 * pullX
    x: origin.x + dx * progress - extraWidth / 2
    y: origin.y + dy * progress - extraHeight / 2
    width: current ? origin.width * (1 - progress) + current.width * progress + extraWidth : 0
    height: current ? origin.height * (1 - progress) + current.height * progress + extraHeight : 0
    antialiasing: true
    Accessible.ignored: true

    function settle() {
        travel.stop()
        progress = 1
    }

    onReducedChanged: if (reduced) settle()
    onVisibleChanged: if (!visible) settle()
    onTargetItemChanged: {
        const move = visible && !reduced && current && targetItem && width > 0 && targetItem.width > 0
        if (!move) {
            settle()
            current = targetItem
            return
        }
        // Capture the actual stretched outline before reversing an interrupted move.
        const bounds = Qt.rect(x, y, width, height)
        travel.stop()
        origin = bounds
        current = targetItem
        progress = 0
        travel.duration = 340 + Math.min(130, Math.hypot(dx, dy) * 0.35)
        travel.start()
    }
    NumberAnimation {
        id: travel
        target: root
        property: "progress"
        from: 0; to: 1
        easing.type: Easing.BezierSpline
        easing.bezierCurve: [0.26, 0.06, 0.19, 1, 1, 1]
    }
}
