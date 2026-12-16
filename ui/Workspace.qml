import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import SeWer

Rectangle {
    id: root
    required property Window shell
    required property int material
    readonly property bool lyricsShown: Ui.externalOpen("lyrics") || (Ui.page === "player" && (Ui.showLyrics || Ui.fullText))
    readonly property bool returning: !!Ui.transfer?.back || retreat.running
    readonly property bool inStudio: (Ui.displayedPage === "player" || returning || (Ui.page === "player" && !!Ui.transfer)) && !Ui.fullText
    readonly property real returnProgress: retreat.running ? retreat.phase :
        returning && flight.item ? flight.item.progress : 0
    readonly property string held: Ui.panelName || (Ui.collapsed?.panel ?? "")
    readonly property bool hasSidebar: inStudio && !!held && !(Ui.bottomDock && !Ui.classic && held === "tracks")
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
    readonly property real sideWidth: Math.min(dockLimit, Math.max(held === "effects" ? 280 : 210, Ui.prefs.sideWidth))
    readonly property real roomWidth: Math.min(dockLimit, Math.max(210, Ui.prefs.sideWidth))
    readonly property bool leftSide: Ui.prefs.playerLibrarySide === "left" || Ui.classic
    property bool tucked: false
    readonly property bool showBar: (!Ui.prefs.autoHideTopbar || !tucked || top.activeFocus) && !Ui.fullText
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
        angle: Ui.prefs.theme.bgAngle
        radius: Ui.radius
    }
    onLyricsShownChanged: Player.requestLyrics(lyricsShown)
    onShowBarChanged: if (showBar) hideTimer.restart()
    Component.onCompleted: hideTimer.start()
    Timer {
        id: hideTimer
        interval: 800
        onTriggered: if (!hover.hovered && !top.activeFocus) root.tucked = true
    }
    Item {
        anchors.top: parent.top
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
            transform: Translate { y: -3 * Ui.discoKick }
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

    // Keep the departing page painted just long enough for the wave to take over.
    // Recreate it immediately on reversal so the shared artwork gets a fresh slot.
    Loader {
        id: pages
        anchors.fill: workspace
        enabled: !root.inStudio
        opacity: root.returning ? Math.max(0, Math.min(1, (root.returnProgress - 0.19) * 2.6)) :
                 root.inStudio ? Math.max(0, 1 - workspace.arrival * 2.5) : 1
        scale: root.returning ? 1 : 0.96 + 0.04 * opacity
        readonly property Component route: Ui.fullText ? fullLyrics : Ui.displayedPage === "settings" ? settings :
            Ui.displayedPage === "playlists" ? lists : Ui.displayedPage !== "tracks" ? null :
            ["local", "sc", "favorites"].includes(Player.source) ? libraryGrid : wideBrowser
        onRouteChanged: {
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
        function onReturningToLibrary() { retreat.restart() }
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
        // Move only the painted workspace. Keep the desktop window and dock geometry fixed.
        readonly property real jump: entry.running || root.returning || swipe.moving ||
            root.shell.resizingPreset || Ui.transfer ? 0 : Ui.discoKick
        transform: [
            Scale {
                origin.x: workspace.width / 2
                origin.y: workspace.height / 2
                xScale: 1 + 0.012 * workspace.jump
                yScale: 1 - 0.022 * workspace.jump
            },
            Translate { y: -Math.min(14, workspace.height * 0.018) * workspace.jump }
        ]
        visible: root.inStudio
        enabled: !root.returning
        opacity: root.returning ? Math.max(0, 1 - root.returnProgress * 2) : gpu ? 1 : ease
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
        readonly property real sideSpace: root.hasSidebar ? (root.sideWidth + spacing) * root.aperture : 0
        readonly property real roomSpace: root.hasRoom ? (root.roomWidth + spacing) * root.aperture : 0
        Loader {
            id: center
            objectName: "center"
            height: parent.height
            x: workspace.sideSpace * (1 - swipe.position) + workspace.roomSpace * swipe.position
            opacity: Ui.reduced ? 1 : 1 - 0.38 * swipe.tension
            width: parent.width - workspace.sideSpace - workspace.roomSpace
            active: root.inStudio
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
            ColumnLayout {
                anchors.fill: parent
                spacing: 0
                Loader {
                    objectName: "sidePanel"
                    active: root.hasSidebar && sidebar.reveal > 0
                    Layout.fillHeight: true
                    Layout.fillWidth: true
                    sourceComponent: root.held === "effects" ? fx : root.held === "lyrics" ? lyrics : browser
                }
            }
        }
    }
    Loader {
        id: strip
        transform: Translate { y: -6 * workspace.jump }
        active: root.inStudio && Ui.stripVisible
        opacity: root.returning ? 1 - root.returnProgress : workspace.ease
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.bottom: parent.bottom
        anchors.margins: 12
        height: Ui.collectionOpen ? 112 : 68
        sourceComponent: Component { TrackStrip {} }
    }
    MouseArea {
        visible: root.hasSidebar && root.aperture === 1 && !swipe.moving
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
            expandedWidth: workspace.width - (root.hasSidebar ? root.sideWidth + workspace.spacing : 0)
                                          - (root.hasRoom ? root.roomWidth + workspace.spacing : 0)
        }
    }
    Component { id: fx; EffectsPane {} }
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
            showGrip: !Ui.classic && root.held === "tracks"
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
    Component { id: fullLyrics; LyricsPane { full: true } }
    Component { id: settings; SettingsPane {} }
    Component { id: lists; PlaylistsPane {} }
    Component { id: room; RoomPane { dockMotion: swipe } }
    Overlays { id: overlays; anchors.fill: parent; z: 4 }
    WindowActions { anchors.fill: parent; shell: root.shell; z: 3; blocked: overlays.downloadOpen }
    Connections {
        target: Player
        function onShowPlayer() { Ui.navigate("player") }
    }
}
