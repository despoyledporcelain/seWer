pragma ComponentBehavior: Bound
import QtQuick
import QtQuick.Controls.Basic
import QtQuick.Layouts
import SeWer

Item {
    id: root
    objectName: "historyStrip"
    readonly property var entries: Player.library.recent
    property real arrival: 1
    property string selectedKey: ""
    readonly property int selected: Math.max(0, entries.findIndex(entry => entry.key === selectedKey))
    readonly property var current: entries[selected] || ({})
    readonly property bool available: !!current.key && (!!current.path || Player.online)
    readonly property bool canPlay: available && !Player.resolving && !Player.room.guest
    readonly property bool nowPlaying: current.key === Player.currentKey && Player.playing
    readonly property real side: Math.max(72, Math.min(154, width * 0.21))
    implicitHeight: entries.length ? side + 78 : 0

    function select(offset: int) {
        const next = root.selected + offset
        if (next < 0 || next >= entries.length) return
        selectedKey = entries[next].key
        cards.itemAt(next)?.forceActiveFocus(Qt.TabFocusReason)
    }

    Item {
        width: root.width
        height: root.side + 12
        clip: true
        Repeater {
            id: cards
            model: root.entries
            delegate: AbstractButton {
                id: card
                required property int index
                required property var modelData
                readonly property int offset: index - root.selected
                objectName: "recentCard" + index
                width: root.side
                height: root.side
                x: (root.width - width) / 2 + offset * width * 0.72
                z: 5 - Math.abs(offset)
                scale: 1 - Math.abs(offset) * 0.13
                readonly property real phase: root.arrival >= 1 ? 1 :
                    Math.max(0, Math.min(1, (root.arrival - Math.min(0.32, index * 0.065)) / 0.68))
                property real shade: 1 - Math.abs(offset) * 0.13
                opacity: shade * Ui.waveFade(phase)
                y: 6 + Ui.waveLift(phase)
                hoverEnabled: true
                Accessible.name: modelData.title + " · " + modelData.artist
                Accessible.role: Accessible.Button
                Accessible.selected: offset === 0
                onClicked: {
                    if (offset === 0 && root.available) Ui.openRow(modelData.row, modelData.key, false)
                    else root.selectedKey = modelData.key
                }
                Keys.onLeftPressed: root.select(-1)
                Keys.onRightPressed: root.select(1)
                Keys.onReturnPressed: click()
                Keys.onEnterPressed: click()
                transform: Rotation {
                    origin.x: card.width / 2
                    origin.y: card.height / 2
                    axis { x: 0; y: 1; z: 0 }
                    angle: -Math.sign(card.offset) * 28
                    Behavior on angle { NumberAnimation { duration: Ui.reduced ? 0 : 240; easing.type: Easing.OutCubic } }
                }
                Behavior on x { NumberAnimation { duration: Ui.reduced ? 0 : 240; easing.type: Easing.OutCubic } }
                Behavior on scale { NumberAnimation { duration: Ui.reduced ? 0 : 240; easing.type: Easing.OutCubic } }
                Behavior on shade { NumberAnimation { duration: Ui.reduced ? 0 : 180 } }
                ButtonMotion { id: cardFeedback; over: card.hovered; held: card.down }
                background: Art {
                    scale: 1 + .026 * cardFeedback.motion - .06 * cardFeedback.pressure
                    url: card.modelData.coverUrl
                    sleeveKey: card.modelData.key
                    pixels: 320
                    radius: Math.min(16, Ui.radius)
                    Rectangle {
                        anchors.fill: parent
                        radius: parent.radius
                        color: card.hovered ? Ui.fill : "transparent"
                        border.width: card.visualFocus ? 2 : 1
                        border.color: card.visualFocus ? Ui.ink : Ui.hover
                    }
                }
            }
        }
    }

    RowLayout {
        id: details
        anchors.top: parent.top
        anchors.topMargin: root.side + 17
        readonly property real phase: Math.max(0, (root.arrival - 0.23) / 0.77)
        opacity: Ui.waveFade(phase)
        transform: Translate { y: Ui.waveLift(details.phase) }
        anchors.horizontalCenter: parent.horizontalCenter
        width: Math.min(408, root.width - 24)
        spacing: 16
        ColumnLayout {
            Layout.fillWidth: true
            Layout.minimumWidth: 0
            spacing: 2
            LabelText { text: root.current.title || ""; size: 16; Layout.fillWidth: true }
            LabelText {
                Layout.fillWidth: true
                text: root.available ? root.current.artist || Ui.t("Неизвестно", "Unknown") :
                                      Ui.t("Подключи SoundCloud", "Connect SoundCloud")
                color: Ui.muted
            }
        }
        Action {
            objectName: "recentPlay"
            primary: true
            symbol: root.nowPlaying ? "pause" : "play"
            text: root.nowPlaying ? Ui.t("Пауза", "Pause") : Ui.t("Слушать", "Play")
            enabled: root.canPlay
            extent: 34
            iconSize: 17
            onClicked: Player.playRow(root.current.row)
        }
    }
}
