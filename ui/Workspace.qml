import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import SeWer

Rectangle {
    id: root
    readonly property bool shortcutsBlocked: Player.victory.active || overlays.dialogOpen || !!Ui.lyricPane?.editing || Ui.visual.staging || Ui.visual.choosing
    required property Window shell
    required property int material
    TapHandler {
        gesturePolicy: TapHandler.DragThreshold
        onTapped: point => {
            const field = root.shell.activeFocusItem
            if (!(field instanceof SearchField)) return
            const p = field.mapFromItem(root, point.position.x, point.position.y)
            if (!field.contains(p)) root.forceActiveFocus()
        }
    }
    readonly property bool lyricsShown: Ui.externalOpen("lyrics") || (Ui.page === "player" && (Ui.showLyrics || Ui.fullText))
    readonly property bool returning: !!Ui.transfer?.back || retreat.running
    readonly property bool inStudio: Ui.displayedPage === "player" || returning || (Ui.page === "player" && !!Ui.transfer)
    readonly property real returnProgress: retreat.running ? retreat.phase :
        returning && flight.item ? flight.item.progress : 0
    readonly property string held: Ui.panelName || (Ui.collapsed?.panel ?? "")
    readonly property string underlay: held === "lyrics" || held === "effects" ? Ui.returnPanel : held
    readonly property bool tracksBeside: !!underlay && !(Ui.bottomDock && !Ui.classic && underlay === "tracks")
    // Keep both panes mounted during the wave. Reversing midway scrubs the
    // same boundary in reverse, without recreating the library or losing scroll.
    Item {
        id: curtain
        readonly property string desired: root.held === "effects" || root.held === "lyrics" ? root.held : "tracks"
        property string front: ""
        property string back: "tracks"
        property real progress: 0
        property bool failed: false
        property bool ready: false
        readonly property real grip: Ui.classic ? 0 : (lyricLayer.item?.gripEdge ?? 22)
        Component.onCompleted: {
            ready = true
            change()
        }
        onDesiredChanged: if (ready) change()
        function change() {
            sweep.stop()
            if ((desired !== front && desired !== back) ||
                    (progress === 1 && desired === back && desired !== "tracks")) {
                const current = progress > 0.5 ? front : back
                if (desired === "tracks") {
                    front = current
                    back = desired
                    progress = 1
                } else {
                    back = current
                    front = desired
                    progress = 0
                }
            }
            const goal = desired === front ? 1 : 0
            if (Ui.reduced || progress === goal) {
                progress = goal
                return
            }
            sweep.to = goal
            sweep.duration = Math.round((goal ? 630 : 460) * Math.abs(goal - progress))
            sweep.start()
        }
        NumberAnimation {
            id: sweep
            target: curtain
            property: "progress"
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [0.24, 0.08, 0.28, 1, 1, 1]
        }
        Connections {
            target: Ui
            function onReducedChanged() { if (Ui.reduced) curtain.change() }
        }
    }
    readonly property real sideAmount: tracksBeside ? 1 :
        curtain.back === "tracks" ? curtain.progress : curtain.front === "tracks" ? 1 - curtain.progress : 1
    readonly property bool hasSidebar: inStudio && sideAmount > 0
    readonly property bool hasRoom: inStudio && (Ui.roomOpen || !!Ui.collapsed?.room)
    property real aperture: Ui.folded ? 0 : 1
    Behavior on aperture {
        enabled: !Ui.reduced && root.inStudio && (root.hasSidebar || root.hasRoom)
        NumberAnimation {
            duration: Ui.folded ? 340 : 390
            easing.type: Easing.BezierSpline
            easing.bezierCurve: Ui.folded ? [0.42, 0, 0.26, 1, 1, 1] : [0.19, 0.8, 0.24, 1, 1, 1]
        }
    }
    readonly property bool dual: hasRoom && hasSidebar
    // Reserve room for the player before sizing either dock, including both gaps.
    readonly property real dockLimit: Math.max(180, dual
        ? Math.floor((workspace.width - 340 - 2 * workspace.spacing) / 2)
        : workspace.width - 387 - workspace.spacing)
    readonly property real sideWidth: Math.min(dockLimit, Math.max(210, Ui.prefs.sideWidth))
    readonly property real roomWidth: Math.min(dockLimit, Math.max(210, Ui.prefs.sideWidth))
    readonly property bool leftSide: Ui.prefs.playerLibrarySide === "left" || Ui.classic
    property bool tucked: false
    // The full-screen layer already fades the bar. Keep the underlying
    // player geometry stable while it lends its artwork to that layer.
    readonly property bool showBar: !Ui.prefs.autoHideTopbar || !tucked || top.activeFocus
    property real reveal: showBar ? 1 : 0
    Behavior on reveal { NumberAnimation { duration: Ui.reduced ? 0 : 360; easing.type: Easing.InOutCubic } }
    color: "transparent"
    radius: Ui.radius
    Loader {
        anchors.fill: parent
        active: Ui.clearGlass
        sourceComponent: GlassSurface {}
    }
    ThemeBackdrop {
        visible: !Ui.clearGlass
        anchors.fill: parent
        mode: root.material > 1 ? "default" : Ui.prefs.theme.bgMode
        startColor: Ui.windowColor(root.material)
        endColor: Ui.prefs.theme.bgColor2
        accent: Ui.accent
        glowStrength: (Ui.prefs.theme.bgGlow ?? 100) / 100
        Rectangle {
            anchors.fill: parent
            visible: !Ui.translucentSettings
            color: Ui.alpha("#000000", (Ui.prefs.theme.bgShade ?? 0) / 100)
            radius: Ui.radius
        }
        angle: Ui.prefs.theme.bgAngle
        radius: Ui.radius
    }
    onLyricsShownChanged: Player.requestLyrics(lyricsShown)
    onShowBarChanged: if (showBar) hideTimer.restart()
    Component.onCompleted: hideTimer.start()
    Timer {
        id: hideTimer
        interval: 800
        onTriggered: if (!lyricsStage.active && !hover.hovered && !top.activeFocus) root.tucked = true
    }
    Item {
        anchors.top: parent.top
        opacity: Math.max(0, 1 - lyricsStage.progress * 3)
        visible: opacity > 0
        enabled: !lyricsStage.active
        width: parent.width
        height: root.showBar ? 64 : 10
        z: 2
        HoverHandler {
            id: hover
            onHoveredChanged: {
                if (hovered) { root.tucked = false; hideTimer.stop() }
                else hideTimer.restart()
            }
        }
        Rectangle {
            visible: !Ui.fullText && opacity > 0
            opacity: Math.max(0, 1 - 3 * root.reveal)
            scale: 0.65 + 0.35 * opacity
            color: Ui.alpha(Ui.ink, 0.34)
            width: 36; height: 3; radius: 2
            y: 3
            anchors.horizontalCenter: parent.horizontalCenter
        }
        TopBar {
            id: top
            objectName: "topBar"
            anchors.horizontalCenter: parent.horizontalCenter
            width: parent.width - 24
            shell: root.shell
            reveal: root.reveal
            y: 12 - (1 - root.reveal) * 55 + 5 * Math.pow(Math.sin(Math.PI * root.reveal), 2)
            opacity: root.reveal
            enabled: root.reveal > 0.7
        }
    }

    // Keep the departing page visible until the player's wave covers it.
    Loader {
        id: pages
        anchors.fill: workspace
        enabled: !!route
        opacity: root.returning ? Math.max(0, Math.min(1, (root.returnProgress - 0.19) * 2.6)) :
                 root.inStudio ? Math.max(0, 1 - workspace.arrival * 2.5) : 1
        scale: root.returning ? 1 : 0.96 + 0.04 * opacity
        readonly property Component route: Ui.displayedPage === "settings" ? settings :
            Ui.displayedPage === "feed" ? feed :
            Ui.displayedPage === "playlists" ? lists : Ui.displayedPage !== "tracks" ? null :
            ["local", "sc", "favorites"].includes(Player.source) ? libraryGrid : wideBrowser
        onRouteChanged: {
            if (item instanceof SettingsPane) item.rememberPosition()
            // Only reuse an existing player. A grid handoff needs a fresh
            // cover slot, and hidden inline lyrics must release their focus.
            if (!route) center.retained = true
            else if (route === libraryGrid || Ui.inlineText || !Ui.playerSlot?.image)
                center.retained = false
            if (route) {
                entry.stop()
                workspace.arrival = 1
                sourceComponent = null
                sourceComponent = route
            } else if (sourceComponent && !Ui.reduced) {
                workspace.sharedFlight = !!Ui.transfer && !Ui.transfer.back
                entry.restart()
            } else sourceComponent = null
        }
    }
    NumberAnimation {
        id: entry
        target: workspace
        property: "arrival"
        from: 0; to: 1
        duration: Ui.transfer ? 780 : 680
    }
    Connections {
        target: Ui
        function onReturningToLibrary() { if (!welcome.active) retreat.restart() }
        function onChangingCatalog(grid) { retreat.stop() }
        function onPageChanged() { if (Ui.page !== "tracks" && Ui.page !== "playlists") retreat.stop() }
        function onReducedChanged() {
            if (Ui.reduced) { retreat.stop(); if (entry.running) entry.complete() }
        }
    }

    // No artwork available: fade out the player on the same timeline.
    NumberAnimation {
        id: retreat
        property real phase: 0
        target: retreat; property: "phase"
        from: 0; to: 1; duration: 460
    }
    Item {
        id: workspace
        objectName: "workspace"
        property real arrival: 1
        property bool sharedFlight: false
        onArrivalChanged: if (arrival >= 0.4 && !pages.route && pages.sourceComponent) pages.sourceComponent = null
        readonly property bool gpu: GraphicsInfo.api !== GraphicsInfo.Software && GraphicsInfo.api !== GraphicsInfo.Unknown
        readonly property real ease: 1 - Math.pow(1 - arrival, 3)
        readonly property bool shaderActive: entry.running && !root.returning && gpu
        visible: root.inStudio && !welcome.active && lyricsStage.progress < 1
        enabled: !root.returning && !lyricsStage.active
        opacity: (root.returning ? Math.max(0, 1 - root.returnProgress * 2) : gpu ? 1 : ease) *
                 (1 - Math.min(1, lyricsStage.progress * 1.8))
        scale: gpu ? 1 : 0.94 + ease * 0.06
        layer.enabled: shaderActive
        layer.smooth: true
        layer.effect: ShaderEffect {
            property var source
            property real progress: workspace.arrival
            property vector2d dimensions: Qt.vector2d(workspace.width, workspace.height)
            property vector2d focusPoint: Qt.vector2d((center.x + center.width / 2) / Math.max(1, workspace.width), 0.42)
            property color accent: Ui.accent
            fragmentShader: Ui.motionShader("arrival.frag.qsb")
        }
        DockMotion {
            id: swipe
            onDockRequested: side => Ui.dock(side)
            objectName: "dockMotion"
            width: parent.width
            leftSide: root.leftSide
            available: root.inStudio && !Ui.classic && (root.hasSidebar || root.hasRoom) && root.aperture === 1
        }
        anchors.fill: parent
        anchors.margins: 12
        anchors.topMargin: 12 + root.reveal * 50
        anchors.bottomMargin: strip.active ? strip.height + 24 : 12
        readonly property real spacing: root.dual && width < 724 ? 8 : 12
        // Keep a retained player's geometry stable while its dock is unloaded.
        readonly property real dockWidth: (root.sideWidth + spacing) * root.sideAmount
        readonly property real sideSpace: dockWidth * root.aperture
        readonly property real roomSpace: root.hasRoom ? (root.roomWidth + spacing) * root.aperture : 0
        Loader {
            id: center
            objectName: "center"
            height: parent.height
            x: workspace.sideSpace * (1 - swipe.position) + workspace.roomSpace * swipe.position
            opacity: Ui.reduced ? 1 : 1 - 0.38 * swipe.tension
            width: parent.width - workspace.sideSpace - workspace.roomSpace
            property bool retained: true
            active: root.inStudio || retained
            sourceComponent: player
        }
        FoldDock {
            id: roomDock
            onLeft: !root.leftSide
            reveal: root.hasRoom ? root.aperture : 0
            motion: swipe
            room: true
            x: (1 - swipe.position) * (parent.width - width)
            width: root.roomWidth
            height: parent.height
            ColumnLayout {
                anchors.fill: parent
                spacing: 0
                Loader {
                    objectName: "roomColumn"
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    active: root.hasRoom && roomDock.reveal > 0
                    sourceComponent: room
                }
            }
        }
        FoldDock {
            id: sidebar
            objectName: "foldSidebar"
            onLeft: root.leftSide
            reveal: root.hasSidebar ? root.aperture : 0
            motion: swipe
            room: false
            x: swipe.position * (parent.width - width)
            width: root.sideWidth
            height: parent.height
            Item {
                id: sidePanel
                objectName: "sidePanel"
                anchors.fill: parent
                readonly property bool mounted: root.hasSidebar && sidebar.reveal > 0
                PanelWave {
                    kind: "tracks"
                    motion: curtain
                    Loader {
                        anchors.fill: parent
                        active: sidePanel.mounted && root.tracksBeside
                        sourceComponent: browser
                    }
                }
                PanelWave {
                    id: lyricWave
                    kind: "lyrics"
                    motion: curtain
                    Loader {
                        id: lyricLayer
                        anchors.fill: parent
                        active: sidePanel.mounted && (lyricWave.shown || root.held === "lyrics")
                        sourceComponent: lyrics
                    }
                }
                PanelWave {
                    id: fxWave
                    kind: "effects"
                    motion: curtain
                    Loader {
                        anchors.fill: parent
                        active: sidePanel.mounted && (fxWave.shown || root.held === "effects")
                        sourceComponent: fx
                    }
                }
            }
        }
    }
    Loader {
        id: welcome
        anchors.fill: workspace
        active: root.inStudio && Ui.emptyLibrary && !Ui.hasTrack && !Player.queue.count &&
                root.held === "tracks" && !root.hasRoom && !Ui.feedPanel
        sourceComponent: WelcomePane {}
    }
    Loader {
        id: strip
        active: root.inStudio && !welcome.active && Ui.stripVisible
        enabled: !lyricsStage.active
        opacity: (root.returning ? 1 - root.returnProgress : workspace.ease) * (1 - lyricsStage.progress)
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.margins: 12
        height: Ui.contextualSource ? 108 : 68
        sourceComponent: Component { TrackStrip {} }
    }
    MouseArea {
        visible: workspace.visible && root.hasSidebar && root.aperture === 1 && !swipe.moving
        x: workspace.x + sidebar.x + (root.leftSide ? sidebar.width : -width)
        y: 12 + root.reveal * 50
        width: workspace.spacing
        height: sidebar.height
        property int startWidth
        property real startX
        cursorShape: Qt.SizeHorCursor
        onPressed: mouse => {
            startX = mapToItem(root, mouse.x, 0).x
            startWidth = sidebar.width
        }
        onPositionChanged: mouse => {
            if (pressed) Player.setOption("sideWidth", startWidth + (root.leftSide ? 1 : -1) * (mapToItem(root, mouse.x, 0).x - startX))
        }
        onDoubleClicked: Player.setOption("sideWidth", 252)
    }

    Loader {
        anchors.fill: parent
        z: 1
        id: flight
        active: !!Ui.transfer
        sourceComponent: CoverFlight {}
    }
    Component {
        id: player
        PlayerPane {
            sharedFlight: workspace.sharedFlight
            arrival: workspace.arrival
            departure: root.returnProgress
            dockReveal: sidebar.reveal
            panelReveal: root.aperture
            foldedWidth: workspace.width
            expandedWidth: workspace.width - workspace.dockWidth
                                          - (root.hasRoom ? root.roomWidth + workspace.spacing : 0)
        }
    }
    Component { id: fx; EffectsPane { inSidebar: true } }
    Component {
        id: libraryGrid
        LibraryGrid { landing: root.returning && !Ui.reduced ? root.returnProgress : 1 }
    }
    Component {
        id: browser
        BrowserPane {
            wide: false
            arrival: workspace.arrival
            departure: root.returnProgress
            dockLeft: root.leftSide
            dockMotion: swipe
            queued: root.underlay === "queue"
            showGrip: !Ui.classic && root.underlay === "tracks"
        }
    }
    Component { id: wideBrowser; BrowserPane { wide: true } }
    Component {
        id: lyrics
        LyricsPane {
            dockMotion: swipe
            arrival: workspace.arrival
            departure: root.returnProgress
            dockLeft: root.leftSide
        }
    }
    Loader {
        id: lyricsStage
        anchors.fill: parent
        z: 2.5
        property real progress: Ui.fullText ? 1 : 0
        Behavior on progress {
            NumberAnimation { duration: Ui.reduced ? 0 : Ui.fullText ? 650 : 460 }
        }
        active: Ui.fullText || progress > 0
        onActiveChanged: if (!active && root.showBar) hideTimer.restart()
        enabled: Ui.fullText
        onItemChanged: Ui.lyricsStage = item
        sourceComponent: Component { FullLyrics { opening: lyricsStage.progress; player: center.item } }
    }
    Component { id: settings; SettingsPane {} }
    Component { id: feed; FeedPane {} }
    Component { id: lists; PlaylistsPane {} }
    Component { id: room; RoomPane { dockMotion: swipe } }
    Overlays { id: overlays; anchors.fill: parent; z: 4 }
    Connections {
        target: Ui
        function onSettingsGroupRequested(key) {
            const group = Ui.settingsCatalog.groups[key]
            if (!group) return
            Ui.settingsPosition = null
            Ui.navigate("settings")
            if (pages.item instanceof SettingsPane) pages.item.openPage(group[0], key)
        }
    }
    WindowActions {
        anchors.fill: parent; shell: root.shell; z: 3
        blocked: root.shortcutsBlocked
    }
    Connections {
        target: Player
        function onShowPlayer() { Ui.navigate("player") }
    }
}
