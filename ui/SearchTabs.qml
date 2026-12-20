pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Item {
    id: tabs
    implicitHeight: 40
    readonly property var labels: [Ui.t("Всё", "All"), Ui.library, Ui.playlists, Ui.t("Артисты", "Artists")]
    Rectangle {
        anchors.bottom: parent.bottom
        width: parent.width
        height: 1
        color: Ui.hover
    }
    Row {
        id: buttons
        spacing: 6
        Repeater {
            id: options
            model: tabs.labels
            delegate: Action {
                id: tab
                required property int index
                required property string modelData
                objectName: "searchTab" + index
                selected: Ui.searchTab === index
                label: modelData
                width: title.implicitWidth + 26
                height: 34
                flatStyle: true
                surface: "transparent"
                onClicked: Ui.searchTab = index
                contentItem: LabelText {
                    id: title
                    horizontalAlignment: Text.AlignHCenter
                    text: tab.label
                    font.weight: Font.Bold
                    color: tab.selected || tab.hovered ? Ui.ink : Ui.settingsHint
                }
            }
        }
    }
    Rectangle {
        readonly property Item current: options.count ? options.itemAt(Ui.searchTab) : null
        anchors.bottom: parent.bottom
        x: (current?.x ?? 0) + 10
        width: Math.max(0, (current?.width ?? 0) - 20)
        height: 3
        radius: 2
        color: Ui.bright
        Behavior on x { NumberAnimation { duration: Ui.reduced ? 0 : 210; easing.type: Easing.OutCubic } }
        Behavior on width { NumberAnimation { duration: Ui.reduced ? 0 : 210; easing.type: Easing.OutCubic } }
    }
}
