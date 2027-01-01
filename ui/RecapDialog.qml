pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Dialogs as Native
import QtQuick.Layouts
import SeWer

Popup {
    id: dialog
    enter: Transition {
        NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Ui.reduced ? 0 : 140 }
        NumberAnimation { property: "scale"; from: 0.91; to: 1; duration: Ui.reduced ? 0 : 350; easing.type: Easing.OutBack }
    }
    objectName: "recapDialog"
    parent: Overlay.overlay
    anchors.centerIn: parent
    required property var snapshot
    property int theme: 0
    property bool busy: false
    property string status: ""
    readonly property real side: Math.min(540, parent.width - 80, (parent.height - 155) * 0.8)
    width: Math.max(405, side + 32)
    height: side * 1.25 + 115
    modal: true
    focus: true
    padding: 16
    closePolicy: busy ? Popup.NoAutoClose : Popup.CloseOnEscape | Popup.CloseOnPressOutside
    background: PopupSurface { radius: 16 }
    function save(file: url) {
        busy = true
        exporter.save(card, file)
    }
    RecapExport {
        id: exporter
        onFinished: (success, copied) => {
            dialog.busy = false
            dialog.status = success ? (copied ? Ui.t("Скопировано", "Copied") : Ui.t("Карточка сохранена", "Card saved")) :
                Ui.t("Не получилось. Попробуй ещё раз.", "Couldn’t export. Try again.")
        }
    }
    Native.FileDialog {
        id: filePicker
        fileMode: Native.FileDialog.SaveFile
        title: Ui.t("Сохранить итоги", "Save recap")
        nameFilters: ["PNG (*.png)"]
        defaultSuffix: "png"
        onAccepted: dialog.save(selectedFile)
    }
    contentItem: ColumnLayout {
        spacing: 9
        RowLayout {
            Layout.fillWidth: true
            spacing: 8
            Repeater {
                model: ["#bba0ff", "#ffae85", "#75e3cc"]
                delegate: Action {
                    id: swatch
                    required property int index
                    required property string modelData
                    objectName: "recapSwatch" + index
                    extent: 27
                    flatStyle: true
                    enabled: !dialog.busy
                    label: [Ui.t("Сирень", "Lilac"), Ui.t("Закат", "Sunset"), Ui.t("Мята", "Mint")][index]
                    selected: dialog.theme === index
                    onClicked: { dialog.theme = index; dialog.status = "" }
                    contentItem: Rectangle {
                        radius: width / 2
                        color: swatch.modelData
                        scale: 1 + .10 * swatch.motion - .18 * swatch.pressure
                        border.color: Ui.ink
                        border.width: swatch.selected ? 2 : 0
                        Rectangle { visible: swatch.selected; anchors.centerIn: parent; width: 8; height: 8; radius: 4; color: "#222232" }
                    }
                }
            }
            LabelText { Layout.fillWidth: true; color: Ui.settingsHint; size: 12; text: "1080 × 1350" }
            Action {
                symbol: "party/close"
                extent: 28
                flatStyle: true
                enabled: !dialog.busy
                label: Ui.close
                onClicked: dialog.close()
            }
        }
        Item {
            Layout.alignment: Qt.AlignHCenter
            Layout.preferredWidth: dialog.side
            Layout.preferredHeight: dialog.side * 1.25
            RecapCard {
                id: card
                objectName: "recapCard"
                transformOrigin: Item.TopLeft
                scale: dialog.side / width
                snapshot: dialog.snapshot
                theme: dialog.theme
            }
        }
        RowLayout {
            Layout.fillWidth: true
            enabled: !dialog.busy
            LabelText {
                objectName: "recapExportStatus"
                Layout.fillWidth: true
                Layout.minimumWidth: 0
                color: Ui.settingsHint
                size: 12
                wrapMode: Text.Wrap
                text: dialog.status
            }
            Action {
                objectName: "recapCopy"
                text: Ui.t("Копировать", "Copy")
                extent: 34
                onClicked: { dialog.busy = true; exporter.copy(card) }
            }
            Action {
                text: Ui.t("Сохранить PNG", "Save PNG")
                primary: true
                extent: 34
                onClicked: filePicker.open()
            }
        }
    }
}
