pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: root
    required property IslandWindow surface
    signal restoreRequested()

    property bool expanded: false
    property real opening: expanded ? 1 : 0
    property real arrival: 1
    readonly property real reveal: Math.max(0, Math.min(1, (opening - .57) / .43))
    readonly property bool engaged: pointer.hovered || controls.held
    onEngagedChanged: {
        if (engaged) {
            closeDelay.stop()
            if (!expanded) openDelay.restart()
        } else {
            openDelay.stop()
            closeDelay.restart()
        }
    }
    Timer { id: openDelay; interval: 115; onTriggered: root.expanded = true }
    Timer { id: closeDelay; interval: 320; onTriggered: root.expanded = false }
    Behavior on opening {
        enabled: !Ui.reduced
        NumberAnimation {
            duration: root.expanded ? 395 : 300
            easing.type: root.expanded ? Easing.OutBack : Easing.InOutCubic
            easing.overshoot: .68
        }
    }
    Component.onCompleted: {
        currentLayer.setTrack(Player.currentKey, Player.track.coverUrl || "")
        if (!Ui.reduced) appear.start()
        updateMask()
    }
    NumberAnimation {
        id: appear
        target: root; property: "arrival"; from: 0; to: 1
        duration: 340; easing.type: Easing.OutBack; easing.overshoot: 1.1
    }
    // Alternate the actual artwork items so a handoff never reloads a decoded cover.
    property Item currentLayer: first
    property real phase: 1
    TrackMotion { id: motion; phase: root.phase }
    property int direction: 1
    property var history: []
    function syncTrack() {
        const key = Player.currentKey
        const url = Player.track.coverUrl || ""
        if (key === currentLayer.key && url === currentLayer.url) {
            currentLayer.setTrack(key, url)
            return
        }
        if (key !== currentLayer.key) {
            direction = history[history.length - 1] === key ? -1 : 1
            if (direction < 0) history.pop()
            else {
                history.push(currentLayer.key)
                if (history.length > 32) history.shift()
            }
        }
        // On rapid skips replace the less visible layer, including a pending download.
        change.stop()
        deadline.stop()
        if (phase >= .36) currentLayer = currentLayer === first ? second : first
        phase = 0
        currentLayer.setTrack(key, url)
        if (Ui.reduced) finishChange()
        else if (currentLayer.loaded) change.start()
        else deadline.start()
    }
    function finishChange() {
        change.stop()
        deadline.stop()
        phase = 1
        const old = currentLayer === first ? second : first
        old.url = ""
        old.key = ""
    }
    Connections {
        target: Player
        function onTrackChanged() { Qt.callLater(root.syncTrack) }
    }
    Connections {
        target: Ui
        function onReducedChanged() { if (Ui.reduced) root.finishChange() }
        function onArtistChanged() { Qt.callLater(root.syncTrack) }
    }
    Timer { id: deadline; interval: 300; onTriggered: change.start() }
    NumberAnimation {
        id: change
        target: root; property: "phase"; from: 0; to: 1
        duration: motion.duration
        onFinished: root.finishChange()
    }
    readonly property real swell: Math.pow(Math.sin(Math.PI * phase), 2) * (1 - reveal)
    readonly property real w: 196 + 184 * opening - 46 * (1 - arrival) + 10 * swell
    readonly property real h: 38 + 166 * opening - 6 * (1 - arrival)
    readonly property rect bounds: Qt.rect((width - w) / 2, 1, w, h)
    function updateMask() {
        if (surface) surface.clipCapsule(bounds, 19 + 33 * opening)
    }
    onBoundsChanged: updateMask()

    component TrackLayer: Item {
        id: layerItem
        anchors.fill: parent
        property string key: ""
        property string url: ""
        property string title: ""
        property string artist: ""
        function setTrack(trackKey: string, coverUrl: string) {
            key = trackKey
            title = Ui.title
            artist = Ui.artist
            url = coverUrl
        }
        readonly property bool incoming: root.currentLayer === layerItem
        readonly property bool loaded: !url || sleeve.ready || sleeve.failed
        onLoadedChanged: {
            if (incoming && loaded && deadline.running) {
                deadline.stop()
                change.start()
            }
        }
        readonly property real t: root.phase
        readonly property real travel: incoming ? motion.enter : motion.leave
        visible: incoming || t < .62
        z: incoming ? 1 : 0
        Art {
            id: sleeve
            x: art.x + root.direction * art.width * motion.distance * layerItem.travel
            y: art.y
            width: art.width; height: width
            radius: 6 + 8 * root.opening
            pixels: 128
            tint: false
            url: layerItem.url
            sleeveKey: layerItem.key
            opacity: layerItem.incoming ? motion.artIn : motion.artOut
            scale: layerItem.incoming ? motion.enterScale : motion.leaveScale
            imageOpacity: layerItem.loaded ? 1 : 0
            Behavior on imageOpacity { NumberAnimation { duration: Ui.reduced ? 0 : 160 } }
        }
        Column {
            x: 110; y: 34
            width: 205
            visible: root.reveal > 0
            opacity: root.reveal
            transformOrigin: Item.Left
            scale: .85 + .15 * root.reveal
            Text {
                width: parent.width
                font { family: "Inter"; pixelSize: 18; weight: Font.Bold }
                color: "white"; text: layerItem.title
                textFormat: Text.PlainText
                elide: Text.ElideRight
                opacity: layerItem.incoming ? motion.titleIn : motion.titleOut
                transform: Translate { y: root.direction * motion.titleShift * layerItem.travel }
            }
            Text {
                width: parent.width
                font { family: "Inter"; pixelSize: 17; weight: Font.Medium }
                color: "#909095"; text: layerItem.artist
                textFormat: Text.PlainText
                elide: Text.ElideRight
                opacity: layerItem.incoming ? motion.artistIn : motion.artistOut
                transform: Translate { y: root.direction * motion.artistShift * layerItem.travel }
            }
        }
    }

    Rectangle {
        id: pill
        x: root.bounds.x; y: root.bounds.y
        width: root.w; height: root.h
        radius: 19 + 33 * root.opening
        color: "black"
        antialiasing: true
        opacity: Math.min(1, root.arrival * 2)
        HoverHandler { id: pointer; blocking: false }
        TapHandler {
            enabled: !root.expanded && !coverClick.pressed
            onTapped: {
                root.expanded = true
                if (!root.engaged) closeDelay.restart()
            }
        }
        TrackLayer { id: first }
        TrackLayer { id: second }
        Item {
            id: art
            z: 2
            objectName: "islandArtwork"
            x: 12 + 11 * root.opening
            y: 7 + 17 * root.opening
            width: 24 + 44 * root.opening
            height: width
            Accessible.role: Accessible.Button
            Accessible.name: Ui.t("Открыть seWer", "Open seWer")
            Accessible.onPressAction: root.restoreRequested()
            MouseArea {
                id: coverClick
                anchors.fill: parent
                cursorShape: Qt.PointingHandCursor
                onPressed: openDelay.stop()
                onPressedChanged: if (!pressed && root.engaged && !root.expanded) openDelay.restart()
                onClicked: root.restoreRequested()
            }
        }
        IslandMeter {
            anchors.right: parent.right
            anchors.rightMargin: 11 + 18 * root.opening
            anchors.verticalCenter: art.verticalCenter
            scale: .81 + .19 * root.opening
        }
        IslandControls {
            id: controls
            anchors.horizontalCenter: parent.horizontalCenter
            y: 101 - 36 * (1 - root.reveal)
            scale: .76 + .24 * root.reveal
            transformOrigin: Item.Top
            opacity: root.reveal
            visible: opacity > 0
            enabled: root.expanded && opacity > .88
        }
    }
}
