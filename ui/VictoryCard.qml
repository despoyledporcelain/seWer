pragma ComponentBehavior: Bound
import QtQuick
import SeWer

Rectangle {
    id: card
    objectName: "victoryCard"
    readonly property bool dire: Player.victory.team === "dire"
    readonly property bool error: ["login","error"].includes(Player.victory.phase)
    readonly property bool scored: Player.victory.radiantScore >= 0 && Player.victory.direScore >= 0
    readonly property string side: dire ? Ui.t("Силы тьмы", "Dire") : Ui.t("Силы света", "Radiant")
    radius: Ui.radius
    color: Ui.alpha(Ui.popup, .96)
    border.color: Ui.hover
    opacity: Ui.reduced ? 1 : 0
    NumberAnimation on opacity {
        running: !Ui.reduced
        from: 0; to: 1; duration: 180; easing.type: Easing.OutQuad
    }
    Column {
        x: 20; anchors.verticalCenter: parent.verticalCenter; spacing: 3
        width: parent.width - 92
        Row {
            spacing: 12
            LabelText {
                text: Ui.t("Победа","Victory")
                size: 20; font.weight: Font.ExtraBold
            }
            LabelText {
                anchors.verticalCenter: parent.verticalCenter
                visible: card.scored
                size: 17; font.weight: Font.Bold
                color: Ui.bright
                text: Player.victory.radiantScore + " – " + Player.victory.direScore
            }
        }
        LabelText {
            width: parent.width; size: 12; color: Ui.muted
            text: card.error ? Ui.t("Нет музыки","Audio unavailable") :
                  card.side + (Player.victory.kda ? "   ·   " + Player.victory.kda : "")
        }
    }
    Action {
        id: stopButton
        objectName: "stopVictory"
        anchors.right: parent.right; anchors.rightMargin: 16
        anchors.verticalCenter: parent.verticalCenter
        extent: 40; rounding: 20; primary: true
        label: card.error ? Ui.close : Ui.t("Остановить","Stop")
        contentItem: GlassSymbol {
            ink: Ui.foreground
            progress: stopButton.motion
            pressure: stopButton.pressure
            Rectangle {
                anchors.centerIn: parent
                width: 13; height: width; radius: 3
                color: Ui.foreground
                rotation: 90 * stopButton.motion
                scale: 1 + .14 * stopButton.motion - .23 * stopButton.pressure
            }
        }
        onClicked: Player.victory.stop()
    }
}
