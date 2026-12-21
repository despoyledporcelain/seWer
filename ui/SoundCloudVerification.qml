pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

Popup {
    id: dialog
    objectName: "soundCloudVerification"
    parent: Overlay.overlay
    anchors.centerIn: parent
    width: Math.min(524, parent.width - 32)
    height: Math.min(600, parent.height - 32)
    padding: 18
    modal: true
    focus: true
    z: 100
    closePolicy: Popup.NoAutoClose
    Overlay.modal: Rectangle {
        color: "#99050810"
        Behavior on opacity { NumberAnimation { duration: Ui.reduced ? 0 : 160 } }
    }
    background: Rectangle {
        radius: 22
        color: Ui.popup
        border.color: Ui.hover
    }
    enter: Transition {
        NumberAnimation { property: "opacity"; from: 0; to: 1; duration: Ui.reduced ? 0 : 150 }
        NumberAnimation { property: "scale"; from: 0.94; to: 1; duration: Ui.reduced ? 0 : 240; easing.type: Easing.OutCubic }
    }
    exit: Transition {
        NumberAnimation { property: "opacity"; to: 0; duration: Ui.reduced ? 0 : 130 }
        NumberAnimation { property: "scale"; to: 0.97; duration: Ui.reduced ? 0 : 130 }
    }
    // Show native content only after the card has reached its final geometry.
    onOpened: Player.showVerification(host)
    contentItem: ColumnLayout {
        spacing: 14
        focus: true
        Keys.onEscapePressed: Player.cancelVerification()
        RowLayout {
            spacing: 12
            Image {
                source: "qrc:/sewer/assets/settings-star.png"
                sourceSize: Qt.size(80, 80)
                Layout.preferredWidth: 36
                Layout.preferredHeight: 36
                fillMode: Image.PreserveAspectFit
                Accessible.ignored: true
            }
            ColumnLayout {
                spacing: 2
                Layout.fillWidth: true
                LabelText {
                    Layout.fillWidth: true
                    text: Ui.t("Проверка SoundCloud", "SoundCloud verification")
                    size: 18
                    font.weight: Font.Bold
                }
                LabelText {
                    Layout.fillWidth: true
                    text: Ui.t("Пройди проверку, чтобы продолжить", "Complete the check to continue")
                    size: 12
                    color: Ui.muted
                }
            }
            Action {
                objectName: "cancelVerification"
                symbol: "party/close"
                label: Ui.t("Отменить проверку", "Cancel verification")
                extent: 32
                onClicked: Player.cancelVerification()
            }
        }
        Item {
            Layout.fillWidth: true
            Layout.fillHeight: true
            WindowContainer {
                objectName: "verificationContainer"
                anchors.fill: parent
                visible: dialog.opened
                window: Window {
                    id: host
                    color: Ui.popup
                    flags: Qt.FramelessWindowHint
                }
            }
        }
    }
}
