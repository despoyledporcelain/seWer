import QtQuick
import SeWer

Item {
    id: row
    required property string body
    required property bool mine
    required property bool joined
    required property double stamp
    required property bool fresh
    height: bubble.height + (joined ? 4 : 11)
    property real lift: 0
    ListView.onAdd: if (fresh && !Ui.reduced) arrive.start()
    NumberAnimation {
        id: arrive
        target: row; property: "lift"
        from: 9; to: 0; duration: 245
        easing.type: Easing.OutBack
        easing.overshoot: 0.75
    }

    Item {
        id: bubble
        readonly property real cap: Math.min(row.width * 0.79, 560)
        readonly property real padding: 14
        width: Math.min(cap, Math.ceil(message.implicitWidth + clock.width + 2 * padding + 10))
        height: Math.max(38, message.height + 17)
        x: row.mine ? row.width - width - 18 : 18
        y: row.height - height - 4
        transform: Translate { y: row.lift }
        Rectangle {
            anchors.fill: parent
            color: Ui.translucentSettings ? Ui.settingsWell : Ui.alpha(Ui.background, .18)
            radius: shell.radius
            topLeftRadius: shell.topLeftRadius
            topRightRadius: shell.topRightRadius
            bottomLeftRadius: shell.bottomLeftRadius
            bottomRightRadius: shell.bottomRightRadius
        }
        Rectangle {
            id: shell
            anchors.fill: parent
            radius: Math.min(21, height / 2)
            topLeftRadius: row.joined && !row.mine ? 6 : radius
            topRightRadius: row.joined && row.mine ? 6 : radius
            bottomLeftRadius: row.mine ? radius : 6
            bottomRightRadius: row.mine ? 6 : radius
            readonly property color tone: row.mine ? Ui.tint(Ui.accent, Ui.ink, .16) : Ui.bright
            readonly property real density: Ui.acrylic ? .72 + Ui.settingsShade : 1
            border.color: Ui.alpha(tone, row.mine ? .16 : .07)
            gradient: Gradient {
                GradientStop { position: 0; color: Ui.alpha(shell.tone, (row.mine ? .28 : .12) * shell.density) }
                GradientStop { position: 1; color: Ui.alpha(shell.tone, (row.mine ? .21 : .08) * shell.density) }
            }
        }
        Text {
            id: message
            x: bubble.padding
            anchors.verticalCenter: parent.verticalCenter
            width: parent.width - 2 * bubble.padding - clock.width - 10
            text: row.body
            textFormat: Text.PlainText
            wrapMode: Text.Wrap
            font.family: Ui.family; font.pixelSize: Math.round(14 * Ui.scale)
            font.weight: Font.Medium
            color: Ui.ink
        }
        LabelText {
            id: clock
            anchors { right: parent.right; rightMargin: 12; bottom: parent.bottom; bottomMargin: 9 }
            style: Text.Normal
            size: 10
            text: Qt.formatTime(new Date(row.stamp), "hh:mm")
            color: Ui.alpha(Ui.ink, .74)
        }
    }
}
