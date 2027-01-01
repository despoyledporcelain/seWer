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
    LevelMeter { id: meter; shown: timeline.live && timeline.animate }
    readonly property var levels: meter.active ? Player.levels : []
    readonly property real elapsed: visible && !Player.background ? Player.position : 0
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
        accent: Ui.tint(Ui.accent, Ui.glassLight, .44)
        readonly property color tip: Ui.tint(Ui.endAccent, Ui.glassReflection, .65)
        trackColor: Ui.alpha(Ui.glassLight, .20)
        thickness: hovered || pressed || visualFocus ? 8 : 6
        Behavior on thickness { NumberAnimation { duration: timeline.animate ? 130 : 0; easing.type: Easing.OutCubic } }
        thumb: !timeline.bars && (hovered || pressed || visualFocus)
        reduced: Ui.reduced
        label: Ui.t("Перемотка", "Seek")
        value: timeline.elapsed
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
                        GradientStop { position: 1; color: seek.tip }
                    }
                }
            }
            HoverHandler { id: pointer; blocking: false; enabled: seek.enabled }
            SignalBar {
                id: waveform
                objectName: "waveProgress"
                anchors.fill: parent
                anchors.topMargin: timeline.soundCloud ? 5 : 0
                anchors.bottomMargin: timeline.soundCloud ? -1 : 0
                visible: timeline.bars
                live: timeline.live
                ink: seek.accent
                endInk: seek.tip
                property real smoothPosition: seek.position
                Behavior on smoothPosition {
                    enabled: timeline.animate && timeline.wave && Player.playing && !seek.pressed
                    NumberAnimation { duration: 110; easing.type: Easing.Linear }
                }
                progress: visible ? (timeline.wave && !seek.pressed ? smoothPosition : seek.position) : 0
                precise: false
                // Give quieter passages more room on heavily compressed tracks.
                readonly property var peaks: timeline.wave ? Player.waveform.map(level =>
                    level * (0.18 + 0.82 * level * level)) : []
                samples: !visible ? [] : !timeline.live ? peaks :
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
                visible: seek.enabled && (pointer.hovered || seek.pressed || (timeline.bars && seek.visualFocus))
                         && (timeline.bars || !seek.pressed)
                readonly property real fraction: seek.pressed || !pointer.hovered ? seek.position
                    : Math.max(0, Math.min(1, pointer.point.position.x / Math.max(1, parent.width)))
                readonly property int count: Math.max(1, Math.min(waveform.peaks.length, Math.floor(parent.width / 3)))
                readonly property real pitch: parent.width / count
                readonly property real stroke: Math.max(1.5, Math.min(4.5, pitch * 0.64))
                readonly property real span: {
                    if (!visible || !timeline.wave) return 0
                    const pos = Math.max(0, Math.min(count - 1, fraction * count - 0.5))
                    const i = Math.floor(pos)
                    const values = waveform.peaks
                    function amplitude(j) {
                        const u = (j + 0.5) / count
                        const k = Math.max(0, Math.min(1, (waveform.reveal - 0.58 * u) / 0.42))
                        return (values[Math.floor(u * values.length)] ?? 0) * k*k*(3 - 2*k)
                    }
                    return (amplitude(i) * (1 - pos + i) + amplitude(Math.min(count - 1, i + 1)) * (pos - i))
                        * Math.max(0, waveform.height - stroke - 4)
                }
                width: timeline.wave ? stroke + 1 : 3
                height: timeline.wave ? 2 + stroke + 0.93 * span : timeline.bars ? parent.height * .76 : 14
                x: Math.max(0, Math.min(parent.width - width, fraction * parent.width - width / 2))
                y: timeline.bars ? waveform.y + (waveform.height - height) / 2 - 0.035 * span
                                 : (parent.height - height) / 2
                radius: width / 2
                color: Ui.glassReflection
                Accessible.ignored: true
            }
            Rectangle {
                visible: Ui.showTooltips && seek.enabled && (pointer.hovered || seek.pressed)
                width: previewTime.implicitWidth + 18
                height: previewTime.implicitHeight + 8
                x: Math.max(0, Math.min(parent.width - width, preview.fraction * parent.width - width / 2))
                y: -height - 3
                radius: Math.min(10, height / 2)
                color: Ui.alpha(Ui.tint(Ui.monochrome ? "#141414" : "#141421", Ui.accent, .17), .94)
                border.color: Ui.glassEdge
                LabelText {
                    id: previewTime
                    anchors.centerIn: parent
                    text: visible ? Ui.time(preview.fraction * seek.to) : ""
                    size: 12
                    font.weight: Font.Bold
                    color: Ui.glassReflection
                }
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
                value = Qt.binding(() => timeline.elapsed)
            }
        }
    }
    component TimeLabel: LabelText {
        anchors.bottom: timeline.beside ? undefined : parent.bottom
        anchors.verticalCenter: timeline.beside ? parent.verticalCenter : undefined
        font.weight: Font.Medium
        size: 12
    }
    TimeLabel {
        anchors.left: parent.left
        text: Ui.time(seek.pressed ? seek.position * seek.to : timeline.elapsed)
        color: Ui.clearGlass ? Ui.ink : Ui.glassLight
    }
    Action {
        id: durationButton
        objectName: "durationMode"
        anchors.right: parent.right
        anchors.bottom: timeline.beside ? undefined : parent.bottom
        anchors.verticalCenter: timeline.beside ? parent.verticalCenter : undefined
        width: Math.max(54, stamp.implicitWidth)
        height: timeline.beside ? 26 : 18
        flatStyle: true
        enabled: Player.duration > 0
        property bool total: false
        label: total ? Ui.t("Показать оставшееся время", "Show remaining time") :
                       Ui.t("Показать длительность", "Show duration")
        hint: label
        Accessible.description: stamp.text
        onClicked: total = !total
        contentItem: LabelText {
            id: stamp
            font.weight: Font.Medium
            size: 12
            horizontalAlignment: Text.AlignRight
            text: durationButton.total ? Ui.time(Player.duration) :
                  "−" + Ui.time(Player.duration - (seek.pressed ? seek.position * seek.to : timeline.elapsed))
            color: Ui.clearGlass || durationButton.hovered ? Ui.ink : Ui.alpha(Ui.glassLight, .82)
        }
    }
}
