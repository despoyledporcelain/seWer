import QtQuick
import SeWer

Item {
    id: root
    objectName: "coverFlight"
    property var trip
    property Item target
    property real progress: 0
    property rect origin
    property real initialAngle: 0
    property real initialStretch: 0
    property real initialRadius: -1
    property real initialGlow: 0
    readonly property real stretch: initialStretch * (1 - travel) + 0.032 * settle
    readonly property real glow: lift + initialGlow * (1 - lift) * (1 - travel)

    // Snapshot the painted pose before the page loader replaces its destination.
    function reverseFlight() {
        motion.stop()
        const size = side
        const point = card.mapToItem(null, 160, 160)
        const pose = [card.rotation, stretch, card.artRadius, glow]
        const next = { image: trip.image, key: trip.key, url: trip.url, back: !trip.back,
                       origin: Qt.rect(point.x - size/2, point.y - size/2, size, size) }
        if (!next.back && Ui.playerSlot) next.target = Ui.playerSlot
        target = null
        progress = 0
        origin = next.origin
        initialAngle = pose[0]
        initialStretch = pose[1]
        initialRadius = pose[2]
        initialGlow = pose[3]
        trip = next
        Ui.transfer = next
        Qt.callLater(begin)
    }
    Component.onCompleted: {
        trip = Ui.transfer
        origin = trip.origin
        initialRadius = trip.corner * card.width
        trip.image.parent = card
        if (!trip.back) trip.image.pixels = 900
        Qt.callLater(begin)
    }
    function begin() {
        if (Ui.transfer !== trip) return
        // The loader has its final width now, so the grid knows its column count.
        if (trip.back && Ui.libraryView) Ui.libraryView.focusPlaying()
        target = trip.target ?? null
        if (!target || !target.visible || Ui.reduced) finish()
        else motion.start()
    }
    function finish() {
        if (!trip || Ui.transfer !== trip) return
        const destination = trip.target
        if (destination && !destination.image) {
            destination.image = trip.image
            trip.image.parent = destination
        } else trip.image.destroy()
        Ui.transfer = null
    }

    // Sample the layout during travel so resizing or opening a dock keeps the landing aligned.
    readonly property rect start: mapFromItem(null, origin)
    readonly property rect end: {
        if (progress === 0 || !target || target.width <= 0 || target.height <= 0) return start
        const side = Math.min(target.width, target.height)
        return target.mapToItem(root, Qt.rect((target.width-side)/2, (target.height-side)/2, side, side))
    }
    function mix(a: real, b: real): real { return a + (b-a)*travel }
    // Let the centre lead the growth so large squares clear the sidebar first.
    readonly property real travel: 1 - Math.pow(1-progress, 3) * (1+2*progress)
    readonly property real lift: 4*travel*(1-travel)
    readonly property real settle: Math.sin(2*Math.PI*progress) * Math.pow(Math.sin(Math.PI*progress), 2)
    readonly property real growth: travel - (trip?.back ? -0.07 : 0.09) * lift
    readonly property real side: (start.width + (end.width-start.width)*growth) * (1 - 0.022*settle)
    readonly property real dx: end.x + end.width/2 - start.x - start.width/2
    readonly property real arc: Math.min(48, Math.abs(dx)*0.12 + 10, Math.max(0, Math.min(start.y,end.y)*0.36))
    NumberAnimation {
        id: motion
        target: root; property: "progress"
        from: 0; to: 1; duration: root.trip?.back ? 460 : 570
        onFinished: root.finish()
    }
    Connections {
        target: Ui
        function onReducedChanged() { if (Ui.reduced) root.finish() }
        function onRedirectFlight(reverse) {
            if (reverse) root.reverseFlight()
            else root.finish()
        }
    }
    Item {
        id: card
        readonly property string artUrl: root.trip?.url ?? ""
        readonly property string trackKey: root.trip?.key ?? ""
        readonly property real artRadius: root.mix(root.initialRadius, root.target
            ? root.target.artRadius * width / Math.max(1, root.target.width) : root.initialRadius) + 14 * root.lift
        objectName: "flyingArtwork"
        width: 320
        height: 320
        x: root.start.x + root.start.width/2 + root.dx*root.travel - width/2
        y: root.mix(root.start.y + root.start.height/2, root.end.y + root.end.height/2)
           - root.arc*root.lift - height/2
        rotation: root.initialAngle * (1 - root.travel) - 2.8*Math.tanh(root.dx/145)*root.lift
        transform: Scale {
            origin.x: 160; origin.y: 160
            xScale: root.side/320 * (1 + root.stretch)
            yScale: root.side/320 * (1 - root.stretch)
        }
        ThemeBackdrop {
            anchors.centerIn: parent
            width: 192; height: 192
            scale: 3.35
            mode: "halo"
            startColor: "transparent"
            accent: Ui.bright
            z: -2
            opacity: Ui.prefs.ambientGlow ? root.glow * 0.65 : 0
        }
        Item {
            anchors.fill: parent
            readonly property real radius: card.artRadius
            Rectangle {
                anchors.fill: parent
                radius: parent.radius
                opacity: root.glow
                gradient: Gradient {
                    GradientStop { position: 0; color: "#66ffffff" }
                    GradientStop { position: 0.28; color: "#0affffff" }
                    GradientStop { position: 0.62; color: "transparent" }
                    GradientStop { position: 1; color: "#33000000" }
                }
            }
        }
        Image {
            source: "qrc:/sewer/assets/settings-star.png"
            sourceSize: Qt.size(324,324)
            mipmap: true
            width: 70; height: width
            x: 266 + 26 * root.travel; y: -24 + 40 * root.travel
            opacity: root.glow
            scale: 0.68 + 0.32*root.glow
            rotation: 90*root.travel - 12
            Accessible.ignored: true
        }
    }
}
