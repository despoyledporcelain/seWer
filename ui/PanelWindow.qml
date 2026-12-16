import QtQuick
import QtQuick.Controls
import SeWer

Window {
    id: panel
    required property Window shell
    required property bool left
    property int materialId: 1
    readonly property string kind: left ? Ui.leftWindow : Ui.rightWindow
    readonly property bool editing: activeFocusItem instanceof TextInput || activeFocusItem instanceof TextEdit
    readonly property int screenLeft: shell.screen ? shell.screen.virtualX : 0
    readonly property int screenWidth: shell.screen ? shell.screen.width : 1920
    objectName: left ? "attachedPanel-left" : "attachedPanel-right"
    title: "seWer · " + (kind === "lyrics" ? Ui.lyrics : kind === "party" ? Ui.room : Ui.eq)
    flags: Qt.Tool | Qt.FramelessWindowHint
    transientParent: shell
    color: "transparent"
    width: kind === "effects" ? 328 : 302
    height: shell.height
    y: shell.y
    x: Math.max(screenLeft, Math.min(screenLeft + screenWidth - width,
        left ? shell.x - width - 8 : shell.x + shell.width + 8))
    visible: !!kind && shell.visible && shell.visibility !== Window.Minimized && !Ui.fullText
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
        angle: Ui.prefs.theme.bgAngle
        accent: Ui.accent
        radius: Ui.radius
    }
    Loader {
        anchors.fill: parent
        anchors.margins: 8
        active: !!panel.kind
        sourceComponent: panel.kind === "lyrics" ? lyrics : panel.kind === "party" ? room : effects
    }
    Component { id: effects; EffectsPane {} }
    Component { id: lyrics; LyricsPane {} }
    Component { id: room; RoomPane {} }
    Shortcut { sequences: ["Ctrl+S","Ctrl+Ы"]; enabled: !panel.editing; onActivated: Ui.collapse() }
    Shortcut { sequence: "Escape"; enabled: !panel.editing; onActivated: Ui.closeExternal(panel.kind) }
    Shortcut {
        sequences: ["F","А"]
        enabled: panel.kind === "lyrics" && Ui.prefs.lyricsShortcut && !panel.editing
        onActivated: { Ui.page = "player"; Ui.fullText = true }
    }
}
