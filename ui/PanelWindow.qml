import QtQuick
import QtQuick.Controls
import SeWer

Window {
    id: panel
    required property Window shell
    required property bool left
    property int materialId: 1
    PanelSwitch { id: motion; requested: panel.left ? Ui.leftWindow : Ui.rightWindow }
    readonly property string kind: motion.presented
    opacity: motion.amount
    readonly property bool editing: activeFocusItem instanceof TextInput || activeFocusItem instanceof TextEdit
    readonly property int screenLeft: shell.screen ? shell.screen.virtualX : 0
    readonly property int screenWidth: shell.screen ? shell.screen.width : 1920
    objectName: left ? "attachedPanel-left" : "attachedPanel-right"
    title: "seWer · " + (kind === "lyrics" ? Ui.lyrics : kind === "party" ? Ui.room : Ui.eq)
    flags: Qt.Tool | Qt.FramelessWindowHint
    transientParent: shell
    color: "transparent"
    width: 302
    height: shell.height
    y: shell.y
    x: Math.max(screenLeft, Math.min(screenLeft + screenWidth - width,
        (left ? shell.x - width - 8 : shell.x + shell.width + 8) + (left ? 1 : -1) * 26 * (1 - motion.amount)))
    visible: !Player.victory.active && !!kind && shell.visible && shell.visibility !== Window.Minimized && !Ui.fullText && !Ui.visual.staging
    onClosing: event => {
        event.accepted = false
        Ui.closeExternal(kind)
    }
    Loader {
        anchors.fill: parent
        active: Ui.clearGlass
        sourceComponent: GlassSurface {}
    }
    ThemeBackdrop {
        visible: !Ui.clearGlass
        anchors.fill: parent
        mode: panel.materialId > 1 ? "default" : Ui.prefs.theme.bgMode
        startColor: Ui.windowColor(panel.materialId)
        endColor: Ui.prefs.theme.bgColor2
        glowStrength: (Ui.prefs.theme.bgGlow ?? 100) / 100
        Rectangle {
            anchors.fill: parent
            visible: !Ui.translucentSettings
            color: Ui.alpha("#000000", (Ui.prefs.theme.bgShade ?? 0) / 100)
            radius: Ui.radius
        }
        angle: Ui.prefs.theme.bgAngle
        accent: Ui.accent
        radius: Ui.radius
    }
    Loader {
        anchors.fill: parent
        anchors.margins: 8
        active: !!panel.kind
        enabled: motion.requested === panel.kind
        scale: 0.95 + 0.05 * motion.amount
        sourceComponent: panel.kind === "lyrics" ? lyrics : panel.kind === "party" ? room : effects
    }
    Component { id: effects; EffectsPane {} }
    Component { id: lyrics; LyricsPane {} }
    Component { id: room; RoomPane {} }
    Shortcut { sequences: Ui.shortcuts.saveOrCollapse; enabled: !panel.editing; onActivated: Ui.collapse() }
    Shortcut { sequence: "Escape"; enabled: !panel.editing; onActivated: Ui.closeExternal(panel.kind) }
    WindowLetterShortcut {
        target: panel
        letters: Ui.shortcuts.lyricsSidebar
        control: true
        enabled: !panel.editing && !Player.editor.active
        onActivated: { Ui.toggleLyricsSidebar(); panel.shell.requestActivate() }
    }
    WindowLetterShortcut {
        target: panel
        letters: Ui.shortcuts.fullscreenLyrics
        enabled: panel.kind === "lyrics" && Ui.prefs.lyricsShortcut && !panel.editing
        onActivated: { Ui.page = "player"; Ui.fullText = true; panel.shell.requestActivate() }
    }
}
