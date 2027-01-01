pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Layouts
import QtQuick.Controls
import SeWer

Rectangle {
    id: root
    objectName: "lyricsPane"
    Component.onCompleted: Ui.lyricPane = root
    readonly property Item port: Ui.lyricsStage?.pane === root ? Ui.lyricsStage.wordTarget : null
    readonly property bool full: !!port
    onFullChanged: {
        if (full) {
            menuOpen = false
            returnWave.stop()
        } else if (!Ui.reduced && !Player.background) {
            returnWave.restart()
        }
    }
    property real homeReveal: 1
    NumberAnimation {
        id: returnWave
        target: root; property: "homeReveal"
        from: 0; to: 1; duration: 340
        easing.type: Easing.OutQuad
    }
    property bool inlineMode: false
    color: "transparent"
    GlassSurface { anchors.fill: parent; inset: true; visible: !parent.full && !parent.inlineMode; z: -1 }
    radius: Ui.radius
    property DockMotion dockMotion
    property bool dockLeft: false
    property real arrival: 1
    property real departure: 0
    readonly property real wave: port?.reveal ?? (returnWave.running ? homeReveal : arrival)
    readonly property bool floating: !!dockMotion && !Ui.classic
    // Keep the meter live across the frame in which delegates exchange focus.
    readonly property bool bassActive: Ui.visual.audible && lines.visible && lines.markers &&
        (handle.visible || lines.guideIndex >= 0)
    property real bassPulse: 0
    onBassActiveChanged: if (!bassActive) {
        thump.stop()
        bassPulse = 0
    }
    Connections {
        target: Player
        enabled: root.bassActive
        function onBassHit(strength: real) {
            attack.to = Math.max(root.bassPulse, Math.min(1, strength))
            thump.restart()
        }
    }
    SequentialAnimation {
        id: thump
        NumberAnimation {
            id: attack
            target: root; property: "bassPulse"
            duration: 54; easing.type: Easing.OutQuad
        }
        NumberAnimation {
            target: root; property: "bassPulse"
            to: 0; duration: 290; easing.type: Easing.OutCubic
        }
    }
    readonly property real gripEdge: floating ? handle.y + handle.height : 0
    property bool menuOpen: false
    readonly property bool editing: query.visible
    property real reveal: !floating || menuOpen ? 1 : 0
    Behavior on reveal {
        NumberAnimation { duration: Ui.reduced ? 0 : root.menuOpen ? 260 : 200; easing.type: Easing.OutCubic }
    }
    function toggleMenu() {
        menuOpen = !menuOpen
        if (menuOpen) dismiss.restart()
    }
    function editSearch() { query.open() }
    Timer {
        id: dismiss
        interval: 3200
        onTriggered: if (!overMenu.hovered && !query.visible) root.menuOpen = false
    }
    PanelGrip {
        id: handle
        objectName: "lyricsGrip"
        visible: root.floating
        starAway: spark.away
        bassPulse: root.bassPulse
        width: parent.width
        z: 3
        motion: root.dockMotion
        allowBottom: false
        Accessible.name: Ui.t("Меню и перемещение текста", "Lyrics menu and placement")
        onTapped: root.toggleMenu()
        onDragStarted: root.menuOpen = false
        Keys.onSpacePressed: root.toggleMenu()
        Keys.onReturnPressed: root.toggleMenu()
    }
    PopupSurface {
        z: 1
        visible: root.floating && root.reveal > 0
        width: parent.width
        height: (header.height + 32) * root.reveal
        radius: root.radius
        opacity: root.reveal
        MouseArea { anchors.fill: parent }
        HoverHandler {
            id: overMenu
            onHoveredChanged: if (!hovered && root.menuOpen) dismiss.restart()
        }
    }
    ColumnLayout {
        id: header
        objectName: "lyricsMenu"
        z: 2
        x: 13
        width: parent.width - 26
        y: root.floating ? handle.height - 14 * (1 - root.reveal) : 13
        visible: !root.full && root.reveal > 0
        enabled: !root.full && (!root.floating || root.menuOpen)
        opacity: root.reveal * root.reveal
        scale: 0.94 + 0.06 * root.reveal
        transformOrigin: Item.Top
        RowLayout {
            Layout.fillWidth: true
            LabelText { text: root.full ? Ui.title : Ui.lyrics; size: 16; Layout.fillWidth: true }
            Action {
                objectName: "editLyrics"
                symbol: "edit"
                extent: 28
                iconSize: 16
                enabled: Ui.hasTrack
                selected: Player.lyricsQuery.manual
                label: Ui.t("Изменить запрос", "Edit search")
                onClicked: query.open()
            }
            Action { symbol: "lyrics/refresh"; iconSize: 17; extent: 28; label: Ui.t("Обновить","Refresh"); onClicked: Player.requestLyrics(true, true) }
            Action {
                symbol: root.full ? "lyrics/fullscreen-back" : "lyrics/fullscreen"
                extent: 28
                iconSize: 17
                label: root.full ? Ui.t("Свернуть","Collapse") : Ui.t("Развернуть","Expand")
                onClicked: { Ui.page = "player"; Ui.fullText = !Ui.fullText }
            }
            Action {
                visible: !root.full
                symbol: "party/close"; extent: 28; iconSize: 18; label: Ui.close
                onClicked: Ui.closePanel("lyrics")
            }
        }
        RowLayout {
            Layout.fillWidth: true
            visible: Player.lyricSources.length > 0
            spacing: 4
            Repeater {
                model: Player.lyricSources
                delegate: Action {
                    id: source
                    required property var modelData
                    readonly property string name: modelData.id === "lrclib" ? "LRCLIB" : "Genius"
                    readonly property string caption: {
                        if (modelData.state === "searching") return Ui.t("Ищу…", "Searching…")
                        if (modelData.state === "error") return Ui.t("Ошибка", "Error")
                        if (modelData.state === "miss") return Ui.t("Не найден", "No match")
                        if (modelData.state === "aligning") return Ui.t("Синхронизация…", "Syncing…")
                        if (modelData.state === "waiting") return Ui.t("Жду аудио", "Waiting for audio")
                        if (modelData.state.startsWith("sync_")) return Ui.syncError(modelData.state) + " ↻"
                        if (modelData.partial) return Ui.t("Частично", "Partial sync")
                        if (modelData.synced) return Ui.t("По времени", "Synced")
                        if (modelData.state === "cached" && modelData.active) return Ui.t("Из кэша", "Cached")
                        return Ui.t("Текст", "Plain")
                    }
                    Layout.fillWidth: true
                    Layout.preferredWidth: 1
                    Layout.minimumWidth: 0
                    extent: 42
                    selected: modelData.active
                    flatStyle: true
                    enabled: modelData.available
                    opacity: enabled ? 1 : 0.7
                    label: name + " · " + caption
                    onClicked: Player.pickLyrics(modelData.id)
                    contentItem: Column {
                        scale: source.labelScale
                        topPadding: 5
                        spacing: 1
                        LabelText {
                            width: parent.width
                            text: source.name
                            size: 12
                            color: source.paint
                            horizontalAlignment: Text.AlignHCenter
                        }
                        LabelText {
                            width: parent.width
                            text: source.caption
                            size: 10
                            color: Ui.muted
                            horizontalAlignment: Text.AlignHCenter
                        }
                    }
                }
            }
        }
    }
    Item {
        id: home
        anchors.fill: parent
        anchors.margins: root.floating ? 5 : 13
        anchors.topMargin: root.floating ? handle.height + 2 : header.height + 18
    }
    Item {
        id: body
        parent: root.port ?? home
        anchors.fill: parent
        ListView {
            id: lines
            objectName: "lyricLines"
            ScrollBar.vertical: LiquidScrollBar {
                id: lyricScroll
                view: lines
                policy: ScrollBar.AlwaysOff
                intensity: 0.7
                wheelStep: 3 * Ui.prefs.lyricsSize + lines.spacing * 2
                smoothWheel: !Ui.prefs.lyricsFollow
            }
            anchors.fill: parent
            boundsBehavior: Flickable.StopAtBounds
            clip: true
            readonly property bool centered: Ui.prefs.lyricsCentered || (root.inlineMode && !root.full)
            readonly property bool timed: !!model && model.some(row => row.time >= 0)
            readonly property int foundRow: root.port?.foundRow ?? -1
            readonly property bool follow: Ui.prefs.lyricsFollow && timed && foundRow < 0
            onFoundRowChanged: Qt.callLater(alignLyrics)
            readonly property bool expressive: timed && !Ui.reduced && Ui.prefs.lyricsEffect !== "plain"
            readonly property bool markers: expressive && !centered && (root.floating || width >= 196)
            // A word timestamp can follow the line timestamp. Hold the previous
            // cue during that gap, but never anticipate the first vocal.
            property int guideIndex: -1
            function syncCue() {
                const index = Player.currentLine
                if (index < 0 || Player.wordEnd > 0) guideIndex = index
                else if (index !== guideIndex + 1) guideIndex = -1
            }
            Component.onCompleted: syncCue()
            Connections {
                target: Player
                function onWordChanged() { lines.syncCue() }
            }
            // Timestamps already use source time. Only animation durations
            // need scaling, and listening rooms play at normal speed.
            readonly property real tempo: Player.room.active ? 1 : Math.max(0.75, Math.min(1.25, Ui.prefs.speed ?? 1))
            function beat(ms: real): int { return Math.round(ms / tempo) }
            property bool shaderFailed: false
            readonly property bool gpu: expressive && !shaderFailed &&
                GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
            readonly property int homePixels: Math.round(Ui.prefs.lyricsSize * Ui.scale)
            readonly property real typeScale: root.port ? Math.max(1.13, Math.min(1.85, root.port.width / 338)) : 1
            readonly property int pixels: Math.round(Ui.prefs.lyricsSize * Ui.scale * typeScale)
            readonly property bool stageFollow: root.full && follow && followedIndex >= 0
            bottomMargin: stageFollow ? Math.max(0, height - focalY - pixels) : 0
            readonly property real focalY: root.port ? root.port.cueY :
                Math.max(0, Math.min(height * 0.41, height - homePixels * 2))
            readonly property int targetRow: Math.max(0, guideIndex)
            // Leave room for the next cue in fast verses.
            readonly property int transitionMs: {
                const here = model?.[targetRow]
                const next = model?.[targetRow + 1]
                const gap = next && here ? next.time - here.time : 0
                return beat(gap > 0 ? Math.max(100, Math.min(530, gap * 0.72)) : 530)
            }
            property real focusRow: targetRow
            Behavior on focusRow {
                enabled: lines.expressive && Math.abs(lines.focusRow - lines.targetRow) < 3
                NumberAnimation {
                    duration: lines.transitionMs
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: [0.32, 0, 0.24, 1, 1, 1]
                }
            }
            readonly property real homeSpacing: root.floating ? Math.round(homePixels * 0.5) :
                expressive ? Math.round(homePixels * 0.74) : 12
            spacing: root.full ? Math.round(pixels * 0.78) : homeSpacing
            model: Player.lines
            reuseItems: true
            // One owner for contentY. A changing highlight range would snap
            // the viewport when the next lyric wraps onto a different row count.
            currentIndex: -1
            cacheBuffer: Player.background ? 0 : Math.round(Math.max(0, height) * (root.full ? 0.25 : 0.5))
            readonly property int followedIndex: follow ? guideIndex : -1
            property bool resetPending: true
            onModelChanged: {
                guideIndex = -1
                resetPending = true
                Qt.callLater(alignLyrics)
            }
            onFollowedIndexChanged: Qt.callLater(alignLyrics)
            property bool relayout: false
            function scheduleLayout() {
                relayout = true
                Qt.callLater(alignLyrics)
            }
            onPixelsChanged: scheduleLayout()
            onHeightChanged: scheduleLayout()
            onWidthChanged: scheduleLayout()
            onStageFollowChanged: scheduleLayout()
            onFocalYChanged: if (stageFollow) scheduleLayout()
            onMovementStarted: scroll.stop()
            function alignLyrics() {
                scroll.stop()
                const resized = relayout
                relayout = false
                const reset = resetPending
                resetPending = false
                if (reset) {
                    spark.resetLaunch()
                    Qt.callLater(spark.launchIfReady)
                }
                if (foundRow >= 0 && foundRow < count) {
                    cancelFlick()
                    forceLayout()
                    positionViewAtIndex(foundRow, ListView.Center)
                    return
                }
                if (!count || (!reset && (!follow || moving))) return
                if (resized) forceLayout()
                if (followedIndex < 0) {
                    positionViewAtBeginning()
                    return
                }
                let row = itemAtIndex(followedIndex)
                let jumpToCue = false
                if (!row || Math.abs(row.y - contentY - focalY) > height) {
                    positionViewAtIndex(followedIndex, stageFollow ? ListView.Beginning : ListView.Center)
                    row = itemAtIndex(followedIndex)
                    if (!row) return
                    jumpToCue = true
                }
                const last = itemAtIndex(count - 1)
                const bottom = last ? last.y + last.height : originY + contentHeight
                // Keep the first cue flush with the top and leave room below
                // the last one so it can reach the same reading position.
                const goal = Math.max(originY, Math.min(row.y - focalY, bottom + bottomMargin - height))
                if (resized || reset || jumpToCue || Ui.reduced || Math.abs(goal - contentY) < 1) {
                    contentY = goal
                    return
                }
                scroll.to = goal
                scroll.start()
            }
            NumberAnimation {
                id: scroll
                target: lines
                property: "contentY"
                duration: lines.expressive ? lines.transitionMs : lines.beat(320)
                easing.type: Easing.BezierSpline
                easing.bezierCurve: [0.32, 0, 0.24, 1, 1, 1]
            }

            // Travel in content coordinates so scrolling moves the star and
            // the lyrics together, even during a flight between wrapped rows.
            Item {
                id: spark
                parent: lines.contentItem
                z: 2
                property Item row: null
                property real originY: 0
                property real travel: 1
                property real breath: 0
                property real drift: 0
                property real turn: 0
                property bool away: false
                readonly property bool linked: root.floating && lines.markers && lines.guideIndex >= 0
                onLinkedChanged: Qt.callLater(launchIfReady)
                function resetLaunch() {
                    jump.stop()
                    flight.stop()
                    spin.stop()
                    travel = 1
                    away = false
                }
                // Reopening, seeking into a verse or recycling a row should
                // place the marker directly, without replaying its entrance.
                function atOnset(): bool {
                    if (!Player.playing || Player.background || !lines.visible || lines.foundRow >= 0)
                        return false
                    const word = Player.lyricWord
                    const elapsed = Player.lyricPosition + Ui.prefs.lyricOffset - word.start
                    return word.from === 0 && elapsed >= 0 && elapsed <= 120 * lines.tempo
                }
                function launchIfReady() {
                    if (!linked) {
                        if (away || lines.guideIndex < 0 || !lines.markers) resetLaunch()
                        return
                    }
                    if (away || !row || !row.activeLine || row.pooled || !row.marker) return
                    away = true
                    if (!root.full && atOnset() && destination >= lines.contentY && destination <= lines.contentY + lines.height)
                        jump.restart()
                }
                readonly property real arc: Math.sin(Math.PI * travel)
                readonly property real destination: row ? row.y + row.markerY : 0
                visible: (!root.floating || away) && !!row && row.marker && row.activeLine && !row.pooled &&
                         y >= lines.contentY - 12 && y <= lines.contentY + lines.height + 12
                opacity: row ? row.edge * row.reveal : 0
                x: (root.full ? 12 : 10) + (row ? row.slideX : 0) - 2.5 * arc
                y: originY * (1 - travel) + destination * travel

                function moveTo(next) {
                    Qt.callLater(launchIfReady)
                    if (next === row) return
                    const adjacent = row && !row.pooled && Math.abs(next.index - row.index) === 1
                    const start = y
                    flight.stop()
                    const direction = row && next.index < row.index ? -1 : 1
                    row = next
                    if (adjacent && next.marker && atOnset() && !jump.running && (!root.floating || away) &&
                            Math.abs(destination - start) < lines.height) {
                        originY = start
                        travel = 0
                        flight.start()
                        // Keep the current angle if a fast vocal interrupts a turn.
                        spin.stop()
                        turn %= 360
                        spin.to = turn + direction * 180
                        spin.start()
                    } else {
                        travel = 1
                    }
                }
                FrameAnimation {
                    running: spark.visible && !Player.background && Player.playing && !Ui.reduced
                    onTriggered: spark.drift = (spark.drift + Math.min(frameTime, 0.05) * 22.5 * lines.tempo) % 360
                }
                NumberAnimation {
                    id: spin
                    target: spark
                    property: "turn"
                    duration: lines.transitionMs
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: [0.34, 0, 0.28, 1, 1, 1]
                }
                NumberAnimation {
                    id: flight
                    target: spark
                    property: "travel"
                    to: 1
                    duration: lines.transitionMs
                    easing.type: Easing.BezierSpline
                    easing.bezierCurve: [0.32, 0, 0.24, 1, 1, 1]
                }
                SequentialAnimation on breath {
                    running: spark.visible && !Player.background && Player.playing && !Ui.reduced
                    loops: Animation.Infinite
                    NumberAnimation { to: 1; duration: lines.beat(1050); easing.type: Easing.InOutSine }
                    NumberAnimation { to: 0; duration: lines.beat(1050); easing.type: Easing.InOutSine }
                }
                NumberAnimation {
                    id: jump
                    target: courier
                    property: "progress"
                    from: 0
                    to: 1
                    duration: Math.min(lines.beat(510), lines.transitionMs)
                }
                // Leave the clipped list only for the opening hop. The landing
                // point follows the actual first baseline through auto-scroll.
                Item {
                    id: courier
                    parent: jump.running ? root : spark
                    z: jump.running ? 4 : 0
                    property real progress: 1
                    readonly property real t: Math.min(1, progress / 0.78)
                    readonly property real ease: t * t * (3 - 2 * t)
                    readonly property real arc: Math.sin(Math.PI * t)
                    readonly property real bounce: Math.sin(Math.PI * Math.max(0, progress - 0.78) / 0.22)
                    readonly property real startY: handle.y + handle.height / 2
                    readonly property real endY: home.y + lines.y + spark.y - lines.contentY
                    x: jump.running ? (1 - ease) * handle.width / 2 +
                        ease * (home.x + lines.x + spark.x) + 7 * arc * (1 - t) : 0
                    y: jump.running ? startY + (endY - startY) * t * t -
                        Math.min(36, 7 + Math.max(0, endY - startY) * 0.12) * arc - 4 * bounce : 0
                    visible: !jump.running || spark.away
                    opacity: jump.running ? 0.68 + 0.32 * Math.min(1, t * 5) : 1
                    ThemeBackdrop {
                        anchors.centerIn: parent
                        width: 60
                        height: width
                        mode: "halo"
                        startColor: "transparent"
                        accent: Ui.tint(Ui.accent, "#ffffff", 0.32)
                        scale: 0.53 + 0.39 * root.bassPulse + 0.33 * spark.arc + (jump.running ? 0.45 * courier.arc : 0)
                        opacity: Math.min(1, 0.28 + 0.64 * root.bassPulse + 0.34 * spark.arc +
                            (jump.running ? 0.6 * courier.arc + 0.36 * courier.bounce : 0))
                    }
                    BrandStar {
                        anchors.centerIn: parent
                        rotation: jump.running ? (22.5 - 360) * (1 - courier.ease) +
                            (spark.drift + spark.turn) * courier.ease : spark.drift + spark.turn
                        scale: (root.full ? 0.4 : 0.33) + 0.02 * spark.breath + 0.07 * spark.arc + 0.115 * root.bassPulse +
                            (jump.running ? 0.07 * (1 - courier.t) + 0.17 * courier.arc + 0.055 * courier.bounce : 0)
                    }
                }
            }
            delegate: Item {
                id: lyricLine
                required property var modelData
                required property int index
                readonly property bool activeLine: index >= 0 && index === lines.guideIndex
                readonly property bool found: index >= 0 && index === lines.foundRow
                readonly property bool synced: modelData.time >= 0
                readonly property bool styled: synced && lines.expressive
                readonly property bool byWord: activeLine && index === Player.currentLine &&
                    Ui.prefs.lyricsSync === "word" && !Ui.reduced && synced
                readonly property bool marker: synced && lines.markers
                readonly property int inset: root.full ? (marker ? 29 : 4) : root.floating ? (marker ? 23 : 4) : marker ? 24 : styled ? 9 : 0
                readonly property int pixels: modelData.section ? Math.round(14 * Ui.scale * lines.typeScale) : lines.pixels
                width: lines.width
                height: content.height
                readonly property real paddingEnd: root.floating ? 4 : styled ? 9 : 0
                property bool ready: false
                property bool pooled: false
                ListView.onPooled: pooled = true
                ListView.onReused: {
                    pooled = false
                    if (activeLine) spark.moveTo(lyricLine)
                }
                Component.onCompleted: {
                    ready = true
                    if (activeLine) spark.moveTo(lyricLine)
                }
                onActiveLineChanged: if (ready && activeLine && !pooled) spark.moveTo(lyricLine)
                readonly property bool running: !pooled && styled && visible
                readonly property real distance: Math.abs(index - lines.focusRow)
                property real browsing: lines.dragging || lines.flicking || lyricScroll.held || !lines.follow ? 1 : 0
                Behavior on browsing {
                    enabled: lyricLine.running
                    NumberAnimation { duration: 230; easing.type: Easing.OutCubic }
                }
                readonly property real softness: !styled || root.full ? 0 : (1 - Math.max(hoverAmount, browsing)) *
                    Math.min(1.25, Math.max(0, distance - 1.35) * 0.38) * Math.min(1.25, pixels / 22)
                property real emphasis: activeLine ? 1 : 0
                Behavior on emphasis {
                    enabled: lyricLine.running
                    NumberAnimation {
                        duration: Math.round(lines.transitionMs * (lyricLine.activeLine ? 0.58 : 0.94))
                        easing.type: Easing.BezierSpline
                        easing.bezierCurve: [0.26, 0, 0.32, 1, 1, 1]
                    }
                }
                readonly property real pulse: activeLine ? Math.sin(Math.PI * emphasis) : 0
                property real hoverAmount: hover.hovered && synced ? 1 : 0
                Behavior on hoverAmount {
                    enabled: lyricLine.running
                    NumberAnimation { duration: 180; easing.type: Easing.OutCubic }
                }
                // Keep the next line easy to pick up, with a gentler falloff below it.
                readonly property real preview: Math.max(0, 1 - Math.abs(index - lines.focusRow - 1))
                readonly property real idle: browsing * 0.78 + (1 - browsing) *
                    (Math.max(root.full ? 0.36 : 0.39, 0.66 - distance * 0.085) + 0.14 * preview)
                readonly property real clarity: found || !synced ? 1 : !styled ? (activeLine ? 1 : 0.72) :
                    Math.max(hoverAmount * 0.94, idle + (1 - idle) * emphasis)
                readonly property real edge: lines.stageFollow && lines.height > height * 2 ?
                    Math.max(0, Math.min(1,
                        activeLine || index === 0 ? 1 : (y + height - lines.contentY) / (height + lines.pixels),
                        (lines.contentY + lines.height - y) / (height + lines.height * 0.085))) :
                    !styled || !lines.follow || lines.height < height * 2 ? 1 :
                    Math.max(0.18, Math.min(1,
                        index === 0 ? 1 : (y + height - lines.contentY) / (height + lines.height * 0.065),
                        index === lines.count - 1 ? 1 : (lines.contentY + lines.height - y) / (height + lines.height * 0.065)))
                readonly property real depth: root.wave < 1 || root.departure > 0 ?
                    Math.max(0, Math.min(1, (y - lines.contentY) / Math.max(1, lines.height))) : 0
                readonly property real phase: Ui.reduced ? 1 : root.full || returnWave.running ?
                    Math.max(0, Math.min(1, (root.wave - depth * 0.6) / 0.4)) :
                    Math.max(0, Math.min(1,
                    root.departure > 0 ? 1 - (root.departure - (1 - depth) * 0.15) / 0.28
                                        : (root.wave - 0.29 - depth * 0.28) / 0.43))
                readonly property real reveal: root.full || returnWave.running ? phase * phase * (3 - 2 * phase) : Math.min(1, phase * 2.4)
                opacity: clarity * edge * reveal
                readonly property real lag: styled && lines.follow && Math.abs(lines.targetRow - lines.focusRow) <= 1 ?
                    Math.sin(Math.PI * (lines.targetRow - lines.focusRow)) * Math.min(1, distance / 4) * pixels * 0.24 : 0
                readonly property real slideX: root.full || returnWave.running ? 0 :
                    (root.dockLeft ? -1 : 1) * (root.departure > 0 ? -16 : 16) * Math.pow(1 - phase, 3)
                readonly property real slideY: lyricScroll.displacement(y + height / 2) + lag +
                    (root.full || returnWave.running ? -9 * (1 - reveal) :
                     21 * Math.pow(1 - phase, 3) - 5 * Math.pow(Math.sin(Math.PI * phase), 2))
                readonly property real markerY: slideY + content.y + pixels * 0.63
                transform: Translate { x: lyricLine.slideX; y: lyricLine.slideY }
                Rectangle {
                    visible: lyricLine.found
                    objectName: visible ? "lyricFoundRow" : ""
                    width: parent.width
                    y: lyricLine.index === 0 ? 0 : -4
                    height: parent.height - y + (lyricLine.index === lines.count - 1 ? 0 : 4)
                    radius: Math.min(10, Ui.radius)
                    color: Ui.alpha(Ui.bright, 0.17)
                    border.color: Ui.alpha(Ui.bright, 0.39)
                }
                Loader {
                    id: content
                    x: lyricLine.inset
                    width: Math.max(1, lyricLine.width - x - lyricLine.paddingEnd)
                    transform: Scale {
                        origin.x: lines.centered ? (lyricLine.width - content.x - lyricLine.paddingEnd) / 2 : 0
                        origin.y: lyricLine.height / 2
                        xScale: !lyricLine.styled ? 1 : 1 - (1 - lyricLine.emphasis) *
                            ((root.full ? 0.072 : 0.047) - 0.016 * lyricLine.preview - 0.022 * lyricLine.hoverAmount)
                        yScale: xScale
                    }
                    y: !lyricLine.styled ? 0 : -lyricLine.pixels * (0.055 * lyricLine.pulse +
                        (Ui.prefs.lyricsEffect === "lift" ? 0.14 * lyricLine.emphasis : 0))
                    sourceComponent: lines.gpu && lyricLine.synced ? luminous : simple
                }
                Component {
                    id: luminous
                    LyricInk {
                        lyric: lyricLine.modelData.text
                        tempo: lines.tempo
                        pixels: lyricLine.pixels
                        centered: lines.centered
                        current: lyricLine.activeLine && !lyricLine.pooled
                        wordMode: lyricLine.byWord
                        intensity: lyricLine.emphasis
                        softness: lyricLine.softness
                        arrival: lyricLine.pulse
                        onUnavailable: Qt.callLater(function() { lines.shaderFailed = true })
                    }
                }
                Component {
                    id: simple
                    LabelText {
                        function escapeText(value: string): string {
                            return value.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;")
                        }
                        textFormat: lyricLine.byWord ? Text.StyledText : Text.PlainText
                        text: {
                            const value = lyricLine.modelData.text
                            if (!lyricLine.byWord) return value
                            const n = Player.wordEnd
                            return escapeText(value.substring(0,n)) + "<font color='" + Ui.muted.toString() +
                                   "'>" + escapeText(value.substring(n)) + "</font>"
                        }
                        font.pixelSize: lyricLine.pixels
                        font.weight: lyricLine.synced ? Font.Bold : Font.Normal
                        elide: Text.ElideNone
                        wrapMode: Text.Wrap
                        horizontalAlignment: lines.centered ? Text.AlignHCenter : Text.AlignLeft
                        color: lyricLine.activeLine ? Ui.bright : lyricLine.synced ? Ui.muted : Ui.ink
                    }
                }
                HoverHandler {
                    id: hover
                    enabled: lyricLine.synced && !Player.room.guest
                    cursorShape: Qt.PointingHandCursor
                }
                TapHandler {
                    enabled: lyricLine.synced && !Player.room.guest
                    onTapped: Player.seek(Math.max(0, lyricLine.modelData.time - Ui.prefs.lyricOffset))
                }
            }
            LabelText {
                anchors.centerIn: parent
                width: parent.width - 18
                horizontalAlignment: Text.AlignHCenter
                wrapMode: Text.Wrap
                visible: lines.count === 0
                text: Player.lyricsState === "loading" ? Ui.t("Ищу текст…","Looking up lyrics…") :
                      Player.lyricsState === "network" ? Ui.t("Ошибка сети","Network error") :
                      Ui.hasTrack ? Ui.t("Текст не найден","Lyrics not found") : Ui.t("Выбери трек","Choose a track")
                color: Ui.muted
            }
        }
    }
    Popup {
        id: query
        objectName: "lyricsEditor"
        parent: Overlay.overlay
        anchors.centerIn: parent
        modal: true
        width: Math.min(382, parent ? parent.width - 32 : 382)
        padding: 18
        background: PopupSurface { radius: 16 }
        onClosed: if (root.menuOpen) dismiss.restart()
        onOpened: {
            artist.text = Player.lyricsQuery.artist
            title.text = Player.lyricsQuery.title
            title.forceActiveFocus()
            title.selectAll()
        }
        Connections {
            target: Player
            function onLyricQueryChanged() { if (query.visible) query.close() }
        }
        contentItem: ColumnLayout {
            spacing: 10
            LabelText { text: Ui.t("Поиск текста", "Find lyrics"); size: 17 }
            SearchField {
                id: artist
                onClearRequested: artist.clear()
                Layout.fillWidth: true
                placeholderText: Ui.t("Исполнитель", "Artist")
                maximumLength: 240
                onAccepted: title.forceActiveFocus()
            }
            SearchField {
                id: title
                onClearRequested: title.clear()
                Layout.fillWidth: true
                placeholderText: Ui.t("Название трека", "Track title")
                maximumLength: 240
                onAccepted: if (find.enabled) find.clicked()
            }
            LabelText {
                Layout.fillWidth: true
                color: Ui.muted
                wrapMode: Text.Wrap
                text: Ui.prefs.lyricsOnline ?
                    Ui.t("Плеер запомнит запрос для этой песни.", "The player will remember this search for this song.") :
                    Ui.t("Интернет-поиск выключен. Доступны сохранённые тексты.", "Online search is off. Only saved lyrics are available.")
            }
            RowLayout {
                Layout.fillWidth: true
                Action {
                    visible: Player.lyricsQuery.manual
                    text: Ui.t("Сбросить", "Reset")
                    onClicked: Player.setLyricsQuery("", "")
                }
                Item { Layout.fillWidth: true }
                Action { text: Ui.t("Отмена", "Cancel"); onClicked: query.close() }
                Action {
                    id: find
                    primary: true
                    text: Ui.t("Найти", "Search")
                    enabled: !!title.text.trim()
                    onClicked: Player.setLyricsQuery(artist.text, title.text)
                }
            }
        }
    }
}
