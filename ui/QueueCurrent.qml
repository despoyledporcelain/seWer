import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

ItemDelegate {
    id: current
    ButtonMotion { id: rowFeedback; over: current.hovered; held: current.down }
    objectName: "queueCurrent"
    implicitHeight: 54
    padding: 7
    rightPadding: 12
    hoverEnabled: true
    enabled: !Player.room.guest
    readonly property bool showAction: !Player.room.guest && (hovered || visualFocus || !Player.playing)
    Accessible.name: (Player.resolving ? Ui.t("Отменить загрузку", "Cancel loading") : Ui.play) + " · " + Ui.title + " · " + Ui.artist
    onClicked: Player.toggle()
    background: Rectangle {
        radius: Math.min(14, Ui.radius)
        gradient: Gradient {
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: Ui.alpha(Ui.glassLight, .19) }
            GradientStop { position: 1; color: Ui.alpha(Ui.glassReflection, current.hovered ? .15 : .065) }
        }
        border.color: current.visualFocus ? Ui.ink : Ui.glassEdge
    }
    contentItem: RowLayout {
        spacing: 10
        Art {
            Layout.preferredWidth: 40
            Layout.preferredHeight: 40
            radius: Math.min(9, Ui.radius)
            url: Player.track.coverUrl || ""
            sleeveKey: Player.currentKey
        }
        ColumnLayout {
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            spacing: 2
            LabelText { text: Ui.title; Layout.fillWidth: true; Layout.minimumWidth: 0; size: 14; font.weight: Font.Bold }
            LabelText { text: Ui.artist; Layout.fillWidth: true; Layout.minimumWidth: 0; size: 12; color: Ui.settingsHint }
        }
        Item {
            Layout.preferredWidth: 16
            Layout.preferredHeight: 16
            Glyph {
                progress: rowFeedback.motion
                pressure: rowFeedback.pressure
                anchors.fill: parent
                visible: current.showAction
                name: Player.resolving ? "player/search-clear" : Player.playing ? "pause" : "play"
                ink: Ui.glassLight
            }
            Row {
                id: bars
                visible: !current.showAction
                LevelMeter { id: demand; shown: bars.visible }
                readonly property var levels: demand.active ? Player.levels : []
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
                        height: !visible || !Player.playing ? 4 : Ui.reduced ? (index === 1 ? 14 : 8) : 4 + 10 * (bars.levels[index] || 0)
                        color: Ui.glassLight
                    }
                }
            }
        }
    }
}
