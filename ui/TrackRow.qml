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
    readonly property bool failed: libraryRow && Player.failedTrackKey === model.trackKey
    readonly property int rowHeight: queued ? 42 : history ? 60 : 50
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
    padding: libraryRow ? 8 : 5
    topPadding: (libraryRow ? 8 : 5) + headingHeight
    topInset: headingHeight
    LabelText {
        visible: row.sectionStart
        x: 4
        height: row.headingHeight
        width: row.width - 8
        color: Ui.muted
        size: 11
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
        color: grip.active ? Ui.popup : row.current ? Ui.alpha(Ui.accent, 0.12) :
               row.loading ? Ui.alpha(Ui.accent, 0.08) :
               row.hovered || row.visualFocus ? Ui.alpha(Ui.ink, 0.065) : "transparent"
        radius: row.libraryRow ? 9 : 8
        border.width: row.visualFocus || grip.active ? 1 : 0
        border.color: Ui.alpha(Ui.ink, 0.52)
        Behavior on color { ColorAnimation { duration: Ui.reduced ? 0 : 120 } }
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
                radius: row.libraryRow ? 9 : 8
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
        spacing: 9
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
            Layout.preferredWidth: row.libraryRow ? 33 : row.rowHeight - 12
            Layout.preferredHeight: row.libraryRow ? 33 : row.rowHeight - 12
            url: row.model.artwork
            radius: row.queued || row.libraryRow ? 6 : 8
            Rectangle {
                visible: row.current && !row.pinned
                anchors.fill: parent
                radius: parent.radius
                color: "#70000000"
                Row {
                    anchors.centerIn: parent
                    spacing: 3
                    height: 20
                    Repeater {
                        model: 3
                        Rectangle {
                            required property int index
                            anchors.verticalCenter: parent.verticalCenter
                            width: 3
                            height: !row.current || !Player.playing ? 5 : Ui.reduced ? 10 + (index % 2) * 5 : 4 + 16 * (Player.levels[index] || 0)
                            radius: 2
                            color: Ui.accent
                        }
                    }
                }
            }
        }
        ColumnLayout {
            Layout.fillWidth: true
            Layout.minimumWidth: 20
            spacing: row.libraryRow ? 2 : 1
            LabelText {
                Layout.fillWidth: true
                text: row.model.trackTitle
                color: Ui.ink
                font.bold: row.current
                size: row.queued ? 12 : row.wide && !row.libraryRow ? 15 : 13
            }
            LabelText {
                Layout.fillWidth: true
                text: row.loading && (!row.libraryRow || row.waiting) ? Ui.t("Загрузка трека…", "Loading track…") :
                       (row.model.artist || Ui.t("Неизвестно", "Unknown")).replace(/\s*,\s*/g, ", ")
                color: Ui.muted
                size: row.wide && !row.libraryRow ? 12 : 11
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
            color: row.failed ? "#ffa698" : Ui.muted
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
