import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

Popup {
    id: dialog
    objectName: "downloadDialog"
    required property var track
    required property var messages
    property bool busy: false
    property bool checking: false
    property bool manual: false
    property string extension: ""
    property string error: ""
    property real received: 0
    property real total: 0
    readonly property string stem: Player.fileStem(filename.text)
    readonly property string suffix: extension ? "." + extension : ""
    readonly property string displayName: stem + (stem.toLowerCase().endsWith(suffix) ? "" : suffix)
    anchors.centerIn: parent
    width: Math.min(384, parent.width - 32)
    modal: true
    focus: true
    padding: 16
    closePolicy: busy ? Popup.NoAutoClose : Popup.CloseOnEscape | Popup.CloseOnPressOutside
    background: Rectangle { radius: 14; color: Ui.popup; border.color: Ui.fill }

    function suggestName() {
        if (manual) return
        const by = artist.text.trim()
        const parts = [by === "—" ? "" : by, title.text.trim()].filter(Boolean)
        filename.text = Player.fileStem(parts.join(" - ")) || "track"
    }
    function checkFormat() {
        error = ""
        checking = true
        Player.prepareDownload(track.id)
    }
    function save() {
        if (!saveButton.enabled) return
        if (!extension) { checkFormat(); return }
        busy = true
        error = ""
        received = 0
        total = 0
        filename.text = stem
        Player.download(track.id, stem)
    }
    onOpened: {
        suggestName()
        checkFormat()
        filename.forceActiveFocus()
        filename.selectAll()
    }
    Connections {
        target: Player
        function onDownloadReady(format, problem) {
            dialog.checking = false
            dialog.extension = format
            dialog.error = problem
        }
        function onDownloadProgress(got, size) {
            dialog.received = got
            dialog.total = size
        }
        function onDownloadFinished(problem) {
            dialog.busy = false
            dialog.error = problem
            if (!problem) dialog.close()
        }
        function onAccountChanged() { dialog.close() }
    }
    contentItem: ColumnLayout {
        spacing: 10
        RowLayout {
            spacing: 12
            Art {
                Layout.preferredWidth: 56
                Layout.preferredHeight: 56
                radius: 9
                url: dialog.track.cover || ""
            }
            ColumnLayout {
                spacing: 3
                Layout.fillWidth: true
                enabled: !dialog.busy
                Field {
                    id: title
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    implicitHeight: 29
                    font.bold: true
                    placeholderText: Ui.t("Название", "Title")
                    text: dialog.track.title || ""
                    onTextEdited: dialog.suggestName()
                }
                Field {
                    id: artist
                    Layout.fillWidth: true
                    Layout.minimumWidth: 0
                    implicitHeight: 27
                    color: Ui.muted
                    placeholderText: Ui.t("Автор", "Artist")
                    text: dialog.track.artist || ""
                    onTextEdited: dialog.suggestName()
                }
            }
        }
        RowLayout {
            LabelText { text: Ui.t("Папка", "Folder"); size: 12; color: Ui.muted }
            LabelText { Layout.fillWidth: true; Layout.minimumWidth: 0; text: Player.downloadFolder; elide: Text.ElideMiddle; size: 12 }
            Action {
                extent: 28
                enabled: !dialog.busy
                text: Ui.t("Изменить", "Change")
                onClicked: Ui.downloadsRequested()
            }
        }
        LabelText { text: Ui.t("Имя файла", "File name"); size: 12; color: Ui.muted }
        Field {
            id: filename
            objectName: "downloadName"
            enabled: !dialog.busy
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            maximumLength: 160
            placeholderText: Ui.t("Имя файла", "File name")
            rightPadding: format.width + 20
            onTextEdited: {
                dialog.manual = true
                if (dialog.extension) dialog.error = ""
            }
            onAccepted: dialog.save()
            LabelText {
                id: format
                text: dialog.stem.toLowerCase().endsWith(dialog.suffix) ? "" : dialog.suffix
                anchors.verticalCenter: parent.verticalCenter
                anchors.right: parent.right
                anchors.rightMargin: 10
                color: Ui.muted
            }
        }
        LabelText {
            Layout.fillWidth: true
            size: 12
            color: dialog.error ? "#ffa698" : Ui.muted
            wrapMode: Text.Wrap
            text: dialog.error ? dialog.messages[dialog.error] || Ui.t("Не удалось скачать", "Download failed") :
                  dialog.checking ? Ui.t("Проверяем формат…", "Checking format…") :
                  dialog.busy ? dialog.total > 0 ? Math.floor(100 * dialog.received / dialog.total) + "%" :
                      dialog.received > 0 ? (dialog.received / 1048576).toFixed(1) + Ui.t(" МБ", " MB") :
                      Ui.t("Получаем ссылку…", "Getting download link…") :
                  dialog.stem !== filename.text ? dialog.displayName :
                  Ui.t("Название и автор меняют только имя файла.", "Title and artist only affect the file name.")
        }
        ProgressBar {
            Layout.fillWidth: true
            visible: dialog.busy
            indeterminate: visible && dialog.total <= 0 && !Ui.reduced
            value: dialog.total > 0 ? dialog.received / dialog.total : 0
        }
        RowLayout {
            Layout.alignment: Qt.AlignRight
            spacing: 8
            Action { enabled: !dialog.busy; text: Ui.t("Отмена", "Cancel"); onClicked: dialog.close() }
            Action {
                id: saveButton
                objectName: "saveDownload"
                primary: true
                enabled: !dialog.busy && !dialog.checking && !!dialog.stem && !!Player.downloadFolder &&
                         !["no_download", "format"].includes(dialog.error)
                text: dialog.busy ? Ui.t("Скачивание…", "Downloading…") :
                      !dialog.extension && dialog.error ? Ui.t("Повторить", "Retry") : Ui.t("Скачать", "Download")
                onClicked: dialog.save()
            }
        }
    }
}
