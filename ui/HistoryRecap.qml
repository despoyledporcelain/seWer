pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

Flickable {
    id: root
    objectName: "historyRecap"
    property int days: 7
    property int selectedDay: -1
    property date now: new Date()
    property var stats: ({ plays: 0, trackCount: 0, artistCount: 0, tracks: [], artists: [], daily: [], peak: 0 })
    property int revision: -1
    property bool failed: false
    property real arrival: 1
    NumberAnimation {
        id: enter
        target: root; property: "arrival"
        from: 0; to: 1; duration: 520
    }
    function loadStats() {
        revision = Player.requestRecap(days, now, selectedDay)
    }
    onSelectedDayChanged: loadStats()
    onDaysChanged: loadStats()
    Component.onCompleted: loadStats()
    Connections {
        target: Player
        function onRecapReady(request, result) {
            if (request !== root.revision) return
            root.failed = result.plays === undefined
            if (root.failed) return
            root.stats = result
            if (!Ui.reduced) enter.restart()
        }
    }
    readonly property bool compact: width < 610 * Ui.scale
    clip: true
    boundsBehavior: Flickable.StopAtBounds
    contentHeight: body.implicitHeight + 6
    contentWidth: width
    ScrollBar.vertical: LiquidScrollBar { view: root }
    function refresh() {
        const date = new Date()
        if (date.toDateString() !== now.toDateString()) selectedDay = -1
        now = date
        loadStats()
    }
    function showCard() {
        const format = Ui.ru ? "d MMMM yyyy" : "MMMM d, yyyy"
        const first = chart.dayLabel(0, Ui.ru ? "d MMM" : "MMM d")
        const last = chart.dayLabel(days - 1, Ui.ru ? "d MMM yyyy" : "MMM d, yyyy")
        Ui.recapCardRequested({
            date: !days ? Ui.t("За всё время", "All time") : selectedDay < 0 ? first + " – " + last : chart.dayLabel(selectedDay, format),
            plays: stats.plays, trackCount: stats.trackCount, artistCount: stats.artistCount,
            tracks: stats.tracks.map(t => ({ title: t.title, artist: t.artist, plays: t.plays }))
        })
    }
    Connections {
        target: Player.library
        function onCountChanged() { root.refresh() }
        function onDataChanged() { root.refresh() }
    }
    Timer {
        interval: 30000
        running: root.visible
        repeat: true
        onTriggered: if (new Date().toDateString() !== root.now.toDateString()) root.refresh()
    }

    ColumnLayout {
        id: body
        width: Math.min(832, root.width - 16)
        anchors.horizontalCenter: parent.horizontalCenter
        spacing: 12
        RowLayout {
            Layout.fillWidth: true
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: !root.days ? Ui.t("За всё время", "All time") : root.selectedDay >= 0 ? chart.dayLabel(root.selectedDay, Ui.ru ? "d MMMM" : "MMMM d") :
                    chart.dayLabel(0, Ui.ru ? "d MMM" : "MMM d") + " – " + chart.dayLabel(root.days - 1, Ui.ru ? "d MMM" : "MMM d")
                font.weight: Font.Bold
                size: 16
            }
            Action {
                objectName: "recapCardOpen"
                visible: root.stats.plays > 0 && !root.failed
                text: Ui.t("Карточка", "Card")
                label: Ui.t("Сохранить итоги картинкой", "Save recap as image")
                extent: 30
                onClicked: root.showCard()
            }
            Action {
                visible: root.selectedDay >= 0
                objectName: "recapReset"
                symbol: "player/search-clear"
                label: Ui.t("Весь период", "Full period")
                iconSize: 14
                extent: 28
                onClicked: root.selectedDay = -1
            }
            Repeater {
                model: [7, 30, 0]
                delegate: Action {
                    required property int modelData
                    objectName: "recapPeriod" + modelData
                    text: modelData ? Ui.t("%1 дней", "%1 days").arg(modelData) : Ui.t("За всё время", "All time")
                    selected: root.days === modelData
                    paint: selected ? Ui.ink : Ui.settingsHint
                    surface: selected ? Ui.alpha(Ui.accent, 0.4) : Ui.fill
                    extent: 30
                    onClicked: { root.selectedDay = -1; root.days = modelData }
                }
            }
        }
        Row {
            id: metrics
            Layout.fillWidth: true
            Repeater {
                model: [Ui.t("Прослушивания", "Plays"), Ui.t("Разные треки", "Unique tracks"), Ui.t("Артисты", "Artists")]
                delegate: Column {
                    id: metric
                    required property int index
                    required property string modelData
                    width: metrics.width / 3
                    readonly property real phase: Math.max(0, Math.min(1, (root.arrival - index * 0.08) / 0.84))
                    opacity: Ui.waveFade(phase)
                    transform: Translate { y: Ui.waveLift(metric.phase) }
                    LabelText {
                        anchors.horizontalCenter: parent.horizontalCenter
                        objectName: "recapMetric" + metric.index
                        text: [root.stats.plays, root.stats.trackCount, root.stats.artistCount][metric.index]
                        font.weight: Font.ExtraBold
                        size: 30
                    }
                    LabelText {
                        anchors.horizontalCenter: parent.horizontalCenter
                        text: metric.modelData
                        color: Ui.settingsHint
                        size: root.compact ? 11 : 13
                    }
                }
            }
        }
        HistoryChart {
            id: chart
            visible: root.days > 0
            arrival: root.arrival
            Layout.fillWidth: true
            Layout.preferredHeight: 116
            counts: root.stats.daily
            peak: root.stats.peak
            today: root.now
            selection: root.selectedDay
            onPicked: day => root.selectedDay = day
        }
        LabelText {
            Layout.fillWidth: true
            color: Ui.settingsHint
            size: 12
            horizontalAlignment: Text.AlignHCenter
            wrapMode: Text.Wrap
            text: root.failed ? Ui.t("Не удалось загрузить итоги", "Could not load recap") :
                root.days ? Ui.t("Нажми на столбик, чтобы выбрать день.", "Select a bar to see that day.") :
                Ui.t("Очистка истории сбросит и итоги.", "Clearing history resets your recap too.")
        }
        LabelText {
            Layout.fillWidth: true
            Layout.topMargin: 24
            visible: !root.stats.plays
            horizontalAlignment: Text.AlignHCenter
            text: Ui.t("За это время в истории нет треков", "No tracks in your history for this period")
        }
        GridLayout {
            opacity: Ui.waveFade(root.arrival)
            transform: Translate { y: Ui.waveLift(root.arrival) * 1.4 }
            visible: root.stats.plays > 0
            Layout.fillWidth: true
            columns: root.compact || !root.stats.artistCount ? 1 : 2
            columnSpacing: 32
            rowSpacing: 14
            ColumnLayout {
                Layout.fillWidth: true
                Layout.preferredWidth: 5
                Layout.minimumWidth: 0
                Layout.alignment: Qt.AlignTop
                spacing: 2
                LabelText { text: Ui.t("Топ треков", "Top tracks"); size: 16; font.weight: Font.Bold; Layout.bottomMargin: 4 }
                Repeater {
                    model: root.stats.tracks
                    delegate: Action {
                        id: track
                        required property var modelData
                        required property int index
                        readonly property bool available: modelData.local || Player.online
                        objectName: "recapTrack" + index
                        Layout.fillWidth: true
                        extent: 46
                        flatStyle: true
                        selected: Player.currentKey === modelData.key
                        enabled: available && !Player.resolving && !Player.room.guest && !(Player.room.active && modelData.local)
                        opacity: enabled ? 1 : 0.72
                        label: modelData.title + " · " + modelData.artist + " · ×" + modelData.plays
                        onClicked: Player.playRecap(modelData.key)
                        contentItem: RowLayout {
                            spacing: 10
                            LabelText { text: track.index + 1; color: Ui.settingsHint; Layout.leftMargin: 6 }
                            Art {
                                Layout.preferredWidth: 36
                                Layout.preferredHeight: 36
                                url: track.modelData.coverUrl
                                sleeveKey: track.modelData.key ?? ""
                                Rectangle {
                                    visible: track.hovered || track.visualFocus
                                    anchors.fill: parent
                                    radius: parent.radius
                                    color: "#80000000"
                                    Glyph {
                                        progress: track.motion
                                        pressure: track.pressure
                                        anchors.centerIn: parent; width: 16; height: 16; ink: "white"; name: track.selected && Player.playing ? "pause" : "play"
                                    }
                                }
                            }
                            ColumnLayout {
                                spacing: 1
                                Layout.fillWidth: true
                                Layout.minimumWidth: 0
                                LabelText { Layout.fillWidth: true; text: track.modelData.title; font.weight: Font.Bold }
                                LabelText {
                                    Layout.fillWidth: true
                                    size: 12
                                    color: Ui.settingsHint
                                    text: track.modelData.artist || Ui.t("Неизвестный артист", "Unknown artist")
                                }
                            }
                            LabelText { text: "×" + track.modelData.plays; color: Ui.bright; Layout.rightMargin: 8 }
                        }
                    }
                }
            }
            ColumnLayout {
                visible: root.stats.artistCount > 0
                Layout.fillWidth: true
                Layout.preferredWidth: 4
                Layout.minimumWidth: 0
                Layout.alignment: Qt.AlignTop
                spacing: 2
                LabelText { text: Ui.t("Топ артистов", "Top artists"); size: 16; font.weight: Font.Bold; Layout.bottomMargin: 4 }
                Repeater {
                    model: root.stats.artists
                    delegate: ColumnLayout {
                        id: artist
                        required property var modelData
                        Layout.fillWidth: true
                        Layout.preferredHeight: 46
                        spacing: 4
                        RowLayout {
                            Layout.fillWidth: true
                            LabelText { Layout.fillWidth: true; text: artist.modelData.artist; font.weight: Font.DemiBold }
                            LabelText { text: "×" + artist.modelData.plays; color: Ui.bright }
                        }
                        Rectangle {
                            Layout.fillWidth: true
                            implicitHeight: 4
                            radius: 2
                            color: Ui.fill
                            Rectangle {
                                width: parent.width * artist.modelData.plays / Math.max(1, root.stats.artists[0]?.plays || 0)
                                height: parent.height
                                radius: 2
                                color: Ui.tint(Ui.accent, Ui.ink, 0.32)
                            }
                        }
                    }
                }
            }
        }
    }
}
