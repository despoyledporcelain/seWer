import QtQuick
import QtQuick.Layouts
import SeWer

Rectangle {
    id: card
    property real waveTime: 0
    property real waveDelay: -1
    property int waveDirection: 1
    readonly property real phase: Ui.reduced || waveDelay < 0 ? 1 :
        Math.max(0, Math.min(1, (waveTime - waveDelay) / 340))
    opacity: Ui.waveFade(phase)
    property real scrollOffset: 0
    transform: Translate { y: card.scrollOffset + card.waveDirection * 1.35 * Ui.waveLift(card.phase) }
    readonly property var entry: Ui.settingsCatalog.groups[objectName]
    property string heading: entry ? entry[Ui.ru ? 1 : 2] : ""
    property string icon: ""
    property Component trailing
    readonly property int inset: width < 510 ? 16 : 20
    default property alias content: controls.data
    Layout.fillWidth: true
    implicitHeight: controls.implicitHeight + 2 * inset
    radius: Math.min(26, Ui.radius * 1.2)
    color: Ui.settingsPanel
    border.color: Ui.alpha(Ui.glassLight, Ui.clearGlass ? .105 : .05)
    Rectangle {
        anchors.fill: parent
        radius: parent.radius
        gradient: Gradient {
            GradientStop { position: 0; color: Ui.alpha(Ui.glassLight, Ui.clearGlass ? .075 + .03 * Ui.settingsFrost :
                                                                              Ui.translucentSettings ? .08 : Ui.coverTheme ? .055 : .035) }
            GradientStop { position: .67; color: Ui.alpha(Ui.glassLight, .009) }
            GradientStop { position: 1; color: Ui.alpha(Ui.glassReflection, Ui.clearGlass ? .03 : .016) }
        }
    }
    Rectangle {
        anchors.top: parent.top
        x: card.radius
        width: Math.max(0, card.width - 2 * x)
        height: 1
        gradient: Gradient {
            orientation: Gradient.Horizontal
            GradientStop { position: 0; color: "transparent" }
            GradientStop { position: .12; color: Ui.alpha(Ui.glassLight, Ui.clearGlass ? .28 : .13) }
            GradientStop { position: .64; color: "transparent" }
        }
    }
    function highlight() { pulse.restart() }
    Rectangle {
        anchors.fill: parent
        radius: parent.radius
        color: Ui.alpha(Ui.bright, 0.15)
        opacity: 0
        SequentialAnimation on opacity {
            id: pulse
            running: false
            PropertyAction { value: 0.85 }
            PauseAnimation { duration: 720 }
            NumberAnimation { to: 0; duration: Ui.reduced ? 0 : 400 }
        }
    }
    ColumnLayout {
        id: controls
        spacing: 10
        anchors.left: parent.left
        anchors.right: parent.right
        anchors.top: parent.top
        anchors.margins: card.inset
        RowLayout {
            visible: !!card.heading
            Layout.fillWidth: true
            Layout.bottomMargin: 3
            spacing: 9
            Glyph {
                visible: !!card.icon
                Layout.preferredWidth: 21
                Layout.preferredHeight: 21
                name: card.icon
                ink: Ui.bright
            }
            LabelText {
                Layout.fillWidth: true
                text: card.heading
                size: 17
                font.weight: Font.Bold
            }
            Loader {
                visible: active
                active: !!card.trailing
                sourceComponent: card.trailing
            }
        }
    }
}
