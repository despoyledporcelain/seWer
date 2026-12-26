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
    property string mode: ""
    property var options: ({})
    property string error: ""
    property real received: 0
    property real total: 0
    readonly property bool originalAvailable: options.original === true
    readonly property bool mp3Available: options.mp3 === true
    readonly property bool highAvailable: options.high === true
    readonly property bool lowAvailable: options.low === true
    readonly property bool modeAvailable: mode === "original" ? originalAvailable :
                                          mode === "mp3" ? mp3Available :
                                          mode === "high" ? highAvailable :
                                          mode === "low" ? lowAvailable : false
    readonly property string extension: mode === "original" ? (options.originalExtension || "") :
                                        mode === "mp3" ? "mp3" :
                                        mode ? "m4a" : ""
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
        options = ({})
        mode = ""
        Player.prepareDownload(track.id)
    }
    function choose(value) {
        if (dialog.busy || dialog.checking) return
        dialog.mode = value
        if (dialog.error) dialog.error = ""
    }
    function save() {
        if (!saveButton.enabled) return
        if (!mode) { checkFormat(); return }
        busy = true
        error = ""
        received = 0
        total = 0
        filename.text = stem
        Player.download(track.id, stem, mode)
    }
    onOpened: {
        suggestName()
        checkFormat()
        filename.forceActiveFocus()
        filename.selectAll()
    }
    Connections {
        target: Player
        function onDownloadReady(info, problem) {
            dialog.checking = false
            dialog.options = info || ({})
            dialog.error = problem
            if (problem) return
            dialog.mode = dialog.originalAvailable ? "original" :
                          dialog.highAvailable ? "high" :
                          dialog.lowAvailable ? "low" :
                          dialog.mp3Available ? "mp3" : ""
        }
        function onDownloadProgress(got, size) {
            dialog.received = got
            dialog.total = size
        }
        function onDownloadFinished(problem) {
            dialog.busy = false
            dialog.error = problem
            if (!problem || problem === "cancelled") dialog.close()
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
        LabelText { text: Ui.t("Качество", "Quality"); size: 12; color: Ui.muted }
        RowLayout {
            Layout.fillWidth: true
            spacing: 6
            Action {
                objectName: "downloadOriginal"
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                extent: 30
                textSize: 12
                text: Ui.t("Оригинал", "Original")
                selected: dialog.mode === "original"
                enabled: !dialog.busy && !dialog.checking && dialog.originalAvailable
                onClicked: dialog.choose("original")
            }
            Action {
                objectName: "downloadMp3"
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                extent: 30
                textSize: 12
                text: "MP3"
                selected: dialog.mode === "mp3"
                enabled: !dialog.busy && !dialog.checking && dialog.mp3Available
                onClicked: dialog.choose("mp3")
            }
            Action {
                objectName: "downloadHigh"
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                extent: 30
                textSize: 12
                text: Ui.t("Высокое", "High")
                selected: dialog.mode === "high"
                enabled: !dialog.busy && !dialog.checking && dialog.highAvailable
                onClicked: dialog.choose("high")
            }
            Action {
                objectName: "downloadLow"
                Layout.fillWidth: true
                Layout.preferredWidth: 1
                extent: 30
                textSize: 12
                text: Ui.t("Низкое", "Low")
                selected: dialog.mode === "low"
                enabled: !dialog.busy && !dialog.checking && dialog.lowAvailable
                onClicked: dialog.choose("low")
            }
        }
        LabelText {
            Layout.fillWidth: true
            size: 11
            color: Ui.muted
            wrapMode: Text.Wrap
            text: dialog.mode === "original" ? Ui.t("Файл автора без перекодирования.", "The uploader's file without re-encoding.") :
                  dialog.mode === "mp3" ? Ui.t("MP3 320 кбит/с из потока, с обложкой. Это не оригинал.", "MP3 320 kbps from the stream, with cover art. Not the original.") :
                  dialog.mode === "high" ? Ui.t("Поток AAC 160 кбит/с, сохраняется как M4A.", "AAC 160 kbps stream, saved as M4A.") :
                  dialog.mode === "low" ? Ui.t("Поток AAC 96 кбит/с, сохраняется как M4A.", "AAC 96 kbps stream, saved as M4A.") :
                  dialog.checking ? Ui.t("Проверяем доступные варианты…", "Checking available options…") :
                  Ui.t("У этого трека нет доступных вариантов.", "No download options for this track.")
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
                if (!dialog.busy && dialog.error) dialog.error = ""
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
            Action {
                text: dialog.busy ? Ui.t("Отменить", "Cancel") : Ui.t("Отмена", "Cancel")
                onClicked: {
                    if (dialog.busy) Player.cancelDownload()
                    else dialog.close()
                }
            }
            Action {
                id: saveButton
                objectName: "saveDownload"
                primary: true
                enabled: !dialog.busy && !dialog.checking && !!dialog.stem && !!Player.downloadFolder &&
                         !["no_download", "format"].includes(dialog.error) &&
                         (dialog.mode ? dialog.modeAvailable : !!dialog.error)
                text: dialog.busy ? Ui.t("Скачивание…", "Downloading…") :
                      !dialog.mode && dialog.error ? Ui.t("Повторить", "Retry") : Ui.t("Скачать", "Download")
                onClicked: dialog.save()
            }
        }
    }
}
