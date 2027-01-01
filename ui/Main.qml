import QtQuick
import QtQuick.Controls
import SeWer

ApplicationWindow {
    id: window
    objectName: "mainWindow"
    property bool trayEnabled: false
    property bool launching: true
    property int materialId: 1
    function applyWindowSize(reposition: bool) {
        resizeMotion.stop()
        const preset = Ui.windowPresets[Ui.windowPresetIndex]
        const display = window.screen
        const fit = display && Qt.platform.pluginName !== "offscreen"
        const availableW = fit ? display.desktopAvailableWidth : preset.w
        const availableH = fit ? display.desktopAvailableHeight : preset.h
        const w = Math.max(minimumWidth, Math.min(preset.w, availableW || preset.w))
        const h = Math.max(minimumHeight, Math.min(preset.h, availableH || preset.h))
        const left = Math.round(window.x + (window.width - w) / 2)
        const top = Math.round(window.y + (window.height - h) / 2)
        if (!reposition) {
            window.width = w
            window.height = h
            return
        }
        const targetX = fit ? display.virtualX + Math.max(0, Math.min(availableW - w, left - display.virtualX)) : left
        const targetY = fit ? display.virtualY + Math.max(0, Math.min(availableH - h, top - display.virtualY)) : top
        if (Ui.reduced) {
            window.x = targetX
            window.y = targetY
            window.width = w
            window.height = h
            return
        }
        moveX.to = targetX
        moveY.to = targetY
        resizeWidth.to = w
        resizeHeight.to = h
        resizeMotion.start()
    }
    component WindowTween: NumberAnimation {
        target: window
        duration: 460
        easing.type: Easing.BezierSpline
        easing.bezierCurve: [0.28, 0.06, 0.19, 1, 1, 1]
    }
    readonly property bool resizingPreset: resizeMotion.running
    ParallelAnimation {
        id: resizeMotion
        WindowTween { id: moveX; property: "x" }
        WindowTween { id: moveY; property: "y" }
        WindowTween { id: resizeWidth; property: "width" }
        WindowTween { id: resizeHeight; property: "height" }
    }
    Component.onCompleted: {
        applyWindowSize(false)
        if (Ui.reduced) launching = false
    }
    Connections {
        target: Ui
        function onReducedChanged() { if (Ui.reduced && resizeMotion.running) resizeMotion.complete() }
        function onWindowSizeRequested() {
            if (window.visibility === Window.Maximized || window.visibility === Window.FullScreen)
                window.showNormal()
            Qt.callLater(window.applyWindowSize, true)
        }
    }
    minimumWidth: 740
    minimumHeight: 540
    visible: true
    flags: Qt.Window | Qt.FramelessWindowHint | Qt.WindowMinimizeButtonHint | Qt.MSWindowsFixedSizeDialogHint
    color: "transparent"
    title: Ui.hasTrack ? Ui.title + " · seWer" : qsTr("seWer")
    font.family: Ui.family
    onClosing: event => {
        if (Player.editor.active && !window.trayEnabled) {
            event.accepted = false
            Ui.closeEditor()
            return
        }
        if (window.trayEnabled) {
            event.accepted = false
            window.hide()
        } else {
            // Independent overlay windows can outlive the main window.
            Qt.quit()
        }
    }

    Workspace {
        id: studio
        visible: !Player.victory.active && Ui.visual.reveal < 1
        enabled: visible
        anchors.fill: parent
        shell: window
        material: window.materialId
    }
    Loader {
        anchors.fill: parent
        z: 1
        active: window.launching && !Ui.reduced
        sourceComponent: LaunchLogo { onFinished: window.launching = false }
    }
    Connections {
        target: Ui.visual
        function onFullScreenChanged() { theater.move(Ui.visual.fullScreen) }
    }
    Shortcut {
        sequence: "F11"
        enabled: !studio.shortcutsBlocked && Ui.hasTrack && Ui.page === "player" && !Ui.fullText &&
                 !Player.editor.active && !Ui.transfer
        onActivated: Ui.visual.fullScreen = true
    }
    // Never resize the material-backed player during a transition. On Windows
    // switching its swap chain back to windowed can expose a blank frame.
    Window {
        id: theater
        objectName: "visualizerWindow"
        transientParent: window
        flags: Qt.Tool | Qt.FramelessWindowHint | Qt.NoDropShadowWindowHint
        color: "transparent"
        screen: window.screen
        property rect origin
        property real initialLift: 0
        property bool fromScene: false
        onClosing: event => {
            event.accepted = false
            Ui.visual.fullScreen = false
        }
        Connections {
            target: window
            function onVisibilityChanged() {
                if (Ui.visual.staging && (!window.visible || window.visibility === Window.Minimized)) {
                    travel.stop()
                    Ui.visual.fullScreen = false
                    theater.settle()
                }
            }
        }
        function move(opening: bool) {
            if (!opening && !Ui.visual.staging) return
            travel.stop()
            if (!Ui.visual.staging) {
                if (resizeMotion.running) resizeMotion.complete()
                const source = Ui.visual.sourceItem
                origin = source && source.width > 0 && source.height > 0
                    ? source.mapToItem(null, Qt.rect(0,0,source.width,source.height))
                    : Qt.rect(window.width*.25, window.height*.25, window.width*.5, window.height*.5)
                fromScene = !!source?.item && source.visible && source.opacity > .98
                initialLift = fromScene ? source.item.lift : 0
                Ui.visual.staging = true
                showFullScreen()
                requestActivate()
            }
            travel.to = opening ? 1 : 0
            const distance = Math.abs(travel.to - Ui.visual.reveal)
            if (Ui.reduced || distance < .001 || !window.visible || window.visibility === Window.Minimized) {
                Ui.visual.reveal = travel.to
                settle()
                return
            }
            travel.duration = Math.round((opening ? 540 : 420) * Math.sqrt(distance))
            travel.start()
        }
        function settle() {
            if (Ui.visual.fullScreen || !Ui.visual.staging) return
            const restoreFocus = active && window.visible && window.visibility !== Window.Minimized
            hide()
            Ui.visual.staging = false
            Ui.visual.reveal = 0
            if (restoreFocus) window.requestActivate()
        }
        NumberAnimation {
            id: travel
            target: Ui.visual; property: "reveal"
            easing.type: Easing.BezierSpline
            easing.bezierCurve: [.32, .04, .18, 1, 1, 1]
            onFinished: theater.settle()
        }
        Loader {
            anchors.fill: parent
            active: Ui.visual.staging
            focus: active
            sourceComponent: FullVisualizer {
                origin: Qt.rect(window.x - theater.x + theater.origin.x,
                                window.y - theater.y + theater.origin.y,
                                theater.origin.width, theater.origin.height)
                fromScene: theater.fromScene
                initialLift: theater.initialLift
            }
        }
    }
    readonly property bool showVictoryHere: visible && visibility !== Window.Minimized
    Connections {
        target: Player.victory
        function onChanged() {
            if (Player.victory.active && Ui.visual.fullScreen) Ui.visual.fullScreen = false
        }
    }
    Loader {
        anchors.fill: parent
        focus: active
        z: 10000
        active: Player.victory.active && window.showVictoryHere
        sourceComponent: VictoryScene { shell: window; material: window.materialId }
    }
    IslandWindow {
        id: island
        objectName: "desktopIslandWindow"
        transientParent: null
        width: 400
        height: 220
        Component.onCompleted: follow(window)
        readonly property bool requested: (window.visible || window.trayEnabled) && Ui.hasTrack &&
            !hud.visible && !Player.victory.active && !Ui.visual.staging &&
            (Ui.prefs.desktopIsland === 2 || (Ui.prefs.desktopIsland === 1 &&
             (window.visibility === Window.Minimized || (!window.visible && window.trayEnabled))))
        watchFullscreen: requested && Ui.prefs.islandHideFullscreen
        visible: requested && !fullscreenApp
        Loader {
            anchors.fill: parent
            active: island.visible
            sourceComponent: DesktopIsland {
                surface: island
                onRestoreRequested: {
                    Ui.openPlaying()
                    if (!window.visible || window.visibility === Window.Minimized) window.showNormal()
                    window.raise()
                    window.requestActivate()
                }
            }
        }
    }
    DotaHud {
        id: hud
        objectName: "dotaHud"
        transientParent: null
        armed: !!Ui.prefs.dotaOverlay && !Player.victory.active
        inGame: Player.victory.inGame
        readonly property bool meterActive: visible && Player.playing && !Ui.reduced
        onMeterActiveChanged: Ui.hudMeter = meterActive
        readonly property bool islandMeter: island.visible && Player.playing && !Ui.reduced
        onIslandMeterChanged: Player.setOverlayMeter(islandMeter)
        Component.onCompleted: Player.setOverlayMeter(islandMeter)
        Connections {
            target: Player
            function onPlaybackChanged() {
                if (hud.visible && hud.armed && !Player.playing && !Player.resolving)
                    hud.raise()
            }
        }
        expansion: interactive ? 1 : 0
        Behavior on expansion {
            enabled: hud.visible && !Ui.reduced
            NumberAnimation { duration: 235; easing.type: Easing.OutCubic }
        }
        Loader {
            id: miniPlayerLoader
            anchors.fill: parent
            active: hud.visible
            sourceComponent: DotaMiniPlayer {
                interactive: hud.interactive
                expansion: hud.expansion
            }
        }
        onVolumeStep: steps => {
            if (miniPlayerLoader.status === Loader.Ready)
                miniPlayerLoader.item.adjustVolume(steps)
        }
    }
    // A standalone tool window also works when the main window is hidden in the tray.
    Window {
        id: toast
        objectName: "victoryToast"
        transientParent: null
        flags: Qt.Tool | Qt.FramelessWindowHint | Qt.WindowStaysOnTopHint | Qt.WindowDoesNotAcceptFocus
        color: "transparent"
        width: 356
        height: 82
        x: screen.virtualX + Math.max(0, screen.width - width - 28)
        y: screen.virtualY + Math.round(screen.height * .115)
        visible: Player.victory.active && (!window.showVictoryHere ||
                 (!window.active && Qt.platform.pluginName !== "offscreen"))
        onClosing: Player.victory.stop()
        Loader { anchors.fill: parent; active: toast.visible; sourceComponent: VictoryCard {} }
    }
    PanelWindow { shell: window; left: true }
    PanelWindow { shell: window; left: false }
    onXChanged: moving.restart()
    onYChanged: moving.restart()
    Timer {
        id: moving
        interval: 180
        onRunningChanged: Ui.windowMoving = running
    }
}
