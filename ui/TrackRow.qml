pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

ItemDelegate {
    id: row
    required property int index
    required property var model
    required property bool queued
    required property bool wide
    property int movingFrom: -1
    property int movingTo: -1
    readonly property bool lifted: queued && movingFrom >= 0 && index === movingFrom
    property real gap: !queued || movingFrom < 0 ? 0 :
        index > movingFrom && index <= movingTo ? -step :
        index < movingFrom && index >= movingTo ? step : 0
    Behavior on gap {
        enabled: row.movingFrom >= 0 && !Ui.reduced
        NumberAnimation { duration: 165; easing.type: Easing.OutCubic }
    }
    property bool pinned: false
    property bool feed: false
    readonly property bool history: wide && !feed && !pinned && !queued && Player.source === "history"
    readonly property bool editable: wide && !feed && !pinned && !queued && Player.source === "list" && !Player.query.trim() && Player.order === 0
    readonly property bool draggable: queued || editable
    readonly property bool current: !queued && Player.currentKey === model.trackKey && (feed || pinned || Player.source !== "history" || index === Player.locate())
    objectName: current ? "currentTrackRow" : loading ? "pendingTrackRow" : ""
    readonly property bool loading: Player.pendingTrackKey === model.trackKey
    readonly property bool manual: queued && index < Player.manualCount
    readonly property bool sectionStart: queued && (index === 0 || index === Player.manualCount)
    readonly property int firstRow: manual || !queued ? 0 : Player.manualCount
    readonly property int lastRow: (queued ? manual ? Player.manualCount : Player.queue.count : Player.library.count) - 1
    readonly property real headingHeight: sectionStart ? 27 : 0
    readonly property bool libraryRow: !queued && !history
    readonly property bool sideTrack: libraryRow && !wide
    readonly property bool failed: libraryRow && Player.failedTrackKey === model.trackKey
    readonly property int rowHeight: queued ? 42 : history ? 60 : sideTrack && !pinned ? 54 : 50
    readonly property int step: rowHeight + (libraryRow ? 0 : 2)
    property bool waiting: false
    Timer {
        interval: 300
        running: row.loading && !Player.background && row.libraryRow && !row.waiting
        onTriggered: row.waiting = true
    }
    onLoadingChanged: waiting = false
    ListView.onReused: waiting = false
    ListView.onPooled: flash.active = false
    onCurrentChanged: if (!current) flash.active = false
    function highlightTrack() {
        if (!current || Ui.reduced) return
        flash.active = false
        flash.active = true
    }
    readonly property bool tools: hovered || visualFocus || grip.active
    readonly property int toIndex: Math.max(firstRow, Math.min(lastRow, index + Math.round(grip.translation.y / step)))
    height: rowHeight + headingHeight
    width: ListView.view ? ListView.view.width : 240
    hoverEnabled: true
    TrackWarmup {
        trackKey: row.model.trackKey ?? ""
        hovered: row.hovered && !row.pinned && !row.lifted && !(row.ListView.view && row.ListView.view.moving)
    }
    padding: sideTrack ? 7 : libraryRow ? 8 : 5
    topPadding: padding + headingHeight
    topInset: headingHeight
    LabelText {
        visible: row.sectionStart
        x: 4
        height: row.headingHeight
        width: row.width - 8
        color: Ui.settingsHint
        size: 12
        font.bold: true
        text: row.manual ? Ui.t("Вручную", "Added manually") : Ui.t("Далее", "Up next")
        y: grip.active ? -row.offset : -row.gap
    }
    Accessible.name: model.trackTitle + " " + (row.loading ? Ui.t("Загрузка трека", "Loading track") : model.artist)
    Accessible.role: Accessible.ListItem
    z: grip.active ? 10 : 0
    readonly property real offset: Math.max(firstRow - index, Math.min(lastRow - index, grip.translation.y / step)) * step
    property real wavePhase: 1
    property real scrollOffset: 0
    property real stripOffset: 0
    readonly property real lift: wavePhase === 1 ? 0 :
        Ui.waveLift(wavePhase)
    opacity: Ui.waveFade(wavePhase)
    transform: [
        Translate { x: row.stripOffset; y: grip.active ? row.offset : row.lift + row.scrollOffset + row.gap },
        Rotation { angle: grip.active && !Ui.reduced ? -1.5 : 0; origin.x: row.width / 2; origin.y: row.height / 2 }
    ]
    function moveTo(target: int) {
        if (row.queued) Player.moveQueued(row.index, target)
        else if (row.editable) Player.moveInList(row.index, target)
    }
    Keys.onPressed: event => {
        if (row.draggable && (event.key === Qt.Key_Up || event.key === Qt.Key_Down)) {
            row.moveTo(row.index + (event.key === Qt.Key_Up ? -1 : 1))
            event.accepted = true
        } else if (row.queued && event.key === Qt.Key_Delete) {
            Player.removeQueued(row.index)
            event.accepted = true
        }
    }
    Keys.onMenuPressed: if (!row.queued) row.openMenu(width / 2, height / 2, row)
    onClicked: {
        if (queued) Player.playQueued(index)
        else if (feed) Player.feed.play(index)
        else if (wide) Ui.openRow(index, model.trackKey, false)
        else if (pinned) {
            if (Player.room.guest) Player.enqueue(-1)
            else Player.toggle()
        }
        else Player.playRow(index)
    }
    background: Rectangle {
        visible: !row.lifted
        color: grip.active ? Ui.popup : row.down && !row.lifted ? Ui.hover :
               row.current && !row.sideTrack ? Ui.alpha(Ui.glassLight, .12) :
               row.loading ? Ui.alpha(Ui.glassLight, .08) :
               row.hovered || row.visualFocus ? Ui.alpha(Ui.ink, .06) : "transparent"
        radius: row.sideTrack ? Math.min(13, Ui.radius) : row.libraryRow ? 9 : 8
        border.color: row.visualFocus || grip.active ? Ui.alpha(Ui.ink, .52) :
                      row.sideTrack && row.current ? Ui.glassEdge : "transparent"
        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 120 } }
        Loader {
            anchors.fill: parent
            active: row.sideTrack && row.current
            sourceComponent: Rectangle {
                radius: Math.min(13, Ui.radius)
                gradient: Gradient {
                    orientation: Gradient.Horizontal
                    GradientStop { position: 0; color: Ui.alpha(Ui.glassLight, .19) }
                    GradientStop { position: 1; color: Ui.alpha(Ui.glassReflection, .065) }
                }
            }
        }
        Loader {
            id: flash
            anchors.fill: parent
            active: false
            onVisibleChanged: if (!visible) active = false
            sourceComponent: Rectangle {
                id: glow
                objectName: "trackHighlight"
                property real phase
                readonly property real pulse: Math.sin(Math.PI * Math.pow(phase, 0.65))
                radius: row.background.radius
                color: Ui.alpha(Ui.accent, 0.22)
                border.color: Ui.alpha(Ui.bright, 0.62)
                opacity: Ui.reduced ? 0 : pulse
                Accessible.ignored: true
                Image {
                    source: "qrc:/sewer/assets/settings-star.png"
                    sourceSize: Qt.size(96, 96)
                    width: 21; height: width
                    x: 30; y: 1
                    scale: 0.55 + 0.45 * glow.pulse
                    rotation: -22 + 72 * glow.phase
                    Accessible.ignored: true
                }
                NumberAnimation on phase {
                    from: 0; to: 1; duration: 620
                    onFinished: flash.active = false
                }
            }
        }
    }
    contentItem: RowLayout {
        visible: !row.lifted
        spacing: row.sideTrack ? 10 : 9
        Item {
            objectName: row.queued ? "queueGrip" + row.index : ""
            visible: row.draggable
            Layout.preferredWidth: 17
            Layout.fillHeight: true
            Glyph {
                anchors.centerIn: parent
                width: 18
                height: 18
                name: "queue/queue-grip"
                ink: Ui.muted
            }
            HoverHandler { cursorShape: grip.active ? Qt.ClosedHandCursor : Qt.OpenHandCursor }
            DragHandler {
                id: grip
                enabled: row.editable
                target: null
                xAxis.enabled: false
                property int dropIndex: -1
                onTranslationChanged: if (active) dropIndex = row.toIndex
                onActiveChanged: {
                    if (active) dropIndex = row.index
                    else if (dropIndex !== row.index && dropIndex >= 0) row.moveTo(dropIndex)
                }
                onCanceled: dropIndex = -1
            }
        }
        Art {
            Layout.preferredWidth: row.sideTrack ? Math.min(40, row.height - 14) : row.libraryRow ? 33 : row.rowHeight - 12
            Layout.preferredHeight: Layout.preferredWidth
            url: row.model.artwork
            radius: row.sideTrack ? Math.min(Ui.radius, 9) : row.queued || row.libraryRow ? 6 : 8
            Rectangle {
                id: artShade
                readonly property bool actionable: row.sideTrack && row.tools && !row.loading && !Player.room.guest
                readonly property bool metering: row.current && !row.pinned && (!row.sideTrack || Player.playing)
                visible: actionable || metering
                anchors.fill: parent
                radius: parent.radius
                color: Ui.monochrome ? "#80080808" : "#80070812"
                Loader {
                    active: artShade.actionable
                    anchors.centerIn: parent
                    sourceComponent: Glyph {
                        width: 17; height: width
                        name: row.current && Player.playing ? "pause" : "play"
                        ink: Ui.monochrome ? "white" : "#f9f9ff"
                        scale: row.down && !Ui.reduced ? .88 : 1
                    }
                }
                Loader {
                    active: row.current && !row.pinned
                    visible: !artShade.actionable
                    anchors.centerIn: parent
                    sourceComponent: Item {
                        id: bars
                        implicitWidth: 15
                        implicitHeight: 20
                        property vector3d envelope: Qt.vector3d(0, 0, 0)
                        property vector3d motion: Qt.vector3d(0, 0, 0)
                        readonly property bool moving: motion.x + motion.y + motion.z > .002
                        FrameAnimation {
                            running: bars.visible && !Player.background && !Ui.reduced &&
                                     (Player.playing || bars.moving)
                            function follow(value: real, goal: real, dt: real): real {
                                const rate = goal > value ? 31 : 9
                                return goal + (value - goal) * Math.exp(-rate * dt)
                            }
                            onTriggered: {
                                const dt = Math.min(frameTime, .05)
                                const a = Player.playing ? Player.levels : null
                                const e = bars.envelope
                                const p = bars.motion
                                // Bass leads in the middle. Let mids and highs trail on either side.
                                const low = a ? Math.min(1, a[0] * .8 + a[1] * .4) : 0
                                const mid = a ? Math.min(1, a[2] * .9 + a[1] * .32) : 0
                                const high = a ? Math.min(1, a[3] * .85 + a[4] * .65 + low * .16) : 0
                                bars.envelope = Qt.vector3d(follow(e.x, mid, dt), follow(e.y, low, dt),
                                                           follow(e.z, high, dt))
                                bars.motion = Qt.vector3d(e.x + (p.x - e.x) * Math.exp(-18 * dt),
                                                         e.y + (p.y - e.y) * Math.exp(-26 * dt),
                                                         e.z + (p.z - e.z) * Math.exp(-15 * dt))
                            }
                        }
                        Repeater {
                            model: 3
                            Rectangle {
                                required property int index
                                readonly property real level: Ui.reduced ? (Player.playing ? .65 : 0) :
                                    index === 0 ? bars.motion.x : index === 1 ? bars.motion.y : bars.motion.z
                                x: index * 6
                                width: 3
                                height: 4 + (index === 1 ? 16 : 13) * level
                                y: (bars.height - height) / 2 - (index === 1 ? 0 : level)
                                radius: 1.5
                                antialiasing: true
                                color: Ui.glassLight
                            }
                        }
                    }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            Layout.minimumWidth: 20
            spacing: 1
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: row.model.trackTitle
                color: Ui.ink
                font.weight: row.current ? Font.Bold : row.sideTrack ? Font.DemiBold : Font.Normal
                size: row.queued ? 12 : row.wide && !row.libraryRow ? 15 : row.sideTrack && row.width >= 210 ? 14 : 13
            }
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: row.loading && (!row.libraryRow || row.waiting) ? Ui.t("Загрузка трека…", "Loading track…") :
                       (row.model.artist || Ui.t("Неизвестно", "Unknown")).replace(/\s*,\s*/g, ", ")
                color: row.sideTrack ? Ui.settingsHint : Ui.muted
                size: row.sideTrack || (row.wide && !row.libraryRow) ? 12 : 11
            }
        }
        LabelText {
            visible: row.history && row.wide && row.width > 600
            Layout.preferredWidth: 144
            text: visible ? (row.model.isLocal ? Ui.local : "SoundCloud") : ""
            color: Ui.muted
            size: 12
        }
        LabelText {
            visible: !row.queued && (row.libraryRow || !row.tools || row.wide)
            text: !visible ? "" : row.failed ? Ui.t("недоступен", "unavailable") :
                  (row.history ? row.model.playedTime : row.model.timeText) ?? ""
            size: 11
            color: row.failed ? "#ffa698" : row.current ? Ui.glassLight : Ui.muted
            horizontalAlignment: Text.AlignRight
            Layout.rightMargin: row.libraryRow ? 0 : 5
        }
        Action {
            visible: row.queued || (!row.libraryRow && (row.tools || row.wide))
            symbol: row.queued ? "queue/queue-close" : "queue/queue-add"
            label: row.queued ? Ui.t("Убрать из очереди", "Remove from queue") : Ui.t("В очередь", "Add to queue")
            extent: row.queued ? 24 : 27
            iconSize: row.queued ? 13 : 17
            flatStyle: row.queued
            paint: row.queued ? Ui.muted : Ui.ink
            onClicked: {
                if (row.queued) Player.removeQueued(row.index)
                else Player.enqueue(row.index)
            }
        }
        Action {
            visible: row.history && (row.tools || row.wide)
            text: "•••"
            extent: 27
            Layout.preferredWidth: 27
            textSize: 10
            label: Ui.t("Действия с треком", "Track actions")
            onClicked: row.openMenu(width / 2, height / 2, this)
        }
    }
    function openMenu(x: real, y: real, item: Item) {
        const p = item.mapToItem(null, x, y)
        if (row.feed) Ui.feedMenu(row.model.trackKey, p.x, p.y)
        else Ui.rowMenu(row.index, p.x, p.y)
    }
    TapHandler {
        enabled: !row.queued
        acceptedButtons: Qt.RightButton
        onTapped: point => row.openMenu(point.position.x, point.position.y, row)
    }
}
