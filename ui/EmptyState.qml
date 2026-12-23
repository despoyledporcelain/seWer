import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: root
    required property string title
    property string detail: ""
    property string symbol: ""
    readonly property bool compact: width < 310
    anchors.centerIn: parent
    width: Math.max(0, Math.min(380, parent.width - 20))
    spacing: compact ? 9 : 12

    Rectangle {
        visible: !!root.symbol && root.parent.height > 215 * Ui.scale
        Layout.alignment: Qt.AlignHCenter
        Layout.preferredWidth: root.compact ? 42 : 54
        Layout.preferredHeight: Layout.preferredWidth
        Layout.bottomMargin: 3
        radius: width / 2
        color: Ui.alpha(Ui.accent, .11)
        border.color: Ui.alpha(Ui.accent, .12)
        Glyph {
            anchors.centerIn: parent
            width: parent.width * .46
            height: width
            name: root.symbol
            ink: Ui.bright
            Accessible.ignored: true
        }
    }
    LabelText {
        Layout.fillWidth: true
        Layout.minimumWidth: 0
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        text: root.title
        font.weight: Font.DemiBold
        size: root.compact ? 14 : 17
    }
    LabelText {
        visible: !!text && root.parent.height > 145 * Ui.scale
        Layout.fillWidth: true
        Layout.minimumWidth: 0
        horizontalAlignment: Text.AlignHCenter
        wrapMode: Text.Wrap
        text: root.detail
        size: root.compact ? 12 : 13
        color: Ui.settingsHint
    }
}
