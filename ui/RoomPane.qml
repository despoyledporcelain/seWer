import QtQuick
import QtQuick.Controls
import QtQuick.Layouts
import SeWer

Rectangle {
    id: root
    objectName: "roomPane"
    readonly property var room: Player.room
    readonly property var stateData: room.state
    radius: Ui.radius
    color: "transparent"
    GlassSurface { anchors.fill: parent; inset: true; z: -1 }
    property DockMotion dockMotion
    PanelGrip {
        id: handle
        room: true
        width: parent.width
        motion: root.dockMotion
        visible: !!root.dockMotion && !Ui.classic
        z: 1
    }
    ColumnLayout {
        anchors.fill: parent
        anchors.margins: 13
        anchors.topMargin: handle.visible ? handle.height + 4 : 13
        spacing: 9
        RowLayout {
            Layout.fillWidth: true
            LabelText {
                Layout.fillWidth: true
                text: root.room.active ? root.stateData.code : Ui.room
                size: 20
                color: Ui.bright
            }
            Action {
                visible: root.room.active
                symbol: "party/copy"
                extent: 28
                label: Ui.t("Копировать код","Copy code")
                onClicked: { code.selectAll(); code.copy(); code.deselect() }
            }
            Action { symbol: "party/close"; extent: 28; label: Ui.close; onClicked: Ui.closePanel("party") }
        }
        LabelText {
            visible: root.room.active
            text: root.stateData.status !== "connected" ? Ui.t("Подключение…","Connecting…") :
                  root.room.guest ? Ui.t("Участник","Guest") : Ui.t("Ведущий","Host")
            color: Ui.muted
        }
        Field {
            id: name
            visible: !root.room.active
            Layout.fillWidth: true
            placeholderText: Ui.t("Имя","Name")
            text: Player.username
            maximumLength: 64
        }
        Field {
            id: code
            visible: !root.room.active
            Layout.fillWidth: true
            maximumLength: 10
            placeholderText: Ui.t("Код комнаты","Room code")
            Connections {
                target: Player.room
                function onChanged() { code.text = root.stateData.code }
            }
        }
        Action {
            Layout.fillWidth: true
            visible: !root.room.active
            enabled: root.stateData.status !== "connecting"
            primary: true
            text: code.text.trim() ? Ui.t("Войти","Join") : Ui.t("Создать комнату","Create room")
            onClicked: Player.joinRoom(name.text, code.text)
        }
        Action {
            Layout.fillWidth: true
            visible: root.room.active || root.stateData.status === "connecting"
            extent: 30
            symbol: "party/exit"
            text: root.room.guest ? Ui.t("Выйти","Leave") : Ui.t("Закрыть комнату","Close room")
            onClicked: Ui.editRequested("leave",-1,"")
        }
        Repeater {
            model: root.stateData.members
            delegate: RowLayout {
                required property var modelData
                required property int index
                Layout.fillWidth: true
                LabelText { text: modelData.name; Layout.fillWidth: true }
                Action {
                    visible: !root.room.guest && modelData.id !== root.stateData.memberId
                    symbol: "examples/crown"; extent: 26; iconSize: 16
                    label: Ui.t("Передать управление","Transfer host")
                    onClicked: root.room.action("transfer",index)
                }
            }
        }
        RowLayout {
            visible: root.room.active
            Layout.fillWidth: true
            LabelText { text: Ui.queue; size: 16; Layout.fillWidth: true }
            Action {
                visible: !root.room.guest && root.stateData.queue.length
                text: Ui.t("Очистить","Clear"); extent: 28
                onClicked: root.room.action("clear",0)
            }
        }
        RoomQueue {
            visible: root.room.active
            Layout.fillHeight: true
            Layout.fillWidth: true
        }
        Item { visible: !root.room.active; Layout.fillHeight: true }
    }
}
