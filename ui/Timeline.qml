pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: timeline
    readonly property bool seeking: seek.pressed
    readonly property bool live: Ui.prefs.progressBarStyle === "live"
    readonly property bool soundCloud: Ui.prefs.progressBarStyle === "waveform"
    readonly property bool wave: soundCloud && Player.waveform.length > 0
    readonly property bool loading: soundCloud && Player.waveformLoading
    readonly property bool bars: live || wave || loading
    readonly property bool animate: visible && !Player.background && Window.window?.visibility !== Window.Minimized
                                    && !Ui.reduced && !Ui.windowMoving
    readonly property var levels: live && animate && Player.playing ? Player.levels : []
    // Interpolate the meter updates independently of the audio thread.
    property real bass: levels[0] ?? 0
    property real lowMid: levels[1] ?? 0
    property real mid: levels[2] ?? 0
    property real presence: levels[3] ?? 0
    property real treble: levels[4] ?? 0
    component Response: Behavior {
        enabled: timeline.animate
        NumberAnimation { duration: Player.playing ? 110 : 250; easing.type: Easing.OutCubic }
    }
    Response on bass {}
    Response on lowMid {}
    Response on mid {}
    Response on presence {}
    Response on treble {}
    readonly property bool beside: Ui.classic && width > 330
    property real extraHeight: Ui.hasPanels ? 0 : 14
    implicitHeight: (beside ? 26 : 42) + (live || soundCloud ? 20 + extraHeight : 0)
    Rail {
        id: seek
        property string dragTrack: ""
        property string dragPending: ""
        objectName: "seek"
        x: timeline.beside ? 56 : 0
        width: parent.width - x * 2
        height: parent.height - (timeline.beside ? 0 : 16)
        from: 0
        to: Math.max(1, Player.duration)
        enabled: Player.duration > 0 && !Player.room.guest
        accent: Ui.tint(Ui.accent, Ui.ink, 0.42)
        thickness: hovered ? 8 : 6
        thumb: !timeline.bars && (hovered || pressed || visualFocus)
        reduced: Ui.reduced
        label: Ui.t("Перемотка", "Seek")
        value: Player.position
        live: false
        background: Item {
            anchors.fill: parent
            Rectangle {
                visible: !timeline.bars
                anchors.verticalCenter: parent.verticalCenter
                width: parent.width
                height: seek.thickness
                radius: height / 2
                color: seek.trackColor
                Rectangle {
                    height: parent.height
                    radius: height / 2
                    width: parent.width * seek.position
                    gradient: Gradient {
                        orientation: Gradient.Horizontal
                        GradientStop { position: 0; color: seek.accent }
                        GradientStop { position: 1; color: Ui.tint(Ui.endAccent, Ui.ink, 0.64) }
                    }
                }
            }
            HoverHandler { id: wavePointer; blocking: false; enabled: timeline.wave }
            SignalBar {
                id: waveform
                objectName: "waveProgress"
                anchors.fill: parent
                visible: timeline.bars
                live: timeline.live
                ink: seek.accent
                endInk: Ui.tint(Ui.endAccent, Ui.ink, 0.64)
                property real smoothPosition: seek.position
                Behavior on smoothPosition {
                    enabled: timeline.animate && timeline.wave && Player.playing && !seek.pressed
                    NumberAnimation { duration: 110; easing.type: Easing.Linear }
                }
                progress: visible ? (timeline.wave && !seek.pressed ? smoothPosition : seek.position) : 0
                precise: false
                samples: !visible ? [] : !timeline.live ? Player.waveform :
                    [timeline.bass, timeline.lowMid, timeline.mid, timeline.presence, timeline.treble]
                NumberAnimation on phase {
                    from: 0; to: 1
                    loops: Animation.Infinite
                    duration: timeline.loading ? 1100 : 3400
                    running: timeline.animate && (timeline.loading || (timeline.live && Player.playing))
                }
                function unfold() {
                    grow.stop()
                    if (timeline.animate && timeline.wave) grow.start()
                    else reveal = 1
                }
                Component.onCompleted: unfold()
                Connections {
                    target: Player
                    // A cache hit can precede the style option notification in the same event.
                    function onWaveformChanged() { Qt.callLater(waveform.unfold) }
                }
                Connections {
                    target: timeline
                    function onAnimateChanged() { if (!timeline.animate) waveform.unfold() }
                }
                NumberAnimation {
                    id: grow
                    target: waveform; property: "reveal"
                    from: 0; to: 1; duration: 460
                }
            }
            Rectangle {
                id: preview
                visible: timeline.wave && (wavePointer.hovered || seek.pressed || seek.visualFocus)
                readonly property real fraction: seek.pressed || !wavePointer.hovered ? seek.position
                    : Math.max(0, Math.min(1, wavePointer.point.position.x / Math.max(1, parent.width)))
                readonly property int count: Math.max(1, Math.min(Player.waveform.length, Math.floor(parent.width / 3)))
                readonly property real pitch: parent.width / count
                readonly property real stroke: Math.max(1.5, Math.min(4.5, pitch * 0.64))
                readonly property real span: {
                    if (!visible) return 0
                    const pos = Math.max(0, Math.min(count - 1, fraction * count - 0.5))
                    const i = Math.floor(pos)
                    const values = Player.waveform
                    function amplitude(j) {
                        const u = (j + 0.5) / count
                        const k = Math.max(0, Math.min(1, (waveform.reveal - 0.58 * u) / 0.42))
                        return (values[Math.floor(u * values.length)] ?? 0) * k*k*(3 - 2*k)
                    }
                    return (amplitude(i) * (1 - pos + i) + amplitude(Math.min(count - 1, i + 1)) * (pos - i))
                        * Math.max(0, parent.height - stroke - 4)
                }
                width: stroke + 1
                height: 2 + stroke + 0.93 * span
                x: Math.max(0, Math.min(parent.width - width, fraction * parent.width - width / 2))
                y: (parent.height - height) / 2 - 0.035 * span
                radius: width / 2
                color: "white"
                Accessible.ignored: true
            }
        }
        onMoved: if (!pressed) Player.seek(value)
        onPressedChanged: {
            if (pressed) {
                dragTrack = Player.currentKey
                dragPending = Player.pendingTrackKey
            } else if (dragTrack === Player.currentKey && dragPending === Player.pendingTrackKey) {
                Player.seek(position * to)
            } else {
                // Slider commits its thumb on release, even if a different
                // track took over. A paused track won't emit another tick.
                value = Qt.binding(() => Player.position)
            }
        }
    }
    LabelText {
        anchors.left: parent.left
        anchors.bottom: timeline.beside ? undefined : parent.bottom
        anchors.verticalCenter: timeline.beside ? parent.verticalCenter : undefined
        text: Ui.time(seek.pressed ? seek.position * seek.to : Player.position)
        color: Ui.muted
        size: 12
    }
    LabelText {
        anchors.right: parent.right
        anchors.bottom: timeline.beside ? undefined : parent.bottom
        anchors.verticalCenter: timeline.beside ? parent.verticalCenter : undefined
        text: "−" + Ui.time(Player.duration - (seek.pressed ? seek.position * seek.to : Player.position))
        color: Ui.muted
        size: 12
    }
}
