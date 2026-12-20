import QtQuick
import QtQuick.Controls
import SeWer

Item {
    id: root
    required property Window shell
    required property bool blocked
    readonly property bool editing: root.shell.activeFocusItem instanceof TextInput || root.shell.activeFocusItem instanceof TextEdit
    Shortcut {
        sequences: ["Ctrl+S", "Ctrl+Ы"]
        enabled: !root.blocked && !root.editing && !Player.editor.active
        onActivated: Ui.collapse()
    }
    Shortcut {
        sequences: ["F", "А"]
        enabled: !root.blocked && Ui.prefs.lyricsShortcut && !root.editing && Ui.page === "player" && (Ui.showLyrics || Ui.fullText)
        onActivated: Ui.fullText = !Ui.fullText
    }
    Shortcut {
        sequence: "Escape"
        enabled: !root.blocked && !root.editing && !Player.editor.active
        onActivated: {
            if (Ui.fullText && Ui.lyricsStage?.finding) Ui.lyricsStage.finding = false
            else if (Ui.fullText) Ui.fullText = false
            else if (Ui.page === "feed") Ui.toggleFeed()
            else if (Ui.page === "tracks" && Player.source === "artist") Ui.backFromArtist()
            else if (Ui.page === "tracks" && Ui.fromSearch) Ui.backToSearch()
            else if (Ui.page !== "player") Ui.navigate("player")
            else if (Ui.panelName === "effects" || Ui.panelName === "lyrics") Ui.closePanel(Ui.panelName)
            else if (Ui.roomOpen) Ui.closePanel("party")
            else if (Ui.panelName !== "tracks") Ui.panelName = "tracks"
        }
    }
    Shortcut { sequences: ["Ctrl+K", "Ctrl+Л"]; autoRepeat: false; enabled: !root.blocked && !Player.editor.active; onActivated: Ui.commandsRequested() }
    Shortcut { sequence: "Ctrl+O"; enabled: !root.blocked && !Player.editor.active; onActivated: Ui.filesRequested() }
    Shortcut { sequence: "Ctrl+Shift+O"; enabled: !root.blocked && !Player.editor.active; onActivated: Ui.folderRequested() }
    Shortcut { sequence: "Ctrl+F"; enabled: !root.blocked && !Player.editor.active; onActivated: Ui.showSearch() }
    Shortcut { sequence: "Ctrl+Right"; enabled: !root.blocked && !root.editing && !Player.editor.active; onActivated: Player.next() }
    Shortcut { sequence: "Ctrl+Left"; enabled: !root.blocked && !root.editing && !Player.editor.active; onActivated: Player.previous() }
    Shortcut { sequence: "Ctrl+Up"; enabled: !root.blocked && !root.editing && !Player.editor.active; onActivated: Player.setOption("volume", Ui.prefs.volume + 0.05) }
    Shortcut { sequence: "Ctrl+Down"; enabled: !root.blocked && !root.editing && !Player.editor.active; onActivated: Player.setOption("volume", Ui.prefs.volume - 0.05) }
    Shortcut { sequence: "Ctrl+M"; enabled: !root.blocked && !root.editing && !Player.editor.active; onActivated: Player.setOption("muted", !Ui.prefs.muted) }
    DragHandler {
        target: null
        acceptedModifiers: Qt.AltModifier
        onActiveChanged: if (active) root.shell.startSystemMove()
    }
    DropArea {
        anchors.fill: parent
        onDropped: drop => {
            if (drop.hasUrls) {
                Player.addFiles(drop.urls)
                drop.acceptProposedAction()
            }
        }
    }
}
