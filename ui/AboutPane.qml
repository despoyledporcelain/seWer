import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: root
    property int expanded: -1
    property bool open: false
    spacing: 14
    SettingGroup {
        objectName: "info"
        heading: ""
        RowLayout {
            Layout.fillWidth: true
            spacing: 16
            Image {
                source: "qrc:/sewer/assets/icon.png"
                sourceSize: Qt.size(192,192)
                Layout.preferredWidth: 86
                Layout.preferredHeight: 86
                asynchronous: true
                visible: status === Image.Ready
                Accessible.ignored: true
                rotation: pointer.hovered && !Ui.reduced ? -5 : 0
                Behavior on rotation { NumberAnimation { duration: Ui.reduced ? 0 : 150 } }
                HoverHandler { id: pointer }
            }
            ColumnLayout {
                Layout.fillWidth: true
                LabelText { Layout.fillWidth: true; size: 24; font.weight: Font.ExtraBold; text: qsTr("seWer") }
                LabelText { Layout.fillWidth: true; color: Ui.settingsHint; text: Player.version ? qsTr("Qt Quick · %1").arg(Player.version) : qsTr("Qt Quick") }
            }
            ColumnLayout {
                Layout.fillWidth: false
                Layout.preferredWidth: 132
                SettingButton { text: Ui.t("Сайт","Website"); extent: 32; Layout.fillWidth: true; onClicked: Qt.openUrlExternally("https://sewer-player.vercel.app/") }
                SettingButton { text: qsTr("GitHub"); extent: 32; Layout.fillWidth: true; onClicked: Qt.openUrlExternally("https://github.com/despoyledporcelain/seWer") }
            }
        }
    }
    SettingGroup {
        objectName: "releases"
        heading: ""
        SettingButton {
            text: Ui.settingsCatalog.groups.releases[Ui.ru ? 1 : 2]
            symbol: "topbar/history"
            Layout.fillWidth: true
            selected: root.open
            onClicked: root.open = !root.open
        }
        Repeater {
            model: root.open ? Player.releases : []
            delegate: ColumnLayout {
                required property var modelData
                required property int index
                Layout.fillWidth: true
                SettingButton {
                    Layout.fillWidth: true
                    text: modelData.version
                    selected: root.expanded === index
                    onClicked: root.expanded = selected ? -1 : index
                }
                LabelText {
                    visible: root.expanded === index
                    Layout.fillWidth: true
                    wrapMode: Text.Wrap
                    text: Ui.ru ? modelData.ru : modelData.en
                    color: Ui.settingsHint
                }
            }
        }
    }
    LabelText {
        id: credits
        objectName: "settingsCredits"
        property real scrollOffset: 0
        transform: Translate { y: credits.scrollOffset }
        text: qsTr("Qt · FFmpeg · SoundTouch · Icons8")
        size: 11
        color: Ui.settingsHint
    }
}
