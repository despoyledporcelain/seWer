import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

ItemDelegate {
    id: current
    objectName: "queueCurrent"
    implicitHeight: 42
    padding: 5
    leftPadding: 7
    rightPadding: 9
    hoverEnabled: true
    enabled: !Player.room.guest
    Accessible.name: Ui.play + " · " + Ui.title + " · " + Ui.artist
    onClicked: Player.toggle()
    background: Rectangle {
        radius: 8
        color: Ui.alpha(Ui.accent, current.hovered ? 0.15 : 0.09)
        border.color: current.visualFocus ? Ui.ink : "transparent"
    }
    contentItem: RowLayout {
        spacing: 8
        Art {
            Layout.preferredWidth: 30
            Layout.preferredHeight: 30
            radius: 6
            url: Player.track.coverUrl || ""
        }
        ColumnLayout {
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            spacing: 2
            LabelText { text: Ui.title; Layout.fillWidth: true; size: 12; font.bold: true }
            LabelText { text: Ui.artist; Layout.fillWidth: true; size: 11; color: Ui.muted }
        }
        Item {
            Layout.preferredWidth: 16
            Layout.preferredHeight: 16
            Glyph {
                anchors.fill: parent
                visible: current.hovered || current.visualFocus
                name: Player.playing ? "pause" : "play"
                ink: Ui.accent
            }
            Row {
                visible: !current.hovered && !current.visualFocus
                anchors.centerIn: parent
                spacing: 2
                height: 14
                Repeater {
                    model: 3
                    Rectangle {
                        required property int index
                        anchors.bottom: parent.bottom
                        width: 3
                        radius: 1.5
                        height: !Player.playing ? 4 : Ui.reduced ? (index === 1 ? 14 : 8) : 4 + 10 * (Player.levels[index] || 0)
                        color: Ui.accent
                    }
                }
            }
        }
    }
}
