import QtQuick
import QtQuick.Layouts
import SeWer

ColumnLayout {
    id: root
    required property string label
    required property real number
    required property real defaultValue
    property real start: 0
    property real end: 100
    property real step: 1
    property string unit: ""
    signal change(real value)
    Layout.fillWidth: true
    opacity: enabled ? 1 : 0.45
    spacing: 2
    RowLayout {
        Layout.fillWidth: true
        LabelText { text: root.label; Layout.fillWidth: true }
        Action {
            extent: 26
            iconSize: 15
            symbol: "lyrics/refresh"
            flatStyle: true
            paint: hovered ? Ui.bright : Ui.settingsHint
            visible: Math.abs(root.number - root.defaultValue) > 0.0001
            label: Ui.t("Сбросить", "Reset") + " · " + root.label + " · " + root.defaultValue + root.unit
            onClicked: root.change(root.defaultValue)
        }
        LabelText {
            text: root.number + root.unit
            color: Ui.bright
            size: 12
            font.weight: Font.Bold
            horizontalAlignment: Text.AlignHCenter
            Layout.preferredWidth: Ui.page === "settings" ? Math.max(54,implicitWidth + 18) : implicitWidth
            Layout.preferredHeight: Ui.page === "settings" ? 24 : implicitHeight
            Rectangle {
                visible: Ui.page === "settings"
                anchors.fill: parent
                z: -1
                color: Ui.translucentSettings ? Ui.settingsWell : "#3a000000"
                radius: 10
            }
        }
    }
    Rail {
        Layout.fillWidth: true
        label: root.label
        accent: Ui.page === "settings" ? Ui.tint(Ui.bright, Ui.accent, 0.35) : Ui.accent
        trackColor: Ui.page === "settings" && Ui.translucentSettings ? "#58ffffff" : "#28ffffff"
        reduced: Ui.reduced
        from: root.start
        to: root.end
        stepSize: root.step
        snapMode: Rail.SnapAlways
        value: root.number
        onMoved: root.change(value)
    }
}
