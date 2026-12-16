import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: root
    objectName: "wavePane"
    readonly property var selection: Ui.waveSelection.filter(s => Player.groups.includes(s))
    property bool frozen: false
    readonly property int shape: selection.length ? Player.groups.indexOf(selection[selection.length-1]) + 1 : 0
    readonly property bool active: Player.waveActive && Ui.hasTrack
    spacing: 12
    RowLayout {
        Layout.fillHeight: true
        Layout.fillWidth: true
        spacing: 12
        Rectangle {
            Layout.fillHeight: true
            Layout.preferredWidth: root.width * 0.39
            radius: Ui.radius
            color: Ui.panel
            ColumnLayout {
                anchors.fill: parent
                anchors.margins: 18
                spacing: 9
                Item { visible: !root.active; Layout.fillHeight: true }
                LabelText {
                    text: Ui.wave
                    size: root.active ? 20 : 32
                    Layout.alignment: Qt.AlignHCenter
                }
                Item {
                    visible: root.active
                    Layout.fillWidth: true
                    Layout.fillHeight: true
                    Art {
                        anchors.centerIn: parent
                        width: Math.min(parent.width, parent.height)
                        height: width
                        url: root.active ? Player.track.coverUrl : ""
                        pixels: 600
                        radius: Ui.radius
                        TapHandler { onTapped: Ui.navigate("player") }
                    }
                }
                LabelText {
                    Layout.fillWidth: true
                    horizontalAlignment: Text.AlignHCenter
                    visible: root.active
                    text: Ui.title
                    size: 19
                }
                LabelText {
                    Layout.fillWidth: true
                    horizontalAlignment: Text.AlignHCenter
                    visible: root.active
                    text: Ui.artist
                    color: Ui.muted
                }
                RowLayout {
                    visible: root.active
                    Layout.alignment: Qt.AlignHCenter
                    spacing: 12
                    Action { symbol: Player.liked ? "heart1" : "heart0"; selected: Player.liked; label: Ui.like; onClicked: Player.toggleLike() }
                    Action { symbol: Player.playing ? "pause" : "play"; primary: true; extent: 50; rounding: 25; label: Ui.play; onClicked: Player.toggle() }
                    Action { symbol: "party/close"; label: Ui.t("Исключить трек","Exclude track"); onClicked: Player.hideWaveTrack() }
                }
                Action {
                    primary: true
                    Layout.alignment: Qt.AlignHCenter
                    enabled: !Player.waveBusy && !Player.room.active
                    text: Player.waveBusy ? Ui.t("Подбираю…","Building…") : root.active ? Ui.t("Обновить волну","Refresh wave") : Ui.t("Запустить волну","Start wave")
                    symbol: "wave"
                    onClicked: Player.startWave(root.selection)
                }
                Item { visible: !root.active; Layout.fillHeight: true }
            }
        }
        Rectangle {
            Layout.fillWidth: true
            Layout.fillHeight: true
            radius: Ui.radius
            color: Ui.panel
            ParticleField {
                id: field
                anchors.fill: parent
                anchors.margins: 12
                ink: Ui.accent
                novelty: Ui.prefs.familiarity / 100
                shape: root.shape
                pointer: hover.hovered && !Ui.reduced ? hover.point.position : Qt.point(-1000,-1000)
                HoverHandler { id: hover }
                Timer {
                    interval: 42
                    running: field.visible && field.Window.window && field.Window.window.active && !Ui.reduced && !root.frozen
                    repeat: true
                    onTriggered: field.phase = (field.phase + 0.022) % (10 * Math.PI)
                }
            }
            Action {
                anchors.right: parent.right
                anchors.top: parent.top
                anchors.margins: 12
                extent: 30
                iconSize: 15
                visible: !Ui.reduced
                symbol: root.frozen ? "play" : "pause"
                label: Ui.t("Движение частиц","Particle motion")
                onClicked: root.frozen = !root.frozen
            }
        }
    }
    SettingGroup {
        RowLayout {
            Layout.fillWidth: true
            Action {
                text: Ui.t("Вся волна","All music")
                selected: !root.selection.length
                onClicked: Ui.waveSelection = []
            }
            Repeater {
                model: Player.groups
                delegate: RowLayout {
                    id: group
                    required property string modelData
                    required property int index
                    spacing: 2
                    Action {
                        Layout.maximumWidth: 126
                        text: group.modelData.length > 14 ? group.modelData.substring(0, 12) + "…" : group.modelData
                        selected: root.selection.includes(group.modelData)
                        onClicked: {
                            Ui.waveSelection = selected ? root.selection.filter(s => s !== group.modelData) : root.selection.concat(group.modelData)
                        }
                    }
                    Action {
                        Layout.preferredWidth: 28
                        selected: Ui.prefs.pinned.includes(group.modelData)
                        text: selected ? "★" : "☆"
                        label: Ui.t("Закрепить","Pin")
                        onClicked: Player.pinGroup(group.modelData)
                    }
                }
            }
            Item { Layout.fillWidth: true }
        }
        RowLayout {
            LabelText { text: Ui.t("Знакомое","Familiar"); color: Ui.muted }
            Rail {
                Layout.fillWidth: true
                from: 0; to: 100; stepSize: 1
                accent: Ui.accent
                label: Ui.t("Знакомость","Familiarity")
                value: Ui.prefs.familiarity
                onMoved: Player.setOption("familiarity", value)
            }
            LabelText { text: Ui.t("Новое","New"); color: Ui.muted }
        }
    }
}
