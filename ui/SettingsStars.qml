pragma ComponentBehavior: Bound
import QtQuick

Item {
    id: root
    required property int position
    required property bool reduced
    property color accent: "transparent"
    property color secondary: accent
    function tone(at: real): color {
        return Qt.rgba(accent.r + (secondary.r - accent.r) * at,
                       accent.g + (secondary.g - accent.g) * at,
                       accent.b + (secondary.b - accent.b) * at, accent.a)
    }
    property int tab: 0
    property int previous: -1
    property int previousTab: 0
    property bool initialized: false
    Accessible.ignored: true

    // The preview loads QML from a temporary module and keeps its original resources.
    property string artPath: {
        const exe = Qt.application.arguments[0].replace(/\\/g, "/")
        if (Qt.application.name === "seWer Dev" && /^[A-Za-z]:\//.test(exe))
            return "file:///" + encodeURI(exe.slice(0, exe.lastIndexOf("/") + 1)) + "../../assets/"
        return "qrc:/sewer/assets/"
    }

    Component.onCompleted: {
        previous = position
        previousTab = tab
        initialized = true
    }
    // A search result can change both indices in one event. Count only the sidebar
    // distance in that case, so the last appearance tab never adds extra turns.
    onPositionChanged: if (initialized) Qt.callLater(rotateStars)
    onTabChanged: if (initialized) Qt.callLater(rotateStars)
    function rotateStars() {
        const steps = position !== previous ? position - previous : tab - previousTab
        previous = position
        previousTab = tab
        if (!steps || !visible || reduced) return
        near.turn(steps)
        middle.turn(steps)
        far.turn(steps)
    }

    // Tint the original relief once per palette change. Rotating a star
    // transforms the cached surface without repainting the artwork.
    component Artwork: Canvas {
        required property url source
        required property color leftTint
        required property color rightTint
        required property real strength
        signal paintedArt(var ctx)
        // Keep the native pixels until the final rotation and downsample.
        height: 324
        smooth: true
        layer.enabled: GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
        layer.mipmap: true
        layer.smooth: true
        Accessible.ignored: true
        Component.onCompleted: {
            loadImage(source)
            // A cached image may be available immediately without imageLoaded.
            if (isImageLoaded(source)) requestPaint()
        }
        onImageLoaded: requestPaint()
        onLeftTintChanged: requestPaint()
        onRightTintChanged: requestPaint()
        onPaint: {
            if (!isImageLoaded(source)) return
            const ctx = getContext("2d")
            ctx.reset()
            ctx.drawImage(source, 0, 0, width, height)
            if (leftTint.a || rightTint.a) {
                ctx.save()
                const wash = ctx.createLinearGradient(0, 0, width, 0)
                wash.addColorStop(0, leftTint)
                wash.addColorStop(1, rightTint)
                ctx.globalCompositeOperation = "source-atop"
                ctx.globalAlpha = strength
                ctx.fillStyle = wash
                ctx.fillRect(0, 0, width, height)
                ctx.restore()
            }
            paintedArt(ctx)
        }
    }

    component Star: Artwork {
        id: star
        required property int speedMs
        required property real degrees
        required property real span
        required property real centerX
        required property real centerY
        source: root.artPath + "settings-star.png"
        leftTint: root.tone(centerX - span / 2)
        rightTint: root.tone(centerX + span / 2)
        strength: 0.56
        width: 324
        scale: root.width * span / width
        x: root.width * centerX - width / 2
        y: root.height * centerY - height / 2
        transformOrigin: Item.Center
        function turn(steps: int) {
            spin.stop()
            spin.from = rotation
            spin.to = rotation + steps * degrees
            spin.duration = speedMs + 110 * (Math.abs(steps) - 1)
            spin.start()
        }
        NumberAnimation {
            id: spin
            target: star; property: "rotation"
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.30, 0.04, 0.24, 1, 1, 1]
        }
        onVisibleChanged: if (!visible) spin.stop()
        Connections {
            target: root
            function onReducedChanged() { if (root.reduced) spin.stop() }
        }
    }

    Artwork {
        objectName: "settingsRibbon"
        anchors.centerIn: parent
        width: 810
        scale: root.width / width
        source: root.artPath + "settings-ribbon.png"
        leftTint: root.accent
        rightTint: root.secondary
        strength: 0.31
        onPaintedArt: ctx => {
            const beads = [[.13,.53,.031], [.36,.19,.041], [.54,.73,.021], [.83,.25,.027], [.90,.60,.048]]
            for (const [u, v, size] of beads) {
                const tint = root.accent.a ? root.tone(u) : "#b2b2b2"
                const radius = width * size / 2
                const y = height * v
                const light = ctx.createLinearGradient(0, y - radius, 0, y + radius)
                light.addColorStop(0, "#ffffff")
                light.addColorStop(0.6, Qt.tint(tint, "#66ffffff"))
                light.addColorStop(1, Qt.darker(tint, 1.5))
                ctx.fillStyle = light
                ctx.beginPath()
                ctx.arc(width * u, y, radius, 0, 2 * Math.PI)
                ctx.fill()
            }
        }
    }
    Star {
        id: far
        objectName: "settingsStarLeft"
        span: 0.15
        centerX: 0.235
        centerY: 0.37
        rotation: -12
        speedMs: 650
        degrees: 120
    }
    Star {
        id: middle
        objectName: "settingsStarMiddle"
        span: 0.218
        centerX: 0.414
        centerY: 0.652
        rotation: 13
        speedMs: 740
        degrees: 102
    }
    Star {
        id: near
        objectName: "settingsStarRight"
        span: 0.359
        centerX: 0.689
        centerY: 0.51
        rotation: -7
        speedMs: 820
        degrees: 84
    }
}
