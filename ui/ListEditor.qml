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
    property string guard: ""
    onVisibleChanged: if (!visible) guard = ""
    anchors.centerIn: parent
    width: Math.min(912, parent.width - 32)
    height: Math.min(700, parent.height - 32)
    modal: true
    focus: true
    padding: 18
    closePolicy: Popup.NoAutoClose
    visible: ed.active
    background: Rectangle { radius: 18; color: Ui.popup; border.color: Ui.hover }
    onOpened: {
        guard = ""
        if (!ed.existing) name.forceActiveFocus()
    }
    function exitEditor() {
        if (guard) guard = ""
        else if (ed.dirty) guard = "discard"
        else ed.discard()
    }
    Connections { target: Ui; function onCloseEditor() { root.exitEditor() } }
    Shortcut { enabled: root.visible; sequence: "Escape"; onActivated: root.exitEditor() }
    Shortcut { enabled: root.visible && save.enabled; sequences: Ui.shortcuts.saveOrCollapse; onActivated: save.clicked() }
    Native.FileDialog {
        id: file
        nameFilters: [qsTr("Images (*.jpg *.jpeg *.png *.webp)")]
        onAccepted: root.ed.artwork(selectedFile)
    }
    component Rows: ListView {
        id: rows
        required property bool draft
        model: draft ? root.ed.rows : root.ed.choices
        boundsBehavior: Flickable.StopAtBounds
        clip: true
        spacing: 4
        reuseItems: true
        ScrollBar.vertical: LiquidScrollBar { id: rowScroll; view: rows; width: 6 }
        moveDisplaced: Transition {
            enabled: !Ui.reduced
            NumberAnimation { property: "y"; duration: 170; easing.type: Easing.OutCubic }
        }
        delegate: Rectangle {
            id: row
            required property int index
            required property var model
            width: rows.width - 6
            height: 52
            radius: 10
            color: drag.active ? Ui.selected : hover.hovered ? Ui.hover : Ui.fill
            z: drag.active ? 2 : 0
            HoverHandler { id: hover }
            transform: Translate { y: drag.active ? drag.translation.y : rowScroll.displacement(row.y + row.height / 2) }
            RowLayout {
                anchors.fill: parent
                anchors.margins: 6
                spacing: 7
                Item {
                    visible: rows.draft
                    Layout.preferredWidth: 18
                    Layout.fillHeight: true
                    Glyph { anchors.centerIn: parent; width: 16; height: 16; name: "queue/queue-grip"; ink: Ui.muted }
                    HoverHandler { cursorShape: drag.active ? Qt.ClosedHandCursor : Qt.OpenHandCursor }
                    DragHandler {
                        id: drag
                        target: null
                        xAxis.enabled: false
                        property int targetRow: -1
                        onTranslationChanged: if (active) targetRow = Math.max(0, Math.min(rows.count - 1, row.index + Math.round(translation.y / 56)))
                        onActiveChanged: {
                            if (active) targetRow = row.index
                            else if (targetRow >= 0) root.ed.move(row.index, targetRow)
                        }
                        onCanceled: targetRow = -1
                    }
                }
                Art { Layout.preferredWidth: 36; Layout.preferredHeight: 36; url: row.model.artwork || "" }
                ColumnLayout {
                    Layout.minimumWidth: 0
                    Layout.fillWidth: true
                    spacing: 2
                    LabelText { text: row.model.trackTitle || ""; Layout.fillWidth: true }
                    LabelText { text: row.model.artist || ""; color: Ui.muted; Layout.fillWidth: true; size: 11 }
                }
                Action { visible: rows.draft; text: "↑"; extent: 24; Layout.preferredWidth: 24; enabled: row.index > 0; label: Ui.t("Выше","Up"); onClicked: root.ed.move(row.index,row.index-1) }
                Action { visible: rows.draft; text: "↓"; extent: 24; Layout.preferredWidth: 24; enabled: row.index + 1 < rows.count; label: Ui.t("Ниже","Down"); onClicked: root.ed.move(row.index,row.index+1) }
                Action {
                    symbol: rows.draft ? "queue/queue-close" : "party/plus"
                    extent: 28
                    iconSize: 16
                    label: rows.draft ? Ui.t("Убрать","Remove") : Ui.t("Добавить","Add")
                    onClicked: rows.draft ? root.ed.remove(row.index) : root.ed.add(row.index)
                }
            }
        }
        LabelText {
            visible: !rows.count
            anchors.centerIn: parent
            width: parent.width - 16
            horizontalAlignment: Text.AlignHCenter
            color: Ui.muted
            wrapMode: Text.Wrap
            text: root.ed.busy || (!rows.draft && root.ed.searching) ? Ui.t("Загрузка…","Loading…") :
                  rows.draft ? Ui.t("Добавь треки из списка справа","Add tracks from the right") :
                  root.ed.tab === 1 && !root.ed.query ? Ui.t("Введи название или артиста","Enter a title or artist") :
                  Ui.t("Нет подходящих треков","No matches")
        }
    }
    contentItem: ColumnLayout {
        spacing: 12
        RowLayout {
            spacing: 12
            Art {
                Layout.preferredWidth: 62
                Layout.preferredHeight: 62
                url: root.ed.cover
                tint: false
                TapHandler { enabled: root.ed.remote && !root.ed.busy; onTapped: file.open() }
            }
            ColumnLayout {
                Layout.fillWidth: true
                spacing: 4
                Field {
                    id: name
                    objectName: "listNameField"
                    enabled: !root.ed.busy && !root.guard
                    Layout.fillWidth: true
                    maximumLength: 100
                    text: root.ed.title
                    placeholderText: Ui.t("Название плейлиста","Playlist name")
                    onTextEdited: root.ed.rename(text)
                }
                LabelText {
                    text: (root.ed.remote ? root.ed.existing ? "SoundCloud" : Ui.t("Приватный SoundCloud","Private SoundCloud") :
                          Ui.t("На компьютере","On this PC")) + "   ·   " + Ui.library + " " + root.ed.rows.count + "   ·   " + root.ed.duration
                    color: Ui.muted
                    size: 12
                }
            }
            Action { visible: root.ed.remote; enabled: !root.ed.busy && !root.guard; text: Ui.t("Обложка","Artwork"); onClicked: file.open() }
            Action { objectName: "closeListEditor"; symbol: "party/close"; label: Ui.close; onClicked: root.exitEditor() }
        }
        RowLayout {
            enabled: !root.ed.busy && !root.guard && root.ed.error !== "list_unverified"
            spacing: 14
            ColumnLayout {
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                Layout.minimumWidth: 0
                Layout.fillHeight: true
                LabelText { text: Ui.t("В плейлисте","In this playlist"); size: 16; Layout.preferredHeight: 36 }
                Rows { draft: true; Layout.fillHeight: true; Layout.fillWidth: true }
            }
            ColumnLayout {
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                Layout.minimumWidth: 0
                Layout.fillHeight: true
                Choice {
                    Layout.fillWidth: true
                    visible: Player.online
                    labels: root.ed.remote && root.ed.existing ? [Ui.t("Лайки","Likes"),Ui.search,Ui.t("Похожие","Related")] :
                            [root.ed.remote ? Ui.t("Лайки","Likes") : Ui.library,Ui.search]
                    selected: root.ed.tab
                    onChosen: i => root.ed.find("",i)
                }
                SearchField {
                    Layout.fillWidth: true
                    visible: root.ed.tab !== 2
                    text: root.ed.query
                    onClearRequested: root.ed.find("", root.ed.tab)
                    placeholderText: root.ed.tab === 1 ? Ui.search + " · SoundCloud" : Ui.t("Фильтр библиотеки","Filter library")
                    onTextEdited: root.ed.find(text, root.ed.tab)
                }
                Rows { draft: false; Layout.fillHeight: true; Layout.fillWidth: true }
            }
        }
        LabelText {
            visible: !!root.ed.error
            Layout.fillWidth: true
            color: "#ffb9a2"
            wrapMode: Text.Wrap
            text: root.messages[root.ed.error] || root.ed.error
        }
        RowLayout {
            Action {
                visible: !root.guard && root.ed.remote && root.ed.existing && root.ed.error !== "list_unverified"
                symbol: "settings/theme-delete"
                label: Ui.t("Удалить из SoundCloud","Delete from SoundCloud")
                enabled: !root.ed.busy
                onClicked: root.guard = "delete"
            }
            LabelText {
                Layout.fillWidth: true
                wrapMode: Text.Wrap
                color: root.guard ? Ui.ink : Ui.muted
                text: root.guard === "discard" ? Ui.t("Закрыть без сохранения?","Discard your changes?") :
                      root.guard === "delete" ? Ui.t("Навсегда удалить плейлист из SoundCloud?","Permanently delete this playlist from SoundCloud?") :
                      root.ed.dirty ? Ui.t("Есть несохранённые изменения","Unsaved changes") : ""
            }
            Action { text: Ui.t("Отмена","Cancel"); enabled: !root.ed.busy; onClicked: root.exitEditor() }
            Action {
                visible: !!root.guard
                text: root.guard === "delete" ? Ui.t("Удалить","Delete") : Ui.t("Не сохранять","Discard")
                enabled: !root.ed.busy
                onClicked: { if (root.guard === "delete") root.ed.erase(); else root.ed.discard(); root.guard = "" }
            }
            Action {
                id: save
                objectName: "saveListEditor"
                visible: root.guard !== "delete"
                primary: true
                text: root.ed.busy ? "…" : Ui.t("Сохранить","Save")
                enabled: visible && !!name.text.trim() && root.ed.dirty && !root.ed.busy
                onClicked: { root.guard = ""; root.ed.save() }
            }
        }
    }
}
