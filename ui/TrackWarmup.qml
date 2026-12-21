import QtQuick
import SeWer

Timer {
    required property string trackKey
    required property bool hovered
    interval: 180
    running: hovered && trackKey.startsWith("sc:") && !Player.background
    onTrackKeyChanged: if (running) restart()
    onTriggered: Player.warmTrack(trackKey)
}
