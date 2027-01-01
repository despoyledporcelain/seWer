pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import QtQuick.Dialogs as Native
import SeWer

Popup {
    id: root
    objectName: "listEditor"
    required property var messages
    readonly property var ed: Player.editor
    readonly property bool compact: width < 790 || height < 575
    readonly property bool editable: ed.ready && !guard
    readonly property bool typing: name.activeFocus || draft.field.activeFocus || pool.field.activeFocus
    property string guard: ""
    anchors.centerIn: parent
    width: Math.min(960, parent.width - 28)
    height: Math.min(760, parent.height - 28)
    modal: true
    focus: true
    padding: compact ? 15 : 21
    closePolicy: Popup.NoAutoClose
    visible: ed.active
    background: PopupSurface { radius: Math.min(Ui.radius + 3, 24) }
    enter: Transition {
        NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Ui.reduced ? 0 : 135 }
        NumberAnimation { property: "scale"; from: .98; to: 1; duration: Ui.reduced ? 0 : 180; easing.type: Easing.OutCubic }
    }
    onVisibleChanged: if (!visible) guard = ""
    onOpened: {
        guard = ""
        draft.reset()
        pool.reset()
        if (!ed.existing) name.forceActiveFocus()
    }
    function exitEditor() {
        if (guard) guard = ""
        else if (ed.dirty) guard = "discard"
        else ed.discard()
    }
    Connections { target: Ui; function onCloseEditor() { root.exitEditor() } }
    Shortcut {
        enabled: root.visible && !file.visible
        sequence: "Escape"
        onActivated: {
            if (root.guard) root.guard = ""
            else if (draft.field.activeFocus && draft.field.text) draft.field.clearRequested()
            else if (pool.field.activeFocus && pool.field.text) pool.field.clearRequested()
            else if (draft.marked.size || pool.marked.size) { draft.resetMarks(); pool.resetMarks() }
            else root.exitEditor()
        }
    }
    Shortcut { enabled: root.visible && save.enabled; sequences: Ui.shortcuts.saveOrCollapse; onActivated: save.clicked() }
    Shortcut {
        enabled: root.visible && root.editable
        sequences: ["Ctrl+F", "Ctrl+А"]
        onActivated: (draft.field.activeFocus && pool.field.visible ? pool : draft).focusSearch()
    }
    Shortcut { enabled: root.visible && root.editable && !root.typing && root.ed.canUndo; sequence: "Ctrl+Z"; onActivated: root.ed.undo() }
    Shortcut { enabled: root.visible && root.editable && !root.typing && root.ed.canRedo; sequences: ["Ctrl+Y","Ctrl+Shift+Z"]; onActivated: root.ed.redo() }
    Native.FileDialog {
        id: file
        title: Ui.t("Выбрать обложку", "Choose artwork")
        nameFilters: [qsTr("Images (*.jpg *.jpeg *.png *.webp)")]
        onAccepted: root.ed.artwork(selectedFile)
    }
    contentItem: ColumnLayout {
        spacing: root.compact ? 9 : 13
        RowLayout {
            Layout.fillWidth: true
            spacing: 10
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                text: root.ed.existing ? Ui.t("Редактор плейлиста", "Edit playlist") : Ui.t("Новый плейлист", "New playlist")
                size: root.compact ? 19 : 23
                font.weight: Font.ExtraBold
            }
            Action {
                objectName: "undoListEdit"
                text: Ui.t("Отменить", "Undo")
                symbol: "party/back"
                extent: 32; iconSize: 15
                hint: Ui.t("Отменить правку списка", "Undo track edit")
                keyText: "Ctrl+Z"
                enabled: root.editable && root.ed.canUndo
                flatStyle: true
                onClicked: root.ed.undo()
            }
            Action {
                objectName: "redoListEdit"
                symbol: "party/arrow"
                extent: 32; iconSize: 17
                label: Ui.t("Повторить правку списка", "Redo track edit")
                keyText: "Ctrl+Y"
                enabled: root.editable && root.ed.canRedo
                flatStyle: true
                onClicked: root.ed.redo()
            }
            Action {
                objectName: "closeListEditor"
                extent: 32; iconSize: 18
                symbol: "party/close"; label: Ui.close
                keyText: "Esc"
                enabled: !root.ed.busy || !root.ed.dirty
                onClicked: root.exitEditor()
            }
        }
        RowLayout {
            enabled: root.editable
            spacing: 13
            Action {
                id: cover
                extent: root.compact ? 66 : 78
                label: Ui.t("Выбрать обложку", "Choose artwork")
                hint: root.ed.remote ? label : Ui.t("Выбрать обложку из файла", "Link an artwork file")
                onClicked: file.open()
                background: Art {
                    radius: Math.min(Ui.radius, 14)
                    url: root.ed.cover
                    sleeveKey: root.ed.title || "playlist"
                    tint: false
                    pixels: 180
                }
                contentItem: Item {
                    Rectangle {
                        anchors.fill: parent
                        radius: Math.min(Ui.radius, 14)
                        color: cover.hovered ? "#600a0a11" : "transparent"
                        border.color: cover.visualFocus ? Ui.ink : Ui.glassEdge
                        Rectangle {
                            anchors { bottom: parent.bottom; right: parent.right; margins: 4 }
                            width: 25; height: 25; radius: 13
                            color: "#ca111117"
                            Glyph {
                                progress: cover.motion
                                pressure: cover.pressure
                                anchors.centerIn: parent; width: 15; height: 15; name: "edit"; ink: Ui.ink
                            }
                        }
                    }
                }
            }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 5
                Field {
                    id: name
                    objectName: "listNameField"
                    Layout.fillWidth: true
                    maximumLength: 100
                    text: root.ed.title
                    font.pixelSize: Math.round(15 * Ui.scale)
                    font.weight: Font.Bold
                    placeholderText: Ui.t("Название плейлиста", "Playlist name")
                    onTextEdited: root.ed.rename(text)
                    onAccepted: pool.focusSearch()
                }
                RowLayout {
                    Layout.fillWidth: true
                    spacing: 7
                    LabelText {
                        Layout.minimumWidth: 0
                        color: root.ed.remote ? Ui.orange : Ui.settingsHint
                        text: root.ed.remote ? root.ed.existing ? "SoundCloud" : Ui.t("Приватный SoundCloud","Private SoundCloud") :
                              Ui.t("На компьютере","On this PC")
                        size: 12
                    }
                    LabelText {
                        text: "·  " + Ui.library + " " + draft.count + "  ·  " + root.ed.duration
                        size: 12
                        color: Ui.settingsHint
                    }
                    Action {
                        visible: root.ed.customCover
                        extent: 22
                        flatStyle: true
                        textSize: 11
                        text: Ui.t("Сбросить обложку", "Reset artwork")
                        onClicked: root.ed.resetArtwork()
                    }
                    Item { Layout.fillWidth: true }
                }
            }
            Choice {
                visible: Player.online
                Layout.preferredWidth: root.compact ? 207 : 265
                Layout.minimumWidth: 185
                labels: root.ed.remote && root.ed.existing ? [Ui.t("Лайки","Likes"),Ui.search,Ui.t("Похожие","Related")] :
                        [root.ed.remote ? Ui.t("Лайки","Likes") : Ui.library,Ui.search]
                selected: root.ed.tab
                onChosen: i => {
                    if (i !== root.ed.tab) root.ed.find("",i)
                    if (i !== 2) pool.focusSearch()
                }
            }
        }
        Rectangle { Layout.fillWidth: true; height: 1; color: Ui.glassEdge }
        RowLayout {
            enabled: root.editable
            Layout.fillHeight: true
            Layout.fillWidth: true
            Layout.minimumHeight: 140
            spacing: root.compact ? 10 : 16
            EditorTracks {
                id: draft
                draft: true
                Layout.fillWidth: true; Layout.preferredWidth: 1; Layout.minimumWidth: 0
                Layout.fillHeight: true
            }
            Rectangle { width: 1; Layout.fillHeight: true; color: Ui.glassEdge }
            EditorTracks {
                id: pool
                draft: false
                Layout.fillWidth: true; Layout.preferredWidth: 1; Layout.minimumWidth: 0
                Layout.fillHeight: true
            }
        }
        LabelText {
            visible: !!root.ed.error
            Layout.fillWidth: true
            color: "#ffb9a2"
            wrapMode: Text.Wrap
            text: root.messages[root.ed.error] || root.ed.error
        }
        Rectangle { Layout.fillWidth: true; height: 1; color: Ui.glassEdge }
        RowLayout {
            spacing: 8
            Action {
                visible: !root.guard && root.ed.remote && root.ed.existing && root.ed.error !== "list_unverified"
                symbol: "settings/theme-delete"
                label: Ui.t("Удалить из SoundCloud","Delete from SoundCloud")
                enabled: !root.ed.busy
                flatStyle: true
                paint: hovered ? "#ffa698" : Ui.settingsHint
                onClicked: root.guard = "delete"
            }
            LabelText {
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                wrapMode: Text.Wrap
                color: root.guard ? Ui.ink : Ui.settingsHint
                size: root.guard ? 13 : 12
                text: root.guard === "discard" ? Ui.t("Закрыть без сохранения?", "Discard your changes?") :
                      root.guard === "delete" ? Ui.t("Навсегда удалить плейлист из SoundCloud?", "Permanently delete this playlist from SoundCloud?") :
                      root.ed.busy ? Ui.t("Подожди…", "Please wait…") :
                      !name.text.trim() ? Ui.t("Введи название плейлиста", "Enter a playlist name") :
                      root.ed.dirty ? Ui.t("Есть несохранённые изменения", "Unsaved changes") :
                      Ui.t("Перетащи трек за номер. Shift выделяет диапазон.", "Drag by number to reorder. Shift selects a range.")
            }
            Action {
                objectName: "resumeEditing"
                text: root.guard ? Ui.t("Назад", "Go back") : Ui.t("Отмена", "Cancel")
                enabled: !root.ed.busy
                onClicked: root.exitEditor()
            }
            Action {
                visible: !!root.guard
                text: root.guard === "delete" ? Ui.t("Удалить", "Delete") : Ui.t("Не сохранять", "Discard")
                enabled: !root.ed.busy
                paint: "#ffaaa5"
                onClicked: {
                    if (root.guard === "delete") root.ed.erase()
                    else root.ed.discard()
                    root.guard = ""
                }
            }
            Action {
                id: save
                objectName: "saveListEditor"
                visible: root.guard !== "delete"
                primary: true
                text: root.ed.busy ? Ui.t("Подожди…", "Please wait…") :
                      root.ed.existing ? Ui.t("Сохранить","Save") : Ui.t("Создать","Create")
                enabled: visible && !!name.text.trim() && root.ed.dirty && root.ed.ready
                hint: text
                keyText: Ui.shortcuts.saveOrCollapse[0]
                onClicked: { root.guard = ""; root.ed.save() }
            }
        }
    }
}
