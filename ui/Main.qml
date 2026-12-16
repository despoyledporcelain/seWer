import QtQuick
import QtQuick.Controls
import SeWer

ApplicationWindow {
    id: window
    objectName: "mainWindow"
    property bool trayEnabled: false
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
    Component.onCompleted: applyWindowSize(false)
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
        }
    }

    Workspace {
        anchors.fill: parent
        shell: window
        material: window.materialId
    }
    DiscoMotion { id: beat; shell: window }
    DiscoWindow {
        shell: window; motion: beat
        leftPanel: leftWing; rightPanel: rightWing
    }
    PanelWindow { id: leftWing; shell: window; left: true }
    PanelWindow { id: rightWing; shell: window; left: false }
    onXChanged: moving.restart()
    onYChanged: moving.restart()
    Timer {
        id: moving
        interval: 180
        onRunningChanged: Ui.windowMoving = running
    }
}
