import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import SeWer

ListView {
    id: queue
    readonly property var details: Player.room.state
    clip: true
    reuseItems: true
    spacing: 4
    model: details.queue
    boundsBehavior: Flickable.StopAtBounds
    ScrollBar.vertical: LiquidScrollBar { id: queueScroll; view: queue }
    EmptyState {
        visible: !queue.count
        symbol: "queue/toggle"
        title: Ui.t("Очередь пуста", "Queue is empty")
    }
    delegate: ColumnLayout {
        id: entry
        transform: Translate { y: queueScroll.displacement(entry.y + entry.height / 2) }
        required property var modelData
        required property int index
        readonly property bool own: !Player.room.guest || modelData.memberId === queue.details.memberId
        width: queue.width - 6
        spacing: 3
        LabelText { text: entry.modelData.track.title; Layout.fillWidth: true }
        RowLayout {
            Layout.fillWidth: true
            spacing: 2
            LabelText { text: entry.modelData.name; color: Ui.muted; Layout.fillWidth: true; size: 11 }
            Action { visible: !Player.room.guest; extent: 24; iconSize: 14; symbol: "play"; label: Ui.t("Слушать","Play"); onClicked: Player.room.action("play", entry.index) }
            Action { visible: entry.own; enabled: entry.index > 0; symbol: "party/back"; iconRotation: 90; iconSize: 15; extent: 24; Layout.preferredWidth: 24; label: Ui.t("Вверх","Up"); onClicked: Player.room.action("up", entry.index) }
            Action { visible: entry.own; enabled: entry.index + 1 < queue.count; symbol: "party/back"; iconRotation: -90; iconSize: 15; extent: 24; Layout.preferredWidth: 24; label: Ui.t("Вниз","Down"); onClicked: Player.room.action("down", entry.index) }
            Action { visible: entry.own; extent: 24; iconSize: 14; symbol: "party/close"; label: Ui.t("Удалить","Remove"); onClicked: Player.room.action("remove", entry.index) }
        }
    }
}
