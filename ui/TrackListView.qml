pragma ComponentBehavior: Bound
import QtQuick
import SeWer

ListView {
    id: view
    required property bool canLocate
    required property Item pinnedTrack
    readonly property bool across: orientation === ListView.Horizontal
    readonly property real extent: across ? width : height
    readonly property bool requested: Ui.locatePending && canLocate && extent > 0 &&
                                      Ui.page === "player" && Ui.panelName === "tracks"
    property real locateOpacity: 1
    opacity: locateOpacity

    onRequestedChanged: if (requested) Qt.callLater(locate)
    onMovementStarted: cancelTravel()
    onCanLocateChanged: {
        if (!canLocate) cancelTravel()
        else Qt.callLater(positionOnEntry)
    }
    onModelChanged: {
        cancelTravel()
        if (canLocate) Qt.callLater(positionOnEntry)
    }
    Connections {
        target: Ui
        function onReducedChanged() {
            if (Ui.reduced && travel.running) {
                view.cancelTravel()
                view.centerPlaying()
            }
        }
    }
    Connections {
        target: Player
        function onTrackChanged() { view.cancelTravel() }
    }

    function cancelTravel() {
        travel.stop()
        locateOpacity = 1
    }
    function playingRow(): int {
        return Ui.feedPanel ? Player.feed.indexOfKey(Player.currentKey) : Player.locate()
    }
    function positionOnEntry() {
        // The stream may still be resolving. Position before the rows fade in,
        // without following every subsequent track while the user is browsing.
        if (!canLocate || Ui.locatePending || Ui.page !== "player" || travel.running) return
        const key = Player.pendingTrackKey
        const pending = !key ? -1 : Ui.feedPanel ? Player.feed.indexOfKey(key) : Player.library.indexOfKey(key)
        centerRow(pending >= 0 ? pending : playingRow())
    }
    function centerPlaying() { centerRow(playingRow()) }
    function centerRow(row: int) {
        if (row < 0 || row >= count) return
        cancelFlick()
        forceLayout()
        positionViewAtIndex(row, ListView.Center)
        forceLayout()
    }
    function locate() {
        if (!requested) return
        Ui.locatePending = false
        cancelTravel()
        cancelFlick()
        const row = playingRow()
        if (row < 0) {
            (pinnedTrack as TrackRow)?.highlightTrack()
            return
        }
        // Let ListView account for day headings, spacing and clamped edges.
        // Measure and restore the old viewport before the next painted frame.
        const start = across ? contentX : contentY
        centerPlaying()
        if (Ui.reduced) return
        const end = across ? contentX : contentY
        const distance = Math.abs(end - start)
        if (distance < 1) {
            (itemAtIndex(row) as TrackRow)?.highlightTrack()
            return
        }
        if (across) contentX = start
        else contentY = start
        // For a distant track, cut across the middle under a short fade.
        // Never instantiate thousands of intermediate album covers.
        travel.far = distance > extent * 3
        slide.from = travel.far ? end - Math.sign(end - start) * extent * 0.85 : start
        slide.to = end
        slide.duration = Math.round(240 + 180 * Math.min(1, distance / extent))
        travel.start()
    }
    SequentialAnimation {
        id: travel
        property bool far: false
        NumberAnimation {
            target: view; property: "locateOpacity"
            to: travel.far ? 0 : 1; duration: travel.far ? 95 : 0
        }
        ParallelAnimation {
            NumberAnimation {
                id: slide
                target: view; property: view.across ? "contentX" : "contentY"
                easing.type: Easing.BezierSpline
                easing.bezierCurve: [0.22, 0.08, 0.22, 1, 1, 1]
            }
            NumberAnimation {
                target: view; property: "locateOpacity"
                to: 1; duration: travel.far ? 160 : 0
            }
        }
        onFinished: {
            view.centerPlaying()
            const current = view.itemAtIndex(view.playingRow()) as TrackRow
            current?.highlightTrack()
        }
    }
}
