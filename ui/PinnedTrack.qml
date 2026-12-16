import QtQuick
import QtQuick.Layouts
import SeWer

TrackRow {
    objectName: "pinnedTrack"
    visible: Player.pinCurrent
    index: -1
    pinned: true
    queued: false
    wide: false
    Layout.preferredHeight: 50
    model: ({
        trackKey: Player.currentKey, trackTitle: Ui.title, artist: Ui.artist,
        artwork: Player.track.coverUrl || "",
        timeText: Player.track.duration ? Ui.time(Player.track.duration * 1000) : ""
    })
}
